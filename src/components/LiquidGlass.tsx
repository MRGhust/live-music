'use client';

import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

type GlassEngine = 'chromium' | 'fallback';

const sdfCache = new Map<string, string>();
const MAX_CACHE_SIZE = 40;

/**
 * Generates a rounded-rectangle Signed Distance Field (SDF) displacement map
 * as a PNG data URL.
 *
 * Center pixels beyond `bevel` from the border are neutral rgb(128, 128, 128)
 * so text and controls in the center remain sharp with zero optical warp.
 * Near the rim (-bevel < sd <= 0), a raised-cosine lens profile encodes the
 * outward normal into R (X) and G (Y) channels for SVG feDisplacementMap.
 */
function buildRoundedRectSdfMap(
  width: number,
  height: number,
  radius: number,
  bevel: number
): string {
  const w = Math.max(24, Math.min(960, Math.round(width)));
  const h = Math.max(24, Math.min(720, Math.round(height)));
  const r = Math.max(0, Math.min(radius, Math.floor(Math.min(w, h) / 2)));
  const b = Math.max(4, Math.min(bevel, Math.floor(Math.min(w, h) / 2)));

  const key = `${w}x${h}_r${r}_b${b}`;
  const cached = sdfCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const halfW = w / 2;
  const halfH = h / 2;
  const bx = halfW - r;
  const by = halfH - r;

  for (let y = 0; y < h; y += 1) {
    const py = y + 0.5 - halfH;
    const ay = Math.abs(py) - by;
    const sy = py < 0 ? -1 : 1;

    for (let x = 0; x < w; x += 1) {
      const px = x + 0.5 - halfW;
      const ax = Math.abs(px) - bx;
      const sx = px < 0 ? -1 : 1;

      const ox = Math.max(ax, 0);
      const oy = Math.max(ay, 0);
      const outsideDist = Math.hypot(ox, oy);
      const insideDist = Math.min(Math.max(ax, ay), 0);
      const sd = outsideDist + insideDist - r;

      const idx = (y * w + x) * 4;

      if (sd <= -b || sd > 1.5) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }

      // Outward unit normal of rounded-rectangle SDF
      let nx = 0;
      let ny = 0;
      if (ox > 0 || oy > 0) {
        const len = outsideDist || 1;
        nx = (ox / len) * sx;
        ny = (oy / len) * sy;
      } else if (ax > ay) {
        nx = sx;
      } else {
        ny = sy;
      }

      // Smooth optical lens curvature concentrated near the rim
      const t = Math.max(0, Math.min(1, 1 + sd / b)); // 0 deep inside bevel -> 1 at edge
      const mag = Math.pow(Math.sin(t * Math.PI * 0.5), 1.65);

      data[idx] = Math.max(0, Math.min(255, Math.round(128 + nx * mag * 127)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * mag * 127)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const uri = canvas.toDataURL('image/png');
  if (sdfCache.size >= MAX_CACHE_SIZE) {
    const firstKey = sdfCache.keys().next().value;
    if (firstKey) sdfCache.delete(firstKey);
  }
  sdfCache.set(key, uri);
  return uri;
}

function detectEngine(): GlassEngine {
  if (typeof window === 'undefined') return 'fallback';
  const ua = navigator.userAgent || '';
  const isIOS = /iP(hone|ad|od)/.test(ua);
  const isWebKitOnly =
    isIOS || (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua));
  const isFirefox = /Firefox\//.test(ua);
  if (isWebKitOnly || isFirefox) return 'fallback';
  if (/Chrome|Chromium|Edg\//.test(ua) || 'chrome' in window) return 'chromium';
  return 'fallback';
}

export interface LiquidGlassProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** Corner radius in px (use 9999 for capsules; auto-clamped to half height in SDF) */
  radius?: number;
  /** Bevel width in px where optical refraction bends light near the rim */
  bevel?: number;
  /** Base SVG displacement scale in px (default 20) */
  strength?: number;
  /** Frosted micro-blur behind glass (default 10px) */
  frost?: number;
  /** Stronger contrast tint for modal sheets */
  strong?: boolean;
  /** Optional cover URL for viewport-aligned mirror refraction in Safari/Firefox */
  mirrorCoverUrl?: string | null;
  as?: 'div' | 'header' | 'nav' | 'section' | 'form';
  role?: string;
  'aria-label'?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
}

/**
 * Real optical Liquid Glass surface.
 *
 * Browser refraction matrix:
 * - Chromium (Chrome/Edge/Brave/Arc/Android): live `backdrop-filter: url(#sdf-lens)`
 *   bending DOM and album artwork directly behind the element with 3-channel RGB
 *   chromatic rim dispersion.
 * - Safari (WebKit) & Firefox (Gecko): neither supports `url()` inside `backdrop-filter`.
 *   When `mirrorCoverUrl` is supplied (Room stage controls), a viewport-aligned cover
 *   mirror layer inside the bar is refracted with standard SVG `filter: url(#sdf-lens)`
 *   (1x region). Over arbitrary scrolling lists without a mirror layer, falls back
 *   cleanly to frosted blur + directional specular rim.
 * - `prefers-reduced-transparency: reduce`: solid elevated surface, zero filter/blur.
 */
export const LiquidGlass = React.memo(function LiquidGlass({
  children,
  className = '',
  style,
  radius = 24,
  bevel = 16,
  strength = 26,
  frost = 4,
  strong = false,
  mirrorCoverUrl = null,
  as = 'div',
  role,
  'aria-label': ariaLabel,
  onClick,
}: LiquidGlassProps) {
  const reactId = useId();
  const filterId = useMemo(
    () => `lg-sdf-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [reactId]
  );

  const rootRef = useRef<HTMLElement | null>(null);
  const [engine, setEngine] = useState<GlassEngine>('fallback');
  const [reducedTransparency, setReducedTransparency] = useState(false);
  const [geom, setGeom] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [mapUri, setMapUri] = useState('');

  useEffect(() => {
    setEngine(detectEngine());
    const mq = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
    if (!mq) return;
    setReducedTransparency(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedTransparency(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || reducedTransparency) return;

    const update = () => {
      // Measure untransformed layout box so CSS scale animations (e.g. animate-sheet-enter)
      // never permanently shrink the SVG filter region, and ceil to 4px steps so right/bottom
      // edges are never clipped.
      const rawW = el.offsetWidth || el.getBoundingClientRect().width;
      const rawH = el.offsetHeight || el.getBoundingClientRect().height;
      const qw = Math.ceil(rawW / 4) * 4;
      const qh = Math.ceil(rawH / 4) * 4;
      if (qw < 24 || qh < 24) return;
      setGeom((prev) => (prev.w === qw && prev.h === qh ? prev : { w: qw, h: qh }));
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reducedTransparency]);

  useEffect(() => {
    if (reducedTransparency || geom.w < 24 || geom.h < 24) return;
    // Generate SDF map when Chromium live refraction OR mirror layer refraction is active
    if (engine !== 'chromium' && !mirrorCoverUrl) return;

    // Generate at 0.5x scale (max 360px) to cut canvas/PNG encode cost ~4x;
    // feImage stretches smoothly across the full filter region via preserveAspectRatio="none".
    const mapScale = Math.min(0.5, 360 / Math.max(geom.w, geom.h));
    const mw = Math.max(24, Math.round(geom.w * mapScale));
    const mh = Math.max(24, Math.round(geom.h * mapScale));
    const mr = Math.round(Math.min(radius, Math.min(geom.w, geom.h) / 2) * mapScale);
    const mb = Math.max(4, Math.round(bevel * mapScale));

    const uri = buildRoundedRectSdfMap(mw, mh, mr, mb);
    setMapUri(uri);
  }, [engine, geom.w, geom.h, radius, bevel, reducedTransparency, mirrorCoverUrl]);

  const hasValidGeom = geom.w >= 24 && geom.h >= 24;
  const useChromiumRefract =
    !reducedTransparency && engine === 'chromium' && hasValidGeom && Boolean(mapUri);
  const useMirrorRefract =
    !reducedTransparency &&
    engine === 'fallback' &&
    hasValidGeom &&
    Boolean(mirrorCoverUrl) &&
    Boolean(mapUri);

  const clampedRadius =
    radius >= 9999 ? '9999px' : `${radius}px`;

  const glassStyle: React.CSSProperties = reducedTransparency
    ? {
        borderRadius: clampedRadius,
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--hairline-strong)',
        boxShadow: 'var(--glass-shadow)',
        ...style,
      }
    : {
        borderRadius: clampedRadius,
        backgroundColor: strong ? 'var(--glass-tint-strong)' : 'var(--glass-tint)',
        border: '1px solid var(--glass-rim-stroke)',
        boxShadow:
          'var(--glass-shadow), inset 0 1px 0 var(--glass-rim-top), inset 0 -1px 0 var(--glass-rim-bottom)',
        backdropFilter: useChromiumRefract
          ? `url(#${filterId}) blur(${frost}px) saturate(142%)`
          : `blur(${Math.max(14, frost + 10)}px) saturate(160%)`,
        WebkitBackdropFilter: useChromiumRefract
          ? undefined
          : `blur(${Math.max(14, frost + 10)}px) saturate(160%)`,
        ...style,
      };

  const Tag = as as React.ElementType;

  return (
    <>
      {!reducedTransparency && mapUri && hasValidGeom && (useChromiumRefract || useMirrorRefract) && (
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          className="pointer-events-none fixed -left-[9999px] top-0"
          style={{ position: 'fixed', width: 0, height: 0, overflow: 'hidden' }}
        >
          <defs>
            <filter
              id={filterId}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={geom.w}
              height={geom.h}
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={mapUri}
                x={0}
                y={0}
                width={geom.w}
                height={geom.h}
                preserveAspectRatio="none"
                result="sdfMap"
              />
              {/* 3-channel RGB displacement for subtle chromatic dispersion at rim only */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="sdfMap"
                scale={-(strength + 4)}
                xChannelSelector="R"
                yChannelSelector="G"
                result="dispR"
              />
              <feColorMatrix
                in="dispR"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="chR"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="sdfMap"
                scale={-strength}
                xChannelSelector="R"
                yChannelSelector="G"
                result="dispG"
              />
              <feColorMatrix
                in="dispG"
                type="matrix"
                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="chG"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="sdfMap"
                scale={-(strength - 4)}
                xChannelSelector="R"
                yChannelSelector="G"
                result="dispB"
              />
              <feColorMatrix
                in="dispB"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                result="chB"
              />
              <feBlend in="chR" in2="chG" mode="screen" result="chRG" />
              <feBlend in="chRG" in2="chB" mode="screen" result="refracted" />
              <feColorMatrix in="refracted" type="saturate" values="1.12" />
            </filter>
          </defs>
        </svg>
      )}

      <Tag
        ref={rootRef}
        data-liquid-glass="true"
        role={role}
        aria-label={ariaLabel}
        onClick={onClick}
        className={`relative ${className}`}
        style={glassStyle}
      >
        {/* Safari / Firefox fallback refraction mirror over Room artwork canvas */}
        {useMirrorRefract && mirrorCoverUrl && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
            style={{
              borderRadius: clampedRadius,
              filter: `url(#${filterId})`,
              opacity: 0.28,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mirrorCoverUrl}
              alt=""
              className="h-full w-full scale-110 object-cover"
            />
          </div>
        )}
        {children}
      </Tag>
    </>
  );
});
