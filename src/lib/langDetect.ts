import type { AppLang } from './types';

export function detectLangFromList(
  langs: readonly string[] | null | undefined
): AppLang {
  if (!langs || langs.length === 0) return 'en';
  for (const raw of langs) {
    if (!raw) continue;
    const norm = raw.trim().toLowerCase();
    if (norm.startsWith('fa') || norm.startsWith('prs') || norm.startsWith('per')) {
      return 'fa';
    }
    if (norm.startsWith('en')) {
      return 'en';
    }
  }
  return 'en';
}

export function parseAcceptLanguage(header: string | null | undefined): AppLang {
  if (!header || !header.trim()) return 'en';
  const weighted = header
    .split(',')
    .map((entry, idx) => {
      const parts = entry.trim().split(';');
      const code = parts[0]?.trim() ?? '';
      let q = 1;
      for (const p of parts.slice(1)) {
        const m = p.trim().match(/^q\s*=\s*([0-9.]+)$/i);
        if (m) {
          const parsed = Number(m[1]);
          if (Number.isFinite(parsed)) {
            q = parsed;
          }
        }
      }
      return { code, q, idx };
    })
    .filter((x) => x.code.length > 0 && x.q > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.idx - b.idx));

  return detectLangFromList(weighted.map((x) => x.code));
}
