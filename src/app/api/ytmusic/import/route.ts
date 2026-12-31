import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { ingestAudioBuffer } from '@/lib/audioIngest';
import { isTrustedCoverUrl } from '@/lib/trackIdentify';
import { downloadYouTubeMusicAudio } from '@/lib/ytmusic';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function fetchCoverBuffer(
  url: string | null | undefined
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!url || !isTrustedCoverUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'LiveMusic/2.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const ab = await res.arrayBuffer();
    if (ab.byteLength <= 0 || ab.byteLength > 5 * 1024 * 1024) return null;
    return { buffer: Buffer.from(ab), mimeType: ct.split(';')[0].trim() };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      videoId?: string;
      title?: string;
      artist?: string;
      album?: string;
      thumbnailUrl?: string | null;
      roomCode?: string;
      playNow?: boolean;
    };

    const videoId = (body.videoId ?? '').trim();
    if (!videoId) {
      return NextResponse.json({ error: 'INVALID_VIDEO_ID' }, { status: 400 });
    }

    const downloaded = await downloadYouTubeMusicAudio(videoId);
    const overrideCover = await fetchCoverBuffer(
      body.thumbnailUrl || downloaded.thumbnailUrl
    );

    const track = await ingestAudioBuffer({
      buffer: downloaded.buffer,
      originalFileName: downloaded.fileName,
      mimeType: downloaded.mimeType,
      user,
      overrideTitle: body.title?.trim() || downloaded.title,
      overrideArtist: body.artist?.trim() || downloaded.artist,
      overrideAlbum: body.album?.trim() || downloaded.album || undefined,
      overrideCover,
      sourceUrl: `https://music.youtube.com/watch?v=${videoId}`,
      roomCode: body.roomCode,
      playNow: body.playNow,
      req,
    });

    return NextResponse.json({ track }, { status: 201 });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'YTM_DOWNLOAD_FAILED';
    if (code === 'INVALID_VIDEO_ID') {
      return NextResponse.json({ error: code }, { status: 400 });
    }
    if (code === 'FILE_TOO_LARGE') {
      return NextResponse.json({ error: code }, { status: 413 });
    }
    if (code === 'YTM_BOT_CHECK') {
      return NextResponse.json({ error: 'YTM_BOT_CHECK' }, { status: 503 });
    }
    if (code === 'YTM_TIMEOUT') {
      return NextResponse.json({ error: 'YTM_TIMEOUT' }, { status: 504 });
    }
    console.error('[LiveMusic YTMusic Import] Error:', err);
    return NextResponse.json({ error: 'YTM_DOWNLOAD_FAILED' }, { status: 502 });
  }
}
