import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q') ?? undefined;
  const tracks = getDb().listTracks(q);
  return NextResponse.json(
    { tracks },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
