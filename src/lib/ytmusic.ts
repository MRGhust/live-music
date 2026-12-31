import { Innertube } from 'youtubei.js';

export interface YtMusicResult {
  videoId: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  thumbnailUrl: string | null;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const MAX_YTM_DOWNLOAD_BYTES = 45 * 1024 * 1024; // 45 MB cap for server-side import
const DOWNLOAD_TIMEOUT_MS = 30000;

declare global {
  // eslint-disable-next-line no-var
  var __livemusicInnertube: Promise<Innertube> | undefined;
}

async function getInnertube(): Promise<Innertube> {
  if (!globalThis.__livemusicInnertube) {
    const cookie = process.env.YOUTUBE_COOKIE?.trim() || undefined;
    globalThis.__livemusicInnertube = Innertube.create({
      retrieve_player: true,
      generate_session_locally: true,
      cookie,
    }).catch((err) => {
      globalThis.__livemusicInnertube = undefined;
      throw err;
    });
  }
  return globalThis.__livemusicInnertube;
}

function parseDurationText(raw: string | undefined): number {
  if (!raw) return 0;
  const parts = raw.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function pickBestThumb(thumbs: unknown): string | null {
  if (!Array.isArray(thumbs) || thumbs.length === 0) return null;
  let bestUrl: string | null = null;
  let bestWidth = -1;
  for (const t of thumbs) {
    if (t && typeof t === 'object' && typeof (t as { url?: string }).url === 'string') {
      const url = (t as { url: string }).url;
      const w = typeof (t as { width?: number }).width === 'number' ? (t as { width: number }).width : 0;
      if (w >= bestWidth) {
        bestWidth = w;
        bestUrl = url.startsWith('//') ? `https:${url}` : url;
      }
    }
  }
  return bestUrl;
}

function extractText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object' && typeof (val as { text?: string }).text === 'string') {
    return (val as { text: string }).text.trim();
  }
  if (typeof val === 'object' && typeof (val as { toString?: () => string }).toString === 'function') {
    const s = (val as { toString: () => string }).toString();
    if (s && s !== '[object Object]') return s.trim();
  }
  return '';
}

function parseMusicItem(item: Record<string, unknown>): YtMusicResult | null {
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  if (!VIDEO_ID_REGEX.test(id)) return null;

  const title = extractText(item.title);
  if (!title) return null;

  let artist = '';
  if (Array.isArray(item.artists) && item.artists.length > 0) {
    artist = item.artists
      .map((a) => extractText((a as { name?: unknown })?.name))
      .filter(Boolean)
      .join(', ');
  }
  if (!artist && Array.isArray(item.authors) && item.authors.length > 0) {
    artist = item.authors
      .map((a) => extractText((a as { name?: unknown })?.name))
      .filter(Boolean)
      .join(', ');
  }
  if (!artist && item.author) {
    artist = extractText((item.author as { name?: unknown })?.name ?? item.author);
  }
  if (!artist) artist = 'YouTube Music';

  const album =
    item.album && typeof item.album === 'object'
      ? extractText((item.album as { name?: unknown }).name)
      : '';

  let duration = 0;
  if (item.duration && typeof item.duration === 'object') {
    const dObj = item.duration as { seconds?: number; text?: string };
    if (typeof dObj.seconds === 'number' && Number.isFinite(dObj.seconds)) {
      duration = Math.max(0, Math.round(dObj.seconds));
    } else if (typeof dObj.text === 'string') {
      duration = parseDurationText(dObj.text);
    }
  }

  const thumbnailUrl = pickBestThumb(item.thumbnails ?? item.thumbnail);

  return {
    videoId: id,
    title,
    artist,
    album,
    duration,
    thumbnailUrl,
  };
}

export async function searchYouTubeMusic(
  query: string,
  limit = 12
): Promise<YtMusicResult[]> {
  const cleanQuery = query.trim().slice(0, 120);
  if (!cleanQuery) return [];

  const yt = await getInnertube();
  const results: YtMusicResult[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: YtMusicResult | null) => {
    if (!item || seen.has(item.videoId)) return;
    seen.add(item.videoId);
    results.push(item);
  };

  try {
    const musicSearch = await yt.music.search(cleanQuery);
    const sections = (musicSearch.contents ?? []) as unknown as Array<Record<string, unknown>>;
    for (const section of sections) {
      if (section.type === 'MusicCardShelf') {
        const direct = parseMusicItem(section);
        pushUnique(direct);
        if (section.header && typeof section.header === 'object') {
          pushUnique(parseMusicItem(section.header as Record<string, unknown>));
        }
      }
      const contents = section.contents;
      if (Array.isArray(contents)) {
        for (const entry of contents) {
          if (entry && typeof entry === 'object') {
            pushUnique(parseMusicItem(entry as Record<string, unknown>));
          }
        }
      }
      if (results.length >= limit) break;
    }
  } catch {
    // Fallback to standard YouTube video search below
  }

  if (results.length < 3) {
    try {
      const ytSearch = await yt.search(cleanQuery, { type: 'video' });
      const videos = (ytSearch.videos ?? []) as unknown as Array<Record<string, unknown>>;
      for (const vid of videos) {
        pushUnique(parseMusicItem(vid));
        if (results.length >= limit) break;
      }
    } catch {
      // ignore fallback failure if we already have results
    }
  }

  return results.slice(0, limit);
}

