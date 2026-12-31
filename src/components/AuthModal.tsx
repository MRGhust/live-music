'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import type { PublicUser } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { LiquidGlass } from './LiquidGlass';
import { SlidingTabs } from './SlidingTabs';

const AVATAR_CHOICES = [
  '#C81E32',
  '#1F1F24',
  '#4A5568',
  '#2C5F5B',
  '#8C4A2F',
  '#4D465E',
  '#6E5C3E',
  '#2E4766',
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
    <LiquidGlass
      radius={24}
      bevel={18}
      strength={20}
      frost={14}
      strong
      className="animate-sheet-enter soft-scroll max-h-[92dvh] w-full max-w-md overflow-y-auto p-5 pb-safe sm:p-6"
    >
      {/* Start-aligned header — zero centered icon tile above heading */}
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="auth-modal-title" className="text-xl font-bold text-[var(--ink-primary)]">
            {t.authRequiredTitle}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {t.authRequiredDesc}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="pressable -m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {/* Liquid sliding mode switch */}
      <SlidingTabs
        ariaLabel={lang === 'fa' ? 'حالت ورود یا ثبت‌نام' : 'Authentication mode'}
        value={mode}
        onChange={(next) => {
          setMode(next);
          setErrorMsg(null);
        }}
        options={[
          { value: 'register', label: t.createAccount },
          { value: 'login', label: t.signIn },
        ]}
        className="mb-5"
      />

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="auth-username"
            className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
          >
            {t.username}
          </label>
          <input
            id="auth-username"
            type="text"
            dir="ltr"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t.usernamePlaceholder}
            required
            className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-displayname"
              className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
            >
              {t.displayName}
            </label>
            <input
              id="auth-displayname"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t.displayNamePlaceholder}
              className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="auth-password"
            className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
          >
            {t.password}
          </label>
          <input
            id="auth-password"
            type="password"
            dir="ltr"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.passwordPlaceholder}
            required
            className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {mode === 'register' && (
          <div>
            <span className="mb-1 block text-xs font-semibold text-[var(--ink-secondary)]">
              {t.avatarColor}
            </span>
            <div className="flex flex-wrap items-center">
              {AVATAR_CHOICES.map((color) => {
                const selected = avatarColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAvatarColor(color)}
                    aria-label={color}
                    aria-pressed={selected}
                    className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                  >
                    <span
                      className={`h-6 w-6 rounded-full transition-transform ${
                        selected
                          ? 'scale-110 ring-2 ring-[var(--ink-primary)] ring-offset-2 ring-offset-[var(--bg-elevated)]'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="pressable flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-fill)] text-sm font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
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
        className="pressable mt-3 flex h-11 w-full items-center justify-center rounded-full text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
      >
        {mode === 'login' ? t.needAccount : t.haveAccount}
      </button>
    </LiquidGlass>
  );
}

/**
 * Plain scrim overlay (NO backdrop-blur on parent) so LiquidGlass sheet
 * samples the actual page cleanly behind it.
 */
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
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-2 sm:items-center sm:p-4"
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
