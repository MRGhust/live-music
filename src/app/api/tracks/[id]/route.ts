import fs from 'fs';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { fetchBestLyrics } from '@/lib/lyricsEngine';
import { getRealtimeHub } from '@/lib/realtime';
import { getDataPaths, safeJoinWithin } from '@/lib/storage';
import { downloadCoverArt } from '@/lib/trackIdentify';
import type { Track } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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
      title?: string;
      artist?: string;
      album?: string;
      coverUrl?: string | null;
      identifiedSource?: string | null;
      identifiedConfidence?: number | null;
      refetchLyrics?: boolean;
    };

    const patch: Parameters<typeof db.updateTrack>[1] = {};
    if (typeof body.title === 'string' && body.title.trim()) {
      patch.title = body.title.trim().slice(0, 160);
    }
    if (typeof body.artist === 'string' && body.artist.trim()) {
      patch.artist = body.artist.trim().slice(0, 160);
    }
    if (typeof body.album === 'string') {
      patch.album = body.album.trim().slice(0, 160);
    }
    if (body.identifiedSource !== undefined) {
      patch.identifiedSource = body.identifiedSource;
    }
    if (
      body.identifiedConfidence === null ||
      (typeof body.identifiedConfidence === 'number' && Number.isFinite(body.identifiedConfidence))
    ) {
      patch.identifiedConfidence = body.identifiedConfidence;
    }

    if (body.coverUrl && typeof body.coverUrl === 'string') {
      const coversDir = getDataPaths().coversDir;
      const previousCover = track.coverFile;
      const downloaded = await downloadCoverArt(
        body.coverUrl,
        coversDir,
        `${track.id}-${Date.now()}`
      );
      if (downloaded) {
        patch.coverFile = downloaded;
        if (previousCover && previousCover !== downloaded) {
          const oldCoverPath = safeJoinWithin(coversDir, previousCover);
          if (oldCoverPath && fs.existsSync(oldCoverPath)) {
            try {
              fs.unlinkSync(oldCoverPath);
            } catch {
              // ignore cleanup failure
            }
          }
        }
      }
    }

    const nextTitle = patch.title ?? track.title;
    const nextArtist = patch.artist ?? track.artist;
    const nextAlbum = patch.album ?? track.album;

    if (body.refetchLyrics) {
      const found = await fetchBestLyrics({
        title: nextTitle,
        artist: nextArtist,
        album: nextAlbum || undefined,
        duration: track.duration || undefined,
      });
      if (found) {
        patch.lrcLyrics = found.lrcLyrics;
        patch.lyricsSource = found.source;
        patch.lyricsOffsetSec = 0;
      }
    }

    const updated = db.updateTrack(id, patch);
    if (!updated) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const hub = getRealtimeHub();
    for (const room of db.getRoomsContainingTrack(id)) {
      hub.broadcast(room.code, 'track_updated', { track: updated });
    }

    return NextResponse.json({ track: updated });
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
}

export async function DELETE(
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

  const affectedRooms = db.getRoomsContainingTrack(id);
  if (track.uploadedBy !== user.id && affectedRooms.length > 0) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const removed = db.deleteTrack(id);
  if (!removed) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }

  const { audioDir, coversDir } = getDataPaths();
  const audioPath = safeJoinWithin(audioDir, removed.fileName);
  if (audioPath && fs.existsSync(audioPath)) {
    try {
      fs.unlinkSync(audioPath);
    } catch {
      // ignore
    }
  }
  if (removed.coverFile) {
    const coverPath = safeJoinWithin(coversDir, removed.coverFile);
    if (coverPath && fs.existsSync(coverPath)) {
      try {
        fs.unlinkSync(coverPath);
      } catch {
        // ignore
      }
    }
  }

  const hub = getRealtimeHub();
  const now = Date.now();
  for (const room of affectedRooms) {
    const hydratedQueue = room.queue
      .map((tid) => db.getTrack(tid))
      .filter((t): t is Track => Boolean(t));
    hub.broadcast(room.code, 'queue', {
      queue: hydratedQueue,
      currentTrack: room.playback.currentTrackId ? db.getTrack(room.playback.currentTrackId) : null,
      serverTime: now,
    });
    hub.broadcast(room.code, 'playback', {
      playback: { ...room.playback },
      currentTrack: room.playback.currentTrackId ? db.getTrack(room.playback.currentTrackId) : null,
      serverTime: now,
    });
  }

  return NextResponse.json({ ok: true });
}
