'use client';

import React from 'react';
import Link from 'next/link';
import { Globe, LogOut, User as UserIcon } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { useAuth } from './AuthProvider';
import { LiveMusicLogo } from './icons/BitChordIcons';

export function HeaderBar({
  onOpenAuth,
  rightSlot,
}: {
  onOpenAuth?: () => void;
  rightSlot?: React.ReactNode;
}) {
  const { lang, setLang, t } = useLanguage();
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#08080a]/60 backdrop-blur-2xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center gap-2.5 transition-opacity hover:opacity-90 sm:gap-3"
        >
          <LiveMusicLogo size={34} className="sm:h-9 sm:w-9" />
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[14px] font-bold tracking-tight text-white sm:text-[15px]">
              {t.brandName}
            </span>
            <span className="hidden text-[11px] text-white/50 sm:block">
              {t.brandTagline}
            </span>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {rightSlot}

          {/* Compact Language Toggle */}
          <div
            className="glass-pill media-ltr flex h-8 items-center rounded-full p-0.5 text-[11px] font-semibold sm:h-9 sm:text-xs"
            role="group"
            aria-label="Language"
          >
            <Globe className="mx-1 hidden h-3.5 w-3.5 text-white/50 sm:block" />
            <button
              type="button"
              onClick={() => setLang('fa')}
              className={`min-w-[30px] rounded-full px-2.5 py-1 text-center transition-all ${
                lang === 'fa'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              فا
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-w-[30px] rounded-full px-2.5 py-1 text-center transition-all ${
                lang === 'en'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="glass-pill flex h-8 items-center gap-1.5 rounded-full p-1 pe-1 sm:h-9 sm:gap-2 sm:px-1.5 sm:pe-3">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-inner"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[110px] truncate text-xs font-medium text-white/90 sm:inline">
                  {user.displayName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                title={t.signOut}
                className="glass-pill flex h-8 w-8 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/15 hover:text-white sm:h-9 sm:w-9"
              >
                <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[11px] font-semibold text-black shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98] sm:h-9 sm:gap-2 sm:px-4 sm:text-xs"
            >
              <UserIcon className="h-3.5 w-3.5" />
              <span>{t.signIn}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
