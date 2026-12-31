import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  ingestAudioBuffer,
  isValidAudioCandidate,
  MAX_AUDIO_BYTES,
} from '@/lib/audioIngest';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'MISSING_FILE' }, { status: 400 });
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: 'EMPTY_FILE' }, { status: 400 });
    }
    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: 'FILE_TOO_LARGE' }, { status: 413 });
    }
    if (!isValidAudioCandidate(file.name, file.type || '')) {
      return NextResponse.json({ error: 'UNSUPPORTED_FORMAT' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const overrideTitle = (formData.get('title') as string | null) ?? undefined;
    const overrideArtist = (formData.get('artist') as string | null) ?? undefined;
    const overrideAlbum = (formData.get('album') as string | null) ?? undefined;
    const overrideLrc = (formData.get('lrcLyrics') as string | null) ?? undefined;
    const roomCode = (formData.get('roomCode') as string | null) ?? undefined;
    const playNow = formData.get('playNow') === 'true';

    let overrideCover: { buffer: Buffer; mimeType: string } | null = null;
    const coverField = formData.get('cover');
    if (coverField instanceof File && coverField.size > 0 && coverField.size <= 10 * 1024 * 1024) {
      if (coverField.type.startsWith('image/')) {
        overrideCover = {
          buffer: Buffer.from(await coverField.arrayBuffer()),
          mimeType: coverField.type,
        };
      }
    }

    const track = await ingestAudioBuffer({
      buffer,
      originalFileName: file.name || 'track.mp3',
      mimeType: file.type || 'audio/mpeg',
      user,
      overrideTitle,
      overrideArtist,
      overrideAlbum,
      overrideCover,
      overrideLrc,
      roomCode,
      playNow,
      req,
    });

    return NextResponse.json({ track }, { status: 201 });
  } catch (err) {
    console.error('[LiveMusic Upload] Error:', err);
    return NextResponse.json({ error: 'UPLOAD_FAILED' }, { status: 500 });
  }
}
