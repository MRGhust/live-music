import { NextResponse } from 'next/server';
import { getCurrentUser, hashPasscode } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getRealtimeHub } from '@/lib/realtime';
import { attachRoomAccessCookie, checkRoomAccess } from '@/lib/roomAuth';
import type { RoomControlMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = getDb();
  const room = db.getRoomByCode(code);
  if (!room) {
    return NextResponse.json({ error: 'ROOM_NOT_FOUND' }, { status: 404 });
  }

  const user = await getCurrentUser(req);
  const access = checkRoomAccess(room, user, req);
  if (!access.allowed) {
    return NextResponse.json(
      {
        error: 'PASSCODE_REQUIRED',
        roomMeta: {
          code: room.code,
          name: room.name,
          hasPasscode: true,
        },
      },
      { status: 403 }
    );
  }

  const snapshot = getRealtimeHub().buildRoomSnapshot(room.code);
  const res = NextResponse.json(snapshot, {
    headers: { 'Cache-Control': 'no-store' },
  });
  if (access.viaPasscode) {
    attachRoomAccessCookie(res, room, req);
  }
  return res;
}

export async function PATCH(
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
  if (room.hostId !== user.id) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      name?: string;
      description?: string;
      isPublic?: boolean;
      controlMode?: RoomControlMode;
      passcode?: string | null;
    };

    const changes: string[] = [];

    if (typeof body.name === 'string') {
      const trimmed = body.name.trim();
      if (trimmed.length >= 1 && trimmed.length <= 60) {
        room.name = trimmed;
      }
    }
    if (typeof body.description === 'string') {
      room.description = body.description.trim().slice(0, 200);
    }
    if (typeof body.isPublic === 'boolean') {
      room.isPublic = body.isPublic;
    }
    if (
      (body.controlMode === 'host_only' || body.controlMode === 'collaborative') &&
      body.controlMode !== room.controlMode
    ) {
      room.controlMode = body.controlMode;
      changes.push(
        body.controlMode === 'collaborative'
          ? 'MODE_COLLABORATIVE'
          : 'MODE_HOST_ONLY'
      );
    }
    if (body.passcode !== undefined) {
      if (body.passcode === null || body.passcode.trim() === '') {
        room.passcodeHash = null;
        room.hasPasscode = false;
      } else {
        room.passcodeHash = hashPasscode(body.passcode.trim());
        room.hasPasscode = true;
      }
    }

    room.updatedAt = Date.now();
    db.saveImmediate();

    const hub = getRealtimeHub();
    const host = db.getUserById(room.hostId);
    const roomPayload = {
      id: room.id,
      code: room.code,
      name: room.name,
      description: room.description,
      hostId: room.hostId,
      hostName: host?.displayName ?? 'Host',
      isPublic: room.isPublic,
      hasPasscode: Boolean(room.passcodeHash),
      controlMode: room.controlMode,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };

    hub.broadcast(room.code, 'room_settings', {
      room: roomPayload,
      serverTime: Date.now(),
    });

    if (changes.length > 0) {
      const sysMsg = db.appendRoomMessage(room, {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
        text: changes.join(', '),
        type: 'system',
      });
      hub.broadcast(room.code, 'chat', { message: sysMsg });
    }

    return NextResponse.json({ room: roomPayload });
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}

export async function DELETE(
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
  if (room.hostId !== user.id) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const hub = getRealtimeHub();
  hub.broadcast(room.code, 'room_closed', { code: room.code });
  db.deleteRoomByCode(room.code);

  return NextResponse.json({ ok: true });
}
