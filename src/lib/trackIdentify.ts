import fs from 'fs';
import path from 'path';
import type { TrackCandidate } from './types';

const SPAM_DOMAINS_REGEX =
  /\b(?:www\.)?(?:radiojavan|music[-_ ]?fa|nex1music|bia2music|bia2|ahangify|upmusics|musicsweb|behmusic|ganja2music|tehranmusic|songsera|nicmusic|rozmusic|tarikhema|irmp3|wikiseda|mifa|navahang|rjlabel|mytehranmusic|pop[-_ ]?music|musicdel|ahangbaz|downloadha|iranmusic|mp3juices|y2mate|savetube|snapinsta|soundcloud)(?:\.(?:com|ir|net|org|co|io|me|tv))?\b/gi;

const GENERIC_DOMAIN_REGEX =
  /(?:https?:\/\/\S+|t\.me\/\S+|@\w[\w._-]*|\bwww\.\S+|\b[\w-]+\.(?:com|ir|net|org|co|io|info|fm|tv|me|site|xyz|cc|club)\b)/gi;

const QUALITY_TAGS_REGEX =
  /(?:[\[(][^\]\)]*(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|visualizer|audio\s*only|full\s*album|hq|hd|4k|320\s*kbps|256\s*kbps|192\s*kbps|128\s*kbps|320|128|flac|mp3|m4a|wav|kbps|remastered\s*\d*|prod\.?\s*by|radio\s*edit|clean|explicit|download|music\s*video)[^\]\)]*[\])])/gi;

const TRAILING_NOISE_REGEX =
  /\b(?:320\s*kbps|128\s*kbps|256\s*kbps|official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|full\s*hd|320|128|flac|mp3|m4a)\b/gi;

const LEADING_TRACK_NO_REGEX = /^(?:\d{1,3}\s*[-._)]\s*|\[\d{1,3}\]\s*)/;

const JUNK_VALUES = new Set([
  '',
  'unknown',
  'unknown artist',
  'unknown title',
  'untitled',
  'untitled track',
  'various',
  'various artists',
  'artist',
  'title',
  'track',
  'audio',
  'song',
  'music',
  'new track',
  'record',
  'recording',
  'voice',
  'unnamed',
  'نامشخص',
  'بدون نام',
  'آهنگ',
]);

const JUNK_PATTERNS = [
  /^track\s*\d+$/i,
  /^audio\s*\d*$/i,
  /^aud[-_ ]\d+/i,
  /^whatsapp\s+audio/i,
  /^ptt[-_ ]\d+/i,
  /^recording\s*\d*$/i,
  /^voice\s*\d*$/i,
  /^\d+$/,
  /^[a-f0-9-]{20,}$/i,
];

/**
 * Repairs UTF-8 text that was erroneously decoded as ISO-8859-1 / Latin-1
 * (very common in Persian/Arabic ID3v2.3 tags, e.g. "Ø´Ø§Ø¯Ù…Ù‡Ø±" -> "شادمهر").
 * Strictly preserves legitimate accented Latin strings such as "Beyoncé".
 */
export function fixMojibake(input: string): string {
  if (!input) return '';
  // Fast exit if no Latin-1 high bytes or already contains Persian/Arabic characters
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(input)) {
    return input;
  }
  const hasHighLatin1 = /[\u00C0-\u00FF]/.test(input);
  if (!hasHighLatin1) return input;
  // Every char must fit in a single byte (<= 0xFF) to be valid Latin-1 misread UTF-8
  for (let i = 0; i < input.length; i += 1) {
    if (input.charCodeAt(i) > 0xff) {
      return input;
    }
  }
  try {
    const bytes = Uint8Array.from(input, (c) => c.charCodeAt(0));
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const decoded = decoder.decode(bytes);
    if (
      decoded &&
      decoded !== input &&
      !decoded.includes('\uFFFD') &&
      decoded.length < input.length &&
      /[\p{L}]/u.test(decoded) &&
      /[^\x00-\x7F]/.test(decoded)
    ) {
      return decoded;
    }
  } catch {
    // Not valid UTF-8 byte sequence — keep original (e.g., "Beyoncé")
  }
  return input;
}

