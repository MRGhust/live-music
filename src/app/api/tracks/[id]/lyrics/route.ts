import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { fetchBestLyrics, searchLyricsCandidates } from '@/lib/lyricsEngine';
import { getRealtimeHub } from '@/lib/realtime';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function broadcastTrackUpdate(trackId: string, updated: NonNullable<ReturnType<ReturnType<typeof getDb>['updateTrack']>>) {
  const db = getDb();
  const hub = getRealtimeHub();
  const affectedRooms = db.getRoomsContainingTrack(trackId);
  for (const room of affectedRooms) {
    hub.broadcast(room.code, 'track_updated', { track: updated });
  }
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const track = getDb().getTrack(id);
  if (!track) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const customQuery = searchParams.get('q')?.trim() || undefined;
  const title = searchParams.get('title')?.trim() || track.title;
  const artist = searchParams.get('artist')?.trim() || track.artist;

  const candidates = await searchLyricsCandidates({
    title,
    artist,
    album: track.album || undefined,
    duration: track.duration || undefined,
    customQuery,
  });

  return NextResponse.json(
    { candidates },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const track = db.getTrack(id);
  if (!track) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }

  try {
    const body = (await req.json()) as {
      action?: 'fetch' | 'save' | 'offset';
      lrcLyrics?: string | null;
      lyricsSource?: string | null;
      lyricsOffsetSec?: number;
      title?: string;
      artist?: string;
      query?: string;
    };

    if (body.action === 'offset') {
      const rawOffset = Number(body.lyricsOffsetSec);
      if (!Number.isFinite(rawOffset)) {
        return NextResponse.json({ error: 'INVALID_OFFSET' }, { status: 400 });
      }
      const clamped = Math.max(-15, Math.min(15, Math.round(rawOffset * 100) / 100));
      const updated = db.updateTrack(id, { lyricsOffsetSec: clamped });
      if (!updated) {
        return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      }
      broadcastTrackUpdate(id, updated);
      return NextResponse.json({ track: updated });
    }

    if (body.action === 'fetch') {
      const searchTitle = body.title?.trim() || track.title;
      const searchArtist = body.artist?.trim() || track.artist;
      const found = await fetchBestLyrics({
        title: searchTitle,
        artist: searchArtist,
        album: track.album || undefined,
        duration: track.duration || undefined,
        customQuery: body.query?.trim() || undefined,
      });
      if (!found) {
        return NextResponse.json(
          { error: 'LYRICS_NOT_FOUND', track, candidates: [] },
          { status: 404 }
        );
      }
      const updated = db.updateTrack(id, {
        lrcLyrics: found.lrcLyrics,
        lyricsSource: found.source,
        lyricsOffsetSec: 0,
      });
      if (!updated) {
        return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      }
      broadcastTrackUpdate(id, updated);
      return NextResponse.json({ track: updated, candidates: found.candidates });
    }

    const patch: Parameters<typeof db.updateTrack>[1] = {};
    if (body.lrcLyrics !== undefined) {
      patch.lrcLyrics = body.lrcLyrics && body.lrcLyrics.trim() ? body.lrcLyrics.trim() : null;
      patch.lyricsSource = body.lyricsSource ?? (patch.lrcLyrics ? 'manual' : null);
    }
    if (typeof body.lyricsOffsetSec === 'number' && Number.isFinite(body.lyricsOffsetSec)) {
      patch.lyricsOffsetSec = Math.max(-15, Math.min(15, Math.round(body.lyricsOffsetSec * 100) / 100));
    }

    const updated = db.updateTrack(id, patch);
    if (!updated) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    broadcastTrackUpdate(id, updated);
    return NextResponse.json({ track: updated });
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}
