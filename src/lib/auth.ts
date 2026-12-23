import crypto from 'crypto';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { getDb } from './db';
import type { User } from './types';

export const SESSION_COOKIE_NAME = 'livemusic_session';
export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getCurrentUser(req?: Request): Promise<User | null> {
  let token: string | undefined | null = null;
  if (req) {
    token = parseCookieHeader(req.headers.get('cookie'), SESSION_COOKIE_NAME);
  }
  if (!token) {
    try {
      const store = await cookies();
      token = store.get(SESSION_COOKIE_NAME)?.value ?? null;
    } catch {
      token = null;
    }
  }
  if (!token) return null;
  const db = getDb();
  const session = db.getSession(token);
  if (!session) return null;
  return db.getUserById(session.userId);
}

export async function getSessionToken(req?: Request): Promise<string | null> {
  if (req) {
    const fromHeader = parseCookieHeader(req.headers.get('cookie'), SESSION_COOKIE_NAME);
    if (fromHeader) return fromHeader;
  }
  try {
    const store = await cookies();
    return store.get(SESSION_COOKIE_NAME)?.value ?? null;
  } catch {
    return null;
  }
}

export function isHttpsRequest(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return req.url.startsWith('https://');
}

export function attachSessionCookie(res: NextResponse, token: string, req: Request): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SEC,
    secure: isHttpsRequest(req),
  });
}

export function clearSessionCookie(res: NextResponse, req: Request): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    secure: isHttpsRequest(req),
  });
}

export function hashPasscode(passcode: string): string {
  return hashPassword(passcode.trim());
}

export function verifyPasscode(passcode: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return true;
  return verifyPassword(passcode.trim(), storedHash);
}
