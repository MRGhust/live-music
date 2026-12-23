import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getDataPaths } from '@/lib/storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const paths = getDataPaths();
  const db = getDb();
  return NextResponse.json(
    {
      ok: true,
      dataDir: paths.dataDir,
      isPersistentMount: paths.isPersistentMount,
      tracksCount: db.getTracksCount(),
      roomsCount: db.getRoomsCount(),
      serverTime: Date.now(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
