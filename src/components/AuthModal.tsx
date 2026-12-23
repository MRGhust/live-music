'use client';

import React, { useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import type { PublicUser } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { LiveMusicLogo } from './icons/BitChordIcons';

const AVATAR_CHOICES = [
  '#FA586A',
  '#0A84FF',
  '#FF6B35',
  '#30D158',
  '#FF9F0A',
  '#64D2FF',
  '#FF375F',
  '#FFD60A',
];

export function AuthCard({
  onSuccess,
  initialMode = 'register',
  onClose,
}: {
  onSuccess?: (user: PublicUser) => void;
  initialMode?: 'login' | 'register';
  onClose?: () => void;
}) {
  const { lang, t } = useLanguage();
  const { setUser } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_CHOICES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { username, password }
          : { username, displayName: displayName || username, password, avatarColor, lang };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        const key = data.error ?? 'NETWORK_ERROR';
        setErrorMsg(t.errors[key] ?? t.errors.NETWORK_ERROR);
        return;
      }

      setUser(data.user);
      onSuccess?.(data.user);
    } catch {
      setErrorMsg(t.errors.NETWORK_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="glass-modal relative w-full max-w-md rounded-t-3xl p-5 pb-safe sm:rounded-3xl sm:p-7">
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 end-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      <div className="mb-6 flex flex-col items-center text-center">
        <LiveMusicLogo size={56} />
        <h2 className="mt-4 text-xl font-bold text-white">{t.authRequiredTitle}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-white/60">
          {t.authRequiredDesc}
        </p>
      </div>

      {/* Mode segmented switch */}
      <div className="mb-5 grid grid-cols-2 rounded-2xl bg-white/[0.07] p-1">
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setErrorMsg(null);
          }}
          className={`rounded-xl py-2 text-xs font-semibold transition-all ${
            mode === 'register'
              ? 'bg-white text-black shadow-sm'
              : 'text-white/65 hover:text-white'
          }`}
        >
          {t.createAccount}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setErrorMsg(null);
          }}
          className={`rounded-xl py-2 text-xs font-semibold transition-all ${
            mode === 'login'
              ? 'bg-white text-black shadow-sm'
              : 'text-white/65 hover:text-white'
          }`}
        >
          {t.signIn}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-white/75">
            {t.username}
          </label>
          <input
            type="text"
            dir="ltr"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t.usernamePlaceholder}
            required
            className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 transition-colors focus:border-[#FA586A] focus:bg-white/[0.09] focus:outline-none"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-white/75">
              {t.displayName}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t.displayNamePlaceholder}
              className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 transition-colors focus:border-[#FA586A] focus:bg-white/[0.09] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-white/75">
            {t.password}
          </label>
          <input
            type="password"
            dir="ltr"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.passwordPlaceholder}
            required
            className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 transition-colors focus:border-[#FA586A] focus:bg-white/[0.09] focus:outline-none"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label className="mb-2 block text-xs font-medium text-white/75">
              {t.avatarColor}
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              {AVATAR_CHOICES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAvatarColor(color)}
                  className={`h-7 w-7 rounded-full transition-transform ${
                    avatarColor === color
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#18181c]'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={color}
                />
              ))}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/15 px-3.5 py-2.5 text-xs text-[#FFB4AE]">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FA233B] py-3 text-sm font-semibold text-white shadow-lg shadow-[#FA233B]/30 transition-all hover:bg-[#ff3b52] active:scale-[0.99] disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{mode === 'login' ? t.signIn : t.createAccount}</span>
        </button>
      </form>

      <button
        type="button"
        onClick={() => {
          setMode(mode === 'login' ? 'register' : 'login');
          setErrorMsg(null);
        }}
        className="mt-4 w-full text-center text-xs text-white/55 transition-colors hover:text-white"
      >
        {mode === 'login' ? t.needAccount : t.haveAccount}
      </button>
    </div>
  );
}

export function AuthModal({
  open,
  onClose,
  onSuccess,
  initialMode = 'register',
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: (user: PublicUser) => void;
  initialMode?: 'login' | 'register';
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <AuthCard
        initialMode={initialMode}
        onClose={onClose}
        onSuccess={(u) => {
          onSuccess?.(u);
          onClose();
        }}
      />
    </div>
  );
}
