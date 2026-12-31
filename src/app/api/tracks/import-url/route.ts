import path from 'path';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  ingestAudioBuffer,
  isValidAudioCandidate,
  MAX_AUDIO_BYTES,
  validateSafeExternalUrl,
} from '@/lib/audioIngest';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function fetchWithSafeRedirects(
  initialUrl: string,
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: URL; clearTimer: () => void }> {
  let currentUrl = await validateSafeExternalUrl(initialUrl);

  for (let i = 0; i <= maxRedirects; i += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let res: Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'LiveMusic/2.0',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }

    if (res.status >= 300 && res.status < 400) {
      clearTimeout(timer);
      const location = res.headers.get('location');
      if (!location || i === maxRedirects) {
        throw new Error('TOO_MANY_REDIRECTS');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await validateSafeExternalUrl(nextUrl);
      continue;
    }

    return {
      response: res,
      finalUrl: currentUrl,
      clearTimer: () => clearTimeout(timer),
    };
  }

  throw new Error('TOO_MANY_REDIRECTS');
}

export async function POST(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      url?: string;
      title?: string;
      artist?: string;
      album?: string;
      roomCode?: string;
      playNow?: boolean;
    };

    const rawUrl = (body.url ?? '').trim();
    if (!rawUrl) {
      return NextResponse.json({ error: 'INVALID_URL' }, { status: 400 });
    }

    const { response, finalUrl, clearTimer } = await fetchWithSafeRedirects(rawUrl);
    let buffer: Buffer;
    let contentType = '';
    let guessedName = 'track.mp3';

    try {
      if (!response.ok || !response.body) {
        return NextResponse.json({ error: 'DOWNLOAD_FAILED' }, { status: 400 });
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader) {
        const declared = Number(contentLengthHeader);
        if (Number.isFinite(declared) && declared > MAX_AUDIO_BYTES) {
          return NextResponse.json({ error: 'FILE_TOO_LARGE' }, { status: 413 });
        }
      }

      contentType = response.headers.get('content-type') ?? '';
      guessedName = decodeURIComponent(path.basename(finalUrl.pathname) || 'track.mp3');

      if (!isValidAudioCandidate(guessedName, contentType)) {
        return NextResponse.json({ error: 'UNSUPPORTED_FORMAT' }, { status: 400 });
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalBytes += value.byteLength;
            if (totalBytes > MAX_AUDIO_BYTES) {
              await reader.cancel();
              return NextResponse.json({ error: 'FILE_TOO_LARGE' }, { status: 413 });
            }
            chunks.push(value);
          }
        }
      } finally {
        reader.releaseLock();
      }

      if (totalBytes === 0) {
        return NextResponse.json({ error: 'EMPTY_FILE' }, { status: 400 });
      }

      buffer = Buffer.concat(chunks);
    } finally {
      clearTimer();
    }

    const track = await ingestAudioBuffer({
      buffer,
      originalFileName: guessedName,
      mimeType: contentType || 'audio/mpeg',
      user,
      overrideTitle: body.title,
      overrideArtist: body.artist,
      overrideAlbum: body.album,
      sourceUrl: rawUrl,
      roomCode: body.roomCode,
      playNow: body.playNow,
      req,
    });

    return NextResponse.json({ track }, { status: 201 });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'IMPORT_FAILED';
    if (code === 'INVALID_URL' || code === 'BLOCKED_URL' || code === 'UNREACHABLE_URL') {
      return NextResponse.json({ error: code }, { status: 400 });
    }
    console.error('[LiveMusic Import URL] Error:', err);
    return NextResponse.json({ error: 'IMPORT_FAILED' }, { status: 500 });
  }
}
