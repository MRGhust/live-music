import type { LrcLine } from './types';

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIME_REGEX = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;
const OFFSET_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const META_REGEX = /^\[(ar|ti|al|au|by|length|re|ve|id|tool|encoding):.*\]$/i;
const RTL_CHAR_REGEX = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const LATIN_CHAR_REGEX = /[A-Za-z]/;

export function isRtlText(text: string): boolean {
  if (!text) return false;
  const rtlMatch = text.match(/[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/g);
  const ltrMatch = text.match(/[A-Za-z]/g);
  const rtlCount = rtlMatch ? rtlMatch.length : 0;
  const ltrCount = ltrMatch ? ltrMatch.length : 0;
  if (rtlCount === 0) return false;
  if (ltrCount === 0) return true;
  return rtlCount >= ltrCount * 0.5 || RTL_CHAR_REGEX.test(text.trimStart().slice(0, 4)) && !LATIN_CHAR_REGEX.test(text.trimStart().slice(0, 1));
}

function stripInlineWordTimestamps(line: string): string {
  return line
    .replace(WORD_TIME_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface ParsedLrcLine extends LrcLine {
  isRtl?: boolean;
}

const SYNCED_LINE_FAST_REGEX = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]\s*\S/;

export function parseLrc(raw: string | null | undefined): { synced: boolean; lines: ParsedLrcLine[] } {
  if (!raw || !raw.trim()) {
    return { synced: false, lines: [] };
  }

  const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let offsetSec = 0;
  const timedLines: ParsedLrcLine[] = [];
  const plainLines: ParsedLrcLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_REGEX);
    if (offsetMatch) {
      const parsedOffset = Number(offsetMatch[1]);
      if (Number.isFinite(parsedOffset)) {
        offsetSec = parsedOffset / 1000;
      }
      continue;
    }

    if (META_REGEX.test(trimmed)) {
      continue;
    }

    const matches = Array.from(trimmed.matchAll(TIMESTAMP_REGEX));
    if (matches.length > 0) {
      const cleanedText = stripInlineWordTimestamps(
        trimmed.replace(TIMESTAMP_REGEX, '')
      );
      const lineIsRtl = cleanedText ? isRtlText(cleanedText) : false;
      for (const m of matches) {
        const min = Number(m[1]);
        const sec = Number(m[2]);
        const fracRaw = m[3] ?? '0';
        const frac =
          fracRaw.length === 3
            ? Number(fracRaw) / 1000
            : Number(fracRaw) / Math.pow(10, fracRaw.length);
        const timeSec = Math.max(0, min * 60 + sec + frac + offsetSec);
        if (cleanedText) {
          timedLines.push({ timeSec, text: cleanedText, isRtl: lineIsRtl });
        } else {
          // Preserve empty timestamp markers so UI can recognize instrumental pauses
          timedLines.push({ timeSec, text: '', isInstrumental: true, isRtl: false });
        }
      }
    } else {
      const cleaned = stripInlineWordTimestamps(trimmed);
      if (cleaned) {
        plainLines.push({ timeSec: -1, text: cleaned, isRtl: isRtlText(cleaned) });
      }
    }
  }

  if (timedLines.some((l) => !l.isInstrumental && l.text)) {
    timedLines.sort((a, b) => a.timeSec - b.timeSec);
    // Collapse consecutive empty instrumental markers and compute gapBeforeSec
    const result: ParsedLrcLine[] = [];
    for (let i = 0; i < timedLines.length; i += 1) {
      const line = timedLines[i];
      if (line.isInstrumental) {
        // Keep only if it marks a gap before a non-empty lyric
        const nextReal = timedLines.slice(i + 1).find((x) => !x.isInstrumental);
        const prev = result[result.length - 1];
        if (nextReal && nextReal.timeSec - line.timeSec >= 8 && (!prev || !prev.isInstrumental)) {
          result.push(line);
        }
        continue;
      }
      const prev = result[result.length - 1];
      const gapBeforeSec = prev ? Math.max(0, line.timeSec - prev.timeSec) : line.timeSec;
      result.push({ ...line, gapBeforeSec });
    }
    return { synced: true, lines: result };
  }

  return { synced: false, lines: plainLines };
}

export function findActiveLyricIndex(
  lines: LrcLine[],
  positionSec: number,
  offsetSec = 0
): number {
  if (lines.length === 0) return -1;
  if (lines[0].timeSec < 0) return -1;
  const adjustedPos = positionSec + offsetSec + 0.08;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeSec <= adjustedPos) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export function isSyncedLrc(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return SYNCED_LINE_FAST_REGEX.test(raw);
}

export function formatLrcPreview(raw: string | null | undefined, maxLines = 2): string {
  const parsed = parseLrc(raw);
  return parsed.lines
    .filter((l) => !l.isInstrumental && l.text)
    .slice(0, maxLines)
    .map((l) => l.text)
    .join(' / ');
}

export { isRtlText as isRtlLyricLine };
