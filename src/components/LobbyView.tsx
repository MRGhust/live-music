'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  Disc3,
  Headphones,
  Lock,
  Music,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { isSyncedLrc } from '@/lib/lrc';
import type { RoomSummary, Track } from '@/lib/types';
import { AddMusicModal } from './AddMusicModal';
import { AmbientBackdrop } from './AmbientBackdrop';
import { AuthModal } from './AuthModal';
import { useAuth } from './AuthProvider';
import { CreateRoomModal } from './CreateRoomModal';
import { HeaderBar } from './HeaderBar';
import { LiveMusicLogo, LyricsIcon } from './icons/BitChordIcons';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [joinCode, setJoinCode] = useState('');

  const [authOpen, setAuthOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [addMusicOpen, setAddMusicOpen] = useState(false);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { rooms: RoomSummary[] };
        setRooms(data.rooms ?? []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const loadTracks = useCallback(async (q = '') => {
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await fetch(`/api/tracks${qs}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { tracks: Track[] };
        setTracks(data.tracks ?? []);
      }
    } catch {
      // ignore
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
    router.push(`/room/${clean}`);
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
    try {
      const res = await fetch(`/api/tracks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setTracks((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      // ignore
    }
  };

  const JoinArrow = dir === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <div className="relative min-h-screen pb-8">
      <AmbientBackdrop seed="live-music-lobby" />
      <HeaderBar onOpenAuth={() => setAuthOpen(true)} />

      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-10">
        {/* Hero Stage Card */}
        <section className="glass-surface relative overflow-hidden rounded-3xl p-5 sm:rounded-[2rem] sm:p-9 lg:p-11">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -end-24 h-80 w-80 rounded-full bg-[#FA233B]/20 blur-3xl"
          />
          <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center lg:gap-10">
            <div className="max-w-2xl">
              <p className="mb-2.5 text-xs font-semibold tracking-wide text-[#FA586A] sm:text-[13px]">
                {t.brandName} · {t.brandTagline}
              </p>
              <h1 className="text-[1.75rem] font-bold leading-[1.2] tracking-[-0.02em] text-white sm:text-4xl lg:text-[2.95rem]">
                {t.heroTitle}
              </h1>
              <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-white/65 sm:mt-4 sm:text-base">
                {t.heroSubtitle}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-7 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="flex h-11 items-center justify-center gap-2 rounded-full bg-[#FA233B] px-4 text-xs font-semibold text-white shadow-xl shadow-[#FA233B]/30 transition-all hover:scale-[1.02] hover:bg-[#ff3b52] active:scale-[0.98] sm:h-12 sm:px-6 sm:text-sm"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t.createRoom}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenUpload}
                  className="glass-pill flex h-11 items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold text-white transition-all hover:bg-white/15 active:scale-[0.98] sm:h-12 sm:px-5 sm:text-sm"
                >
                  <Upload className="h-4 w-4 shrink-0 text-[#FA586A]" />
                  <span className="truncate">{t.uploadMusic}</span>
                </button>
              </div>
            </div>

            {/* Join by Code Panel */}
            <form
              onSubmit={handleJoinSubmit}
              className="glass-card w-full rounded-2xl p-4 sm:rounded-3xl sm:p-5 lg:max-w-sm"
            >
              <div className="mb-3 flex items-center gap-3">
                <LiveMusicLogo size={42} />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">{t.joinRoom}</p>
                  <p className="truncate text-xs text-white/50">{t.joinByCodePlaceholder}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  maxLength={10}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ABC123"
                  className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-center font-mono text-sm font-bold tracking-[0.2em] text-white placeholder-white/30 uppercase focus:border-[#FA586A] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label={t.joinRoom}
                  className="flex h-11 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-black shadow-md transition-transform hover:scale-[1.03] active:scale-[0.97]"
                >
                  <JoinArrow className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Live Public Rooms */}
        <section className="mt-8 sm:mt-11">
          <div className="mb-4 flex items-center justify-between gap-4 sm:mb-5">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white sm:gap-2.5 sm:text-xl">
              <Headphones className="h-5 w-5 text-[#FA586A]" />
              <span>{t.publicRooms}</span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white/75 tabular-nums">
                {rooms.length}
              </span>
            </h2>
          </div>

          {loadingRooms ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="glass-card h-40 animate-pulse rounded-2xl bg-white/[0.04] sm:h-44 sm:rounded-3xl"
                />
              ))}
            </div>
          ) : rooms.length === 0 ? (
            <div className="glass-card rounded-2xl px-5 py-11 text-center sm:rounded-3xl sm:px-6 sm:py-14">
              <Disc3 className="mx-auto mb-3 h-10 w-10 text-white/25" />
              <p className="text-sm font-semibold text-white/85 sm:text-base">{t.noPublicRooms}</p>
              <p className="mx-auto mt-1.5 max-w-sm text-xs text-white/50">{t.noPublicRoomsDesc}</p>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-black transition-transform hover:scale-[1.03] active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.createRoom}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => router.push(`/room/${room.code}`)}
                  className="glass-card group flex flex-col justify-between rounded-2xl p-4 text-start transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] sm:rounded-3xl sm:p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate text-[15px] font-bold text-white transition-colors group-hover:text-[#FA586A] sm:text-base">
                            {room.name}
                          </h3>
                          {room.hasPasscode && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-white/50" />
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-white/50">
                          {room.description || `${t.hostLabel}: ${room.hostName}`}
                        </p>
                      </div>
                      <span className="media-ltr shrink-0 rounded-full bg-white/10 px-2.5 py-1 font-mono text-[10px] font-bold tracking-widest text-white/85">
                        {room.code}
                      </span>
                    </div>

                    {/* Now playing preview */}
                    <div className="mt-3.5 flex items-center gap-3 rounded-xl bg-black/30 p-2.5 sm:mt-4 sm:rounded-2xl">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/10 sm:rounded-xl">
                        {room.currentTrack?.coverFile ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/tracks/${room.currentTrack.id}/cover`}
                            alt={room.currentTrack.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 via-[#7A1D2E]/50 to-[#16161C]/90 text-white/80">
                            <Music className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-white">
                          {room.currentTrack ? room.currentTrack.title : t.idleRoom}
                        </p>
                        <p className="truncate text-[11px] text-white/55">
                          {room.currentTrack
                            ? room.currentTrack.artist
                            : `${room.queueCount} ${t.tracksInQueue}`}
                        </p>
                      </div>
                      {room.isPlaying && (
                        <div className="media-ltr flex h-4 items-end gap-[2px] pe-1">
                          <span className="eq-bar h-3 w-[3px] rounded-full bg-[#FA586A]" />
                          <span
                            className="eq-bar h-4 w-[3px] rounded-full bg-[#FA586A]"
                            style={{ animationDelay: '0.2s' }}
                          />
                          <span
                            className="eq-bar h-2.5 w-[3px] rounded-full bg-[#FA586A]"
                            style={{ animationDelay: '0.4s' }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2 text-[11px] text-white/60 sm:mt-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          room.listenerCount > 0 ? 'bg-[#30D158]' : 'bg-white/30'
                        }`}
                      />
                      <span className="tabular-nums">
                        {room.listenerCount} {t.listeners}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-medium text-white/75">
                      {room.controlMode === 'host_only' ? (
                        <>
                          <Crown className="h-3 w-3 text-[#FFD60A]" />
                          <span>{t.hostOnly}</span>
                        </>
                      ) : (
                        <>
                          <Users className="h-3 w-3 text-[#64D2FF]" />
                          <span>{t.collaborative}</span>
                        </>
                      )}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Hosted Site Library */}
        <section className="mt-10 sm:mt-12">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:mb-5 sm:flex-row sm:items-center">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white sm:gap-2.5 sm:text-xl">
              <Music className="h-5 w-5 text-[#FA586A]" />
              <span>{t.siteLibrary}</span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white/75 tabular-nums">
                {tracks.length}
              </span>
            </h2>

            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchLibrary}
                  className="w-full rounded-full border border-white/[0.12] bg-white/[0.06] py-2 ps-10 pe-4 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleOpenUpload}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.12] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 active:scale-[0.98]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t.uploadMusic}</span>
              </button>
            </div>
          </div>

          {tracks.length === 0 ? (
            <div className="glass-card rounded-2xl px-5 py-10 text-center sm:rounded-3xl sm:px-6 sm:py-12">
              <Music className="mx-auto mb-2.5 h-9 w-9 text-white/25" />
              <p className="text-sm font-semibold text-white/80">{t.noTracksYet}</p>
              <p className="mt-1 text-xs text-white/45">{t.noTracksDesc}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {tracks.map((track) => {
                const hasSynced = isSyncedLrc(track.lrcLyrics);
                const isAutoId =
                  track.identifiedSource &&
                  track.identifiedSource !== 'tags';
                return (
                  <div
                    key={track.id}
                    className="glass-card flex items-center gap-3 rounded-2xl p-3"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
                      {track.coverFile ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/tracks/${track.id}/cover`}
                          alt={track.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 via-[#7A1D2E]/50 to-[#16161C]/90 text-white/80">
                          <Music className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-white">
                          {track.title}
                        </p>
                        {track.lossless && (
                          <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white/85">
                            {track.codec ?? 'FLAC'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-white/55">
                        <span className="truncate">{track.artist}</span>
                        <span className="media-ltr shrink-0 tabular-nums text-white/40">
                          {formatDuration(track.duration)}
                        </span>
                        {hasSynced && (
                          <span
                            title={t.syncedBadge}
                            className="inline-flex shrink-0 items-center text-[#FA586A]"
                          >
                            <LyricsIcon size={11} active />
                          </span>
                        )}
                        {isAutoId && (
                          <span
                            title={t.autoIdentified}
                            className="inline-flex shrink-0 items-center text-[#FFD60A]"
                          >
                            <Sparkles className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </div>
                    {user && track.uploadedBy === user.id && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTrack(track.id)}
                        title={t.deleteTrack}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-[#FF453A]/20 hover:text-[#FF453A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
        onCreated={(code) => router.push(`/room/${code}`)}
      />
      <AddMusicModal
        open={addMusicOpen}
        onClose={() => setAddMusicOpen(false)}
        onTrackUploaded={(track) => setTracks((prev) => [track, ...prev])}
      />
    </div>
  );
}
