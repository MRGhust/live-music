import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { advanceTrackIfEnded, getDb } from '@/lib/db';
import { getRealtimeHub } from '@/lib/realtime';
import { checkRoomAccess } from '@/lib/roomAuth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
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

  const hub = getRealtimeHub();
  const clientId = crypto.randomUUID();
  let cleanup: (() => void) | null = null;
  let pingTimer: NodeJS.Timeout | null = null;
  let beaconTimer: NodeJS.Timeout | null = null;

  const stopTimers = () => {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (beaconTimer) {
      clearInterval(beaconTimer);
      beaconTimer = null;
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      cleanup = hub.subscribe(
        room.code,
        clientId,
        {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarColor: user.avatarColor,
        },
        controller
      );

      const snapshot = hub.buildRoomSnapshot(room.code);
      if (snapshot) {
        hub.sendToClient(controller, 'snapshot', snapshot);
      }

      pingTimer = setInterval(() => {
        try {
          controller.enqueue(new TextEncoder().encode(`: ping ${Date.now()}\n\n`));
        } catch {
          stopTimers();
          if (cleanup) {
            cleanup();
            cleanup = null;
          }
        }
      }, 15000);

      beaconTimer = setInterval(() => {
        const latestRoom = db.getRoomByCode(room.code);
        if (!latestRoom) {
          stopTimers();
          if (cleanup) {
            cleanup();
            cleanup = null;
          }
          try {
            controller.close();
          } catch {
            // already closed
          }
          return;
        }
        const now = Date.now();
        const advanced = advanceTrackIfEnded(latestRoom, now);
        if (advanced) {
          const nextTrack = latestRoom.playback.currentTrackId
            ? db.getTrack(latestRoom.playback.currentTrackId)
            : null;
          hub.broadcast(room.code, 'playback', {
            playback: { ...latestRoom.playback },
            currentTrack: nextTrack,
            serverTime: now,
          });
        } else if (latestRoom.playback.isPlaying) {
          const ok = hub.sendToClient(controller, 'sync_beacon', {
            playback: { ...latestRoom.playback },
            currentTrack: latestRoom.playback.currentTrackId
              ? db.getTrack(latestRoom.playback.currentTrackId)
              : null,
            serverTime: now,
          });
          if (!ok) {
            stopTimers();
            if (cleanup) {
              cleanup();
              cleanup = null;
            }
          }
        }
      }, 10000);

      const onAbort = () => {
        stopTimers();
        if (cleanup) {
          cleanup();
          cleanup = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener('abort', onAbort, { once: true });
    },
    cancel() {
      stopTimers();
      if (cleanup) {
        cleanup();
        cleanup = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
