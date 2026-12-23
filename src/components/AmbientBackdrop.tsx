'use client';

import React, { useEffect, useState } from 'react';

interface Palette {
  primary: string;
  secondary: string;
  accent: string;
}

const DEFAULT_PALETTE: Palette = {
  primary: 'rgb(156, 26, 48)',
  secondary: 'rgb(96, 36, 28)',
  accent: 'rgb(214, 62, 74)',
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seedPalette(seed: string): Palette {
  // Keep cinema fallback strictly in warm crimson, rose-amber, and deep slate hues
  const presets: Palette[] = [
    { primary: 'rgb(148, 24, 46)', secondary: 'rgb(88, 34, 24)', accent: 'rgb(212, 64, 78)' },
    { primary: 'rgb(138, 30, 52)', secondary: 'rgb(34, 48, 72)', accent: 'rgb(206, 76, 62)' },
    { primary: 'rgb(122, 32, 36)', secondary: 'rgb(64, 42, 34)', accent: 'rgb(198, 92, 54)' },
    { primary: 'rgb(34, 64, 88)', secondary: 'rgb(128, 28, 46)', accent: 'rgb(88, 134, 168)' },
  ];
  return presets[hashSeed(seed) % presets.length];
}

function saturateRgb(r: number, g: number, b: number, factor = 1.25): string {
  const avg = (r + g + b) / 3;
  const nr = Math.min(255, Math.max(0, Math.round(avg + (r - avg) * factor)));
  const ng = Math.min(255, Math.max(0, Math.round(avg + (g - avg) * factor)));
  const nb = Math.min(255, Math.max(0, Math.round(avg + (b - avg) * factor)));
  const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
  const scale = lum > 148 ? 148 / lum : lum < 44 ? 1.15 : 1;
  return `rgb(${Math.min(255, Math.round(nr * scale))}, ${Math.min(255, Math.round(ng * scale))}, ${Math.min(255, Math.round(nb * scale))})`;
}

export function AmbientBackdrop({
  coverUrl,
  seed = 'live-music',
  intense = false,
}: {
  coverUrl?: string | null;
  seed?: string;
  intense?: boolean;
}) {
  const [palette, setPalette] = useState<Palette>(() =>
    coverUrl ? DEFAULT_PALETTE : seedPalette(seed)
  );

  useEffect(() => {
    if (!coverUrl) {
      setPalette(seedPalette(seed));
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets: Array<{ r: number; g: number; b: number; w: number }> = [];
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const weight = 0.25 + sat * 2.2;
          buckets.push({ r, g, b, w: weight });
        }

        if (buckets.length < 10) return;
        const sampleSlice = (startFrac: number, endFrac: number) => {
          const s = Math.floor(buckets.length * startFrac);
          const e = Math.max(s + 1, Math.floor(buckets.length * endFrac));
          let rs = 0;
          let gs = 0;
          let bs = 0;
          let ws = 0;
          for (let i = s; i < e; i += 1) {
            rs += buckets[i].r * buckets[i].w;
            gs += buckets[i].g * buckets[i].w;
            bs += buckets[i].b * buckets[i].w;
            ws += buckets[i].w;
          }
          return saturateRgb(rs / ws, gs / ws, bs / ws, 1.35);
        };

        setPalette({
          primary: sampleSlice(0, 0.38),
          secondary: sampleSlice(0.32, 0.72),
          accent: sampleSlice(0.65, 1),
        });
      } catch {
        setPalette(seedPalette(seed));
      }
    };
    img.onerror = () => {
      if (!cancelled) setPalette(seedPalette(seed));
    };
    img.src = coverUrl;

    return () => {
      cancelled = true;
    };
  }, [coverUrl, seed]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#08080a]"
    >
      <div
        className="ambient-orb animate-ambient-a"
        style={{
          width: intense ? '72vw' : '60vw',
          height: intense ? '72vw' : '60vw',
          maxWidth: 980,
          maxHeight: 980,
          top: '-22%',
          left: '-14%',
          background: palette.primary,
          opacity: intense ? 0.56 : 0.38,
        }}
      />
      <div
        className="ambient-orb animate-ambient-b"
        style={{
          width: intense ? '64vw' : '54vw',
          height: intense ? '64vw' : '54vw',
          maxWidth: 880,
          maxHeight: 880,
          bottom: '-24%',
          right: '-14%',
          background: palette.secondary,
          opacity: intense ? 0.52 : 0.34,
        }}
      />
      <div
        className="ambient-orb animate-ambient-a"
        style={{
          width: '46vw',
          height: '46vw',
          maxWidth: 680,
          maxHeight: 680,
          top: '32%',
          left: '40%',
          background: palette.accent,
          opacity: intense ? 0.3 : 0.18,
          animationDuration: '30s',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(8,8,10,0.08) 0%, rgba(8,8,10,0.78) 100%)',
        }}
      />
      <div className="grain-overlay absolute inset-0" />
    </div>
  );
}
