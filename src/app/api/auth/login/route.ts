import { NextResponse } from 'next/server';
import { attachSessionCookie, verifyPassword } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { toPublicUser } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
    };

    const username = (body.username ?? '').trim();
    const password = body.password ?? '';

    if (!username || !password) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 400 });
    }

    const db = getDb();
    const user = db.getUserByUsername(username);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
    }

    const session = db.createSession(user.id);
    const res = NextResponse.json({ user: toPublicUser(user) });
    attachSessionCookie(res, session.token, req);
    return res;
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}
