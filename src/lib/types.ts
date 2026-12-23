export type AppLang = 'fa' | 'en';

export type RoomControlMode = 'host_only' | 'collaborative';

export type RepeatMode = 'off' | 'all' | 'one';

export interface User {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  avatarColor: string;
  lang: AppLang;
  createdAt: number;
  favoriteTrackIds: string[];
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  lang: AppLang;
  createdAt: number;
  favoriteTrackIds: string[];
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    lang: user.lang,
    createdAt: user.createdAt,
    favoriteTrackIds: user.favoriteTrackIds ?? [],
  };
}

export interface Session {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  mimeType: string;
  fileName: string;
  fileSize: number;
  coverFile: string | null;
  bitrate: number | null;
  sampleRate: number | null;
  codec: string | null;
  lossless: boolean;
  lrcLyrics: string | null;
  lyricsOffsetSec?: number;
  lyricsSource?: string | null;
  identifiedSource?: string | null;
  identifiedConfidence?: number | null;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: number;
  sourceUrl?: string;
}

export interface TrackCandidate {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverUrl: string | null;
  source: 'itunes' | 'deezer' | 'musicbrainz' | 'lrclib';
  confidence: number;
}

export interface LyricsCandidate {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  synced: boolean;
  source: 'lrclib' | 'netease' | 'lyrics.ovh';
  score: number;
  preview: string;
  lrcLyrics: string;
}

export interface PlaybackState {
  currentTrackId: string | null;
  isPlaying: boolean;
  anchorPositionSec: number;
  anchorServerTimeMs: number;
  playbackRate: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  version: number;
  lastAction?: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarColor: string;
  text: string;
  type: 'chat' | 'system';
  createdAt: number;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  description: string;
  hostId: string;
  isPublic: boolean;
  passcodeHash?: string | null;
  hasPasscode: boolean;
  controlMode: RoomControlMode;
  queue: string[];
  playback: PlaybackState;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface RoomListener {
  clientId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarColor: string;
  joinedAt: number;
  lastSeenAt: number;
}

export interface RoomReaction {
  id: string;
  emoji: string;
  userId: string;
  displayName: string;
  createdAt: number;
}

export interface RoomSummary {
  id: string;
  code: string;
  name: string;
  description: string;
  hostId: string;
  hostName: string;
  hostAvatarColor: string;
  isPublic: boolean;
  hasPasscode: boolean;
  controlMode: RoomControlMode;
  listenerCount: number;
  queueCount: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RoomSnapshot {
  room: {
    id: string;
    code: string;
    name: string;
    description: string;
    hostId: string;
    hostName: string;
    isPublic: boolean;
    hasPasscode: boolean;
    controlMode: RoomControlMode;
    createdAt: number;
    updatedAt: number;
  };
  queue: Track[];
  currentTrack: Track | null;
  playback: PlaybackState;
  members: RoomListener[];
  messages: ChatMessage[];
  serverTime: number;
}

export interface LrcLine {
  timeSec: number;
  text: string;
  gapBeforeSec?: number;
  isInstrumental?: boolean;
}

export interface DatabaseSchema {
  version: number;
  users: Record<string, User>;
  sessions: Record<string, Session>;
  tracks: Record<string, Track>;
  rooms: Record<string, Room>;
}
