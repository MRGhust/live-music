import crypto from 'crypto';
import fs from 'fs';
import { getDataPaths } from './storage';
import type {
  ChatMessage,
  DatabaseSchema,
  PlaybackState,
  Room,
  Session,
  Track,
  User,
} from './types';

export const AVATAR_COLORS = [
  '#FA586A', // Live Music Coral
  '#0A84FF', // Spatial Blue
  '#FF6B35', // Sunset Amber
  '#30D158', // Emerald
  '#FF9F0A', // Gold
  '#64D2FF', // Cyan
  '#FF375F', // Rose
  '#FFD60A', // Yellow
];

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ROOM_MESSAGES = 250;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createEmptyDb(): DatabaseSchema {
  return {
    version: 1,
    users: {},
    sessions: {},
    tracks: {},
    rooms: {},
  };
}

class LiveMusicDatabase {
  private data: DatabaseSchema;
  private dbFile: string;
  private writeTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor() {
    this.dbFile = getDataPaths().dbFile;
    this.data = this.loadFromDisk();
    this.purgeExpiredSessions();
  }

  private loadFromDisk(): DatabaseSchema {
    try {
      if (!fs.existsSync(this.dbFile)) {
        const empty = createEmptyDb();
        this.writeAtomic(empty);
        return empty;
      }
      const raw = fs.readFileSync(this.dbFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      return {
        version: 1,
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        tracks: parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {},
        rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      };
    } catch {
      const empty = createEmptyDb();
      try {
        this.writeAtomic(empty);
      } catch {
        // Ignore initial write failure; will retry on mutation
      }
      return empty;
    }
  }

  private writeAtomic(snapshot: DatabaseSchema): void {
    const tmpFile = `${this.dbFile}.tmp`;
    const serialized = JSON.stringify(snapshot);
    fs.writeFileSync(tmpFile, serialized, 'utf8');
    fs.renameSync(tmpFile, this.dbFile);
  }

  public saveImmediate(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.dirty = false;
    try {
      this.writeAtomic(this.data);
    } catch (err) {
      console.error('[LiveMusic DB] Failed to persist database:', err);
    }
  }

  public scheduleSave(): void {
    this.dirty = true;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      if (!this.dirty) return;
      this.saveImmediate();
    }, 120);
    if (typeof this.writeTimer.unref === 'function') {
      this.writeTimer.unref();
    }
  }

  public purgeExpiredSessions(): void {
    const now = Date.now();
    let removed = 0;
    for (const [token, session] of Object.entries(this.data.sessions)) {
      if (!session || session.expiresAt <= now) {
        delete this.data.sessions[token];
        removed += 1;
      }
    }
    if (removed > 0) {
      this.scheduleSave();
    }
  }

  // ---- Users --------------------------------------------------------------

  public getUserById(id: string): User | null {
    return this.data.users[id] ?? null;
  }

  public getUserByUsername(username: string): User | null {
    const target = username.trim().toLowerCase();
    for (const user of Object.values(this.data.users)) {
      if (user.username.toLowerCase() === target) {
        return user;
      }
    }
    return null;
  }

  public createUser(input: Omit<User, 'id' | 'createdAt' | 'favoriteTrackIds'>): User {
    const id = crypto.randomUUID();
    const user: User = {
      ...input,
      id,
      createdAt: Date.now(),
      favoriteTrackIds: [],
    };
    this.data.users[id] = user;
    this.saveImmediate();
    return user;
  }

  public updateUser(id: string, patch: Partial<Pick<User, 'displayName' | 'avatarColor' | 'lang' | 'favoriteTrackIds'>>): User | null {
    const user = this.data.users[id];
    if (!user) return null;
    if (patch.displayName !== undefined) user.displayName = patch.displayName;
    if (patch.avatarColor !== undefined) user.avatarColor = patch.avatarColor;
    if (patch.lang !== undefined) user.lang = patch.lang;
    if (patch.favoriteTrackIds !== undefined) user.favoriteTrackIds = patch.favoriteTrackIds;
    this.saveImmediate();
    return user;
  }

  // ---- Sessions -----------------------------------------------------------

  public createSession(userId: string): Session {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    const session: Session = {
      token,
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    this.data.sessions[token] = session;
    this.saveImmediate();
    return session;
  }

  public getSession(token: string): Session | null {
    const session = this.data.sessions[token];
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      delete this.data.sessions[token];
      this.scheduleSave();
      return null;
    }
    return session;
  }

  public deleteSession(token: string): void {
    if (this.data.sessions[token]) {
      delete this.data.sessions[token];
      this.saveImmediate();
    }
  }

  // ---- Tracks -------------------------------------------------------------

  public listTracks(query?: string): Track[] {
    const tracks = Object.values(this.data.tracks);
    tracks.sort((a, b) => b.createdAt - a.createdAt);
    const q = query?.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.uploadedByName.toLowerCase().includes(q)
    );
  }

  public getTrack(id: string): Track | null {
    return this.data.tracks[id] ?? null;
  }

  public getTracksCount(): number {
    return Object.keys(this.data.tracks).length;
  }

  public addTrack(track: Track): Track {
    this.data.tracks[track.id] = track;
    this.saveImmediate();
    return track;
  }

  public updateTrack(
    id: string,
    patch: Partial<
      Pick<
        Track,
        | 'title'
        | 'artist'
        | 'album'
        | 'coverFile'
        | 'lrcLyrics'
        | 'lyricsOffsetSec'
        | 'lyricsSource'
        | 'identifiedSource'
        | 'identifiedConfidence'
      >
    >
  ): Track | null {
    const track = this.data.tracks[id];
    if (!track) return null;
    if (patch.title !== undefined) track.title = patch.title;
    if (patch.artist !== undefined) track.artist = patch.artist;
    if (patch.album !== undefined) track.album = patch.album;
    if (patch.coverFile !== undefined) track.coverFile = patch.coverFile;
    if (patch.lrcLyrics !== undefined) track.lrcLyrics = patch.lrcLyrics;
    if (patch.lyricsOffsetSec !== undefined) track.lyricsOffsetSec = patch.lyricsOffsetSec;
    if (patch.lyricsSource !== undefined) track.lyricsSource = patch.lyricsSource;
    if (patch.identifiedSource !== undefined) track.identifiedSource = patch.identifiedSource;
    if (patch.identifiedConfidence !== undefined) track.identifiedConfidence = patch.identifiedConfidence;
    this.saveImmediate();
    return track;
  }

  public deleteTrack(id: string): Track | null {
    const track = this.data.tracks[id];
    if (!track) return null;
    delete this.data.tracks[id];
    const now = Date.now();
    for (const user of Object.values(this.data.users)) {
      if (Array.isArray(user.favoriteTrackIds) && user.favoriteTrackIds.includes(id)) {
        user.favoriteTrackIds = user.favoriteTrackIds.filter((tid) => tid !== id);
      }
    }
    for (const room of Object.values(this.data.rooms)) {
      const prevLen = room.queue.length;
      room.queue = room.queue.filter((tid) => tid !== id);
      if (room.playback.currentTrackId === id) {
        room.playback.currentTrackId = room.queue[0] ?? null;
        room.playback.isPlaying = false;
        room.playback.anchorPositionSec = 0;
        room.playback.anchorServerTimeMs = now;
        room.playback.version += 1;
        room.updatedAt = now;
      } else if (room.queue.length !== prevLen) {
        room.updatedAt = now;
      }
    }
    this.saveImmediate();
    return track;
  }

  // ---- Rooms --------------------------------------------------------------

  public generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      const bytes = crypto.randomBytes(6);
      for (let i = 0; i < 6; i += 1) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!this.getRoomByCode(code)) {
        return code;
      }
    }
    return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
  }

  public listRooms(): Room[] {
    return Object.values(this.data.rooms).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public getRoomsCount(): number {
    return Object.keys(this.data.rooms).length;
  }

  public getRoomByCode(code: string): Room | null {
    const normalized = code.trim().toUpperCase();
    for (const room of Object.values(this.data.rooms)) {
      if (room.code.toUpperCase() === normalized) {
        return room;
      }
    }
    return null;
  }

  public createRoom(input: {
    name: string;
    description: string;
    hostId: string;
    isPublic: boolean;
    passcodeHash?: string | null;
    controlMode: Room['controlMode'];
  }): Room {
    const now = Date.now();
    const code = this.generateRoomCode();
    const room: Room = {
      id: crypto.randomUUID(),
      code,
      name: input.name,
      description: input.description,
      hostId: input.hostId,
      isPublic: input.isPublic,
      passcodeHash: input.passcodeHash ?? null,
      hasPasscode: Boolean(input.passcodeHash),
      controlMode: input.controlMode,
      queue: [],
      playback: {
        currentTrackId: null,
        isPlaying: false,
        anchorPositionSec: 0,
        anchorServerTimeMs: now,
        playbackRate: 1,
        repeatMode: 'all',
        shuffle: false,
        version: 1,
      },
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    this.data.rooms[room.id] = room;
    this.saveImmediate();
    return room;
  }

  public deleteRoomByCode(code: string): Room | null {
    const room = this.getRoomByCode(code);
    if (!room) return null;
    delete this.data.rooms[room.id];
    this.saveImmediate();
    return room;
  }

  public appendRoomMessage(room: Room, message: Omit<ChatMessage, 'id' | 'createdAt'>): ChatMessage {
    const full: ChatMessage = {
      ...message,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    room.messages.push(full);
    if (room.messages.length > MAX_ROOM_MESSAGES) {
      room.messages = room.messages.slice(-MAX_ROOM_MESSAGES);
    }
    room.updatedAt = Date.now();
    this.scheduleSave();
    return full;
  }

  public getRoomsContainingTrack(trackId: string): Room[] {
    return Object.values(this.data.rooms).filter(
      (room) => room.playback.currentTrackId === trackId || room.queue.includes(trackId)
    );
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __livemusicDb: LiveMusicDatabase | undefined;
}

export function getDb(): LiveMusicDatabase {
  if (!globalThis.__livemusicDb) {
    globalThis.__livemusicDb = new LiveMusicDatabase();
  }
  return globalThis.__livemusicDb;
}

export function computeCurrentPlaybackPosition(
  playback: PlaybackState,
  nowMs = Date.now(),
  duration?: number
): number {
  let pos = playback.anchorPositionSec;
  if (playback.isPlaying && nowMs > playback.anchorServerTimeMs) {
    const elapsedSec = (nowMs - playback.anchorServerTimeMs) / 1000;
    pos += elapsedSec * (playback.playbackRate || 1);
  }
  if (pos < 0) pos = 0;
  if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0 && pos > duration) {
    pos = duration;
  }
  return pos;
}

export function pickNextTrackId(
  room: Room,
  direction: 'next' | 'prev',
  fromTrackEnd = false
): string | null {
  const queue = room.queue;
  if (queue.length === 0) return null;

  const { currentTrackId, repeatMode, shuffle } = room.playback;

  if (fromTrackEnd && repeatMode === 'one' && currentTrackId && queue.includes(currentTrackId)) {
    return currentTrackId;
  }

  if (queue.length === 1) {
    if (fromTrackEnd && repeatMode === 'off') return null;
    return queue[0];
  }

  const currentIdx = currentTrackId ? queue.indexOf(currentTrackId) : -1;

  if (shuffle && direction === 'next') {
    const candidates = queue.filter((id) => id !== currentTrackId);
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    return queue[0];
  }

  if (direction === 'prev') {
    if (currentIdx <= 0) {
      return repeatMode === 'all' ? queue[queue.length - 1] : queue[0];
    }
    return queue[currentIdx - 1];
  }

  // direction === 'next'
  if (currentIdx === -1) return queue[0];
  const nextIdx = currentIdx + 1;
  if (nextIdx < queue.length) return queue[nextIdx];
  return repeatMode === 'all' ? queue[0] : null;
}

export function advanceTrackIfEnded(room: Room, nowMs = Date.now()): boolean {
  const db = getDb();
  const { playback } = room;
  if (!playback.isPlaying || !playback.currentTrackId) return false;
  const current = db.getTrack(playback.currentTrackId);
  if (!current || !current.duration || current.duration <= 0) return false;

  const livePos = computeCurrentPlaybackPosition(playback, nowMs);
  if (livePos < current.duration + 0.35) {
    return false;
  }

  const nextId = pickNextTrackId(room, 'next', true);
  if (nextId) {
    playback.currentTrackId = nextId;
    playback.isPlaying = true;
    playback.anchorPositionSec = 0;
    playback.anchorServerTimeMs = nowMs;
    playback.lastAction = 'track_change';
  } else {
    playback.isPlaying = false;
    playback.anchorPositionSec = current.duration;
    playback.anchorServerTimeMs = nowMs;
    playback.lastAction = 'pause';
  }
  playback.version += 1;
  room.updatedAt = nowMs;
  db.scheduleSave();
  return true;
}
