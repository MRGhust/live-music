import { NextResponse } from 'next/server';
import { attachSessionCookie, hashPassword } from '@/lib/auth';
import { AVATAR_COLORS, getDb } from '@/lib/db';
import { toPublicUser, type AppLang } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,24}$/;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      username?: string;
      displayName?: string;
      password?: string;
      avatarColor?: string;
      lang?: AppLang;
    };

    const username = (body.username ?? '').trim();
    const displayName = (body.displayName ?? username).trim();
    const password = body.password ?? '';
    const lang: AppLang = body.lang === 'en' ? 'en' : 'fa';
    const avatarColor =
      body.avatarColor && AVATAR_COLORS.includes(body.avatarColor)
        ? body.avatarColor
        : AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    if (!USERNAME_REGEX.test(username)) {
      return NextResponse.json(
        { error: 'INVALID_USERNAME' },
        { status: 400 }
      );
    }
    if (displayName.length < 1 || displayName.length > 40) {
      return NextResponse.json(
        { error: 'INVALID_DISPLAY_NAME' },
        { status: 400 }
      );
    }
    if (password.length < 4 || password.length > 128) {
      return NextResponse.json(
        { error: 'INVALID_PASSWORD' },
        { status: 400 }
      );
    }

    const db = getDb();
    if (db.getUserByUsername(username)) {
      return NextResponse.json(
        { error: 'USERNAME_TAKEN' },
        { status: 409 }
      );
    }

    const user = db.createUser({
      username,
      displayName,
      passwordHash: hashPassword(password),
      avatarColor,
      lang,
    });

    const session = db.createSession(user.id);
    const res = NextResponse.json({ user: toPublicUser(user) }, { status: 201 });
    attachSessionCookie(res, session.token, req);
    return res;
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}
