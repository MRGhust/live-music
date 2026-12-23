import { formatLrcPreview, isSyncedLrc } from './lrc';
import {
  cleanMusicText,
  isJunkMetadata,
  normalizeForMatch,
  stripFeatAndParens,
  tokenSimilarity,
} from './trackIdentify';
import type { LyricsCandidate } from './types';

interface LrclibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

async function fetchJsonSafe(url: string, init?: RequestInit, timeoutMs = 5000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'LiveMusic/2.0 (https://livemusic.app)',
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RawLyricHit {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  synced: boolean;
  source: LyricsCandidate['source'];
  lrcLyrics: string;
}

async function searchLrclibExact(
  title: string,
  artist: string,
  album?: string,
  duration?: number
): Promise<RawLyricHit[]> {
  if (!title || !artist) return [];
  const params = new URLSearchParams({
    track_name: title,
    artist_name: artist,
  });
  if (album && !isJunkMetadata(album) && album !== 'Single' && album !== 'تک‌آهنگ') {
    params.set('album_name', album);
  }
  if (duration && duration > 0) {
    params.set('duration', String(Math.round(duration)));
  }
  const exact = (await fetchJsonSafe(
    `https://lrclib.net/api/get?${params.toString()}`
  )) as LrclibRecord | null;
  if (!exact) return [];
  const hits: RawLyricHit[] = [];
  if (exact.syncedLyrics?.trim()) {
    hits.push({
      id: `lrclib-exact-s:${exact.id ?? '0'}`,
      title: exact.trackName || title,
      artist: exact.artistName || artist,
      album: exact.albumName || album || '',
      duration: exact.duration ? Math.round(exact.duration) : duration || 0,
      synced: true,
      source: 'lrclib',
      lrcLyrics: exact.syncedLyrics.trim(),
    });
  } else if (exact.plainLyrics?.trim()) {
    hits.push({
      id: `lrclib-exact-p:${exact.id ?? '0'}`,
      title: exact.trackName || title,
      artist: exact.artistName || artist,
      album: exact.albumName || album || '',
      duration: exact.duration ? Math.round(exact.duration) : duration || 0,
      synced: false,
      source: 'lrclib',
      lrcLyrics: exact.plainLyrics.trim(),
    });
  }
  return hits;
}

async function searchLrclibQuery(q: string): Promise<RawLyricHit[]> {
  const params = new URLSearchParams({ q });
  const results = (await fetchJsonSafe(
    `https://lrclib.net/api/search?${params.toString()}`
  )) as LrclibRecord[] | null;
  if (!Array.isArray(results)) return [];
  const hits: RawLyricHit[] = [];
  for (const r of results.slice(0, 8)) {
    if (r.syncedLyrics?.trim()) {
      hits.push({
        id: `lrclib-s:${r.id ?? Math.random()}`,
        title: r.trackName || '',
        artist: r.artistName || '',
        album: r.albumName || '',
        duration: r.duration ? Math.round(r.duration) : 0,
        synced: true,
        source: 'lrclib',
        lrcLyrics: r.syncedLyrics.trim(),
      });
    } else if (r.plainLyrics?.trim()) {
      hits.push({
        id: `lrclib-p:${r.id ?? Math.random()}`,
        title: r.trackName || '',
        artist: r.artistName || '',
        album: r.albumName || '',
        duration: r.duration ? Math.round(r.duration) : 0,
        synced: false,
        source: 'lrclib',
        lrcLyrics: r.plainLyrics.trim(),
      });
    }
  }
  return hits;
}

async function searchNetease(q: string, targetDuration?: number): Promise<RawLyricHit[]> {
  const searchUrl = `https://music.163.com/api/search/get?s=${encodeURIComponent(q)}&type=1&limit=5`;
  const data = (await fetchJsonSafe(
    searchUrl,
    { headers: { Referer: 'https://music.163.com/' } },
    4500
  )) as {
    result?: {
      songs?: Array<{
        id?: number;
        name?: string;
        duration?: number;
        artists?: Array<{ name?: string }>;
        album?: { name?: string };
      }>;
    };
  } | null;

  const songs = data?.result?.songs;
  if (!Array.isArray(songs) || songs.length === 0) return [];

  // Pick up to 3 best duration-matching songs to fetch synced LRC
  const ordered = [...songs]
    .filter((s) => s.id && s.name)
    .sort((a, b) => {
      if (!targetDuration || targetDuration <= 0) return 0;
      const da = Math.abs((a.duration ?? 0) / 1000 - targetDuration);
      const db = Math.abs((b.duration ?? 0) / 1000 - targetDuration);
      return da - db;
    })
    .slice(0, 3);

  const lyricResults = await Promise.allSettled(
    ordered.map(async (song): Promise<RawLyricHit | null> => {
      const lyricData = (await fetchJsonSafe(
        `https://music.163.com/api/song/lyric?id=${song.id}&lv=1`,
        { headers: { Referer: 'https://music.163.com/' } },
        4000
      )) as { lrc?: { lyric?: string } } | null;
      const rawLyric = lyricData?.lrc?.lyric?.trim();
      if (!rawLyric) return null;
      return {
        id: `netease:${song.id}`,
        title: song.name!.trim(),
        artist: (song.artists ?? []).map((a) => a.name).filter(Boolean).join(', '),
        album: song.album?.name?.trim() || '',
        duration: song.duration ? Math.round(song.duration / 1000) : 0,
        synced: isSyncedLrc(rawLyric),
        source: 'netease',
        lrcLyrics: rawLyric,
      };
    })
  );

  return lyricResults
    .filter((r): r is PromiseFulfilledResult<RawLyricHit | null> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((v): v is RawLyricHit => Boolean(v));
}

async function searchLyricsOvh(title: string, artist: string): Promise<RawLyricHit[]> {
  if (!title || !artist) return [];
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
  const data = (await fetchJsonSafe(url, undefined, 4000)) as { lyrics?: string } | null;
  const text = data?.lyrics?.trim();
  if (!text || text.length < 20) return [];
  // Normalize CRLF and strip "Paroles de la chanson ..." header if present
  const cleaned = text
    .replace(/\r\n/g, '\n')
    .replace(/^Paroles de la chanson[^\n]*\n+/i, '')
    .trim();
  if (!cleaned) return [];
  return [
    {
      id: `ovh:${normalizeForMatch(artist)}:${normalizeForMatch(title)}`,
      title,
      artist,
      album: '',
      duration: 0,
      synced: false,
      source: 'lyrics.ovh',
      lrcLyrics: cleaned,
    },
  ];
}

export interface LyricsSearchParams {
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
  customQuery?: string;
}

export async function searchLyricsCandidates(
  params: LyricsSearchParams
): Promise<LyricsCandidate[]> {
  const cleanTitle = cleanMusicText(params.title);
  const cleanArtist = isJunkMetadata(params.artist) ? '' : cleanMusicText(params.artist);
  const coreTitle = stripFeatAndParens(cleanTitle);
  const audioDur = params.duration && params.duration > 0 ? params.duration : 0;
  const isCustom = Boolean(params.customQuery?.trim());

  const tasks: Array<Promise<RawLyricHit[]>> = [];

  if (isCustom) {
    const q = cleanMusicText(params.customQuery);
    if (!q) return [];
    tasks.push(searchLrclibQuery(q), searchNetease(q, audioDur));
  } else {
    if (!cleanTitle) return [];
    if (cleanArtist) {
      tasks.push(searchLrclibExact(cleanTitle, cleanArtist, params.album, audioDur));
      tasks.push(searchLrclibQuery(`${cleanArtist} ${cleanTitle}`));
      if (coreTitle && coreTitle !== cleanTitle) {
        tasks.push(searchLrclibExact(coreTitle, cleanArtist, params.album, audioDur));
      }
      tasks.push(searchNetease(`${cleanArtist} ${coreTitle || cleanTitle}`, audioDur));
      tasks.push(searchLyricsOvh(coreTitle || cleanTitle, cleanArtist));
    } else {
      tasks.push(searchLrclibQuery(cleanTitle));
      tasks.push(searchNetease(coreTitle || cleanTitle, audioDur));
    }
  }

  const settled = await Promise.allSettled(tasks);
  const hits: RawLyricHit[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      hits.push(...r.value);
    }
  }

  if (hits.length === 0) return [];

  const deduped = new Map<string, LyricsCandidate>();
  const refQuery = isCustom ? cleanMusicText(params.customQuery) : `${cleanArtist} ${cleanTitle}`.trim();

  for (const hit of hits) {
    let score = hit.synced ? 35 : 10;

    if (isCustom) {
      const sim = Math.max(
        tokenSimilarity(refQuery, `${hit.artist} ${hit.title}`),
        tokenSimilarity(refQuery, hit.title) * 0.9
      );
      score += Math.round(sim * 45);
    } else {
      const tSimNormal = tokenSimilarity(cleanTitle, hit.title);
      const tSimCore = coreTitle ? tokenSimilarity(coreTitle, stripFeatAndParens(hit.title)) : 0;
      const tSim = Math.max(tSimNormal, tSimCore);
      score += Math.round(tSim * 40);

      if (cleanArtist && hit.artist) {
        const aSim = tokenSimilarity(cleanArtist, hit.artist);
        score += Math.round(aSim * 30);
        // Check swapped title/artist edge case
        const swapSim =
          tokenSimilarity(cleanArtist, hit.title) * 0.5 +
          tokenSimilarity(cleanTitle, hit.artist) * 0.5;
        if (swapSim > 0.72) {
          score = Math.max(score, (hit.synced ? 35 : 10) + Math.round(swapSim * 62));
        }
      }
    }

    if (audioDur > 0 && hit.duration > 0) {
      const diff = Math.abs(audioDur - hit.duration);
      if (diff <= 2) score += 45;
      else if (diff <= 5) score += 30;
      else if (diff <= 10) score += 12;
      else if (diff > 20) score -= 35;
    }

    // Filter out clearly unrelated tracks unless user ran a custom search
    if (!isCustom && score < 32) continue;

    const dedupeKey = `${hit.source}:${hit.synced ? 's' : 'p'}:${normalizeForMatch(hit.artist)}:${normalizeForMatch(hit.title)}:${hit.duration}`;
    const existing = deduped.get(dedupeKey);
    if (!existing || score > existing.score) {
      deduped.set(dedupeKey, {
        id: hit.id,
        title: hit.title || cleanTitle,
        artist: hit.artist || cleanArtist,
        album: hit.album,
        duration: hit.duration,
        synced: hit.synced,
        source: hit.source,
        score: Math.max(0, score),
        preview: formatLrcPreview(hit.lrcLyrics, 2),
        lrcLyrics: hit.lrcLyrics,
      });
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

export async function fetchBestLyrics(
  params: LyricsSearchParams
): Promise<{ lrcLyrics: string; source: LyricsCandidate['source']; candidates: LyricsCandidate[] } | null> {
  const candidates = await searchLyricsCandidates(params);
  if (candidates.length === 0) return null;
  const best = candidates[0];
  if (!params.customQuery && best.score < 38) {
    return null;
  }
  return {
    lrcLyrics: best.lrcLyrics,
    source: best.source,
    candidates,
  };
}
