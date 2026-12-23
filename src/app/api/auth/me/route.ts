import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { AVATAR_COLORS, getDb } from '@/lib/db';
import { toPublicUser, type AppLang } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  return NextResponse.json(
    { user: user ? toPublicUser(user) : null },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      displayName?: string;
      avatarColor?: string;
      lang?: AppLang;
      favoriteTrackId?: string;
    };

    const patch: Parameters<ReturnType<typeof getDb>['updateUser']>[1] = {};

    if (typeof body.displayName === 'string') {
      const trimmed = body.displayName.trim();
      if (trimmed.length >= 1 && trimmed.length <= 40) {
        patch.displayName = trimmed;
      }
    }
    if (typeof body.avatarColor === 'string' && AVATAR_COLORS.includes(body.avatarColor)) {
      patch.avatarColor = body.avatarColor;
    }
    if (body.lang === 'fa' || body.lang === 'en') {
      patch.lang = body.lang;
    }
    if (typeof body.favoriteTrackId === 'string' && body.favoriteTrackId.trim()) {
      const tid = body.favoriteTrackId.trim();
      const currentFavs = user.favoriteTrackIds ?? [];
      if (currentFavs.includes(tid)) {
        patch.favoriteTrackIds = currentFavs.filter((id) => id !== tid);
      } else {
        patch.favoriteTrackIds = [tid, ...currentFavs];
      }
    }

    const updated = getDb().updateUser(user.id, patch);
    if (!updated) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    return NextResponse.json({ user: toPublicUser(updated) });
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}
