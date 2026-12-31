import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  computeCurrentPlaybackPosition,
  getDb,
  pickNextTrackId,
} from '@/lib/db';
import { getRealtimeHub } from '@/lib/realtime';
import { checkRoomAccess } from '@/lib/roomAuth';
import type { RepeatMode, RoomReaction, Track } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ALLOWED_EMOJIS = new Set(['❤️', '🔥', '🎵', '✨', '👏', '🎧', '😍', '🙌', '💜', '🚀']);
const SOCIAL_ACTIONS = new Set(['chat', 'reaction']);

// Micro-lead scheduling window so every listener receives the SSE command
// and starts/seeks at the exact same future server timestamp.
const SEEK_LEAD_MS = 220;
const PLAY_LEAD_MS = 180;

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  const { code } = await context.params;
  const db = getDb();
  const room = db.getRoomByCode(code);
  if (!room) {
    return NextResponse.json({ error: 'ROOM_NOT_FOUND' }, { status: 404 });
  }

  const access = checkRoomAccess(room, user, req);
  if (!access.allowed) {
    return NextResponse.json({ error: 'PASSCODE_REQUIRED' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      type?: string;
      trackId?: string;
      positionSec?: number;
      version?: number;
      repeatMode?: RepeatMode;
      playbackRate?: number;
      playNow?: boolean;
      index?: number;
      fromIndex?: number;
      toIndex?: number;
      text?: string;
      emoji?: string;
    };

    const actionType = (body.type ?? '').trim();
    if (!actionType) {
      return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
    }

    const isHost = room.hostId === user.id;
    const isSocial = SOCIAL_ACTIONS.has(actionType);
    const isTrackEnded = actionType === 'track_ended';

    if (!isSocial && !isTrackEnded && room.controlMode === 'host_only' && !isHost) {
      return NextResponse.json({ error: 'HOST_ONLY' }, { status: 403 });
    }

    const hub = getRealtimeHub();
    const now = Date.now();

    const getCurrentTrack = () =>
      room.playback.currentTrackId ? db.getTrack(room.playback.currentTrackId) : null;

    const broadcastQueueAndPlayback = (sendQueue: boolean, sendPlayback: boolean) => {
      const currentTrack = getCurrentTrack();
      if (sendQueue) {
        const hydratedQueue = room.queue
          .map((tid) => db.getTrack(tid))
          .filter((t): t is Track => Boolean(t));
        hub.broadcast(room.code, 'queue', {
          queue: hydratedQueue,
          currentTrack,
          serverTime: now,
        });
      }
      if (sendPlayback) {
        hub.broadcast(room.code, 'playback', {
          playback: { ...room.playback },
          currentTrack,
          serverTime: now,
        });
      }
    };

    switch (actionType) {
      case 'chat': {
        const text = (body.text ?? '').trim().slice(0, 500);
        if (!text) {
          return NextResponse.json({ error: 'EMPTY_MESSAGE' }, { status: 400 });
        }
        const message = db.appendRoomMessage(room, {
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarColor: user.avatarColor,
          text,
          type: 'chat',
        });
        hub.broadcast(room.code, 'chat', { message });
        return NextResponse.json({ ok: true, message });
      }

      case 'reaction': {
        const emoji = (body.emoji ?? '').trim();
        if (!ALLOWED_EMOJIS.has(emoji)) {
          return NextResponse.json({ error: 'INVALID_EMOJI' }, { status: 400 });
        }
        const reaction: RoomReaction = {
          id: crypto.randomUUID(),
          emoji,
          userId: user.id,
          displayName: user.displayName,
          createdAt: now,
        };
        hub.broadcast(room.code, 'reaction', { reaction });
        return NextResponse.json({ ok: true, reaction });
      }

      case 'play': {
        let targetTrackId = body.trackId ?? room.playback.currentTrackId;
        if (targetTrackId && !db.getTrack(targetTrackId)) {
          return NextResponse.json({ error: 'TRACK_NOT_FOUND' }, { status: 404 });
        }
        if (!targetTrackId && room.queue.length > 0) {
          targetTrackId = room.queue[0];
        }
        if (!targetTrackId) {
          return NextResponse.json({ error: 'QUEUE_EMPTY' }, { status: 400 });
        }

        const trackChanged = targetTrackId !== room.playback.currentTrackId;
        const targetTrack = db.getTrack(targetTrackId);

        // Plain resume ignores client positionSec so server stays strictly authoritative
        let pos: number;
        if (
          typeof body.positionSec === 'number' &&
          Number.isFinite(body.positionSec) &&
          (trackChanged || body.trackId !== undefined)
        ) {
          pos = Math.max(0, body.positionSec);
        } else if (trackChanged) {
          pos = 0;
        } else {
          pos = computeCurrentPlaybackPosition(room.playback, now, targetTrack?.duration);
        }

        if (targetTrack?.duration && pos >= targetTrack.duration - 0.5) {
          pos = 0;
        }

        room.playback.currentTrackId = targetTrackId;
        room.playback.isPlaying = true;
        room.playback.anchorPositionSec = pos;
        room.playback.anchorServerTimeMs = now + PLAY_LEAD_MS;
        room.playback.lastAction = trackChanged ? 'track_change' : 'play';
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'pause': {
        const currentTrack = getCurrentTrack();
        // Always compute authoritative pause position on the server so no drifted client pulls everyone off
        const pos = computeCurrentPlaybackPosition(room.playback, now, currentTrack?.duration);

        room.playback.isPlaying = false;
        room.playback.anchorPositionSec = currentTrack?.duration
          ? Math.min(pos, currentTrack.duration)
          : pos;
        room.playback.anchorServerTimeMs = now;
        room.playback.lastAction = 'pause';
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'seek': {
        if (typeof body.positionSec !== 'number' || !Number.isFinite(body.positionSec)) {
          return NextResponse.json({ error: 'INVALID_POSITION' }, { status: 400 });
        }
        const currentTrack = getCurrentTrack();
        let pos = Math.max(0, body.positionSec);
        if (currentTrack?.duration && currentTrack.duration > 0) {
          pos = Math.min(pos, currentTrack.duration);
        }
        room.playback.anchorPositionSec = pos;
        // Schedule slightly in the future when playing so all clients seek + buffer + resume together
        room.playback.anchorServerTimeMs = room.playback.isPlaying ? now + SEEK_LEAD_MS : now;
        room.playback.lastAction = 'seek';
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'next': {
        const nextId = pickNextTrackId(room, 'next', false);
        room.playback.currentTrackId = nextId;
        room.playback.isPlaying = Boolean(nextId);
        room.playback.anchorPositionSec = 0;
        room.playback.anchorServerTimeMs = nextId ? now + PLAY_LEAD_MS : now;
        room.playback.lastAction = 'track_change';
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'prev': {
        const currentTrack = getCurrentTrack();
        const pos = computeCurrentPlaybackPosition(room.playback, now, currentTrack?.duration);
        if (pos > 4) {
          room.playback.anchorPositionSec = 0;
          room.playback.anchorServerTimeMs = room.playback.isPlaying ? now + SEEK_LEAD_MS : now;
          room.playback.lastAction = 'seek';
        } else {
          const prevId = pickNextTrackId(room, 'prev', false);
          room.playback.currentTrackId = prevId;
          room.playback.isPlaying = Boolean(prevId);
          room.playback.anchorPositionSec = 0;
          room.playback.anchorServerTimeMs = prevId ? now + PLAY_LEAD_MS : now;
          room.playback.lastAction = 'track_change';
        }
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'track_ended': {
        if (
          body.trackId !== room.playback.currentTrackId ||
          (typeof body.version === 'number' && body.version !== room.playback.version) ||
          !room.playback.isPlaying
        ) {
          return NextResponse.json({
            ok: true,
            ignored: true,
            playback: { ...room.playback },
            currentTrack: getCurrentTrack(),
            serverTime: now,
          });
        }
        const nextId = pickNextTrackId(room, 'next', true);
        if (nextId) {
          room.playback.currentTrackId = nextId;
          room.playback.isPlaying = true;
          room.playback.anchorPositionSec = 0;
          room.playback.anchorServerTimeMs = now + PLAY_LEAD_MS;
          room.playback.lastAction = 'track_change';
        } else {
          const currentTrack = getCurrentTrack();
          room.playback.isPlaying = false;
          room.playback.anchorPositionSec = currentTrack?.duration ?? 0;
          room.playback.anchorServerTimeMs = now;
          room.playback.lastAction = 'pause';
        }
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'set_repeat': {
        const mode = body.repeatMode;
        if (mode !== 'off' && mode !== 'all' && mode !== 'one') {
          return NextResponse.json({ error: 'INVALID_REPEAT_MODE' }, { status: 400 });
        }
        room.playback.repeatMode = mode;
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'toggle_shuffle': {
        room.playback.shuffle = !room.playback.shuffle;
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'set_rate': {
        const rate = Number(body.playbackRate);
        if (!Number.isFinite(rate) || rate < 0.5 || rate > 2.0) {
          return NextResponse.json({ error: 'INVALID_RATE' }, { status: 400 });
        }
        const currentTrack = getCurrentTrack();
        const pos = computeCurrentPlaybackPosition(room.playback, now, currentTrack?.duration);
        room.playback.anchorPositionSec = pos;
        room.playback.anchorServerTimeMs = now;
        room.playback.playbackRate = Math.round(rate * 100) / 100;
        room.playback.lastAction = 'rate';
        room.playback.version += 1;
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(false, true);
        break;
      }

      case 'queue_add': {
        const trackId = (body.trackId ?? '').trim();
        const track = db.getTrack(trackId);
        if (!track) {
          return NextResponse.json({ error: 'TRACK_NOT_FOUND' }, { status: 404 });
        }
        room.queue.push(trackId);
        let playbackChanged = false;
        const wasEmpty = !room.playback.currentTrackId;
        if (body.playNow || wasEmpty) {
          room.playback.currentTrackId = trackId;
          room.playback.isPlaying = Boolean(body.playNow || wasEmpty);
          room.playback.anchorPositionSec = 0;
          room.playback.anchorServerTimeMs = room.playback.isPlaying ? now + PLAY_LEAD_MS : now;
          room.playback.lastAction = 'track_change';
          room.playback.version += 1;
          playbackChanged = true;
        }
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(true, playbackChanged);

        const sysMsg = db.appendRoomMessage(room, {
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarColor: user.avatarColor,
          text: `added "${track.title}"`,
          type: 'system',
        });
        hub.broadcast(room.code, 'chat', { message: sysMsg });
        break;
      }

      case 'queue_remove': {
        let removedId: string | null = null;
        let removedIdx = -1;
        if (typeof body.index === 'number' && body.index >= 0 && body.index < room.queue.length) {
          removedIdx = body.index;
          removedId = room.queue.splice(body.index, 1)[0] ?? null;
        } else if (body.trackId) {
          const idx = room.queue.indexOf(body.trackId);
          if (idx !== -1) {
            removedIdx = idx;
            removedId = room.queue.splice(idx, 1)[0] ?? null;
          }
        }
        if (!removedId) {
          return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
        }
        let playbackChanged = false;
        if (room.playback.currentTrackId === removedId && !room.queue.includes(removedId)) {
          const nextIdx =
            room.queue.length > 0 ? Math.min(Math.max(0, removedIdx), room.queue.length - 1) : -1;
          room.playback.currentTrackId = nextIdx >= 0 ? room.queue[nextIdx] : null;
          room.playback.isPlaying = Boolean(room.playback.currentTrackId && room.playback.isPlaying);
          room.playback.anchorPositionSec = 0;
          room.playback.anchorServerTimeMs = room.playback.isPlaying ? now + PLAY_LEAD_MS : now;
          room.playback.lastAction = 'track_change';
          room.playback.version += 1;
          playbackChanged = true;
        }
        room.updatedAt = now;
        db.scheduleSave();
        broadcastQueueAndPlayback(true, playbackChanged);
        break;
      }

      case 'queue_reorder': {
        const fromIdx = Number(body.fromIndex);
        const toIdx = Number(body.toIndex);
        if (
          !Number.isInteger(fromIdx) ||
          !Number.isInteger(toIdx) ||
          fromIdx < 0 ||
          toIdx < 0 ||
          fromIdx >= room.queue.length ||
          toIdx >= room.queue.length
        ) {
          return NextResponse.json({ error: 'INVALID_INDEX' }, { status: 400 });
        }
        const [moved] = room.queue.splice(fromIdx, 1);
        room.queue.splice(toIdx, 0, moved);
        room.updatedAt = now;
        db.saveImmediate();
        broadcastQueueAndPlayback(true, false);
        break;
      }

      case 'queue_clear': {
        room.queue = [];
        room.playback.currentTrackId = null;
        room.playback.isPlaying = false;
        room.playback.anchorPositionSec = 0;
        room.playback.anchorServerTimeMs = now;
        room.playback.lastAction = 'pause';
        room.playback.version += 1;
        room.updatedAt = now;
        db.saveImmediate();
        broadcastQueueAndPlayback(true, true);
        break;
      }

      default:
        return NextResponse.json({ error: 'UNKNOWN_ACTION' }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      playback: { ...room.playback },
      currentTrack: getCurrentTrack(),
      serverTime: now,
    });
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}
