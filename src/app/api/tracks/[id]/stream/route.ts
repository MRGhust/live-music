import fs from 'fs';
import { Readable } from 'stream';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getDataPaths, safeJoinWithin } from '@/lib/storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function fileStreamToWeb(
  filePath: string,
  signal: AbortSignal,
  options?: { start?: number; end?: number }
): ReadableStream<Uint8Array> {
  const nodeStream = fs.createReadStream(filePath, options);
  const onAbort = () => {
    if (!nodeStream.destroyed) {
      nodeStream.destroy();
    }
  };
  if (signal.aborted) {
    onAbort();
  } else {
    signal.addEventListener('abort', onAbort, { once: true });
    nodeStream.once('close', () => {
      signal.removeEventListener('abort', onAbort);
    });
  }
  return Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
}

function resolveFile(id: string) {
  const track = getDb().getTrack(id);
  if (!track) return null;
  const { audioDir } = getDataPaths();
  const fullPath = safeJoinWithin(audioDir, track.fileName);
  if (!fullPath || !fs.existsSync(fullPath)) return null;
  const stat = fs.statSync(fullPath);
  return { track, fullPath, fileSize: stat.size };
}

export async function HEAD(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const found = resolveFile(id);
  if (!found) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Content-Type': found.track.mimeType || 'audio/mpeg',
      'Content-Length': String(found.fileSize),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const found = resolveFile(id);
  if (!found) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }

  const { track, fullPath, fileSize } = found;
  const contentType = track.mimeType || 'audio/mpeg';
  const rangeHeader = req.headers.get('range');

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const rawRange = rangeHeader.slice(6).split(',')[0].trim();
    const [startStr, endStr] = rawRange.split('-');

    let start: number;
    let end: number;

    if (startStr === '' && endStr !== '') {
      const suffix = parseInt(endStr, 10);
      if (Number.isNaN(suffix) || suffix <= 0) {
        return new NextResponse(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${fileSize}` },
        });
      }
      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    } else {
      start = parseInt(startStr, 10);
      end = endStr ? parseInt(endStr, 10) : fileSize - 1;
    }

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${fileSize}` },
      });
    }

    if (end >= fileSize) {
      end = fileSize - 1;
    }

    const chunkSize = end - start + 1;
    const stream = fileStreamToWeb(fullPath, req.signal, { start, end });

    return new NextResponse(stream, {
      status: 206,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(chunkSize),
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const stream = fileStreamToWeb(fullPath, req.signal);
  return new NextResponse(stream, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(fileSize),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
