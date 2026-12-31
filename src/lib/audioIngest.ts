import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import dns from 'dns/promises';
import { getDb } from './db';
import { fetchBestLyrics } from './lyricsEngine';
import { getRealtimeHub } from './realtime';
import { checkRoomAccess } from './roomAuth';
import { getDataPaths } from './storage';
import {
  cleanMusicText,
  downloadCoverArt,
  fixMojibake,
  identifyTrackCandidates,
  isJunkMetadata,
  parseFilenameMetadata,
} from './trackIdentify';
import type { Track, User } from './types';

export const MAX_AUDIO_BYTES = 100 * 1024 * 1024; // 100 MB

const EXT_TO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
};

const MIME_TO_EXT: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/flac': '.flac',
  'audio/x-flac': '.flac',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/webm': '.webm',
};

export function resolveAudioExtension(fileName: string, mimeType: string): string {
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[cleanMime]) return MIME_TO_EXT[cleanMime];
  const ext = path.extname(fileName).toLowerCase();
  if (EXT_TO_MIME[ext]) return ext;
  return '.mp3';
}

export function resolveAudioMime(ext: string, providedMime?: string): string {
  const cleanProvided = providedMime?.split(';')[0].trim().toLowerCase();
  if (cleanProvided && cleanProvided.startsWith('audio/')) {
    if (cleanProvided === 'audio/mp3') return 'audio/mpeg';
    if (cleanProvided === 'audio/x-m4a' || cleanProvided === 'audio/m4a') return 'audio/mp4';
    if (cleanProvided === 'audio/x-flac') return 'audio/flac';
    if (cleanProvided === 'audio/x-wav' || cleanProvided === 'audio/wave') return 'audio/wav';
    return cleanProvided;
  }
  return EXT_TO_MIME[ext.toLowerCase()] ?? 'audio/mpeg';
}

export function isValidAudioCandidate(fileName: string, mimeType: string): boolean {
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  if (cleanMime.startsWith('audio/')) return true;
  if (cleanMime === 'application/octet-stream' || cleanMime === '') {
    const ext = path.extname(fileName).toLowerCase();
    return Boolean(EXT_TO_MIME[ext]);
  }
  if (cleanMime === 'video/mp4' || cleanMime === 'video/webm') {
    const ext = path.extname(fileName).toLowerCase();
    return ext === '.m4a' || ext === '.mp4' || ext === '.webm';
  }
  return false;
}

function imageMimeToExt(mime: string): string {
  const clean = mime.toLowerCase();
  if (clean.includes('png')) return '.png';
  if (clean.includes('webp')) return '.webp';
  if (clean.includes('gif')) return '.gif';
  return '.jpg';
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
}

function formatSyncText(syncText: Array<{ timestamp?: number; text?: string }>): string {
  return syncText
    .filter((line) => typeof line?.text === 'string' && line.text.trim())
    .map((line) => {
      if (typeof line.timestamp === 'number' && Number.isFinite(line.timestamp)) {
        const totalSec = Math.max(0, line.timestamp / 1000);
        const mmVal = Math.floor(totalSec / 60).toString().padStart(2, '0');
        const ssVal = (totalSec % 60).toFixed(2).padStart(5, '0');
        return `[${mmVal}:${ssVal}] ${fixMojibake(line.text!.trim())}`;
      }
      return fixMojibake(line.text!.trim());
    })
    .join('\n');
}

