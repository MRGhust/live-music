'use client';

import React from 'react';
import Link from 'next/link';
import { LogOut, Moon, Sun, User as UserIcon } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useAuth } from './AuthProvider';
import { LiveMusicLogo } from './icons/BitChordIcons';
import { LiquidGlass } from './LiquidGlass';

/**
 * Lobby floating navigation capsule (Liquid Glass surface #1).
 * Not nested inside any ancestor with opacity, filter, or backdrop-filter.
 */
export function HeaderBar({
  onOpenAuth,
  rightSlot,
}: {
  onOpenAuth?: () => void;
  rightSlot?: React.ReactNode;
}) {
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();

  return (
    <div className="sticky top-3 z-30 mx-auto w-full max-w-6xl px-3 sm:top-4 sm:px-6">
      <LiquidGlass
        as="header"
        radius={9999}
        bevel={14}
        strength={24}
        frost={4}
        className="flex items-center justify-between gap-2 p-1.5"
      >
        <Link
          href="/"
          className="pressable flex min-h-[44px] min-w-0 shrink items-center gap-2 rounded-full ps-1.5 pe-2.5 hover:bg-[var(--bg-hover)] sm:gap-2.5 sm:ps-2 sm:pe-3"
        >
          <LiveMusicLogo size={30} />
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[13px] font-bold text-[var(--ink-primary)] sm:text-[15px]">
              {t.brandName}
            </span>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {rightSlot}

          {/* Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t.toggleTheme}
            title={theme === 'dark' ? t.themeLight : t.themeDark}
            className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} />
            ) : (
              <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} />
            )}
          </button>

          {/* Single compact 44px Language Toggle on mobile (< sm) */}
          <button
            type="button"
            onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
            aria-label={lang === 'fa' ? 'تغییر زبان' : 'Switch language'}
            className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--ink-primary)] sm:hidden"
          >
            {lang === 'fa' ? 'EN' : 'فا'}
          </button>

          {/* Desktop Segmented Language Toggle (>=44x44px hit areas) */}
          <div
            className="media-ltr hidden shrink-0 items-center rounded-full bg-[var(--bg-subtle)] p-0.5 text-xs font-semibold sm:flex"
            role="group"
            aria-label={lang === 'fa' ? 'زبان' : 'Language'}
          >
            <button
              type="button"
              onClick={() => setLang('fa')}
              aria-pressed={lang === 'fa'}
              className={`pressable flex h-11 min-w-[44px] items-center justify-center rounded-full px-2.5 transition-colors ${
                lang === 'fa'
                  ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.14)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              فا
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
              className={`pressable flex h-11 min-w-[44px] items-center justify-center rounded-full px-2.5 transition-colors ${
                lang === 'en'
                  ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.14)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              EN
            </button>
          </div>

          {user ? (
            <div className="flex shrink-0 items-center gap-1">
              <div className="flex h-11 items-center gap-2 rounded-full bg-[var(--bg-subtle)] ps-1.5 pe-1.5 sm:pe-3.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[110px] truncate text-xs font-semibold text-[var(--ink-primary)] sm:inline">
                  {user.displayName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={t.signOut}
                title={t.signOut}
                className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <LogOut className="h-[18px] w-[18px] rtl:-scale-x-100" strokeWidth={1.75} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-3.5 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90 sm:gap-2 sm:px-4"
            >
              <UserIcon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="whitespace-nowrap">{t.signIn}</span>
            </button>
          )}
        </div>
      </LiquidGlass>
    </div>
  );
}
