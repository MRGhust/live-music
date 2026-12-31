import { NextResponse } from 'next/server';
import { getCurrentUser, hashPasscode } from '@/lib/auth';
import { advanceTrackIfEnded, getDb } from '@/lib/db';
import { getRealtimeHub } from '@/lib/realtime';
import type { RoomControlMode, RoomSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  const db = getDb();
  const hub = getRealtimeHub();

  const summaries: RoomSummary[] = [];
  for (const room of db.listRooms()) {
    if (!room.isPublic && (!user || room.hostId !== user.id)) {
      continue;
    }
    const now = Date.now();
    const advanced = advanceTrackIfEnded(room, now);
    const host = db.getUserById(room.hostId);
    const currentTrack = room.playback.currentTrackId
      ? db.getTrack(room.playback.currentTrackId)
      : null;
    if (advanced) {
      hub.broadcast(room.code, 'playback', {
        playback: { ...room.playback },
        currentTrack,
        serverTime: now,
      });
    }

    summaries.push({
      id: room.id,
      code: room.code,
      name: room.name,
      description: room.description,
      hostId: room.hostId,
      hostName: host?.displayName ?? 'Host',
      hostAvatarColor: host?.avatarColor ?? '#FA586A',
      isPublic: room.isPublic,
      hasPasscode: Boolean(room.passcodeHash),
      controlMode: room.controlMode,
      listenerCount: hub.getListenerCount(room.code),
      queueCount: room.queue.length,
      currentTrack,
      isPlaying: room.playback.isPlaying,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
  }

  // Sort active rooms with listeners first, then recently updated
  summaries.sort((a, b) => {
    if (b.listenerCount !== a.listenerCount) {
      return b.listenerCount - a.listenerCount;
    }
    return b.updatedAt - a.updatedAt;
  });

  return NextResponse.json(
    { rooms: summaries },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      name?: string;
      description?: string;
      isPublic?: boolean;
      controlMode?: RoomControlMode;
      passcode?: string;
    };

    const name = (body.name ?? '').trim();
    const description = (body.description ?? '').trim().slice(0, 200);
    if (name.length < 1 || name.length > 60) {
      return NextResponse.json({ error: 'INVALID_ROOM_NAME' }, { status: 400 });
    }

    const isPublic = body.isPublic !== false;
    const controlMode: RoomControlMode =
      body.controlMode === 'collaborative' ? 'collaborative' : 'host_only';
    const rawPasscode = (body.passcode ?? '').trim();
    const passcodeHash = rawPasscode ? hashPasscode(rawPasscode) : null;

    const db = getDb();
    const room = db.createRoom({
      name,
      description,
      hostId: user.id,
      isPublic,
      passcodeHash,
      controlMode,
    });

    const snapshot = getRealtimeHub().buildRoomSnapshot(room.code);
    return NextResponse.json({ room: snapshot?.room, snapshot }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}
