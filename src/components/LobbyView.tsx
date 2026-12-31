'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  Disc3,
  Lock,
  Music,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { isSyncedLrc } from '@/lib/lrc';
import type { RoomSummary, Track } from '@/lib/types';
import { pushWithTransition } from '@/lib/viewTransition';
import { AddMusicModal } from './AddMusicModal';
import { AmbientBackdrop } from './AmbientBackdrop';
import { AuthModal } from './AuthModal';
import { useAuth } from './AuthProvider';
import { CreateRoomModal } from './CreateRoomModal';
import { HeaderBar } from './HeaderBar';
import { LyricsIcon } from './icons/BitChordIcons';

function formatDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function LobbyView() {
  const router = useRouter();
  const { dir, t } = useLanguage();
  const { user } = useAuth();

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomsError, setRoomsError] = useState(false);
  const [loadingTracks, setLoadingTracks] = useState(true);
  const [tracksError, setTracksError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [joinCode, setJoinCode] = useState('');

  const [authOpen, setAuthOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [addMusicOpen, setAddMusicOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      if (!res.ok) {
        setRoomsError(true);
        return;
      }
      const data = (await res.json()) as { rooms: RoomSummary[] };
      setRooms(data.rooms ?? []);
      setRoomsError(false);
    } catch {
      setRoomsError(true);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const loadTracks = useCallback(async (q = '') => {
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await fetch(`/api/tracks${qs}`, { cache: 'no-store' });
      if (!res.ok) {
        setTracksError(true);
        return;
      }
      const data = (await res.json()) as { tracks: Track[] };
      setTracks(data.tracks ?? []);
      setTracksError(false);
    } catch {
      setTracksError(true);
    } finally {
      setLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    void loadTracks();
    const timer = setInterval(() => {
      void loadRooms();
    }, 8000);
    return () => clearInterval(timer);
  }, [loadRooms, loadTracks]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTracks(searchQuery);
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQuery, loadTracks]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    pushWithTransition(router, `/room/${clean}`);
  };

  const handleOpenCreate = () => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setCreateOpen(true);
  };

  const handleOpenUpload = () => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setAddMusicOpen(true);
  };

  const handleDeleteTrack = async (id: string) => {
    setDeleteError(null);
    try {
      const res = await fetch(`/api/tracks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setTracks((prev) => prev.filter((item) => item.id !== id));
      } else {
        setDeleteError(t.errors.FORBIDDEN ?? t.errors.NETWORK_ERROR);
      }
    } catch {
      setDeleteError(t.errors.NETWORK_ERROR);
    }
  };

  const JoinArrow = dir === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <div className="relative min-h-screen pb-16">
      <AmbientBackdrop />
      <HeaderBar onOpenAuth={() => setAuthOpen(true)} />

      <main className="relative z-10 mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
        {/* Asymmetric Editorial Hero — zero outer card, zero blur blob, zero pill badge */}
        <section className="grid grid-cols-1 gap-8 border-b border-[var(--hairline)] pb-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-end lg:gap-12 lg:pb-12">
          <div className="max-w-2xl">
            <h1 className="text-[2rem] font-bold leading-[1.2] text-[var(--ink-primary)] sm:text-[2.75rem] lg:text-[3.25rem]">
              {t.heroTitle}
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              {t.heroSubtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleOpenCreate}
                className="pressable inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--accent-fill)] px-6 text-sm font-semibold text-white hover:bg-[var(--accent-fill-hover)]"
              >
                <Plus className="h-4 w-4 shrink-0" strokeWidth={2} />
                <span>{t.createRoom}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenUpload}
                className="pressable inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[var(--hairline-strong)] bg-transparent px-5 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Upload className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{t.uploadMusic}</span>
              </button>
            </div>
          </div>

          {/* Recessed Room Code Entry (concentric outer 20px / inner 12px with 8px padding) */}
          <form
            onSubmit={handleJoinSubmit}
            className="w-full rounded-[20px] bg-[var(--bg-subtle)] p-2"
          >
            <label
              htmlFor="join-room-code"
              className="block px-2 pb-1.5 pt-1 text-xs font-semibold text-[var(--ink-secondary)]"
            >
              {t.joinRoom}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="join-room-code"
                type="text"
                dir="ltr"
                maxLength={10}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ABC123"
                autoComplete="off"
                className="mono-ltr h-11 min-w-0 flex-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--bg-elevated)] px-3.5 text-center text-sm font-semibold tracking-[0.18em] text-[var(--ink-primary)] uppercase placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!joinCode.trim()}
                aria-label={t.joinRoom}
                className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[var(--ink-primary)] text-[var(--bg-canvas)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <JoinArrow className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          </form>
        </section>

        {/* Live Public Rooms — Open Hairline Ledger (zero glass cards, zero nested boxes) */}
        <section className="mt-10 sm:mt-12">
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-bold text-[var(--ink-primary)] sm:text-xl">
              {t.publicRooms}
            </h2>
            <span className="mono-ltr text-xs font-medium text-[var(--ink-tertiary)]">
              {rooms.length}
            </span>
          </div>

          {loadingRooms ? (
            <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
              {[1, 2, 3].map((n) => (
                <div key={n} className="flex h-[80px] items-center gap-4 px-2">
                  <div className="h-14 w-14 shrink-0 animate-pulse rounded-[8px] bg-[var(--bg-subtle)]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-40 animate-pulse rounded bg-[var(--bg-subtle)]" />
                    <div className="h-3 w-56 max-w-full animate-pulse rounded bg-[var(--bg-subtle)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : roomsError ? (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 border-y border-[var(--hairline)] py-6 sm:flex-row sm:items-center"
            >
              <p className="text-sm text-[var(--ink-secondary)]">
                {t.errors.NETWORK_ERROR}
              </p>
              <button
                type="button"
                onClick={() => {
                  setLoadingRooms(true);
                  void loadRooms();
                }}
                className="pressable inline-flex h-11 items-center gap-2 rounded-full border border-[var(--hairline-strong)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{t.retry}</span>
              </button>
            </div>
          ) : rooms.length === 0 ? (
            <div className="flex flex-col items-start gap-3 border-y border-[var(--hairline)] py-10 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-[var(--ink-primary)]">
                  {t.noPublicRooms}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {t.noPublicRoomsDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="pressable inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-[var(--ink-primary)] px-5 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{t.createRoom}</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => pushWithTransition(router, `/room/${room.code}`)}
                  className="pressable group -mx-2 flex min-h-[80px] w-[calc(100%+16px)] items-center gap-3.5 rounded-[16px] px-2 py-3 text-start hover:bg-[var(--bg-hover)] sm:gap-4"
                >
                  {/* Album sleeve (shared-element View Transition target) */}
                  <div
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]"
                    style={{ viewTransitionName: `room-cover-${room.code}` }}
                  >
                    {room.currentTrack?.coverFile ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/tracks/${room.currentTrack.id}/cover?v=${encodeURIComponent(room.currentTrack.coverFile)}`}
                        alt={room.currentTrack.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                        <Disc3 className="h-6 w-6" strokeWidth={1.5} />
                      </div>
                    )}
                    {room.isPlaying && (
                      <div className="absolute inset-x-0 bottom-0 flex h-5 items-end justify-center gap-[2px] bg-gradient-to-t from-black/65 to-transparent pb-1">
                        <span className="eq-bar h-2.5 w-[2px] rounded-full bg-white" />
                        <span
                          className="eq-bar h-3.5 w-[2px] rounded-full bg-white"
                          style={{ animationDelay: '0.2s' }}
                        />
                        <span
                          className="eq-bar h-2 w-[2px] rounded-full bg-white"
                          style={{ animationDelay: '0.4s' }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Primary room & track metadata */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate text-[15px] font-semibold text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent)]">
                        {room.name}
                      </h3>
                      {room.hasPasscode && (
                        <Lock
                          className="h-3.5 w-3.5 shrink-0 text-[var(--ink-tertiary)]"
                          strokeWidth={1.75}
                        />
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[13px] text-[var(--ink-secondary)]">
                      {room.currentTrack ? (
                        <>
                          <bdi>{room.currentTrack.title}</bdi> — <bdi>{room.currentTrack.artist}</bdi>
                        </>
                      ) : (
                        room.description ||
                        `${t.hostLabel}: ${room.hostName} · ${room.queueCount} ${t.tracksInQueue}`
                      )}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--ink-tertiary)] sm:hidden">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            room.listenerCount > 0
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--ink-tertiary)]'
                          }`}
                        />
                        {room.listenerCount} {t.listeners}
                      </span>
                      <span className="mono-ltr text-[11px] font-medium">
                        {room.code}
                      </span>
                    </div>
                  </div>

                  {/* End-aligned tabular telemetry on tablet/desktop */}
                  <div className="hidden shrink-0 items-center gap-6 sm:flex">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                      {room.controlMode === 'host_only' ? (
                        <>
                          <Crown className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{t.hostOnly.split('(')[0].trim()}</span>
                        </>
                      ) : (
                        <>
                          <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{t.collaborative.split('(')[0].trim()}</span>
                        </>
                      )}
                    </span>

                    <span className="inline-flex min-w-[82px] items-center justify-end gap-1.5 text-xs text-[var(--ink-secondary)] tabular-nums">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          room.listenerCount > 0
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--ink-tertiary)]'
                        }`}
                      />
                      <span>
                        {room.listenerCount} {t.listeners}
                      </span>
                    </span>

                    <span className="mono-ltr w-[72px] text-end text-xs font-medium tracking-[0.08em] text-[var(--ink-secondary)]">
                      {room.code}
                    </span>

                    <JoinArrow
                      className="h-4 w-4 text-[var(--ink-tertiary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--ink-primary)] rtl:group-hover:-translate-x-0.5"
                      strokeWidth={1.75}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Hosted Music Library — Open 2-column Track Ledger */}
        <section className="mt-12 sm:mt-16">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-lg font-bold text-[var(--ink-primary)] sm:text-xl">
                {t.siteLibrary}
              </h2>
              <span className="mono-ltr text-xs font-medium text-[var(--ink-tertiary)]">
                {tracks.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:w-72">
                <Search
                  className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-tertiary)]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchLibrary}
                  aria-label={t.searchLibrary}
                  className="h-11 w-full rounded-full border border-[var(--hairline)] bg-[var(--bg-subtle)] ps-10 pe-4 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleOpenUpload}
                className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-[var(--hairline-strong)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">{t.uploadMusic}</span>
              </button>
            </div>
          </div>

          {deleteError && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-2 rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]"
            >
              <span>{deleteError}</span>
              <button
                type="button"
                onClick={() => setDeleteError(null)}
                className="pressable rounded-full px-2 py-1 text-xs font-semibold hover:bg-[var(--bg-hover)]"
              >
                {t.cancel}
              </button>
            </div>
          )}

          {loadingTracks ? (
            <div className="grid grid-cols-1 gap-x-8 border-t border-[var(--hairline)] lg:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="flex h-[68px] items-center gap-3 border-b border-[var(--hairline)] px-1"
                >
                  <div className="h-11 w-11 shrink-0 animate-pulse rounded-[8px] bg-[var(--bg-subtle)]" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-36 animate-pulse rounded bg-[var(--bg-subtle)]" />
                    <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-subtle)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : tracksError ? (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 border-y border-[var(--hairline)] py-6 sm:flex-row sm:items-center"
            >
              <p className="text-sm text-[var(--ink-secondary)]">
                {t.errors.NETWORK_ERROR}
              </p>
              <button
                type="button"
                onClick={() => {
                  setLoadingTracks(true);
                  void loadTracks(searchQuery);
                }}
                className="pressable inline-flex h-11 items-center gap-2 rounded-full border border-[var(--hairline-strong)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{t.retry}</span>
              </button>
            </div>
          ) : tracks.length === 0 ? (
            <div className="border-y border-[var(--hairline)] py-10">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {t.noTracksYet}
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
                {t.noTracksDesc}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-x-8 border-t border-[var(--hairline)] lg:grid-cols-2">
              {tracks.map((track) => {
                const hasSynced = isSyncedLrc(track.lrcLyrics);
                return (
                  <div
                    key={track.id}
                    className="flex min-h-[68px] items-center gap-3 border-b border-[var(--hairline)] py-2.5"
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
                      {track.coverFile ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/tracks/${track.id}/cover?v=${encodeURIComponent(track.coverFile)}`}
                          alt={track.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                          <Music className="h-4 w-4" strokeWidth={1.75} />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {track.title}
                        </p>
                        {track.lossless && (
                          <span className="mono-ltr shrink-0 rounded border border-[var(--hairline-strong)] px-1.5 py-0.5 text-[10px] font-medium uppercase text-[var(--ink-secondary)]">
                            {track.codec ?? 'FLAC'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                        <span className="truncate">{track.artist}</span>
                        {hasSynced && (
                          <span
                            title={t.syncedBadge}
                            className="inline-flex shrink-0 items-center text-[var(--accent)]"
                          >
                            <LyricsIcon size={12} active />
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="mono-ltr shrink-0 text-xs text-[var(--ink-tertiary)]">
                      {formatDuration(track.duration)}
                    </span>

                    {user && track.uploadedBy === user.id && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTrack(track.id)}
                        aria-label={t.deleteTrack}
                        title={t.deleteTrack}
                        className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-tertiary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
      <CreateRoomModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(code) => pushWithTransition(router, `/room/${code}`)}
      />
      <AddMusicModal
        open={addMusicOpen}
        onClose={() => setAddMusicOpen(false)}
        onTrackUploaded={(track) => setTracks((prev) => [track, ...prev])}
      />
    </div>
  );
}