function safeDecodePercent(str: string): string {
  if (!/%[0-9A-Fa-f]{2}/.test(str)) return str;
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function cleanMusicText(raw: string | null | undefined): string {
  if (!raw) return '';
  let s = safeDecodePercent(String(raw));
  s = fixMojibake(s);
  s = s.replace(/\u0000/g, '').trim();
  s = s.replace(GENERIC_DOMAIN_REGEX, ' ');
  s = s.replace(SPAM_DOMAINS_REGEX, ' ');
  s = s.replace(QUALITY_TAGS_REGEX, ' ');
  // Remove leftover empty brackets/parens after stripping spam/domains
  s = s.replace(/[\[(]\s*[-–—_|.,:/\\]*\s*[\])]/g, ' ');
  s = s.replace(TRAILING_NOISE_REGEX, ' ');
  s = s.replace(/[_]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(LEADING_TRACK_NO_REGEX, '').trim();
  s = s.replace(/^[\s\-–—_|.,:]+|[\s\-–—_|.,:]+$/g, '').trim();
  s = s.replace(LEADING_TRACK_NO_REGEX, '').trim();
  return s;
}

export function stripFeatAndParens(raw: string): string {
  return raw
    .replace(/\s*[\[(](?:feat|ft|featuring|with)\.?[^\]\)]*[\])]/gi, ' ')
    .replace(/\s+(?:feat|ft|featuring)\.?\s+[^\-–—]+$/gi, ' ')
    .replace(/\s*[\[(][^\]\)]{1,35}[\])]\s*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isJunkMetadata(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const cleaned = cleanMusicText(raw).toLowerCase();
  if (!cleaned || cleaned.length < 2) return true;
  if (JUNK_VALUES.has(cleaned)) return true;
  if (JUNK_PATTERNS.some((re) => re.test(cleaned))) return true;
  return false;
}

export function parseFilenameMetadata(fileName: string): {
  artist: string;
  title: string;
  swappedCandidate?: { artist: string; title: string };
} {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  let base = cleanMusicText(withoutExt);
  base = base.replace(LEADING_TRACK_NO_REGEX, '').trim();

  // Check dash separators ("Artist - Title", "Artist – Title", "Artist — Title")
  const dashParts = base
    .split(/\s+[-–—]\s+/)
    .map((p) => cleanMusicText(p))
    .filter((p) => p.length > 0 && !isJunkMetadata(p));

  if (dashParts.length >= 2) {
    const first = dashParts[0];
    const second = dashParts.slice(1).join(' - ');
    return {
      artist: first,
      title: second,
      swappedCandidate: { artist: second, title: first },
    };
  }

  // Fallback for tight hyphen "Artist-Title" if clearly two phrases
  const tightParts = base
    .split('-')
    .map((p) => cleanMusicText(p))
    .filter((p) => p.length >= 2 && !isJunkMetadata(p));
  if (tightParts.length === 2 && !/^\d+$/.test(tightParts[0])) {
    return {
      artist: tightParts[0],
      title: tightParts[1],
      swappedCandidate: { artist: tightParts[1], title: tightParts[0] },
    };
  }

  return { artist: '', title: base };
}

