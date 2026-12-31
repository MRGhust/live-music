'use client';

import React, { useEffect, useState } from 'react';
import { Crown, Globe, Loader2, Lock, Users, X } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import type { RoomControlMode, RoomSnapshot } from '@/lib/types';
import { LiquidGlass } from './LiquidGlass';
import { SlidingTabs } from './SlidingTabs';

export function CreateRoomModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (code: string) => void;
}) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [controlMode, setControlMode] = useState<RoomControlMode>('collaborative');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          isPublic,
          controlMode,
          passcode: passcode.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        room?: RoomSnapshot['room'];
        error?: string;
      };
      if (!res.ok || !data.room) {
        setErrorMsg(t.errors[data.error ?? 'NETWORK_ERROR'] ?? t.errors.NETWORK_ERROR);
        return;
      }
      setName('');
      setDescription('');
      setPasscode('');
      onCreated(data.room.code);
      onClose();
    } catch {
      setErrorMsg(t.errors.NETWORK_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-room-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-2 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <LiquidGlass
        radius={24}
        bevel={18}
        strength={20}
        frost={14}
        strong
        className="animate-sheet-enter soft-scroll max-h-[92dvh] w-full max-w-lg overflow-y-auto p-5 pb-safe sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h3 id="create-room-title" className="text-lg font-bold text-[var(--ink-primary)]">
            {t.createRoom}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="pressable -m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="create-room-name"
              className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
            >
              {t.roomName}
            </label>
            <input
              id="create-room-name"
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.roomNamePlaceholder}
              className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="create-room-desc"
              className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
            >
              {t.roomDesc}
            </label>
            <input
              id="create-room-desc"
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.roomDescPlaceholder}
              className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {/* Control mode */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-[var(--ink-secondary)]">
              {t.controlMode}
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setControlMode('collaborative')}
                aria-pressed={controlMode === 'collaborative'}
                className={`pressable flex flex-col items-start rounded-[14px] border p-3.5 text-start ${
                  controlMode === 'collaborative'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--hairline-strong)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                  <Users
                    className={`h-4 w-4 ${
                      controlMode === 'collaborative'
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span>{t.collaborative}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                  {t.collaborativeDesc}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setControlMode('host_only')}
                aria-pressed={controlMode === 'host_only'}
                className={`pressable flex flex-col items-start rounded-[14px] border p-3.5 text-start ${
                  controlMode === 'host_only'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--hairline-strong)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                  <Crown
                    className={`h-4 w-4 ${
                      controlMode === 'host_only'
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span>{t.hostOnly}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                  {t.hostOnlyDesc}
                </p>
              </button>
            </div>
          </div>

          {/* Visibility */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-[var(--ink-secondary)]">
              {t.visibility}
            </span>
            <SlidingTabs
              ariaLabel={t.visibility}
              value={isPublic ? 'public' : 'private'}
              onChange={(next) => setIsPublic(next === 'public')}
              options={[
                {
                  value: 'public',
                  label: (
                    <>
                      <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{t.publicVisibility.split('(')[0].trim()}</span>
                    </>
                  ),
                },
                {
                  value: 'private',
                  label: (
                    <>
                      <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{t.privateVisibility.split('(')[0].trim()}</span>
                    </>
                  ),
                },
              ]}
            />
          </div>

          {/* Optional passcode */}
          <div>
            <label
              htmlFor="create-room-passcode"
              className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
            >
              {t.roomPasscode}
            </label>
            <input
              id="create-room-passcode"
              type="text"
              dir="ltr"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={t.roomPasscodePlaceholder}
              className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="pressable h-11 rounded-full border border-[var(--hairline-strong)] px-5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="pressable flex h-11 items-center gap-2 rounded-full bg-[var(--accent-fill)] px-6 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{t.create}</span>
            </button>
          </div>
        </form>
      </LiquidGlass>
    </div>
  );
}
