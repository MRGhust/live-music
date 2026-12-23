'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Disc3,
  Download,
  Globe,
  Info,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Music,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useSyncRoom } from '@/hooks/useSyncRoom';
import { useLanguage } from '@/lib/i18n';
import { findActiveLyricIndex, isRtlText, parseLrc } from '@/lib/lrc';
import type {
  LyricsCandidate,
  RepeatMode,
  RoomControlMode,
  Track,
  TrackCandidate,
} from '@/lib/types';
import { AddMusicModal } from './AddMusicModal';
import { AmbientBackdrop } from './AmbientBackdrop';
import { useAuth } from './AuthProvider';
import {
  BackwardIcon,
  ForwardIcon,
  LyricsIcon,
  PauseIcon,
  PlayIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  StarIcon,
  VolumeIcon,
} from './icons/BitChordIcons';

function formatClock(sec: number): string {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

const QUICK_REACTIONS = ['❤️', '🔥', '🎵', '✨', '👏', '🎧'];
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

type MobileTab = 'player' | 'lyrics' | 'queue' | 'social';

export function RoomPlayerView({ code }: { code: string }) {
  const router = useRouter();
  const { lang, dir, t, setLang, localizeSystemMessage } = useLanguage();
  const { user, toggleFavorite } = useAuth();

  const sync = useSyncRoom(code, Boolean(user));

  // Desktop stage mode & right-panel tab
  const [stageMode, setStageMode] = useState<'player' | 'lyrics'>('player');
  const [sideTab, setSideTab] = useState<'queue' | 'chat' | 'members'>('queue');
  // Mobile single-viewport navigation tab
  const [mobileTab, setMobileTab] = useState<MobileTab>('player');
  const [unreadChat, setUnreadChat] = useState(0);
  const lastSeenMsgCountRef = useRef(0);

  const [addMusicOpen, setAddMusicOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState(false);

  // Scrubber drag state (single pointer lifecycle)
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const isScrubbingRef = useRef(false);

  // Chat composer
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Lyrics editor & smart multi-source picker
  const [editingLyrics, setEditingLyrics] = useState(false);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [lyricsBusy, setLyricsBusy] = useState(false);
  const [lyricsNotice, setLyricsNotice] = useState<string | null>(null);
  const [lyricsSearchOpen, setLyricsSearchOpen] = useState(false);
  const [lyricsSearchQuery, setLyricsSearchQuery] = useState('');
  const [lyricsCandidates, setLyricsCandidates] = useState<LyricsCandidate[]>([]);
  const [searchingLyrics, setSearchingLyrics] = useState(false);

  // Track identification modal
  const [identifyOpen, setIdentifyOpen] = useState(false);
  const [identifyQuery, setIdentifyQuery] = useState('');
  const [identifyBusy, setIdentifyBusy] = useState(false);
  const [identifyCandidates, setIdentifyCandidates] = useState<TrackCandidate[]>([]);
  const [identifyMessage, setIdentifyMessage] = useState<string | null>(null);
  const [refetchLyricsOnApply, setRefetchLyricsOnApply] = useState(true);
  const [applyingCandidateId, setApplyingCandidateId] = useState<string | null>(null);

  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const snapshot = sync.snapshot;
  const room = snapshot?.room ?? null;
  const currentTrack = snapshot?.currentTrack ?? null;
  const playback = snapshot?.playback ?? null;

  const isHost = Boolean(user && room && user.id === room.hostId);
  const canControl = Boolean(room && (isHost || room.controlMode === 'collaborative'));
  const isFav = Boolean(currentTrack && user?.favoriteTrackIds?.includes(currentTrack.id));

  const duration = Math.max(sync.audioDurationSec || 0, currentTrack?.duration || 0);
  const effectiveTime = scrubValue !== null ? scrubValue : sync.currentTimeSec;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100)) : 0;

  const lyricsOffsetSec = currentTrack?.lyricsOffsetSec ?? 0;

  const parsedLyrics = useMemo(
    () => parseLrc(currentTrack?.lrcLyrics),
    [currentTrack?.lrcLyrics]
  );
  const activeLyricIdx = useMemo(
    () =>
      parsedLyrics.synced
        ? findActiveLyricIndex(parsedLyrics.lines, effectiveTime, lyricsOffsetSec)
        : -1,
    [parsedLyrics, effectiveTime, lyricsOffsetSec]
  );
  const activeLyricLine =
    activeLyricIdx >= 0 && !parsedLyrics.lines[activeLyricIdx]?.isInstrumental
      ? parsedLyrics.lines[activeLyricIdx]?.text ?? ''
      : '';

  const lyricsVisibleNow = stageMode === 'lyrics' || mobileTab === 'lyrics';

  // Auto-scroll active lyric into center when lyrics view is open
  useEffect(() => {
    if (lyricsVisibleNow && activeLyricRef.current && !editingLyrics && !lyricsSearchOpen) {
      activeLyricRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeLyricIdx, lyricsVisibleNow, editingLyrics, lyricsSearchOpen]);

  // Track unread chat messages when not viewing chat
  useEffect(() => {
    const count = snapshot?.messages.length ?? 0;
    const chatVisible =
      (sideTab === 'chat' && mobileTab === 'social') ||
      (typeof window !== 'undefined' && window.innerWidth >= 1024 && sideTab === 'chat');
    if (chatVisible) {
      lastSeenMsgCountRef.current = count;
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else if (count > lastSeenMsgCountRef.current) {
      setUnreadChat((prev) => prev + (count - lastSeenMsgCountRef.current));
      lastSeenMsgCountRef.current = count;
    }
  }, [snapshot?.messages.length, sideTab, mobileTab]);

  // Reset track-scoped panels when track changes
  useEffect(() => {
    setLyricsDraft(currentTrack?.lrcLyrics ?? '');
    setLyricsNotice(null);
    setEditingLyrics(false);
    setLyricsSearchOpen(false);
    setLyricsCandidates([]);
    setLyricsSearchQuery(
      currentTrack ? `${currentTrack.artist !== 'Unknown Artist' ? currentTrack.artist + ' ' : ''}${currentTrack.title}` : ''
    );
    setIdentifyQuery(
      currentTrack ? `${currentTrack.artist !== 'Unknown Artist' ? currentTrack.artist + ' ' : ''}${currentTrack.title}` : ''
    );
    setIdentifyCandidates([]);
    setIdentifyMessage(null);
  }, [currentTrack?.id]);

  // Keyboard spacebar play/pause (strictly server-authoritative!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && canControl && currentTrack) {
        e.preventDefault();
        void sync.dispatchAction(playback?.isPlaying ? 'pause' : 'play');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canControl, currentTrack, playback?.isPlaying, sync]);

  // Close menus on outside click/escape
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setSpeedOpen(false);
        setIdentifyOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const coverUrl = currentTrack?.coverFile
    ? `/api/tracks/${currentTrack.id}/cover`
    : null;

  const BackArrow = dir === 'rtl' ? ArrowRight : ArrowLeft;

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyLink = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${room.code}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  // Server-authoritative play/pause — never send drifted client position
  const handlePlayPause = async () => {
    if (!canControl) return;
    if (!currentTrack) {
      setAddMusicOpen(true);
      return;
    }
    if (playback?.isPlaying) {
      await sync.dispatchAction('pause');
    } else {
      await sync.dispatchAction('play');
    }
  };

  const handleCycleRepeat = async () => {
    if (!canControl || !playback) return;
    const order: RepeatMode[] = ['all', 'one', 'off'];
    const next = order[(order.indexOf(playback.repeatMode) + 1) % order.length];
    await sync.dispatchAction('set_repeat', { repeatMode: next });
  };

  const commitSeek = async (value: number) => {
    if (!canControl || !currentTrack) {
      setScrubValue(null);
      isScrubbingRef.current = false;
      return;
    }
    isScrubbingRef.current = false;
    setScrubValue(value);
    try {
      await sync.dispatchAction('seek', { positionSec: value });
    } finally {
      setScrubValue(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatText.trim();
    if (!text || sendingChat) return;
    setSendingChat(true);
    setChatText('');
    try {
      await sync.dispatchAction('chat', { text });
    } finally {
      setSendingChat(false);
    }
  };

  const handleFetchLyrics = async () => {
    if (!currentTrack) return;
    setLyricsBusy(true);
    setLyricsNotice(null);
    try {
      const res = await fetch(`/api/tracks/${currentTrack.id}/lyrics`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'fetch' }),
      });
      const data = (await res.json()) as {
        track?: Track;
        candidates?: LyricsCandidate[];
        error?: string;
      };
      if (!res.ok) {
        setLyricsNotice(t.lyricsNotFound);
      } else {
        if (data.track?.lrcLyrics) {
          setLyricsDraft(data.track.lrcLyrics);
        }
        if (Array.isArray(data.candidates) && data.candidates.length > 0) {
          setLyricsCandidates(data.candidates);
        }
      }
    } catch {
      setLyricsNotice(t.errors.NETWORK_ERROR);
    } finally {
      setLyricsBusy(false);
    }
  };

  const handleSearchLyricsVersions = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentTrack) return;
    setSearchingLyrics(true);
    setLyricsNotice(null);
    try {
      const q = lyricsSearchQuery.trim();
      const qs = q ? `?q=${encodeURIComponent(q)}` : '';
      const res = await fetch(`/api/tracks/${currentTrack.id}/lyrics${qs}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as { candidates?: LyricsCandidate[] };
      const list = data.candidates ?? [];
      setLyricsCandidates(list);
      if (list.length === 0) {
        setLyricsNotice(t.lyricsNotFound);
      }
    } catch {
      setLyricsNotice(t.errors.NETWORK_ERROR);
    } finally {
      setSearchingLyrics(false);
    }
  };

  const handleApplyLyricCandidate = async (candidate: LyricsCandidate) => {
    if (!currentTrack) return;
    setLyricsBusy(true);
    setLyricsNotice(null);
    try {
      const res = await fetch(`/api/tracks/${currentTrack.id}/lyrics`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          lrcLyrics: candidate.lrcLyrics,
          lyricsSource: candidate.source,
          lyricsOffsetSec: 0,
        }),
      });
      if (res.ok) {
        setLyricsDraft(candidate.lrcLyrics);
        setLyricsSearchOpen(false);
      }
    } finally {
      setLyricsBusy(false);
    }
  };

  const handleAdjustLyricsOffset = async (nextOffset: number) => {
    if (!currentTrack) return;
    const clamped = Math.max(-15, Math.min(15, Math.round(nextOffset * 100) / 100));
    await fetch(`/api/tracks/${currentTrack.id}/lyrics`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'offset', lyricsOffsetSec: clamped }),
    });
  };

  const handleSaveLyrics = async () => {
    if (!currentTrack) return;
    setLyricsBusy(true);
    setLyricsNotice(null);
    try {
      const res = await fetch(`/api/tracks/${currentTrack.id}/lyrics`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save', lrcLyrics: lyricsDraft, lyricsSource: 'manual' }),
      });
      if (res.ok) {
        setEditingLyrics(false);
      }
    } finally {
      setLyricsBusy(false);
    }
  };

  const runIdentifySearch = async (customQuery?: string) => {
    if (!currentTrack) return;
    setIdentifyBusy(true);
    setIdentifyMessage(null);
    try {
      const res = await fetch(`/api/tracks/${currentTrack.id}/identify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customQuery ? { query: customQuery } : {}),
      });
      const data = (await res.json()) as { candidates?: TrackCandidate[] };
      const list = data.candidates ?? [];
      setIdentifyCandidates(list);
      if (list.length === 0) {
        setIdentifyMessage(t.identifyNoMatch);
      }
    } catch {
      setIdentifyMessage(t.errors.NETWORK_ERROR);
    } finally {
      setIdentifyBusy(false);
    }
  };

  const openIdentifyModal = () => {
    setMoreOpen(false);
    setIdentifyOpen(true);
    if (currentTrack) {
      const seedQuery =
        currentTrack.artist && currentTrack.artist !== 'Unknown Artist'
          ? `${currentTrack.artist} ${currentTrack.title}`
          : currentTrack.title;
      setIdentifyQuery(seedQuery);
      void runIdentifySearch();
    }
  };

  const handleApplyIdentifiedTrack = async (candidate: TrackCandidate) => {
    if (!currentTrack) return;
    setApplyingCandidateId(candidate.id);
    try {
      const res = await fetch(`/api/tracks/${currentTrack.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: candidate.title,
          artist: candidate.artist,
          album: candidate.album,
          coverUrl: candidate.coverUrl,
          identifiedSource: candidate.source,
          identifiedConfidence: candidate.confidence,
          refetchLyrics: refetchLyricsOnApply,
        }),
      });
      if (res.ok) {
        setIdentifyOpen(false);
      }
    } finally {
      setApplyingCandidateId(null);
    }
  };

  const handleToggleControlMode = async (mode: RoomControlMode) => {
    if (!isHost) return;
    await sync.updateRoomSettings({ controlMode: mode });
  };

  const handleDeleteRoom = async () => {
    if (!isHost) return;
    if (!window.confirm(t.confirmDeleteRoom)) return;
    const ok = await sync.deleteRoom();
    if (ok) {
      router.push('/');
    }
  };

  const handleSubmitPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(false);
    const ok = await sync.submitPasscode(passcodeInput);
    if (!ok) setPasscodeError(true);
  };

  const handleAddLibraryTrack = async (track: Track, playNow: boolean) => {
    await sync.dispatchAction('queue_add', { trackId: track.id, playNow });
  };

  // Room closed state
  if (sync.roomClosed) {
    return (
      <div className="relative flex min-h-screen items-center justify-center p-6">
        <AmbientBackdrop seed={code} />
        <div className="glass-modal max-w-md rounded-3xl p-8 text-center">
          <p className="text-lg font-bold text-white">{t.roomClosed}</p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black"
          >
            <BackArrow className="h-4 w-4" />
            <span>{t.backToLobby}</span>
          </Link>
        </div>
      </div>
    );
  }

  // Passcode prompt state
  if (sync.passcodeRequired) {
    return (
      <div className="relative flex min-h-screen items-center justify-center p-6">
        <AmbientBackdrop seed={code} />
        <form
          onSubmit={handleSubmitPasscode}
          className="glass-modal w-full max-w-sm rounded-3xl p-7 text-center"
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FA233B]/20 text-[#FA586A]">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-white">{sync.passcodeRequired.name}</h2>
          <p className="mt-1.5 text-xs text-white/60">{t.passcodePromptDesc}</p>
          <input
            type="password"
            dir="ltr"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder={t.enterPasscode}
            required
            className="mt-5 w-full rounded-xl border border-white/15 bg-white/[0.07] px-4 py-3 text-center text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
          />
          {passcodeError && (
            <p className="mt-2.5 text-xs text-[#FF8C84]">{t.errors.PASSCODE_REQUIRED}</p>
          )}
          <div className="mt-5 flex gap-2">
            <Link
              href="/"
              className="flex-1 rounded-xl bg-white/10 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/15"
            >
              {t.cancel}
            </Link>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-[#FA233B] py-2.5 text-xs font-semibold text-white hover:bg-[#ff3b52]"
            >
              {t.unlockRoom}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Loading or error state
  if (sync.loading || (!snapshot && !sync.error)) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center gap-3 p-6">
        <AmbientBackdrop seed={code} />
        <Loader2 className="h-8 w-8 animate-spin text-[#FA586A]" />
        <p className="text-sm text-white/65">{t.syncing}</p>
      </div>
    );
  }

  if (sync.error || !snapshot || !room || !playback) {
    return (
      <div className="relative flex min-h-screen items-center justify-center p-6">
        <AmbientBackdrop seed={code} />
        <div className="glass-modal max-w-md rounded-3xl p-8 text-center">
          <p className="text-lg font-bold text-white">
            {t.errors[sync.error ?? 'ROOM_NOT_FOUND'] ?? t.errors.ROOM_NOT_FOUND}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black"
          >
            <BackArrow className="h-4 w-4" />
            <span>{t.backToLobby}</span>
          </Link>
        </div>
      </div>
    );
  }

  const renderLyricsContent = (compactMobile: boolean) => {
    if (!currentTrack) return null;
    return (
      <div className="flex h-full w-full max-w-xl flex-col">
        {/* Compact track + action header */}
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/10 shadow-lg">
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverUrl}
                  alt={currentTrack.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 to-[#16161C]">
                  <Music className="h-5 w-5 text-white/75" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-white">{currentTrack.title}</h2>
              <div className="flex items-center gap-1.5 text-[11px] text-white/60">
                <span className="truncate">{currentTrack.artist}</span>
                {currentTrack.lyricsSource && (
                  <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white/70">
                    {currentTrack.lyricsSource}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void handleFetchLyrics()}
              disabled={lyricsBusy}
              title={t.fetchLyrics}
              className="glass-pill flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-white/90 hover:bg-white/15 disabled:opacity-50"
            >
              {lyricsBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[#FA586A]" />
              )}
              <span className="hidden sm:inline">{t.fetchLyrics}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLyricsSearchOpen((v) => !v);
                setEditingLyrics(false);
                if (!lyricsSearchOpen && lyricsCandidates.length === 0) {
                  void handleSearchLyricsVersions();
                }
              }}
              title={t.lyricsSearchBtn}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                lyricsSearchOpen
                  ? 'bg-[#FA233B] text-white'
                  : 'glass-pill text-white/80 hover:bg-white/15'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingLyrics((v) => !v);
                setLyricsSearchOpen(false);
              }}
              className="glass-pill h-8 rounded-full px-2.5 text-[11px] font-semibold text-white/85 hover:bg-white/15"
            >
              {editingLyrics ? t.cancel : t.editLyrics}
            </button>
            {!compactMobile && (
              <button
                type="button"
                onClick={() => setStageMode('player')}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.12] text-white/80 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Sync timing offset nudge bar when synced lyrics exist */}
        {parsedLyrics.synced && !editingLyrics && !lyricsSearchOpen && (
          <div className="media-ltr mb-2.5 flex shrink-0 items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-1.5 text-[11px]">
            <span className="text-white/55">{t.lyricsOffset}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleAdjustLyricsOffset(lyricsOffsetSec - 0.5)}
                className="rounded-md bg-white/[0.09] px-2 py-0.5 font-mono text-[10px] font-bold text-white/85 hover:bg-white/20"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustLyricsOffset(0)}
                className="min-w-[44px] rounded-md bg-black/30 px-2 py-0.5 text-center font-mono text-[10px] font-bold tabular-nums text-[#FA586A]"
              >
                {lyricsOffsetSec >= 0 ? '+' : ''}
                {lyricsOffsetSec.toFixed(1)}s
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustLyricsOffset(lyricsOffsetSec + 0.5)}
                className="rounded-md bg-white/[0.09] px-2 py-0.5 font-mono text-[10px] font-bold text-white/85 hover:bg-white/20"
              >
                +0.5s
              </button>
            </div>
          </div>
        )}

        {lyricsNotice && (
          <div className="mb-2.5 shrink-0 rounded-xl bg-white/10 px-3.5 py-2 text-xs text-white/80">
            {lyricsNotice}
          </div>
        )}

        {/* Inline multi-source lyric version search & picker */}
        {lyricsSearchOpen ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <form onSubmit={handleSearchLyricsVersions} className="flex shrink-0 gap-2">
              <input
                type="text"
                value={lyricsSearchQuery}
                onChange={(e) => setLyricsSearchQuery(e.target.value)}
                placeholder={t.lyricsSearchPlaceholder}
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3.5 py-2 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
              />
              <button
                type="submit"
                disabled={searchingLyrics}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FA233B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#ff3b52] disabled:opacity-60"
              >
                {searchingLyrics && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.lyricsSearchBtn}</span>
              </button>
            </form>

            <div className="soft-scroll flex-1 space-y-2 overflow-y-auto pe-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                {t.lyricsCandidates}
              </p>
              {searchingLyrics ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-[#FA586A]" />
                </div>
              ) : lyricsCandidates.length === 0 ? (
                <p className="py-8 text-center text-xs text-white/50">{t.lyricsNotFound}</p>
              ) : (
                lyricsCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    disabled={lyricsBusy}
                    onClick={() => void handleApplyLyricCandidate(cand)}
                    className="w-full rounded-2xl border border-white/10 bg-white/[0.045] p-3 text-start transition-all hover:border-[#FA586A]/50 hover:bg-white/[0.09] disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-white">
                        {cand.title} — {cand.artist}
                      </p>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          cand.synced
                            ? 'bg-[#30D158]/20 text-[#72E991]'
                            : 'bg-white/10 text-white/70'
                        }`}
                      >
                        {cand.synced ? t.syncedBadge : t.plainBadge}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-white/50">
                      <span className="uppercase">{cand.source}</span>
                      {cand.duration > 0 && (
                        <span className="media-ltr tabular-nums">{formatClock(cand.duration)}</span>
                      )}
                      <span className="tabular-nums">· {cand.score}pt</span>
                    </div>
                    {cand.preview && (
                      <p
                        dir={isRtlText(cand.preview) ? 'rtl' : 'ltr'}
                        className="mt-1.5 truncate text-[11px] text-white/65"
                      >
                        {cand.preview}
                      </p>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : editingLyrics ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <textarea
              value={lyricsDraft}
              onChange={(e) => setLyricsDraft(e.target.value)}
              placeholder={t.lyricsPlaceholder}
              className="soft-scroll min-h-[220px] flex-1 rounded-2xl border border-white/15 bg-black/35 p-4 font-mono text-xs leading-relaxed text-white placeholder-white/30 focus:border-[#FA586A] focus:outline-none"
            />
            <button
              type="button"
              disabled={lyricsBusy}
              onClick={() => void handleSaveLyrics()}
              className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#FA233B] text-sm font-semibold text-white hover:bg-[#ff3b52] disabled:opacity-60"
            >
              {lyricsBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t.saveLyrics}</span>
            </button>
          </div>
        ) : parsedLyrics.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
            <LyricsIcon size={40} className="mb-4 text-white/25" />
            <p className="text-base font-bold text-white/85">{t.noLyrics}</p>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-white/55">
              {t.noLyricsDesc}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleFetchLyrics()}
                disabled={lyricsBusy}
                className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-black hover:opacity-90 disabled:opacity-60"
              >
                {lyricsBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#FA233B]" />
                )}
                <span>{lyricsBusy ? t.fetchingLyrics : t.fetchLyrics}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLyricsSearchOpen(true);
                  void handleSearchLyricsVersions();
                }}
                className="glass-pill rounded-full px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                {t.lyricsSearchBtn}
              </button>
              <button
                type="button"
                onClick={() => setEditingLyrics(true)}
                className="glass-pill rounded-full px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                {t.editLyrics}
              </button>
            </div>
          </div>
        ) : (
          <div
            className={`lyrics-mask soft-scroll flex-1 space-y-5 overflow-y-auto px-2 py-12 ${
              compactMobile ? 'max-h-full' : 'max-h-[calc(100dvh-280px)]'
            }`}
          >
            {parsedLyrics.lines.map((line, idx) => {
              const isActive = parsedLyrics.synced && idx === activeLyricIdx;
              const isPast =
                parsedLyrics.synced && activeLyricIdx >= 0 && idx < activeLyricIdx;
              const lineDir = isRtlText(line.text) ? 'rtl' : 'ltr';
              const showGapDots =
                line.isInstrumental ||
                (parsedLyrics.synced && (line.gapBeforeSec ?? 0) >= 10 && idx > 0);

              return (
                <React.Fragment key={`${idx}-${line.timeSec}`}>
                  {showGapDots && (
                    <div
                      className={`flex items-center gap-2 py-1 ${
                        isActive ? 'opacity-100' : 'opacity-35'
                      }`}
                      aria-label={t.instrumentalBreak}
                    >
                      <span className="interlude-dot h-2.5 w-2.5 rounded-full bg-white" />
                      <span
                        className="interlude-dot h-2.5 w-2.5 rounded-full bg-white"
                        style={{ animationDelay: '0.28s' }}
                      />
                      <span
                        className="interlude-dot h-2.5 w-2.5 rounded-full bg-white"
                        style={{ animationDelay: '0.56s' }}
                      />
                    </div>
                  )}
                  {!line.isInstrumental && line.text && (
                    <button
                      ref={isActive ? activeLyricRef : null}
                      type="button"
                      dir={lineDir}
                      onClick={() => {
                        if (parsedLyrics.synced && canControl && line.timeSec >= 0) {
                          void sync.dispatchAction('seek', {
                            positionSec: Math.max(0, line.timeSec - lyricsOffsetSec),
                          });
                        }
                      }}
                      className={`block w-full text-start text-[1.4rem] font-bold leading-snug transition-all duration-300 sm:text-[1.75rem] ${
                        lineDir === 'rtl' ? 'origin-right' : 'origin-left'
                      } ${
                        isActive
                          ? 'scale-[1.03] text-white opacity-100 drop-shadow-[0_2px_18px_rgba(250,88,106,0.38)]'
                          : parsedLyrics.synced
                            ? isPast
                              ? 'text-white/30 hover:text-white/70'
                              : 'text-white/45 hover:text-white/80'
                            : 'text-white/85'
                      }`}
                    >
                      {line.text}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Compact transport bar under desktop lyrics */}
        {!compactMobile && (
          <div className="media-ltr mt-3 shrink-0 border-t border-white/10 pt-3">
            <div className="flex items-center justify-center gap-7 text-white">
              <button
                type="button"
                disabled={!canControl}
                onClick={() => void sync.dispatchAction('prev')}
                className="p-1.5 opacity-85 transition-opacity hover:opacity-100 disabled:opacity-35"
              >
                <BackwardIcon size={26} />
              </button>
              <button
                type="button"
                disabled={!canControl}
                onClick={() => void handlePlayPause()}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:opacity-50"
              >
                {playback.isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
              </button>
              <button
                type="button"
                disabled={!canControl}
                onClick={() => void sync.dispatchAction('next')}
                className="p-1.5 opacity-85 transition-opacity hover:opacity-100 disabled:opacity-35"
              >
                <ForwardIcon size={26} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden">
      <AmbientBackdrop
        coverUrl={coverUrl}
        seed={currentTrack?.id || room.code}
        intense={Boolean(playback.isPlaying)}
      />

      {/* Hidden synchronized HTML5 audio element */}
      <audio ref={sync.audioRef} preload="auto" playsInline className="hidden" />

      {/* Top Room Header Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#08080a]/55 backdrop-blur-2xl">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href="/"
              title={t.backToLobby}
              className="glass-pill flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-white/85 transition-colors hover:bg-white/15 hover:text-white sm:h-9 sm:gap-1.5 sm:px-3"
            >
              <BackArrow className="h-4 w-4" />
              <span className="hidden sm:inline">{t.backToLobby}</span>
            </Link>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-[13px] font-bold text-white sm:text-base">
                  {room.name}
                </h1>
                {/* Room code chip — visible on mobile too! */}
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  title={t.copyCode}
                  className="media-ltr inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white/90 transition-colors hover:bg-white/20 sm:px-2.5 sm:text-[11px]"
                >
                  <span>{room.code}</span>
                  {copiedCode ? (
                    <Check className="h-2.5 w-2.5 text-[#30D158] sm:h-3 sm:w-3" />
                  ) : (
                    <Copy className="h-2.5 w-2.5 opacity-70 sm:h-3 sm:w-3" />
                  )}
                </button>
              </div>
              <div className="hidden items-center gap-2 text-[10px] text-white/55 sm:flex sm:text-[11px]">
                <span className="inline-flex items-center gap-1">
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
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Interactive Live Sync Status + One-Tap Resync Pill */}
            <button
              type="button"
              onClick={() => void sync.forceResync()}
              title={t.resyncNow}
              className="glass-pill flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[10px] font-semibold transition-colors hover:bg-white/15 sm:h-9 sm:px-3 sm:text-[11px]"
            >
              {sync.resyncing ? (
                <RefreshCw className="h-3 w-3 animate-spin text-[#FA586A]" />
              ) : (
                <span
                  className={`h-2 w-2 rounded-full ${
                    sync.syncStatus === 'synced'
                      ? 'bg-[#30D158] shadow-[0_0_8px_#30D158]'
                      : sync.syncStatus === 'syncing'
                        ? 'animate-pulse bg-[#FFD60A]'
                        : 'animate-pulse bg-[#FF453A]'
                  }`}
                />
              )}
              <span className="hidden text-white/85 sm:inline">
                {sync.resyncing
                  ? t.resyncing
                  : sync.syncStatus === 'synced'
                    ? t.synced
                    : sync.syncStatus === 'syncing'
                      ? t.syncing
                      : t.reconnecting}
              </span>
              {sync.rttMs > 0 && (
                <span className="media-ltr hidden tabular-nums text-white/45 md:inline">
                  · {sync.rttMs}ms
                  {playback.isPlaying && Math.abs(sync.driftMs) > 0
                    ? ` (Δ${sync.driftMs >= 0 ? '+' : ''}${sync.driftMs}ms)`
                    : ''}
                </span>
              )}
            </button>

            {/* Active listeners stack */}
            <button
              type="button"
              onClick={() => {
                setSideTab('members');
                setMobileTab('social');
              }}
              className="glass-pill hidden h-9 items-center gap-1.5 rounded-full px-2 sm:flex"
            >
              <div className="flex -space-x-2 rtl:space-x-reverse">
                {snapshot.members.slice(0, 4).map((m) => (
                  <span
                    key={m.userId}
                    title={m.displayName}
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-black/50 text-[10px] font-bold text-white"
                    style={{ backgroundColor: m.avatarColor }}
                  >
                    {m.displayName.slice(0, 1).toUpperCase()}
                  </span>
                ))}
              </div>
              <span className="px-1 text-xs font-semibold tabular-nums text-white/85">
                {snapshot.members.length}
              </span>
            </button>

            {/* Compact Language Toggle */}
            <div className="glass-pill media-ltr flex h-8 items-center rounded-full p-0.5 text-[10px] font-semibold sm:h-9 sm:text-[11px]">
              <Globe className="mx-1 hidden h-3 w-3 text-white/50 sm:block" />
              <button
                type="button"
                onClick={() => setLang('fa')}
                className={`rounded-full px-1.5 py-1 transition-all sm:px-2 ${
                  lang === 'fa' ? 'bg-white text-black' : 'text-white/60 hover:text-white'
                }`}
              >
                فا
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-full px-1.5 py-1 transition-all sm:px-2 ${
                  lang === 'en' ? 'bg-white text-black' : 'text-white/60 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main
        className={`mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 px-3 pt-3 sm:gap-5 sm:px-6 sm:pt-4 lg:grid-cols-[minmax(0,1fr)_390px] lg:pb-4 xl:grid-cols-[minmax(0,1fr)_420px] ${
          currentTrack && mobileTab !== 'player' ? 'pb-36 lg:pb-4' : 'pb-20 lg:pb-4'
        }`}
      >
        {/* Left/Center Live Music Stage */}
        <section
          className={`relative flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/[0.08] bg-black/25 p-4 backdrop-blur-md sm:rounded-[2rem] sm:p-7 lg:flex lg:h-[calc(100dvh-96px)] ${
            mobileTab === 'player' || mobileTab === 'lyrics'
              ? 'flex min-h-[calc(100dvh-148px)] lg:min-h-0'
              : 'hidden'
          }`}
        >
          {/* Floating Reactions Layer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
          >
            {sync.reactions.map((r) => (
              <div
                key={r.id}
                className="animate-reaction absolute bottom-16 flex flex-col items-center"
                style={
                  {
                    left: `${r.offsetLeft}%`,
                    '--drift-x': `${r.driftX}px`,
                  } as React.CSSProperties
                }
              >
                <span className="text-3xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]">
                  {r.emoji}
                </span>
                <span className="mt-0.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
                  {r.displayName}
                </span>
              </div>
            ))}
          </div>

          {/* Action error toast */}
          {sync.lastActionError && (
            <div className="absolute top-3 inset-x-3 z-30 mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl border border-[#FF453A]/40 bg-[#2a1214]/92 px-4 py-2.5 text-xs text-[#FFB4AE] backdrop-blur-xl">
              <span>{t.errors[sync.lastActionError] ?? t.errors.NETWORK_ERROR}</span>
              <button
                type="button"
                onClick={sync.clearActionError}
                className="text-white/70 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Autoplay Unlock Banner */}
          {sync.needsAudioUnlock && currentTrack && (
            <button
              type="button"
              onClick={() => void sync.unlockAudio()}
              className="absolute top-3 z-30 flex items-center gap-2 rounded-full border border-[#FA586A]/50 bg-[#FA233B]/95 px-5 py-2.5 text-xs font-bold text-white shadow-2xl shadow-[#FA233B]/45 backdrop-blur-xl transition-transform hover:scale-105"
            >
              <Volume2 className="h-4 w-4 animate-bounce" />
              <span>{t.unlockAudioBtn}</span>
            </button>
          )}

          {/* EMPTY ROOM STATE */}
          {!currentTrack ? (
            <div className="flex max-w-md flex-col items-center text-center">
              <div className="artwork-shadow mb-6 flex h-48 w-48 items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-br from-[#FA233B]/25 via-[#6A1B2A]/20 to-[#121216]/90 sm:h-56 sm:w-56">
                <Disc3 className="h-20 w-20 text-white/30" />
              </div>
              <h2 className="text-xl font-bold text-white sm:text-2xl">{t.nothingPlaying}</h2>
              <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
                {t.nothingPlayingDesc}
              </p>
              {canControl ? (
                <button
                  type="button"
                  onClick={() => setAddMusicOpen(true)}
                  className="mt-6 flex items-center gap-2 rounded-full bg-[#FA233B] px-6 py-3 text-sm font-semibold text-white shadow-xl shadow-[#FA233B]/30 transition-transform hover:scale-[1.03]"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t.addMusicBtn}</span>
                </button>
              ) : (
                <p className="mt-5 rounded-full bg-white/10 px-4 py-2 text-xs text-white/65">
                  {t.hostOnlyHint}
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Lyrics Mode OR Mobile Lyrics Tab */}
              <div
                className={`h-full w-full justify-center ${
                  mobileTab === 'lyrics'
                    ? 'flex lg:hidden'
                    : stageMode === 'lyrics'
                      ? 'hidden lg:flex'
                      : 'hidden'
                }`}
              >
                {renderLyricsContent(mobileTab === 'lyrics')}
              </div>

              {/* Player Artwork Mode */}
              <div
                className={`w-full max-w-md flex-col items-center ${
                  mobileTab === 'player'
                    ? stageMode === 'lyrics'
                      ? 'flex lg:hidden'
                      : 'flex'
                    : stageMode === 'player'
                      ? 'hidden lg:flex'
                      : 'hidden'
                }`}
              >
                {/* Album Art with Radiosity Breathing Glow */}
                <div className="relative flex w-full items-center justify-center">
                  {coverUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={coverUrl}
                      alt=""
                      aria-hidden="true"
                      className={`pointer-events-none absolute -bottom-3 h-[88%] w-[min(64vw,248px)] rounded-[24px] object-cover blur-3xl transition-opacity duration-700 sm:w-[270px] lg:w-[295px] ${
                        playback.isPlaying ? 'animate-radiosity' : 'opacity-25'
                      }`}
                    />
                  )}
                  <div
                    className={`artwork-shadow relative aspect-square w-[min(66vw,264px)] overflow-hidden rounded-[22px] bg-white/[0.06] ring-1 ring-white/10 transition-transform duration-700 sm:w-[300px] lg:w-[324px] ${
                      playback.isPlaying ? 'scale-100' : 'scale-[0.93]'
                    }`}
                    style={{ transitionTimingFunction: 'var(--spring-hero)' }}
                  >
                    {coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coverUrl}
                        alt={currentTrack.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#FA233B]/45 via-[#7A1D2E]/55 to-[#14141A]/90 text-white/75">
                        <Music className="h-20 w-20 opacity-60 sm:h-24 sm:w-24" />
                      </div>
                    )}

                    {sync.isBuffering && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                        <Loader2 className="h-9 w-9 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Track Meta + Star + More Menu */}
                <div className="mt-6 flex w-full items-start justify-between gap-3 sm:mt-7">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-bold tracking-tight text-white sm:text-2xl">
                      {currentTrack.title}
                    </h2>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm text-white/65 sm:text-base">
                      <p className="truncate">
                        {currentTrack.artist}
                        {currentTrack.album ? (
                          <span className="text-white/40"> — {currentTrack.album}</span>
                        ) : null}
                      </p>
                      {currentTrack.artist === 'Unknown Artist' && (
                        <button
                          type="button"
                          onClick={openIdentifyModal}
                          title={t.identifyTrack}
                          className="shrink-0 rounded-full bg-[#FFD60A]/15 p-1 text-[#FFD60A] hover:bg-[#FFD60A]/25"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="media-ltr inline-flex items-center rounded-md bg-white/[0.11] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/85">
                        {currentTrack.lossless
                          ? `${t.lossless} · ${currentTrack.codec ?? 'FLAC'}`
                          : currentTrack.codec ?? 'AUDIO'}
                      </span>
                      {currentTrack.bitrate && (
                        <span className="media-ltr rounded-md bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium tabular-nums text-white/60">
                          {currentTrack.bitrate} kbps
                        </span>
                      )}
                      {currentTrack.identifiedSource &&
                        currentTrack.identifiedSource !== 'tags' && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FFD60A]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FFD60A]">
                            <Sparkles className="h-2.5 w-2.5" />
                            <span>{t.autoIdentified}</span>
                          </span>
                        )}
                      {playback.playbackRate !== 1 && (
                        <span className="media-ltr rounded-md bg-[#FA586A]/20 px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#FA586A]">
                          {playback.playbackRate}×
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="relative flex shrink-0 items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(currentTrack.id)}
                      className={`flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.09] transition-all hover:bg-white/[0.16] ${
                        isFav ? 'text-[#FA586A]' : 'text-white/75'
                      }`}
                    >
                      <StarIcon size={18} filled={isFav} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen((v) => !v);
                        setStatsOpen(false);
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.09] text-white/80 transition-colors hover:bg-white/[0.16]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {moreOpen && (
                      <div className="glass-modal absolute top-11 end-0 z-30 w-56 overflow-hidden rounded-2xl p-1.5 text-xs">
                        <button
                          type="button"
                          onClick={openIdentifyModal}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-white/90 hover:bg-white/10"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#FFD60A]" />
                          <span>{t.identifyTrack}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            setStatsOpen((v) => !v);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-white/85 hover:bg-white/10"
                        >
                          <Info className="h-3.5 w-3.5 text-[#64D2FF]" />
                          <span>{t.statsForNerds}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            setStageMode('lyrics');
                            setMobileTab('lyrics');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-white/85 hover:bg-white/10"
                        >
                          <LyricsIcon size={14} />
                          <span>{t.lyrics}</span>
                        </button>
                        <a
                          href={`/api/tracks/${currentTrack.id}/stream`}
                          download={`${currentTrack.artist} - ${currentTrack.title}`}
                          onClick={() => setMoreOpen(false)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-white/85 hover:bg-white/10"
                        >
                          <Download className="h-3.5 w-3.5 text-[#30D158]" />
                          <span>{t.downloadTrack}</span>
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {/* Stats for Nerds popover */}
                {statsOpen && (
                  <div className="glass-card mt-3 grid w-full grid-cols-2 gap-2 rounded-2xl p-3.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">{t.codec}</span>
                      <span className="media-ltr font-semibold text-white/90">
                        {currentTrack.codec ?? '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">{t.bitrate}</span>
                      <span className="media-ltr tabular-nums font-semibold text-white/90">
                        {currentTrack.bitrate ? `${currentTrack.bitrate} kbps` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">{t.sampleRate}</span>
                      <span className="media-ltr tabular-nums font-semibold text-white/90">
                        {currentTrack.sampleRate
                          ? `${(currentTrack.sampleRate / 1000).toFixed(1)} kHz`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-white/45">{t.fileSize}</span>
                      <span className="media-ltr tabular-nums font-semibold text-white/90">
                        {formatBytes(currentTrack.fileSize)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Inline Live Lyric Preview Bar */}
                <button
                  type="button"
                  onClick={() => {
                    setStageMode('lyrics');
                    setMobileTab('lyrics');
                  }}
                  className="mt-3.5 flex w-full items-center justify-between gap-2 rounded-xl bg-white/[0.06] px-3.5 py-2 text-start transition-colors hover:bg-white/[0.11] sm:mt-4"
                >
                  <span
                    dir={activeLyricLine ? (isRtlText(activeLyricLine) ? 'rtl' : 'ltr') : dir}
                    className="truncate text-xs font-medium text-white/85"
                  >
                    {activeLyricLine || t.lyrics}
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 text-white/50 ${
                      dir === 'rtl' ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Buffer-Aware Progress Scrubber — Strictly LTR with single pointer commit */}
                <div className="media-ltr relative mt-4 w-full sm:mt-5">
                  {scrubValue !== null && (
                    <div
                      className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-black shadow-lg"
                      style={{ left: `${Math.max(6, Math.min(94, progressPct))}%` }}
                    >
                      {formatClock(scrubValue)}
                    </div>
                  )}
                  <div className="relative flex h-7 items-center">
                    <div className="relative h-[5px] w-full overflow-hidden rounded-full bg-white/[0.16]">
                      {/* Buffered range indicator */}
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-white/[0.22] transition-[width] duration-300"
                        style={{ width: `${sync.bufferedPct}%` }}
                      />
                      {/* Playback progress fill */}
                      <div
                        className="relative h-full rounded-full bg-white transition-[width] duration-75"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.1}
                      value={Math.min(effectiveTime, Math.max(1, duration))}
                      disabled={!canControl}
                      onPointerDown={() => {
                        isScrubbingRef.current = true;
                      }}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setScrubValue(val);
                      }}
                      onPointerUp={(e) => {
                        if (!isScrubbingRef.current && scrubValue === null) return;
                        void commitSeek(Number((e.target as HTMLInputElement).value));
                      }}
                      onPointerCancel={() => {
                        isScrubbingRef.current = false;
                        setScrubValue(null);
                      }}
                      onKeyUp={(e) => {
                        if (
                          e.key === 'ArrowLeft' ||
                          e.key === 'ArrowRight' ||
                          e.key === 'Home' ||
                          e.key === 'End'
                        ) {
                          void commitSeek(Number((e.target as HTMLInputElement).value));
                        }
                      }}
                      className="livemusic-range absolute inset-0 h-7 w-full opacity-0 transition-opacity hover:opacity-100 active:opacity-100 disabled:cursor-not-allowed"
                      aria-label="Seek"
                    />
                  </div>
                  <div className="mt-0.5 flex justify-between text-[11px] font-medium tabular-nums text-white/55">
                    <span>{formatClock(effectiveTime)}</span>
                    <span>-{formatClock(Math.max(0, duration - effectiveTime))}</span>
                  </div>
                </div>

                {/* Transport Controls — Strictly LTR */}
                <div className="media-ltr mt-3 flex w-full items-center justify-between px-1 text-white sm:mt-4 sm:px-2">
                  <button
                    type="button"
                    disabled={!canControl}
                    onClick={() => void sync.dispatchAction('toggle_shuffle')}
                    title="Shuffle"
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-all disabled:opacity-35 ${
                      playback.shuffle
                        ? 'bg-[#FA586A]/20 text-[#FA586A]'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    <ShuffleIcon size={20} />
                  </button>

                  <button
                    type="button"
                    disabled={!canControl}
                    onClick={() => void sync.dispatchAction('prev')}
                    title="Previous"
                    className="flex h-12 w-12 items-center justify-center rounded-full text-white/90 transition-transform hover:scale-105 active:scale-95 disabled:opacity-35"
                  >
                    <BackwardIcon size={32} />
                  </button>

                  <button
                    type="button"
                    disabled={!canControl}
                    onClick={() => void handlePlayPause()}
                    title={playback.isPlaying ? 'Pause' : 'Play'}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-black shadow-[0_14px_38px_rgba(255,255,255,0.24)] transition-transform hover:scale-105 active:scale-95 disabled:opacity-50"
                  >
                    {playback.isPlaying ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
                  </button>

                  <button
                    type="button"
                    disabled={!canControl}
                    onClick={() => void sync.dispatchAction('next')}
                    title="Next"
                    className="flex h-12 w-12 items-center justify-center rounded-full text-white/90 transition-transform hover:scale-105 active:scale-95 disabled:opacity-35"
                  >
                    <ForwardIcon size={32} />
                  </button>

                  <button
                    type="button"
                    disabled={!canControl}
                    onClick={() => void handleCycleRepeat()}
                    title={`Repeat: ${playback.repeatMode}`}
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-all disabled:opacity-35 ${
                      playback.repeatMode !== 'off'
                        ? 'bg-[#FA586A]/20 text-[#FA586A]'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {playback.repeatMode === 'one' ? (
                      <RepeatOneIcon size={20} />
                    ) : (
                      <RepeatIcon size={20} />
                    )}
                  </button>
                </div>

                {/* Utility Strip: Volume + Lyrics + Speed */}
                <div className="media-ltr mt-4 flex w-full items-center justify-between gap-2 sm:mt-5 sm:gap-3">
                  <div className="flex min-w-0 flex-1 max-w-[160px] items-center gap-2">
                    <button
                      type="button"
                      onClick={sync.toggleMute}
                      className="shrink-0 text-white/70 hover:text-white"
                    >
                      <VolumeIcon level={sync.muted ? 0 : sync.volume} size={18} />
                    </button>
                    <div className="relative flex h-6 flex-1 items-center">
                      <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full rounded-full bg-white/90"
                          style={{ width: `${(sync.muted ? 0 : sync.volume) * 100}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={sync.muted ? 0 : sync.volume}
                        onChange={(e) => sync.setVolume(Number(e.target.value))}
                        className="livemusic-range absolute inset-0 h-6 w-full opacity-0 hover:opacity-100 active:opacity-100"
                        aria-label="Volume"
                      />
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setStageMode('lyrics');
                        setMobileTab('lyrics');
                      }}
                      title={t.lyrics}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition-colors hover:bg-white/[0.16] hover:text-white"
                    >
                      <LyricsIcon size={16} />
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => setSpeedOpen((v) => !v)}
                        className="h-8 rounded-full bg-white/[0.08] px-2.5 text-[11px] font-bold tabular-nums text-white/85 hover:bg-white/[0.16] disabled:opacity-40"
                      >
                        {playback.playbackRate}×
                      </button>
                      {speedOpen && (
                        <div className="glass-modal absolute bottom-10 right-0 z-30 flex flex-col gap-0.5 rounded-2xl p-1">
                          {SPEED_OPTIONS.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => {
                                setSpeedOpen(false);
                                void sync.dispatchAction('set_rate', { playbackRate: rate });
                              }}
                              className={`rounded-xl px-3 py-1.5 text-xs font-semibold tabular-nums ${
                                playback.playbackRate === rate
                                  ? 'bg-[#FA233B] text-white'
                                  : 'text-white/75 hover:bg-white/10'
                              }`}
                            >
                              {rate}×
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Live Reactions Bar */}
                <div className="glass-pill media-ltr mt-4 flex items-center justify-center gap-1 rounded-full px-2 py-1 sm:mt-5">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => void sync.dispatchAction('reaction', { emoji })}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-base transition-transform hover:scale-125 active:scale-95"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Right / Start-Aware Side Glass Panel (Desktop always visible; Mobile shows Queue/Social tabs) */}
        <aside
          className={`glass-surface flex-col overflow-hidden rounded-3xl sm:rounded-[2rem] lg:flex lg:h-[calc(100dvh-96px)] ${
            mobileTab === 'queue' || mobileTab === 'social'
              ? 'flex h-[calc(100dvh-204px)] min-h-[420px]'
              : 'hidden'
          }`}
        >
          {/* Segmented Control Tabs — Desktop shows all 3; Mobile shows sub-toggle when on Social tab */}
          <div className={`border-b border-white/[0.08] p-3 ${mobileTab === 'queue' ? 'hidden lg:block' : 'block'}`}>
            <div className="hidden grid-cols-3 rounded-2xl bg-white/[0.07] p-1 text-xs font-semibold lg:grid">
              <button
                type="button"
                onClick={() => setSideTab('queue')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition-all ${
                  sideTab === 'queue'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <QueueIcon size={13} />
                <span>{t.queueTab}</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('chat')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition-all ${
                  sideTab === 'chat'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{t.chatTab}</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('members')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition-all ${
                  sideTab === 'members'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span className="tabular-nums">{snapshot.members.length}</span>
              </button>
            </div>

            {/* Mobile Social sub-toggle (Chat vs Members & Room Settings) */}
            <div className="grid grid-cols-2 rounded-2xl bg-white/[0.07] p-1 text-xs font-semibold lg:hidden">
              <button
                type="button"
                onClick={() => setSideTab('chat')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition-all ${
                  sideTab !== 'members'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{t.chatTab}</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('members')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition-all ${
                  sideTab === 'members'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{t.membersTab}</span>
                <span className="tabular-nums opacity-70">({snapshot.members.length})</span>
              </button>
            </div>
          </div>

          {/* Tab Content */}
          <div className="soft-scroll flex-1 overflow-y-auto p-3.5">
            {(sideTab === 'queue' || mobileTab === 'queue') &&
              !(mobileTab === 'social' && sideTab !== 'queue') && (
                <div className="flex h-full flex-col">
                  {canControl && (
                    <button
                      type="button"
                      onClick={() => setAddMusicOpen(true)}
                      className="mb-3 flex w-full shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#FA233B] py-2.5 text-xs font-bold text-white shadow-lg shadow-[#FA233B]/25 transition-all hover:bg-[#ff3b52]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.addMusicBtn}</span>
                    </button>
                  )}

                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                      {t.upNext} ({snapshot.queue.length})
                    </span>
                    {canControl && snapshot.queue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void sync.dispatchAction('queue_clear')}
                        className="text-[11px] text-white/45 transition-colors hover:text-[#FF453A]"
                      >
                        {t.clearQueue}
                      </button>
                    )}
                  </div>

                  {snapshot.queue.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
                      <Music className="mb-2 h-8 w-8 text-white/20" />
                      <p className="text-xs text-white/50">{t.emptyQueue}</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {snapshot.queue.map((track, idx) => {
                        const isCurrent = track.id === playback.currentTrackId;
                        return (
                          <div
                            key={`${track.id}-${idx}`}
                            className={`group flex items-center gap-2.5 rounded-2xl p-2 transition-colors ${
                              isCurrent
                                ? 'bg-[#FA586A]/[0.18] ring-1 ring-[#FA586A]/35'
                                : 'bg-white/[0.03] hover:bg-white/[0.08]'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!canControl}
                              onClick={() =>
                                void sync.dispatchAction('play', {
                                  trackId: track.id,
                                  positionSec: 0,
                                })
                              }
                              className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/10 disabled:cursor-default"
                            >
                              {track.coverFile ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={`/api/tracks/${track.id}/cover`}
                                  alt={track.title}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 to-[#16161C] text-white/75">
                                  <Music className="h-4 w-4" />
                                </div>
                              )}
                              {isCurrent && playback.isPlaying && (
                                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                                  <div className="media-ltr flex h-3.5 items-end gap-[2px]">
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
                                </div>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={!canControl}
                              onClick={() =>
                                void sync.dispatchAction('play', {
                                  trackId: track.id,
                                  positionSec: 0,
                                })
                              }
                              className="min-w-0 flex-1 text-start disabled:cursor-default"
                            >
                              <p
                                className={`truncate text-xs font-semibold ${
                                  isCurrent ? 'text-[#FF8A98]' : 'text-white'
                                }`}
                              >
                                {track.title}
                              </p>
                              <p className="truncate text-[11px] text-white/50">
                                {track.artist}
                                <span className="media-ltr tabular-nums ms-1.5 text-white/35">
                                  {formatClock(track.duration)}
                                </span>
                              </p>
                            </button>

                            {canControl && (
                              <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void sync.dispatchAction('queue_reorder', {
                                        fromIndex: idx,
                                        toIndex: idx - 1,
                                      })
                                    }
                                    className="rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {idx < snapshot.queue.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void sync.dispatchAction('queue_reorder', {
                                        fromIndex: idx,
                                        toIndex: idx + 1,
                                      })
                                    }
                                    className="rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void sync.dispatchAction('queue_remove', { index: idx })
                                  }
                                  title={t.removeFromQueue}
                                  className="rounded-lg p-1 text-white/55 hover:bg-[#FF453A]/20 hover:text-[#FF453A]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            {((sideTab === 'chat' && mobileTab !== 'queue') ||
              (mobileTab === 'social' && sideTab !== 'members')) && (
              <div className="flex h-full flex-col">
                <div className="flex-1 space-y-2.5 pb-3">
                  {snapshot.messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                      <MessageSquare className="mb-2 h-8 w-8 text-white/20" />
                      <p className="text-xs text-white/50">{t.noMessages}</p>
                    </div>
                  ) : (
                    snapshot.messages.map((msg) => {
                      if (msg.type === 'system') {
                        return (
                          <div
                            key={msg.id}
                            className="py-1 text-center text-[11px] text-white/45"
                          >
                            {localizeSystemMessage(msg.displayName, msg.text)}
                          </div>
                        );
                      }
                      const isMine = user?.id === msg.userId;
                      return (
                        <div
                          key={msg.id}
                          className={`flex items-start gap-2 ${isMine ? 'flex-row-reverse' : ''}`}
                        >
                          <span
                            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: msg.avatarColor }}
                          >
                            {msg.displayName.slice(0, 1).toUpperCase()}
                          </span>
                          <div
                            className={`max-w-[78%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                              isMine
                                ? 'bg-[#FA233B]/85 text-white'
                                : 'bg-white/[0.09] text-white/90'
                            }`}
                          >
                            {!isMine && (
                              <p className="mb-0.5 text-[10px] font-bold text-white/60">
                                {msg.displayName}
                              </p>
                            )}
                            <p className="break-words">{msg.text}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>
              </div>
            )}

            {sideTab === 'members' && mobileTab !== 'queue' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white/[0.05] p-3.5">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                    {t.inviteLink}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="media-ltr flex-1 truncate rounded-xl bg-black/35 px-3 py-2 font-mono text-xs font-bold tracking-wider text-white/90">
                      {room.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-black hover:opacity-90"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#1f9d45]" />
                          <span>{t.copied}</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" />
                          <span>{t.copyLink}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isHost && (
                  <div className="rounded-2xl bg-white/[0.05] p-3.5">
                    <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                      {t.controlMode}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleControlMode('collaborative')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-semibold transition-all ${
                          room.controlMode === 'collaborative'
                            ? 'bg-[#FA233B] text-white'
                            : 'bg-white/[0.07] text-white/65 hover:text-white'
                        }`}
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>{t.collaborative.split('(')[0].trim()}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleControlMode('host_only')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-semibold transition-all ${
                          room.controlMode === 'host_only'
                            ? 'bg-[#FA233B] text-white'
                            : 'bg-white/[0.07] text-white/65 hover:text-white'
                        }`}
                      >
                        <Crown className="h-3.5 w-3.5" />
                        <span>{t.hostOnly.split('(')[0].trim()}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                    {t.membersTab} ({snapshot.members.length})
                  </p>
                  {snapshot.members.map((member) => {
                    const isMemberHost = member.userId === room.hostId;
                    return (
                      <div
                        key={member.userId}
                        className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-2.5"
                      >
                        <div className="relative">
                          <span
                            className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                            style={{ backgroundColor: member.avatarColor }}
                          >
                            {member.displayName.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-[#18181c] bg-[#30D158]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-white">
                              {member.displayName}
                            </p>
                            {isMemberHost && (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFD60A]" />
                            )}
                          </div>
                          <p className="media-ltr truncate text-start text-[11px] text-white/45">
                            @{member.username}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteRoom()}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/10 py-2.5 text-xs font-semibold text-[#FF8C84] transition-colors hover:bg-[#FF453A]/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.deleteRoom}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Chat composer anchored at bottom when Chat tab active */}
          {((sideTab === 'chat' && mobileTab !== 'queue') ||
            (mobileTab === 'social' && sideTab !== 'members')) && (
            <div className="border-t border-white/[0.08] p-3">
              <div className="media-ltr mb-2 flex items-center justify-center gap-1">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => void sync.dispatchAction('reaction', { emoji })}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.06] text-sm transition-transform hover:scale-125"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form onSubmit={handleSendChat} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={t.chatPlaceholder}
                  className="min-w-0 flex-1 rounded-full border border-white/[0.12] bg-white/[0.07] px-4 py-2 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatText.trim()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FA233B] text-white transition-transform hover:scale-105 disabled:opacity-40"
                >
                  <Send className={`h-4 w-4 ${dir === 'rtl' ? '-scale-x-100' : ''}`} />
                </button>
              </form>
            </div>
          )}
        </aside>
      </main>

      {/* Mobile Persistent Mini-Player Bar (above bottom nav when not on Player tab) */}
      {currentTrack && mobileTab !== 'player' && (
        <div className="fixed inset-x-3 bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-30 lg:hidden">
          <div className="glass-modal flex items-center gap-2.5 rounded-2xl p-2 pe-2.5">
            <button
              type="button"
              onClick={() => setMobileTab('player')}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
            >
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/10">
                {coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={coverUrl}
                    alt={currentTrack.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 to-[#16161C]">
                    <Music className="h-4 w-4 text-white/75" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white">{currentTrack.title}</p>
                <p className="truncate text-[10px] text-white/60">{currentTrack.artist}</p>
              </div>
            </button>
            <div className="media-ltr flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={!canControl}
                onClick={() => void handlePlayPause()}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black disabled:opacity-50"
              >
                {playback.isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
              </button>
              <button
                type="button"
                disabled={!canControl}
                onClick={() => void sync.dispatchAction('next')}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/85 disabled:opacity-40"
              >
                <ForwardIcon size={20} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Room navigation"
        className="glass-nav fixed inset-x-0 bottom-0 z-40 pb-safe lg:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center px-1">
          <button
            type="button"
            onClick={() => {
              setMobileTab('player');
              setStageMode('player');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              mobileTab === 'player' ? 'text-[#FA586A]' : 'text-white/55'
            }`}
          >
            <Disc3 className="h-5 w-5" />
            <span>{t.navPlayer}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('lyrics')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              mobileTab === 'lyrics' ? 'text-[#FA586A]' : 'text-white/55'
            }`}
          >
            <LyricsIcon size={19} active={mobileTab === 'lyrics'} />
            <span>{t.navLyrics}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('queue');
              setSideTab('queue');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              mobileTab === 'queue' ? 'text-[#FA586A]' : 'text-white/55'
            }`}
          >
            <QueueIcon size={18} />
            <span>{t.navQueue}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('social');
              if (sideTab === 'queue') setSideTab('chat');
              setUnreadChat(0);
              lastSeenMsgCountRef.current = snapshot.messages.length;
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              mobileTab === 'social' ? 'text-[#FA586A]' : 'text-white/55'
            }`}
          >
            <span className="relative">
              <MessageSquare className="h-5 w-5" />
              {unreadChat > 0 && mobileTab !== 'social' && (
                <span className="absolute -top-1 -end-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FA233B] px-1 text-[9px] font-bold text-white">
                  {unreadChat > 9 ? '9+' : unreadChat}
                </span>
              )}
            </span>
            <span>{t.navSocial}</span>
          </button>
        </div>
      </nav>

      {/* Track Identification Modal */}
      {identifyOpen && currentTrack && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIdentifyOpen(false);
          }}
        >
          <div className="glass-modal flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl pb-safe sm:rounded-3xl sm:pb-0">
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.09] px-5 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FFD60A]" />
                <h3 className="text-sm font-bold text-white sm:text-base">{t.identifyTrack}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIdentifyOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/70 hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="soft-scroll flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runIdentifySearch(identifyQuery);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={identifyQuery}
                  onChange={(e) => setIdentifyQuery(e.target.value)}
                  placeholder={t.identifySearchPlaceholder}
                  className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={identifyBusy}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FA233B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3b52] disabled:opacity-60"
                >
                  {identifyBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.lyricsSearchBtn}</span>
                </button>
              </form>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-white/70">
                <input
                  type="checkbox"
                  checked={refetchLyricsOnApply}
                  onChange={(e) => setRefetchLyricsOnApply(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FA233B]"
                />
                <span>{t.refetchLyricsAfterApply}</span>
              </label>

              {identifyBusy ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-white/60">
                  <Loader2 className="h-6 w-6 animate-spin text-[#FA586A]" />
                  <span>{t.identifying}</span>
                </div>
              ) : identifyMessage ? (
                <p className="py-8 text-center text-xs text-white/55">{identifyMessage}</p>
              ) : (
                <div className="space-y-2">
                  {identifyCandidates.map((cand) => (
                    <div
                      key={cand.id}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 transition-colors hover:bg-white/[0.08]"
                    >
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
                        {cand.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={cand.coverUrl}
                            alt={cand.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/40 to-[#16161C]">
                            <Music className="h-5 w-5 text-white/70" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">{cand.title}</p>
                        <p className="truncate text-[11px] text-white/60">
                          {cand.artist}
                          {cand.album ? ` · ${cand.album}` : ''}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                          <span className="rounded bg-[#30D158]/20 px-1.5 py-0.5 font-semibold text-[#72E991] tabular-nums">
                            {cand.confidence}% {t.confidence}
                          </span>
                          <span className="uppercase text-white/45">{cand.source}</span>
                          {cand.duration > 0 && (
                            <span className="media-ltr tabular-nums text-white/45">
                              · {formatClock(cand.duration)}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={applyingCandidateId !== null}
                        onClick={() => void handleApplyIdentifiedTrack(cand)}
                        className="flex shrink-0 items-center gap-1 rounded-xl bg-white px-3 py-2 text-[11px] font-bold text-black transition-transform hover:scale-105 disabled:opacity-60"
                      >
                        {applyingCandidateId === cand.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>{t.selectMatch}</span>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <AddMusicModal
        open={addMusicOpen}
        onClose={() => setAddMusicOpen(false)}
        roomCode={room.code}
        onTrackAddedToRoom={handleAddLibraryTrack}
      />
    </div>
  );
}
