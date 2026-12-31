import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getDataPaths, safeJoinWithin } from '@/lib/storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function extToImageMime(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const track = getDb().getTrack(id);
  if (!track || !track.coverFile) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const { coversDir } = getDataPaths();
  const fullPath = safeJoinWithin(coversDir, track.coverFile);
  if (!fullPath || !fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }

  const stat = fs.statSync(fullPath);
  const etag = `"${track.coverFile}-${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const ifNoneMatch = req.headers.get('if-none-match');
  const cacheControl = 'public, max-age=3600, must-revalidate';

  if (ifNoneMatch && ifNoneMatch === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': cacheControl,
      },
    });
  }

  const buf = fs.readFileSync(fullPath);
  return new NextResponse(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), {
    status: 200,
    headers: {
      'Content-Type': extToImageMime(track.coverFile),
      'Content-Length': String(buf.length),
      ETag: etag,
      'Cache-Control': cacheControl,
    },
  });
}