export function normalizeForMatch(raw: string | null | undefined): string {
  if (!raw) return '';
  let s = fixMojibake(String(raw)).toLowerCase();
  // Unify Persian & Arabic character variants
  s = s
    .replace(/ي/g, 'ی')
    .replace(/ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ی')
    .replace(/[\u064B-\u065F\u0670\u200C\u200D\uFEFF]/g, ' ');
  // Normalize accented Latin characters
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function tokenSimilarity(aRaw: string, bRaw: string): number {
  const a = normalizeForMatch(aRaw);
  const b = normalizeForMatch(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) {
    const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
    return Math.max(0.62, Math.min(0.95, 0.55 + ratio * 0.45));
  }
  const tokensA = new Set(a.split(' ').filter(Boolean));
  const tokensB = new Set(b.split(' ').filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  for (const tok of tokensA) {
    if (tokensB.has(tok)) overlap += 1;
  }
  const dice = (2 * overlap) / (tokensA.size + tokensB.size);
  return dice;
}

async function fetchJsonSafe(url: string, timeoutMs = 4500): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'LiveMusic/2.0 (https://livemusic.app)',
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RawCandidate {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverUrl: string | null;
  source: TrackCandidate['source'];
}

async function queryItunes(q: string): Promise<RawCandidate[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=8`;
  const data = (await fetchJsonSafe(url)) as {
    results?: Array<{
      trackId?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      trackTimeMillis?: number;
      artworkUrl100?: string;
    }>;
  } | null;
  if (!Array.isArray(data?.results)) return [];
  return data.results
    .filter((r) => r.trackName && r.artistName)
    .map((r) => ({
      id: `itunes:${r.trackId ?? Math.random()}`,
      title: r.trackName!.trim(),
      artist: r.artistName!.trim(),
      album: r.collectionName?.trim() || '',
      duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 0,
      coverUrl: r.artworkUrl100
        ? r.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.')
        : null,
      source: 'itunes' as const,
    }));
}

async function queryDeezer(q: string): Promise<RawCandidate[]> {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=8`;
  const data = (await fetchJsonSafe(url)) as {
    data?: Array<{
      id?: number;
      title?: string;
      duration?: number;
      artist?: { name?: string };
      album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
    }>;
  } | null;
  if (!Array.isArray(data?.data)) return [];
  return data.data
    .filter((r) => r.title && r.artist?.name)
    .map((r) => ({
      id: `deezer:${r.id ?? Math.random()}`,
      title: r.title!.trim(),
      artist: r.artist!.name!.trim(),
      album: r.album?.title?.trim() || '',
      duration: typeof r.duration === 'number' ? Math.round(r.duration) : 0,
      coverUrl: r.album?.cover_xl || r.album?.cover_big || r.album?.cover_medium || null,
      source: 'deezer' as const,
    }));
}

async function queryMusicBrainz(q: string): Promise<RawCandidate[]> {
  const url = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(q)}&fmt=json&limit=6`;
  const data = (await fetchJsonSafe(url)) as {
    recordings?: Array<{
      id?: string;
      title?: string;
      length?: number;
      'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
      releases?: Array<{ title?: string }>;
    }>;
  } | null;
  if (!Array.isArray(data?.recordings)) return [];
  return data.recordings
    .filter((r) => r.title && r['artist-credit']?.[0])
    .map((r) => {
      const artistCredit = r['artist-credit']!
        .map((c) => c.name || c.artist?.name || '')
        .filter(Boolean)
        .join(', ');
      return {
        id: `mb:${r.id ?? Math.random()}`,
        title: r.title!.trim(),
        artist: artistCredit.trim(),
        album: r.releases?.[0]?.title?.trim() || '',
        duration: r.length ? Math.round(r.length / 1000) : 0,
        coverUrl: null,
        source: 'musicbrainz' as const,
      };
    })
    .filter((r) => Boolean(r.artist));
}

async function queryLrclib(q: string): Promise<RawCandidate[]> {
  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
  const data = (await fetchJsonSafe(url)) as Array<{
    id?: number;
    trackName?: string;
    artistName?: string;
    albumName?: string;
    duration?: number;
  }> | null;
  if (!Array.isArray(data)) return [];
  return data
    .slice(0, 8)
    .filter((r) => r.trackName && r.artistName)
    .map((r) => ({
      id: `lrclib:${r.id ?? Math.random()}`,
      title: r.trackName!.trim(),
      artist: r.artistName!.trim(),
      album: r.albumName?.trim() || '',
      duration: typeof r.duration === 'number' ? Math.round(r.duration) : 0,
      coverUrl: null,
      source: 'lrclib' as const,
    }));
}

export interface IdentifyInput {
  title?: string;
  artist?: string;
  album?: string;
  fileName?: string;
  duration?: number;
  customQuery?: string;
}

export async function identifyTrackCandidates(input: IdentifyInput): Promise<TrackCandidate[]> {
  const cleanedTitle = cleanMusicText(input.title);
  const cleanedArtist = cleanMusicText(input.artist);
  const parsedFile = input.fileName ? parseFilenameMetadata(input.fileName) : { artist: '', title: '' };

  const refTitle = !isJunkMetadata(cleanedTitle)
    ? cleanedTitle
    : !isJunkMetadata(parsedFile.title)
      ? parsedFile.title
      : '';
  const refArtist = !isJunkMetadata(cleanedArtist)
    ? cleanedArtist
    : !isJunkMetadata(parsedFile.artist)
      ? parsedFile.artist
      : '';

  const querySet = new Set<string>();
  const pushQuery = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 2) querySet.add(clean);
  };

  if (input.customQuery?.trim()) {
    pushQuery(cleanMusicText(input.customQuery));
  } else {
    if (refArtist && refTitle) {
      pushQuery(`${refArtist} ${refTitle}`);
      const coreTitle = stripFeatAndParens(refTitle);
      if (coreTitle && coreTitle !== refTitle) {
        pushQuery(`${refArtist} ${coreTitle}`);
      }
    } else if (refTitle) {
      pushQuery(refTitle);
    } else if (refArtist) {
      pushQuery(refArtist);
    }

    if (parsedFile.title && parsedFile.artist) {
      const fQ = `${parsedFile.artist} ${parsedFile.title}`;
      if (!querySet.has(fQ)) pushQuery(fQ);
    } else if (parsedFile.title && querySet.size === 0) {
      pushQuery(parsedFile.title);
    }
  }

  const queries = Array.from(querySet).slice(0, 2);
  if (queries.length === 0) return [];

  const tasks: Array<Promise<RawCandidate[]>> = [];
  for (const q of queries) {
    tasks.push(queryItunes(q), queryDeezer(q), queryLrclib(q));
  }
  // Query MusicBrainz once to respect rate limits
  tasks.push(queryMusicBrainz(queries[0]));

  const settled = await Promise.allSettled(tasks);
  const allRaw: RawCandidate[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled') {
      allRaw.push(...res.value);
    }
  }

  if (allRaw.length === 0) return [];

  // Count cross-provider consensus by normalized (artist|title)
  const consensusSources = new Map<string, Set<string>>();
  for (const c of allRaw) {
    const key = `${normalizeForMatch(c.artist)}|${normalizeForMatch(stripFeatAndParens(c.title))}`;
    let set = consensusSources.get(key);
    if (!set) {
      set = new Set();
      consensusSources.set(key, set);
    }
    set.add(c.source);
  }

  const matchTitle = input.customQuery?.trim() ? cleanMusicText(input.customQuery) : refTitle;
  const matchArtist = input.customQuery?.trim() ? '' : refArtist;
  const audioDur = input.duration && input.duration > 0 ? input.duration : 0;

  const deduped = new Map<string, TrackCandidate>();

  for (const c of allRaw) {
    let score = 0;

    // 1. Title & Artist similarity (checks normal and swapped order)
    if (input.customQuery?.trim()) {
      const combinedSim = Math.max(
        tokenSimilarity(matchTitle, `${c.artist} ${c.title}`),
        tokenSimilarity(matchTitle, `${c.title} ${c.artist}`),
        tokenSimilarity(matchTitle, c.title) * 0.92
      );
      score += Math.round(combinedSim * 52);
    } else {
      const tSimNormal = matchTitle ? tokenSimilarity(matchTitle, c.title) : 0;
      const aSimNormal = matchArtist ? tokenSimilarity(matchArtist, c.artist) : 0;
      const tSimSwap = matchArtist ? tokenSimilarity(matchArtist, c.title) : 0;
      const aSimSwap = matchTitle ? tokenSimilarity(matchTitle, c.artist) : 0;

      const normalScore =
        matchTitle && matchArtist
          ? tSimNormal * 34 + aSimNormal * 24
          : matchTitle
            ? tokenSimilarity(matchTitle, c.title) * 42 + tokenSimilarity(matchTitle, `${c.artist} ${c.title}`) * 14
            : aSimNormal * 40;
      const swapScore = matchTitle && matchArtist ? tSimSwap * 34 + aSimSwap * 24 : 0;
      score += Math.round(Math.max(normalScore, swapScore));
    }

    // 2. Duration proximity
    if (audioDur > 0 && c.duration > 0) {
      const diff = Math.abs(audioDur - c.duration);
      if (diff <= 2) score += 40;
      else if (diff <= 5) score += 30;
      else if (diff <= 10) score += 16;
      else if (diff <= 20) score += 4;
      else if (diff > 25) score -= 24;
    }

    // 3. Cross-provider consensus bonus
    const key = `${normalizeForMatch(c.artist)}|${normalizeForMatch(stripFeatAndParens(c.title))}`;
    const providerCount = consensusSources.get(key)?.size ?? 1;
    if (providerCount >= 2) {
      score += 12;
    }

    // Slight quality preference for records that include album artwork
    if (c.coverUrl) {
      score += 4;
    }

    const confidence = Math.max(0, Math.min(100, score));
    if (confidence < 25) continue;

    const existing = deduped.get(key);
    if (
      !existing ||
      confidence > existing.confidence ||
      (confidence === existing.confidence && !existing.coverUrl && Boolean(c.coverUrl))
    ) {
      deduped.set(key, {
        id: c.id,
        title: c.title,
        artist: c.artist,
        album: c.album || existing?.album || '',
        duration: c.duration || existing?.duration || 0,
        coverUrl: c.coverUrl || existing?.coverUrl || null,
        source: c.source,
        confidence: Math.max(confidence, existing?.confidence ?? 0),
      });
    } else if (!existing.coverUrl && c.coverUrl) {
      existing.coverUrl = c.coverUrl;
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 6);
}

const ALLOWED_COVER_HOSTS = [
  'mzstatic.com',
  'dzcdn.net',
  'deezer.com',
  'coverartarchive.org',
  'archive.org',
  'musicbrainz.org',
  'scdn.co',
  '126.net',
  'googleusercontent.com',
  'ggpht.com',
  'ytimg.com',
];

export function isTrustedCoverUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_COVER_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export async function downloadCoverArt(
  coverUrl: string,
  coversDir: string,
  trackId: string
): Promise<string | null> {
  if (!coverUrl || !isTrustedCoverUrl(coverUrl)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(coverUrl, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'LiveMusic/2.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!ct.startsWith('image/')) return null;

    const ab = await res.arrayBuffer();
    if (ab.byteLength <= 0 || ab.byteLength > 5 * 1024 * 1024) return null;

    let ext = '.jpg';
    if (ct.includes('png')) ext = '.png';
    else if (ct.includes('webp')) ext = '.webp';
    else if (ct.includes('gif')) ext = '.gif';

    const fileName = `${trackId}${ext}`;
    fs.writeFileSync(path.join(coversDir, fileName), Buffer.from(ab));
    return fileName;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
