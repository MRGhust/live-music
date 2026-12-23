import { NextResponse } from 'next/server';
import { searchYouTubeMusic } from '@/lib/ytmusic';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim();
  if (!q) {
    return NextResponse.json({ results: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (q.length > 120) {
    return NextResponse.json({ error: 'QUERY_TOO_LONG' }, { status: 400 });
  }

  try {
    const results = await searchYouTubeMusic(q, 12);
    return NextResponse.json(
      { results },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[LiveMusic YTMusic Search] Error:', err);
    return NextResponse.json({ error: 'YTM_SEARCH_FAILED', results: [] }, { status: 502 });
  }
}
