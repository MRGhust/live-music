'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SlidingTabOption<T extends string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  badge?: number;
}

export function SlidingTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
  variant = 'subtle',
  compact = false,
  dirOverride,
}: {
  options: SlidingTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
  variant?: 'subtle' | 'bare' | 'accent';
  compact?: boolean;
  dirOverride?: 'ltr' | 'rtl';
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });
  const [stretching, setStretching] = useState(false);
  const prevIdxRef = useRef<number>(-1);

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  useLayoutEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const btn = buttonRefs.current[activeIdx];
      if (!container || !btn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      setIndicator({
        left: bRect.left - cRect.left,
        width: bRect.width,
        ready: true,
      });
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [activeIdx, options.length]);

  useEffect(() => {
    if (prevIdxRef.current !== -1 && prevIdxRef.current !== activeIdx) {
      setStretching(true);
      const timer = setTimeout(() => setStretching(false), 180);
      return () => clearTimeout(timer);
    }
    prevIdxRef.current = activeIdx;
    return undefined;
  }, [activeIdx]);

  const outerClasses =
    variant === 'bare'
      ? 'bg-transparent p-0'
      : 'bg-[var(--bg-subtle)] p-1 border border-[var(--hairline)]';

  const pillClasses =
    variant === 'accent'
      ? 'bg-[var(--accent-fill)]'
      : variant === 'bare'
        ? 'bg-[var(--bg-active)]'
        : 'bg-[var(--bg-elevated)] shadow-[0_1px_3px_rgba(0,0,0,0.14),0_0_0_1px_var(--hairline)]';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      dir={dirOverride}
      className={`relative flex items-center rounded-full ${outerClasses} ${className}`}
    >
      {/* Liquid sliding & subtly stretching active indicator */}
      {indicator.ready && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-0 rounded-full ${pillClasses}`}
          style={{
            width: `${indicator.width}px`,
            transform: `translate3d(${indicator.left}px, 0, 0) scaleX(${stretching ? 1.07 : 1})`,
            transition:
              'transform 280ms var(--spring-hero), width 240ms var(--spring-soft)',
          }}
        />
      )}

      {options.map((opt, idx) => {
        const selected = opt.value === value;
        const activeText =
          variant === 'accent' ? 'text-white' : 'text-[var(--ink-primary)]';
        const inactiveText = 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]';

        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={opt.ariaLabel}
            onClick={() => onChange(opt.value)}
            className={`pressable relative z-10 flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full font-semibold transition-colors ${
              compact ? 'px-2.5 text-[11px]' : 'px-3 text-xs'
            } ${selected ? activeText : inactiveText}`}
          >
            {opt.label}
            {typeof opt.badge === 'number' && opt.badge > 0 && (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--accent-fill)] px-1 text-[10px] font-bold text-white tabular-nums">
                {opt.badge > 9 ? '9+' : opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
