import crypto from 'crypto';
import type { NextResponse } from 'next/server';
import { isHttpsRequest, verifyPasscode } from './auth';
import type { Room, User } from './types';

function roomCookieName(code: string): string {
  return `livemusic_room_${code.trim().toUpperCase()}`;
}

function parseCookieValue(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function expectedRoomToken(room: Room): string {
  const material = `${room.id}:${room.passcodeHash ?? 'open'}`;
  return crypto.createHash('sha256').update(material).digest('base64url').slice(0, 32);
}

export function attachRoomAccessCookie(res: NextResponse, room: Room, req: Request): void {
  res.cookies.set(roomCookieName(room.code), expectedRoomToken(room), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
    secure: isHttpsRequest(req),
  });
}

export function checkRoomAccess(
  room: Room,
  user: User | null,
  req: Request
): { allowed: boolean; viaPasscode: boolean } {
  if (!room.passcodeHash) {
    return { allowed: true, viaPasscode: false };
  }
  if (user && user.id === room.hostId) {
    return { allowed: true, viaPasscode: false };
  }
  // Check verified room cookie first
  const cookieToken = parseCookieValue(req.headers.get('cookie'), roomCookieName(room.code));
  if (cookieToken && cookieToken === expectedRoomToken(room)) {
    return { allowed: true, viaPasscode: false };
  }
  // Check query param or header
  const { searchParams } = new URL(req.url);
  const supplied =
    req.headers.get('x-room-passcode') ?? searchParams.get('passcode') ?? '';
  if (supplied && verifyPasscode(supplied, room.passcodeHash)) {
    return { allowed: true, viaPasscode: true };
  }
  return { allowed: false, viaPasscode: false };
}
