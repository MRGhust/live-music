'use client';

import React, { useState } from 'react';
import { Crown, Globe, Loader2, Lock, Users, X } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import type { RoomControlMode, RoomSnapshot } from '@/lib/types';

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/[0.74] p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-modal relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 pb-safe sm:rounded-3xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 end-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <h3 className="text-lg font-bold text-white">{t.createRoom}</h3>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-white/75">
              {t.roomName}
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.roomNamePlaceholder}
              className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-white/75">
              {t.roomDesc}
            </label>
            <input
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.roomDescPlaceholder}
              className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
            />
          </div>

          {/* Control mode */}
          <div>
            <label className="mb-2 block text-xs font-medium text-white/75">
              {t.controlMode}
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setControlMode('collaborative')}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-start transition-all ${
                  controlMode === 'collaborative'
                    ? 'border-[#FA586A] bg-[#FA586A]/[0.14]'
                    : 'border-white/10 bg-white/[0.04] hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Users className="h-4 w-4 text-[#FA586A]" />
                  <span>{t.collaborative}</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-white/55">
                  {t.collaborativeDesc}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setControlMode('host_only')}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-start transition-all ${
                  controlMode === 'host_only'
                    ? 'border-[#FA586A] bg-[#FA586A]/[0.14]'
                    : 'border-white/10 bg-white/[0.04] hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Crown className="h-4 w-4 text-[#FFD60A]" />
                  <span>{t.hostOnly}</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-white/55">
                  {t.hostOnlyDesc}
                </p>
              </button>
            </div>
          </div>

          {/* Visibility */}
          <div>
            <label className="mb-2 block text-xs font-medium text-white/75">
              {t.visibility}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-all ${
                  isPublic
                    ? 'border-white bg-white text-black'
                    : 'border-white/[0.12] bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>{t.publicVisibility.split('(')[0].trim()}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-all ${
                  !isPublic
                    ? 'border-white bg-white text-black'
                    : 'border-white/[0.12] bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t.privateVisibility.split('(')[0].trim()}</span>
              </button>
            </div>
          </div>

          {/* Optional passcode */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-white/75">
              {t.roomPasscode}
            </label>
            <input
              type="text"
              dir="ltr"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={t.roomPasscodePlaceholder}
              className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/15 px-3.5 py-2.5 text-xs text-[#FFB4AE]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/[0.14]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-xl bg-[#FA233B] px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-[#FA233B]/30 hover:bg-[#ff3b52] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{t.create}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