function extractEmbeddedLyrics(metadata: {
  common: { lyrics?: unknown[] };
  native?: Record<string, Array<{ id: string; value: unknown }>>;
}): string | null {
  let unsyncedFallback: string | null = null;

  // 1. Check metadata.common.lyrics (prefer synchronized)
  if (Array.isArray(metadata.common.lyrics)) {
    for (const entry of metadata.common.lyrics) {
      if (typeof entry === 'string' && entry.trim()) {
        const cleaned = fixMojibake(entry.trim());
        if (/\[\d{1,3}:\d{2}/.test(cleaned)) return cleaned;
        if (!unsyncedFallback) unsyncedFallback = cleaned;
      } else if (entry && typeof entry === 'object') {
        const obj = entry as {
          text?: string;
          syncText?: Array<{ timestamp?: number; text?: string }>;
        };
        if (Array.isArray(obj.syncText) && obj.syncText.length > 0) {
          const formatted = formatSyncText(obj.syncText);
          if (formatted.trim()) return formatted.trim();
        }
        if (typeof obj.text === 'string' && obj.text.trim()) {
          const cleaned = fixMojibake(obj.text.trim());
          if (/\[\d{1,3}:\d{2}/.test(cleaned)) return cleaned;
          if (!unsyncedFallback) unsyncedFallback = cleaned;
        }
      }
    }
  }

  // 2. Scan native tag frames (SYLT, USLT, TXXX:LYRICS, ©lyr, LYRICS, UNSYNCEDLYRICS)
  if (metadata.native && typeof metadata.native === 'object') {
    for (const tags of Object.values(metadata.native)) {
      if (!Array.isArray(tags)) continue;
      for (const tag of tags) {
        const id = String(tag.id ?? '').toUpperCase();
        const val = tag.value;

        if (id === 'SYLT' && val && typeof val === 'object') {
          const obj = val as { synchronizedText?: Array<{ timeStamp?: number; timestamp?: number; text?: string }> };
          if (Array.isArray(obj.synchronizedText) && obj.synchronizedText.length > 0) {
            const normalized = obj.synchronizedText.map((s) => ({
              timestamp: typeof s.timeStamp === 'number' ? s.timeStamp : s.timestamp,
              text: s.text,
            }));
            const formatted = formatSyncText(normalized);
            if (formatted.trim()) return formatted.trim();
          }
        }

        if (
          id === 'USLT' ||
          id === '©LYR' ||
          id === 'LYRICS' ||
          id === 'UNSYNCEDLYRICS' ||
          id === 'SYNCEDLYRICS'
        ) {
          const text =
            typeof val === 'string'
              ? val
              : val && typeof val === 'object' && typeof (val as { text?: string }).text === 'string'
                ? (val as { text: string }).text
                : '';
          if (text.trim()) {
            const cleaned = fixMojibake(text.trim());
            if (/\[\d{1,3}:\d{2}/.test(cleaned)) return cleaned;
            if (!unsyncedFallback) unsyncedFallback = cleaned;
          }
        }

        if (id.startsWith('TXXX') && val && typeof val === 'object') {
          const txxx = val as { description?: string; text?: string | string[] };
          const desc = String(txxx.description ?? '').toLowerCase();
          if (desc.includes('lyric')) {
            const text = Array.isArray(txxx.text) ? txxx.text.join('\n') : String(txxx.text ?? '');
            if (text.trim()) {
              const cleaned = fixMojibake(text.trim());
              if (/\[\d{1,3}:\d{2}/.test(cleaned)) return cleaned;
              if (!unsyncedFallback) unsyncedFallback = cleaned;
            }
          }
        }
      }
    }
  }

  return unsyncedFallback;
}

export function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true;
    if (norm.startsWith('fe80')) return true;
    if (norm.startsWith('::ffff:')) {
      return isPrivateIpAddress(norm.slice(7));
    }
    return false;
  }
  return true;
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('INVALID_URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('INVALID_URL');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('BLOCKED_URL');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new Error('BLOCKED_URL');
    }
    return parsed;
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.length === 0) throw new Error('BLOCKED_URL');
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        throw new Error('BLOCKED_URL');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'BLOCKED_URL') throw err;
    throw new Error('UNREACHABLE_URL');
  }
  return parsed;
}

