import { NextResponse } from 'next/server';
import { clearSessionCookie, getSessionToken } from '@/lib/auth';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const token = await getSessionToken(req);
  if (token) {
    getDb().deleteSession(token);
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
