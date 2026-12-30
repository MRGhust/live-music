'use client';

import type { SVGProps } from 'react';
import {
  Flame,
  Headphones,
  Heart,
  Music2,
  Sparkles,
  ThumbsUp,
} from 'lucide-react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

export function LiveMusicLogo({
  size = 32,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[var(--hairline-strong)] bg-[#14080a] ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.25),
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="Live Music"
        width={size}
        height={size}
        className="h-full w-full object-cover"
        draggable={false}
      />
    </span>
  );
}

/**
 * Vector glyph renderer for reaction keys so zero raw OS emojis appear in toolbars,
 * while preserving exact reaction payload strings ('❤️', '🔥', '🎵', '✨', '👏', '🎧').
 */
export function ReactionGlyph({
  emoji,
  size = 18,
  className = '',
}: {
  emoji: string;
  size?: number;
  className?: string;
}) {
  const strokeWidth = 1.75;
  switch (emoji) {
    case '❤️':
      return <Heart width={size} height={size} strokeWidth={strokeWidth} className={className} />;
    case '🔥':
      return <Flame width={size} height={size} strokeWidth={strokeWidth} className={className} />;
    case '🎵':
      return <Music2 width={size} height={size} strokeWidth={strokeWidth} className={className} />;
    case '✨':
      return <Sparkles width={size} height={size} strokeWidth={strokeWidth} className={className} />;
    case '👏':
      return <ThumbsUp width={size} height={size} strokeWidth={strokeWidth} className={className} />;
    case '🎧':
      return <Headphones width={size} height={size} strokeWidth={strokeWidth} className={className} />;
    default:
      return <Heart width={size} height={size} strokeWidth={strokeWidth} className={className} />;
  }
}

export function PlayIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M7.8 4.86c-.78-.45-1.8.11-1.8 1.01v12.26c0 .9 1.02 1.46 1.8 1.01l10.6-6.13a1.16 1.16 0 0 0 0-2.02L7.8 4.86Z" />
    </svg>
  );
}

export function PauseIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <rect x="6" y="4.5" width="4.4" height="15" rx="1.4" />
      <rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4" />
    </svg>
  );
}

export function ForwardIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M13 6.6c0-.8.92-1.26 1.56-.78l6.72 5.1c.52.4.52 1.18 0 1.58l-6.72 5.1c-.64.48-1.56.02-1.56-.78v-3.5l-6.44 4.28c-.66.44-1.56-.03-1.56-.83V7.23c0-.8.9-1.27 1.56-.83L13 10.68V6.6Z" />
    </svg>
  );
}

export function BackwardIcon({ size = 24, style, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
      style={{ transform: 'scaleX(-1)', ...(style ?? {}) }}
    >
      <path d="M13 6.6c0-.8.92-1.26 1.56-.78l6.72 5.1c.52.4.52 1.18 0 1.58l-6.72 5.1c-.64.48-1.56.02-1.56-.78v-3.5l-6.44 4.28c-.66.44-1.56-.03-1.56-.83V7.23c0-.8.9-1.27 1.56-.83L13 10.68V6.6Z" />
    </svg>
  );
}

export function ShuffleIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="m18 14 4 4-4 4" />
      <path d="m18 2 4 4-4 4" />
      <path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" />
      <path d="M2 6h1.972a4 4 0 0 1 3.6 2.2" />
      <path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" />
    </svg>
  );
}

export function RepeatIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

export function RepeatOneIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
      <path d="M11 10h1v4" />
    </svg>
  );
}

export function LyricsIcon({ size = 18, active = false, ...props }: IconProps & { active?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      {!active && (
        <>
          <path d="M8 9h8" />
          <path d="M8 13h5" />
        </>
      )}
    </svg>
  );
}

export function StarIcon({ size = 18, filled = false, ...props }: IconProps & { filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

export function VolumeIcon({ level, size = 18, ...props }: IconProps & { level: number }) {
  const muted = level <= 0;
  const high = level >= 0.5;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      {muted ? (
        <>
          <line x1="22" x2="16" y1="9" y2="15" />
          <line x1="16" x2="22" y1="9" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" opacity={high ? 1 : 0.25} />
        </>
      )}
    </svg>
  );
}

export function QueueIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M21 15V6" />
      <path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
      <path d="M12 12H3" />
      <path d="M16 6H3" />
      <path d="M12 18H3" />
    </svg>
  );
}
