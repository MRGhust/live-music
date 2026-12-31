'use client';

import React from 'react';

/**
 * Editorial studio backdrop.
 *
 * - Lobby (`roomStage = false`): calm matte pressing-paper (light) or
 *   anodized obsidian (dark) with ultra-subtle paper grain. Zero blurred color blobs.
 * - Room Stage (`roomStage = true`): when album artwork is available, renders
 *   cropped architectural planes of the actual cover (preserving sharp color edges
 *   for optical liquid-glass refraction behind floating controls) veiled under a
 *   theme-calibrated scrim for >= 4.5:1 foreground contrast. When idle, shows
 *   subtle concentric vinyl groove hairlines.
 */
export const AmbientBackdrop = React.memo(function AmbientBackdrop({
  coverUrl,
  roomStage = false,
}: {
  coverUrl?: string | null;
  seed?: string;
  intense?: boolean;
  roomStage?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[var(--bg-canvas)]"
    >
      {roomStage && coverUrl ? (
        <>
          {/* Cropped album-sleeve tonal planes so LiquidGlass refracts real edges */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverUrl}
            alt=""
            className="absolute -top-[16%] -start-[10%] h-[80vh] w-[76vw] max-w-[1020px] object-cover opacity-55 blur-[14px] saturate-[1.3]"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverUrl}
            alt=""
            className="absolute -bottom-[18%] -end-[10%] h-[74vh] w-[66vw] max-w-[900px] rotate-180 object-cover opacity-45 blur-[18px] saturate-[1.3]"
          />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: 'var(--stage-scrim)' }}
          />
        </>
      ) : roomStage ? (
        <svg
          className="absolute inset-0 h-full w-full opacity-55"
          viewBox="0 0 1200 900"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <circle cx="380" cy="450" r="240" stroke="var(--hairline)" strokeWidth="1" />
          <circle cx="380" cy="450" r="340" stroke="var(--hairline)" strokeWidth="1" />
          <circle cx="380" cy="450" r="460" stroke="var(--hairline)" strokeWidth="1" />
          <circle cx="380" cy="450" r="600" stroke="var(--hairline)" strokeWidth="1" />
        </svg>
      ) : null}

      <div className="grain-overlay absolute inset-0" />
    </div>
  );
});
