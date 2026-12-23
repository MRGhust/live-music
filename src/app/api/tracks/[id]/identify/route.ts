import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { fetchBestLyrics } from '@/lib/lyricsEngine';
import { getRealtimeHub } from '@/lib/realtime';
import { getDataPaths } from '@/lib/storage';
import { downloadCoverArt, identifyTrackCandidates } from '@/lib/trackIdentify';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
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
    const body = (await req.json().catch(() => ({}))) as {
      query?: string;
      title?: string;
      artist?: string;
      applyBest?: boolean;
      refetchLyrics?: boolean;
    };

    const candidates = await identifyTrackCandidates({
      title: body.title?.trim() || track.title,
      artist: body.artist?.trim() || track.artist,
      album: track.album || undefined,
      fileName: track.fileName,
      duration: track.duration || undefined,
      customQuery: body.query?.trim() || undefined,
    });

    let updatedTrack = track;

    if (body.applyBest && candidates.length > 0 && candidates[0].confidence >= 52) {
      const best = candidates[0];
      const patch: Parameters<typeof db.updateTrack>[1] = {
        title: best.title,
        artist: best.artist,
        album: best.album || track.album,
        identifiedSource: best.source,
        identifiedConfidence: best.confidence,
      };
      if (best.coverUrl) {
        const downloaded = await downloadCoverArt(best.coverUrl, getDataPaths().coversDir, track.id);
        if (downloaded) {
          patch.coverFile = downloaded;
        }
      }
      if (body.refetchLyrics) {
        const found = await fetchBestLyrics({
          title: best.title,
          artist: best.artist,
          album: best.album || undefined,
          duration: track.duration || undefined,
        });
        if (found) {
          patch.lrcLyrics = found.lrcLyrics;
          patch.lyricsSource = found.source;
          patch.lyricsOffsetSec = 0;
        }
      }
      const saved = db.updateTrack(id, patch);
      if (saved) {
        updatedTrack = saved;
        const hub = getRealtimeHub();
        for (const room of db.getRoomsContainingTrack(id)) {
          hub.broadcast(room.code, 'track_updated', { track: saved });
        }
      }
    }

    return NextResponse.json({ candidates, track: updatedTrack });
  } catch {
    return NextResponse.json({ error: 'IDENTIFY_FAILED' }, { status: 500 });
  }
}