export async function ingestAudioBuffer(options: {
  buffer: Buffer;
  originalFileName: string;
  mimeType: string;
  user: User;
  overrideTitle?: string;
  overrideArtist?: string;
  overrideAlbum?: string;
  overrideCover?: { buffer: Buffer; mimeType: string } | null;
  overrideLrc?: string | null;
  sourceUrl?: string;
  roomCode?: string | null;
  playNow?: boolean;
  req?: Request;
}): Promise<Track> {
  const { audioDir, coversDir } = getDataPaths();
  const trackId = crypto.randomUUID();
  const ext = resolveAudioExtension(options.originalFileName, options.mimeType);
  const resolvedMime = resolveAudioMime(ext, options.mimeType);
  const fileName = `${trackId}${ext}`;
  const filePath = path.join(audioDir, fileName);

  fs.writeFileSync(filePath, options.buffer);

  const hasUserTitle = Boolean(options.overrideTitle?.trim());
  const hasUserArtist = Boolean(options.overrideArtist?.trim());
  const hasUserAlbum = Boolean(options.overrideAlbum?.trim());

  let title = options.overrideTitle?.trim() || '';
  let artist = options.overrideArtist?.trim() || '';
  let album = options.overrideAlbum?.trim() || '';
  let duration = 0;
  let bitrate: number | null = null;
  let sampleRate: number | null = null;
  let codec: string | null = null;
  let lossless = ext === '.flac' || ext === '.wav';
  let embeddedLyrics: string | null = null;
  let coverFile: string | null = null;
  let identifiedSource: string | null = null;
  let identifiedConfidence: number | null = null;

  try {
    const mm = await import('music-metadata');
    const metadata = await mm.parseBuffer(
      new Uint8Array(
        options.buffer.buffer,
        options.buffer.byteOffset,
        options.buffer.byteLength
      ),
      {
        mimeType: resolvedMime,
        size: options.buffer.length,
      }
    );
    const common = metadata.common;
    const format = metadata.format;

    if (!title && common.title) title = cleanMusicText(common.title);
    if (!artist && common.artist) artist = cleanMusicText(common.artist);
    if (!album && common.album) album = cleanMusicText(common.album);
    if (format.duration && Number.isFinite(format.duration)) {
      duration = Math.max(0, Math.round(format.duration * 100) / 100);
    }
    if (format.bitrate && Number.isFinite(format.bitrate)) {
      bitrate = Math.round(format.bitrate / 1000);
    }
    if (format.sampleRate && Number.isFinite(format.sampleRate)) {
      sampleRate = Math.round(format.sampleRate);
    }
    if (format.codec) {
      codec = format.codec;
    }
    if (typeof format.lossless === 'boolean') {
      lossless = format.lossless;
    }

    if (!embeddedLyrics) {
      embeddedLyrics = extractEmbeddedLyrics(metadata);
    }

    if (!options.overrideCover && Array.isArray(common.picture) && common.picture.length > 0) {
      const pic = common.picture[0];
      if (pic?.data && pic.data.length > 0 && pic.data.length <= 10 * 1024 * 1024) {
        const coverExt = imageMimeToExt(pic.format || 'image/jpeg');
        const cFile = `${trackId}${coverExt}`;
        fs.writeFileSync(path.join(coversDir, cFile), Buffer.from(pic.data));
        coverFile = cFile;
      }
    }
  } catch {
    // Metadata extraction is best-effort
  }

  if (options.overrideCover && options.overrideCover.buffer.length > 0) {
    const coverExt = imageMimeToExt(options.overrideCover.mimeType);
    const cFile = `${trackId}${coverExt}`;
    fs.writeFileSync(path.join(coversDir, cFile), options.overrideCover.buffer);
    coverFile = cFile;
  }

  // Track if tags were missing or looked like junk/spam before filename fallback
  const tagsWereJunkOrMissing =
    (!hasUserTitle && isJunkMetadata(title)) || (!hasUserArtist && isJunkMetadata(artist));

  if (tagsWereJunkOrMissing) {
    const parsedFile = parseFilenameMetadata(options.originalFileName);
    if (!hasUserTitle && isJunkMetadata(title) && parsedFile.title) {
      title = parsedFile.title;
    }
    if (!hasUserArtist && isJunkMetadata(artist) && parsedFile.artist) {
      artist = parsedFile.artist;
    }
  }

  if (title || artist) {
    identifiedSource = 'tags';
  }

  // Smart multi-provider track identification (skip only if user explicitly supplied title, artist & cover)
  const shouldIdentify = !(hasUserTitle && hasUserArtist && Boolean(coverFile));
  if (shouldIdentify) {
    try {
      const candidates = await identifyTrackCandidates({
        title,
        artist,
        album,
        fileName: options.originalFileName,
        duration,
      });
      const best = candidates[0];
      const threshold = tagsWereJunkOrMissing ? 48 : 58;
      if (best && best.confidence >= threshold) {
        if (!hasUserTitle && (tagsWereJunkOrMissing || isJunkMetadata(title) || best.confidence >= 72)) {
          title = best.title;
        }
        if (!hasUserArtist && (tagsWereJunkOrMissing || isJunkMetadata(artist) || best.confidence >= 72)) {
          artist = best.artist;
        }
        if (!hasUserAlbum && (!album || isJunkMetadata(album)) && best.album) {
          album = best.album;
        }
        if (!coverFile && best.coverUrl) {
          const downloaded = await downloadCoverArt(best.coverUrl, coversDir, trackId);
          if (downloaded) {
            coverFile = downloaded;
          }
        }
        identifiedSource = best.source;
        identifiedConfidence = best.confidence;
      }
    } catch {
      // Identification is best-effort
    }
  }

  if (!title || isJunkMetadata(title)) {
    title = cleanMusicText(stripExt(options.originalFileName)) || stripExt(options.originalFileName) || 'Untitled Track';
  }
  if (!artist || isJunkMetadata(artist)) {
    artist = 'Unknown Artist';
  }
  if (!codec) {
    codec = ext.replace('.', '').toUpperCase();
  }

  let lrcLyrics = options.overrideLrc?.trim() || embeddedLyrics || null;
  let lyricsSource: string | null = options.overrideLrc?.trim()
    ? 'manual'
    : embeddedLyrics
      ? 'embedded'
      : null;

  if (!lrcLyrics) {
    try {
      const found = await fetchBestLyrics({
        title,
        artist,
        album: album || undefined,
        duration: duration || undefined,
      });
      if (found) {
        lrcLyrics = found.lrcLyrics;
        lyricsSource = found.source;
      }
    } catch {
      // Lyrics lookup is best-effort
    }
  }

  const track: Track = {
    id: trackId,
    title,
    artist,
    album: album || '',
    duration,
    mimeType: resolvedMime,
    fileName,
    fileSize: options.buffer.length,
    coverFile,
    bitrate,
    sampleRate,
    codec,
    lossless,
    lrcLyrics,
    lyricsOffsetSec: 0,
    lyricsSource,
    identifiedSource,
    identifiedConfidence,
    uploadedBy: options.user.id,
    uploadedByName: options.user.displayName,
    createdAt: Date.now(),
    ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
  };

  const db = getDb();
  db.addTrack(track);

  // Optionally append directly to a room queue if allowed
  const targetCode = options.roomCode?.trim().toUpperCase();
  if (targetCode) {
    const room = db.getRoomByCode(targetCode);
    const hasRoomAccess = room
      ? options.req
        ? checkRoomAccess(room, options.user, options.req).allowed
        : !room.passcodeHash || room.hostId === options.user.id
      : false;
    if (
      room &&
      hasRoomAccess &&
      (room.controlMode === 'collaborative' || room.hostId === options.user.id)
    ) {
      room.queue.push(track.id);
      const now = Date.now();
      let playbackChanged = false;
      const wasEmpty = !room.playback.currentTrackId;
      if (options.playNow || wasEmpty) {
        room.playback.currentTrackId = track.id;
        room.playback.isPlaying = Boolean(options.playNow || wasEmpty);
        room.playback.anchorPositionSec = 0;
        room.playback.anchorServerTimeMs = room.playback.isPlaying ? now + 220 : now;
        room.playback.lastAction = 'track_change';
        room.playback.version += 1;
        playbackChanged = true;
      }
      room.updatedAt = now;
      db.saveImmediate();

      const hub = getRealtimeHub();
      const hydratedQueue = room.queue
        .map((id) => db.getTrack(id))
        .filter((t): t is Track => Boolean(t));
      hub.broadcast(room.code, 'queue', {
        queue: hydratedQueue,
        currentTrack: room.playback.currentTrackId ? db.getTrack(room.playback.currentTrackId) : null,
        serverTime: now,
      });
      if (playbackChanged) {
        hub.broadcast(room.code, 'playback', {
          playback: { ...room.playback },
          currentTrack: track,
          serverTime: now,
        });
      }
      const sysMsg = db.appendRoomMessage(room, {
        userId: options.user.id,
        username: options.user.username,
        displayName: options.user.displayName,
        avatarColor: options.user.avatarColor,
        text: `added "${track.title}"`,
        type: 'system',
      });
      hub.broadcast(room.code, 'chat', { message: sysMsg });
    }
  }

  return track;
}