export interface DownloadedYtAudio {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  thumbnailUrl: string | null;
}

export async function downloadYouTubeMusicAudio(
  videoId: string
): Promise<DownloadedYtAudio> {
  const cleanId = videoId.trim();
  if (!VIDEO_ID_REGEX.test(cleanId)) {
    throw new Error('INVALID_VIDEO_ID');
  }

  const yt = await getInnertube();
  const clients: Array<'IOS' | 'ANDROID' | 'YTMUSIC' | 'WEB'> = [
    'IOS',
    'ANDROID',
    'YTMUSIC',
    'WEB',
  ];

  let sawBotCheck = false;
  let lastError: string | null = null;

  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(cleanId, { client });
      const status = info.playability_status?.status;
      const reason = String(info.playability_status?.reason ?? '');

      if (status && status !== 'OK') {
        if (
          status === 'LOGIN_REQUIRED' ||
          /sign in|bot|confirm you/i.test(reason)
        ) {
          sawBotCheck = true;
        }
        lastError = reason || status;
        continue;
      }

      const chosenFormat = info.chooseFormat?.({
        type: 'audio',
        quality: 'best',
        format: 'any',
      });
      const mimeRaw = String(chosenFormat?.mime_type ?? 'audio/mp4');
      const mimeType = mimeRaw.split(';')[0].trim().toLowerCase() || 'audio/mp4';
      const ext = mimeType.includes('webm')
        ? '.webm'
        : mimeType.includes('ogg')
          ? '.ogg'
          : mimeType.includes('mpeg')
            ? '.mp3'
            : '.m4a';

      const stream =
        typeof (info as { download?: unknown }).download === 'function'
          ? await (
              info as unknown as {
                download: (opts: {
                  type: 'audio';
                  quality: 'best';
                  format: 'any';
                }) => Promise<ReadableStream<Uint8Array>>;
              }
            ).download({
              type: 'audio',
              quality: 'best',
              format: 'any',
            })
          : await yt.download(cleanId, {
              type: 'audio',
              quality: 'best',
              format: 'any',
              client,
            });

      const reader = stream.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      const deadline = Date.now() + DOWNLOAD_TIMEOUT_MS;

      try {
        while (true) {
          const remainingMs = deadline - Date.now();
          if (remainingMs <= 0) {
            await reader.cancel().catch(() => undefined);
            throw new Error('YTM_TIMEOUT');
          }
          let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
          const readResult = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) => {
              timeoutHandle = setTimeout(() => reject(new Error('YTM_TIMEOUT')), remainingMs);
            }),
          ]).finally(() => {
            if (timeoutHandle) clearTimeout(timeoutHandle);
          });
          const { done, value } = readResult;
          if (done) break;
          if (value && value.byteLength > 0) {
            total += value.byteLength;
            if (total > MAX_YTM_DOWNLOAD_BYTES) {
              await reader.cancel().catch(() => undefined);
              throw new Error('FILE_TOO_LARGE');
            }
            chunks.push(value);
          }
        }
      } catch (readErr) {
        await reader.cancel().catch(() => undefined);
        throw readErr;
      } finally {
        reader.releaseLock();
      }

      if (total <= 0) {
        lastError = 'EMPTY_STREAM';
        continue;
      }

      const basic = info.basic_info;
      const title = extractText(basic?.title) || cleanId;
      const artist = extractText(basic?.author) || 'YouTube Music';
      const duration =
        typeof basic?.duration === 'number' && Number.isFinite(basic.duration)
          ? Math.max(0, Math.round(basic.duration))
          : 0;
      const thumbnailUrl = pickBestThumb(basic?.thumbnail);

      return {
        buffer: Buffer.concat(chunks),
        mimeType,
        fileName: `${artist} - ${title}${ext}`.replace(/[\\/:*?"<>|]/g, '_'),
        title,
        artist,
        album: '',
        duration,
        thumbnailUrl,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'FILE_TOO_LARGE' || msg === 'YTM_TIMEOUT') {
        throw err;
      }
      if (/login_required|sign in|bot|confirm you/i.test(msg)) {
        sawBotCheck = true;
      }
      lastError = msg;
    }
  }

  if (sawBotCheck) {
    throw new Error('YTM_BOT_CHECK');
  }
  console.error('[LiveMusic YTMusic] Download failed for', cleanId, lastError);
  throw new Error('YTM_DOWNLOAD_FAILED');
}
