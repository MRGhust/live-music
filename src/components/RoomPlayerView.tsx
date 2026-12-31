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
  Info,
  Link2,
  Loader2,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Music,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useSyncRoom } from '@/hooks/useSyncRoom';
import { useLanguage } from '@/lib/i18n';
import { findActiveLyricIndex, isRtlText, parseLrc } from '@/lib/lrc';
import { useTheme } from '@/lib/theme';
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
  ReactionGlyph,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  StarIcon,
  VolumeIcon,
} from './icons/BitChordIcons';
import { LiquidGlass } from './LiquidGlass';
import { SlidingTabs } from './SlidingTabs';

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
  const { lang, dir, t, setLang, toggleLang, localizeSystemMessage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { user, toggleFavorite } = useAuth();

  const sync = useSyncRoom(code, Boolean(user));
  const dispatchAction = sync.dispatchAction;

  // Desktop stage mode & right-panel tab
  const [stageMode, setStageMode] = useState<'player' | 'lyrics'>('player');
  const [sideTab, setSideTab] = useState<'queue' | 'chat' | 'members'>('queue');
  // Mobile single-viewport navigation tab
  const [mobileTab, setMobileTab] = useState<MobileTab>('player');
  const [unreadChat, setUnreadChat] = useState(0);
  const lastSeenMessageIdRef = useRef<string | null>(null);
  const initializedChatRef = useRef(false);

  const [addMusicOpen, setAddMusicOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Scrubber drag state (single pointer lifecycle)
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const isScrubbingRef = useRef(false);

  // Chat composer
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Lyrics editor, smart multi-source picker & optimistic offset
  const [editingLyrics, setEditingLyrics] = useState(false);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [lyricsBusy, setLyricsBusy] = useState(false);
  const [lyricsNotice, setLyricsNotice] = useState<string | null>(null);
  const [lyricsSearchOpen, setLyricsSearchOpen] = useState(false);
  const [lyricsSearchQuery, setLyricsSearchQuery] = useState('');
  const [lyricsCandidates, setLyricsCandidates] = useState<LyricsCandidate[]>([]);
  const [searchingLyrics, setSearchingLyrics] = useState(false);
  const [localLyricsOffset, setLocalLyricsOffset] = useState<number | null>(null);
  const pendingOffsetRef = useRef<number | null>(null);
  const offsetRequestSeqRef = useRef(0);

  // Track identification modal
  const [identifyOpen, setIdentifyOpen] = useState(false);
  const [identifyQuery, setIdentifyQuery] = useState('');
  const [identifyBusy, setIdentifyBusy] = useState(false);
  const [identifyCandidates, setIdentifyCandidates] = useState<TrackCandidate[]>([]);
  const [identifyMessage, setIdentifyMessage] = useState<string | null>(null);
  const [refetchLyricsOnApply, setRefetchLyricsOnApply] = useState(true);
  const [applyingCandidateId, setApplyingCandidateId] = useState<string | null>(null);

  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const lyricsUserScrollUntilRef = useRef<number>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const speedMenuRef = useRef<HTMLDivElement | null>(null);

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

  const serverLyricsOffsetSec = currentTrack?.lyricsOffsetSec ?? 0;
  const lyricsOffsetSec = localLyricsOffset ?? serverLyricsOffsetSec;

  const parsedLyrics = useMemo(() => {
    const parsed = parseLrc(currentTrack?.lrcLyrics);
    return {
      synced: parsed.synced,
      lines: parsed.lines.map((line) => ({
        ...line,
        isRtl:
          typeof (line as { isRtl?: boolean }).isRtl === 'boolean'
            ? Boolean((line as { isRtl?: boolean }).isRtl)
            : isRtlText(line.text),
      })),
    };
  }, [currentTrack?.lrcLyrics]);

  const activeLyricIdx = useMemo(
    () =>
      parsedLyrics.synced
        ? findActiveLyricIndex(parsedLyrics.lines, effectiveTime, lyricsOffsetSec)
        : -1,
    [parsedLyrics, effectiveTime, lyricsOffsetSec]
  );
  const activeLyricObj =
    activeLyricIdx >= 0 && !parsedLyrics.lines[activeLyricIdx]?.isInstrumental
      ? parsedLyrics.lines[activeLyricIdx]
      : null;
  const activeLyricLine = activeLyricObj?.text ?? '';
  const activeLyricIsRtl = activeLyricObj?.isRtl ?? false;

  const lyricsVisibleNow = stageMode === 'lyrics' || mobileTab === 'lyrics';
  const anyModalOpen = addMusicOpen || identifyOpen;

  const markLyricsUserScroll = () => {
    lyricsUserScrollUntilRef.current = Date.now() + 3000;
  };

  // Clear optimistic offset once server state catches up
  useEffect(() => {
    if (
      pendingOffsetRef.current !== null &&
      Math.abs(serverLyricsOffsetSec - pendingOffsetRef.current) < 0.001
    ) {
      pendingOffsetRef.current = null;
      setLocalLyricsOffset(null);
    }
  }, [serverLyricsOffsetSec]);

  // Auto-scroll active lyric within the lyrics container (pauses ~3s after manual scroll)
  useEffect(() => {
    if (!lyricsVisibleNow || editingLyrics || lyricsSearchOpen) return;
    const container = lyricsContainerRef.current;
    const activeEl = activeLyricRef.current;
    if (!container || !activeEl) return;
    if (Date.now() < lyricsUserScrollUntilRef.current) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (activeRect.top - containerRect.top) -
      container.clientHeight / 2 +
      activeRect.height / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeLyricIdx, lyricsVisibleNow, editingLyrics, lyricsSearchOpen]);

  // Track unread chat messages by last seen message ID (seeded on initial snapshot)
  useEffect(() => {
    const messages = snapshot?.messages;
    if (!messages) return;
    const latestId = messages.length > 0 ? messages[messages.length - 1].id : null;
    const chatVisible =
      (sideTab === 'chat' && mobileTab === 'social') ||
      (typeof window !== 'undefined' && window.innerWidth >= 1024 && sideTab === 'chat');

    if (!initializedChatRef.current) {
      initializedChatRef.current = true;
      lastSeenMessageIdRef.current = latestId;
      setUnreadChat(0);
      if (chatVisible) {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }

    if (chatVisible) {
      lastSeenMessageIdRef.current = latestId;
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else if (latestId && latestId !== lastSeenMessageIdRef.current) {
      const lastIdx = lastSeenMessageIdRef.current
        ? messages.findIndex((m) => m.id === lastSeenMessageIdRef.current)
        : -1;
      const delta = lastIdx >= 0 ? messages.length - 1 - lastIdx : messages.length;
      if (delta > 0) {
        setUnreadChat((prev) => prev + delta);
      }
      lastSeenMessageIdRef.current = latestId;
    }
  }, [snapshot?.messages, sideTab, mobileTab]);

  // Reset track-scoped panels & popovers when track changes
  useEffect(() => {
    setMoreOpen(false);
    setSpeedOpen(false);
    setLocalLyricsOffset(null);
    pendingOffsetRef.current = null;
    lyricsUserScrollUntilRef.current = 0;
    setLyricsDraft(currentTrack?.lrcLyrics ?? '');
    setLyricsNotice(null);
    setEditingLyrics(false);
    setLyricsSearchOpen(false);
    setLyricsCandidates([]);
    setLyricsSearchQuery(
      currentTrack
        ? `${currentTrack.artist !== 'Unknown Artist' ? currentTrack.artist + ' ' : ''}${currentTrack.title}`
        : ''
    );
    setIdentifyQuery(
      currentTrack
        ? `${currentTrack.artist !== 'Unknown Artist' ? currentTrack.artist + ' ' : ''}${currentTrack.title}`
        : ''
    );
    setIdentifyCandidates([]);
    setIdentifyMessage(null);
  }, [currentTrack?.id]);

  // Close popovers on outside pointerdown
  useEffect(() => {
    if (!moreOpen && !speedOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (moreOpen && moreMenuRef.current && target && !moreMenuRef.current.contains(target)) {
        setMoreOpen(false);
      }
      if (speedOpen && speedMenuRef.current && target && !speedMenuRef.current.contains(target)) {
        setSpeedOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [moreOpen, speedOpen]);

  // Keyboard spacebar play/pause (strictly server-authoritative, disabled when modals are open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.code === 'Space' && canControl && currentTrack) {
        e.preventDefault();
        void dispatchAction(playback?.isPlaying ? 'pause' : 'play');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, canControl, currentTrack, playback?.isPlaying, dispatchAction]);

  // Close menus & modals on Escape
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setSpeedOpen(false);
        setIdentifyOpen(false);
        setAddMusicOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const coverUrl = currentTrack?.coverFile
    ? `/api/tracks/${currentTrack.id}/cover?v=${encodeURIComponent(currentTrack.coverFile)}`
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
      const res = await sync.dispatchAction('chat', { text });
      if (!res.ok) {
        setChatText(text);
      }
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
      if (!res.ok) {
        setLyricsNotice(t.errors.NETWORK_ERROR);
        return;
      }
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
        pendingOffsetRef.current = 0;
        setLocalLyricsOffset(0);
        setLyricsDraft(candidate.lrcLyrics);
        setLyricsSearchOpen(false);
      } else {
        setLyricsNotice(t.errors.NETWORK_ERROR);
      }
    } catch {
      setLyricsNotice(t.errors.NETWORK_ERROR);
    } finally {
      setLyricsBusy(false);
    }
  };

  const handleAdjustLyricsOffset = async (delta: number | null) => {
    if (!currentTrack) return;
    const base = pendingOffsetRef.current ?? serverLyricsOffsetSec;
    const rawNext = delta === null ? 0 : base + delta;
    const clamped = Math.max(-15, Math.min(15, Math.round(rawNext * 100) / 100));
    pendingOffsetRef.current = clamped;
    setLocalLyricsOffset(clamped);
    setLyricsNotice(null);
    const seq = ++offsetRequestSeqRef.current;
    try {
      const res = await fetch(`/api/tracks/${currentTrack.id}/lyrics`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'offset', lyricsOffsetSec: clamped }),
      });
      if (!res.ok && offsetRequestSeqRef.current === seq) {
        pendingOffsetRef.current = null;
        setLocalLyricsOffset(null);
        setLyricsNotice(t.errors.NETWORK_ERROR);
      }
    } catch {
      if (offsetRequestSeqRef.current === seq) {
        pendingOffsetRef.current = null;
        setLocalLyricsOffset(null);
        setLyricsNotice(t.errors.NETWORK_ERROR);
      }
    }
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
      } else {
        setLyricsNotice(t.errors.NETWORK_ERROR);
      }
    } catch {
      setLyricsNotice(t.errors.NETWORK_ERROR);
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
      if (!res.ok) {
        setIdentifyMessage(t.errors.NETWORK_ERROR);
        return;
      }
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
    setSpeedOpen(false);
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
    setIdentifyMessage(null);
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
      } else {
        setIdentifyMessage(t.errors.NETWORK_ERROR);
      }
    } catch {
      setIdentifyMessage(t.errors.NETWORK_ERROR);
    } finally {
      setApplyingCandidateId(null);
    }
  };

  const handleToggleControlMode = async (mode: RoomControlMode) => {
    if (!isHost) return;
    const res = await sync.updateRoomSettings({ controlMode: mode });
    if (!res.ok) {
      setRoomError(t.errors[res.error ?? 'NETWORK_ERROR'] ?? t.errors.NETWORK_ERROR);
    }
  };

  const handleDeleteRoom = async () => {
    if (!isHost) return;
    if (!window.confirm(t.confirmDeleteRoom)) return;
    setRoomError(null);
    const ok = await sync.deleteRoom();
    if (ok) {
      router.push('/');
    } else {
      setRoomError(t.errors.NETWORK_ERROR);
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

  // Hidden synchronized HTML5 audio element — rendered unconditionally at fragment index 0
  // so useSyncRoom's audioRef & event listeners attach immediately on mount and persist across state transitions
  const audioEl = (
    <audio ref={sync.audioRef} preload="auto" playsInline className="hidden" />
  );

  // Room closed state
  if (sync.roomClosed) {
    return (
      <>
        {audioEl}
        <div className="relative flex min-h-screen items-center justify-center p-6">
          <AmbientBackdrop roomStage seed={code} />
          <div className="w-full max-w-md border-y border-[var(--hairline)] py-8">
            <p className="text-lg font-bold text-[var(--ink-primary)]">{t.roomClosed}</p>
            <Link
              href="/"
              className="pressable mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--ink-primary)] px-6 text-sm font-semibold text-[var(--bg-canvas)]"
            >
              <BackArrow className="h-4 w-4" strokeWidth={1.75} />
              <span>{t.backToLobby}</span>
            </Link>
          </div>
        </div>
      </>
    );
  }

  // Passcode prompt state (start-aligned editorial sheet, zero squircle icon tile)
  if (sync.passcodeRequired) {
    return (
      <>
        {audioEl}
        <div className="relative flex min-h-screen items-center justify-center p-4">
          <AmbientBackdrop roomStage seed={code} />
          <LiquidGlass
            radius={24}
            bevel={18}
            strong
            className="animate-sheet-enter w-full max-w-sm p-6"
          >
            <form onSubmit={handleSubmitPasscode}>
              <h2 className="text-lg font-bold text-[var(--ink-primary)]">
                {sync.passcodeRequired.name}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                {t.passcodePromptDesc}
              </p>
              <input
                type="password"
                dir="ltr"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={t.enterPasscode}
                aria-label={t.enterPasscode}
                required
                className="mt-5 h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
              />
              {passcodeError && (
                <p role="alert" className="mt-2.5 text-xs font-medium text-[var(--accent)]">
                  {t.errors.PASSCODE_REQUIRED}
                </p>
              )}
              <div className="mt-5 flex gap-2.5">
                <Link
                  href="/"
                  className="pressable flex h-11 flex-1 items-center justify-center rounded-full border border-[var(--hairline-strong)] text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                >
                  {t.cancel}
                </Link>
                <button
                  type="submit"
                  className="pressable flex h-11 flex-1 items-center justify-center rounded-full bg-[var(--accent-fill)] text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)]"
                >
                  {t.unlockRoom}
                </button>
              </div>
            </form>
          </LiquidGlass>
        </div>
      </>
    );
  }

  // Loading state
  if (sync.loading || (!snapshot && !sync.error)) {
    return (
      <>
        {audioEl}
        <div className="relative flex min-h-screen flex-col items-center justify-center gap-3 p-6">
          <AmbientBackdrop roomStage seed={code} />
          <Loader2 className="h-7 w-7 animate-spin text-[var(--accent)]" />
          <p className="text-sm text-[var(--ink-secondary)]">{t.syncing}</p>
        </div>
      </>
    );
  }

  // Error state
  if (sync.error || !snapshot || !room || !playback) {
    return (
      <>
        {audioEl}
        <div className="relative flex min-h-screen items-center justify-center p-6">
          <AmbientBackdrop roomStage seed={code} />
          <div role="alert" className="w-full max-w-md border-y border-[var(--hairline)] py-8">
            <p className="text-lg font-bold text-[var(--ink-primary)]">
              {t.errors[sync.error ?? 'ROOM_NOT_FOUND'] ?? t.errors.ROOM_NOT_FOUND}
            </p>
            <Link
              href="/"
              className="pressable mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--ink-primary)] px-6 text-sm font-semibold text-[var(--bg-canvas)]"
            >
              <BackArrow className="h-4 w-4" strokeWidth={1.75} />
              <span>{t.backToLobby}</span>
            </Link>
          </div>
        </div>
      </>
    );
  }

  const renderLyricsContent = () => {
    if (!currentTrack) return null;
    return (
      <div className="flex h-full min-h-0 w-full max-w-2xl flex-col">
        {/* Compact track + lyrics action bar */}
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--hairline)] pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverUrl}
                  alt={currentTrack.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                  <Music className="h-4 w-4" strokeWidth={1.75} />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-[var(--ink-primary)]">
                {currentTrack.title}
              </h2>
              <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                <span className="truncate">{currentTrack.artist}</span>
                {currentTrack.lyricsSource && (
                  <span className="mono-ltr shrink-0 rounded border border-[var(--hairline)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--ink-tertiary)]">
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
              aria-label={t.fetchLyrics}
              title={t.fetchLyrics}
              className="pressable flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--hairline-strong)] px-3 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
            >
              {lyricsBusy ? (
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              ) : (
                <Sparkles className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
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
              aria-label={t.lyricsSearchBtn}
              title={t.lyricsSearchBtn}
              className={`pressable flex h-11 w-11 items-center justify-center rounded-full ${
                lyricsSearchOpen
                  ? 'bg-[var(--accent-fill)] text-white'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingLyrics((v) => !v);
                setLyricsSearchOpen(false);
              }}
              className="pressable flex h-11 items-center justify-center rounded-full px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              {editingLyrics ? t.cancel : t.editLyrics}
            </button>
            <button
              type="button"
              data-testid="close-desktop-lyrics"
              onClick={() => setStageMode('player')}
              aria-label={t.navPlayer}
              className="pressable hidden h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] lg:flex"
            >
              <X className="h-5 w-5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Sync timing offset nudge bar */}
        {parsedLyrics.synced && !editingLyrics && !lyricsSearchOpen && (
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2 text-xs">
            <span className="text-[var(--ink-secondary)]">{t.lyricsOffset}</span>
            <div className="media-ltr flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleAdjustLyricsOffset(-0.5)}
                className="pressable mono-ltr flex h-11 min-w-[52px] items-center justify-center rounded-full border border-[var(--hairline)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustLyricsOffset(null)}
                className="pressable mono-ltr flex h-11 min-w-[56px] items-center justify-center rounded-full px-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
              >
                {lyricsOffsetSec >= 0 ? '+' : ''}
                {lyricsOffsetSec.toFixed(1)}s
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustLyricsOffset(0.5)}
                className="pressable mono-ltr flex h-11 min-w-[52px] items-center justify-center rounded-full border border-[var(--hairline)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                +0.5s
              </button>
            </div>
          </div>
        )}

        {lyricsNotice && (
          <div
            role="status"
            className="mb-3 shrink-0 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]"
          >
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
                aria-label={t.lyricsSearchPlaceholder}
                className="h-11 min-w-0 flex-1 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={searchingLyrics}
                className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--accent-fill)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
              >
                {searchingLyrics && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.lyricsSearchBtn}</span>
              </button>
            </form>

            <div className="soft-scroll min-h-0 flex-1 overflow-y-auto pe-1">
              <p className="mb-2 text-xs font-semibold text-[var(--ink-tertiary)]">
                {t.lyricsCandidates}
              </p>
              {searchingLyrics ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                </div>
              ) : lyricsCandidates.length === 0 ? (
                <p className="border-y border-[var(--hairline)] py-8 text-center text-xs text-[var(--ink-secondary)]">
                  {t.lyricsNotFound}
                </p>
              ) : (
                <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
                  {lyricsCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      disabled={lyricsBusy}
                      onClick={() => void handleApplyLyricCandidate(cand)}
                      className="pressable w-full py-3 px-2 text-start hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          <bdi>{cand.title}</bdi> — <bdi>{cand.artist}</bdi>
                        </p>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            cand.synced
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--hairline-strong)] text-[var(--ink-secondary)]'
                          }`}
                        >
                          {cand.synced ? t.syncedBadge : t.plainBadge}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--ink-tertiary)]">
                        <span className="mono-ltr uppercase">{cand.source}</span>
                        {cand.duration > 0 && (
                          <span className="mono-ltr">{formatClock(cand.duration)}</span>
                        )}
                        <span className="mono-ltr">· {cand.score}pt</span>
                      </div>
                      {cand.preview && (
                        <p
                          dir={isRtlText(cand.preview) ? 'rtl' : 'ltr'}
                          className="mt-1.5 truncate text-xs text-[var(--ink-secondary)]"
                        >
                          {cand.preview}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : editingLyrics ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <textarea
              value={lyricsDraft}
              onChange={(e) => setLyricsDraft(e.target.value)}
              placeholder={t.lyricsPlaceholder}
              aria-label={t.editLyrics}
              className="soft-scroll mono-ltr min-h-[220px] flex-1 rounded-[16px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] p-4 text-xs leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={lyricsBusy}
              onClick={() => void handleSaveLyrics()}
              className="pressable flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--accent-fill)] text-sm font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
            >
              {lyricsBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t.saveLyrics}</span>
            </button>
          </div>
        ) : parsedLyrics.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-start justify-center py-12 text-start sm:items-center sm:text-center">
            <p className="text-base font-bold text-[var(--ink-primary)]">{t.noLyrics}</p>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--ink-secondary)]">
              {t.noLyricsDesc}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleFetchLyrics()}
                disabled={lyricsBusy}
                className="pressable flex h-11 items-center gap-2 rounded-full bg-[var(--accent-fill)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
              >
                {lyricsBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span>{lyricsBusy ? t.fetchingLyrics : t.fetchLyrics}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLyricsSearchOpen(true);
                  void handleSearchLyricsVersions();
                }}
                className="pressable h-11 rounded-full border border-[var(--hairline-strong)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                {t.lyricsSearchBtn}
              </button>
              <button
                type="button"
                onClick={() => setEditingLyrics(true)}
                className="pressable h-11 rounded-full border border-[var(--hairline-strong)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                {t.editLyrics}
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={lyricsContainerRef}
            onWheel={markLyricsUserScroll}
            onTouchMove={markLyricsUserScroll}
            onPointerDown={markLyricsUserScroll}
            className="lyrics-mask soft-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-1 py-10 lg:max-h-[calc(100dvh-280px)]"
          >
            {parsedLyrics.lines.map((line, idx) => {
              const isActive = parsedLyrics.synced && idx === activeLyricIdx;
              const isPast =
                parsedLyrics.synced && activeLyricIdx >= 0 && idx < activeLyricIdx;
              const lineDir = line.isRtl ? 'rtl' : 'ltr';
              const showGapDots =
                line.isInstrumental ||
                (parsedLyrics.synced && (line.gapBeforeSec ?? 0) >= 10 && idx > 0);

              return (
                <React.Fragment key={`${idx}-${line.timeSec}`}>
                  {showGapDots && (
                    <div
                      className={`flex items-center gap-2 py-2 ${
                        isActive ? 'opacity-100' : 'opacity-35'
                      }`}
                      aria-label={t.instrumentalBreak}
                    >
                      <span className="interlude-dot h-2 w-2 rounded-full bg-[var(--accent)]" />
                      <span
                        className="interlude-dot h-2 w-2 rounded-full bg-[var(--accent)]"
                        style={{ animationDelay: '0.28s' }}
                      />
                      <span
                        className="interlude-dot h-2 w-2 rounded-full bg-[var(--accent)]"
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
                      className={`pressable block min-h-[44px] w-full py-1.5 text-start text-[1.35rem] font-bold leading-snug sm:text-[1.7rem] ${
                        lineDir === 'rtl' ? 'origin-right' : 'origin-left'
                      } ${
                        isActive
                          ? 'scale-[1.02] text-[var(--ink-primary)]'
                          : parsedLyrics.synced
                            ? isPast
                              ? 'text-[var(--ink-tertiary)] opacity-75 hover:text-[var(--ink-secondary)]'
                              : 'text-[var(--ink-tertiary)] hover:text-[var(--ink-secondary)]'
                            : 'text-[var(--ink-primary)]'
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

        {/* Compact floating transport bar under desktop lyrics */}
        <LiquidGlass
          radius={9999}
          bevel={14}
          strength={16}
          frost={10}
          mirrorCoverUrl={coverUrl}
          className="media-ltr mt-3 hidden shrink-0 items-center justify-center gap-4 self-center px-3 py-1.5 lg:flex"
        >
          <button
            type="button"
            disabled={!canControl}
            onClick={() => void sync.dispatchAction('prev')}
            aria-label="Previous"
            className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
          >
            <BackwardIcon size={22} />
          </button>
          <button
            type="button"
            disabled={!canControl}
            onClick={() => void handlePlayPause()}
            aria-label={playback.isPlaying ? 'Pause' : 'Play'}
            className="pressable flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)] disabled:opacity-45"
          >
            {playback.isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
          </button>
          <button
            type="button"
            disabled={!canControl}
            onClick={() => void sync.dispatchAction('next')}
            aria-label="Next"
            className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
          >
            <ForwardIcon size={22} />
          </button>
        </LiquidGlass>
      </div>
    );
  };

  return (
    <>
      {audioEl}
      <div className="relative flex min-h-dvh flex-col overflow-x-clip">
        <AmbientBackdrop
          roomStage
          coverUrl={coverUrl}
          seed={currentTrack?.id || room.code}
        />

      {/* Surface #1: Floating Top Room Bar (LiquidGlass capsule) */}
      <div className="sticky top-2.5 z-30 mx-auto w-full max-w-[1440px] px-3 sm:top-3 sm:px-6">
        <LiquidGlass
          as="header"
          radius={9999}
          bevel={14}
          strength={24}
          frost={4}
          mirrorCoverUrl={coverUrl}
          className="flex items-center justify-between gap-1.5 p-1.5 sm:gap-2"
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
            <Link
              href="/"
              aria-label={t.backToLobby}
              title={t.backToLobby}
              className="pressable flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] sm:px-3.5"
            >
              <BackArrow className="h-[18px] w-[18px]" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.backToLobby}</span>
            </Link>

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-[14px] font-bold text-[var(--ink-primary)] sm:text-[15px]">
                  {room.name}
                </h1>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  title={t.copyCode}
                  aria-label={`${t.copyCode} ${room.code}`}
                  className="pressable mono-ltr hidden h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium tracking-[0.08em] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] sm:inline-flex"
                >
                  <span>{room.code}</span>
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />
                  ) : (
                    <Copy className="h-3.5 w-3.5 opacity-70" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {/* Phase-Lock Sync Telemetry + One-Tap Resync */}
            <button
              type="button"
              onClick={() => void sync.forceResync()}
              title={t.resyncNow}
              aria-label={t.resyncNow}
              className="pressable flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] sm:px-3"
            >
              {sync.resyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" strokeWidth={2} />
              ) : (
                <span
                  className={`h-2 w-2 rounded-full ${
                    sync.syncStatus === 'synced'
                      ? 'bg-[var(--accent)]'
                      : 'animate-pulse bg-[var(--ink-tertiary)]'
                  }`}
                />
              )}
              <span className="hidden sm:inline">
                {sync.resyncing
                  ? t.resyncing
                  : sync.syncStatus === 'synced'
                    ? t.synced
                    : sync.syncStatus === 'syncing'
                      ? t.syncing
                      : t.reconnecting}
              </span>
              {sync.rttMs > 0 && (
                <span className="mono-ltr hidden text-[11px] font-medium text-[var(--ink-tertiary)] md:inline">
                  {sync.rttMs}ms
                  {playback.isPlaying && Math.abs(sync.driftMs) > 0
                    ? ` Δ${sync.driftMs >= 0 ? '+' : ''}${sync.driftMs}`
                    : ''}
                </span>
              )}
            </button>

            {/* Listeners pill (desktop) */}
            <button
              type="button"
              onClick={() => {
                setSideTab('members');
                setMobileTab('social');
              }}
              aria-label={`${t.membersTab}: ${snapshot.members.length}`}
              className="pressable hidden h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] md:flex"
            >
              <Users className="h-4 w-4" strokeWidth={1.75} />
              <span className="mono-ltr">{snapshot.members.length}</span>
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t.toggleTheme}
              title={theme === 'dark' ? t.themeLight : t.themeDark}
              className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} />
              ) : (
                <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} />
              )}
            </button>

            {/* Language switch: single compact 44px toggle on mobile, segmented on sm+ */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Switch language"
              className="pressable flex h-11 min-w-[44px] items-center justify-center rounded-full bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--ink-primary)] sm:hidden"
            >
              {lang === 'fa' ? 'EN' : 'فا'}
            </button>

            <div
              className="media-ltr hidden items-center rounded-full bg-[var(--bg-subtle)] p-0.5 text-xs font-semibold sm:flex"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => setLang('fa')}
                aria-pressed={lang === 'fa'}
                className={`pressable flex h-11 min-w-[44px] items-center justify-center rounded-full px-2.5 ${
                  lang === 'fa'
                    ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.14)]'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                فا
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`pressable flex h-11 min-w-[44px] items-center justify-center rounded-full px-2.5 ${
                  lang === 'en'
                    ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.14)]'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </LiquidGlass>
      </div>

      {/* Main Open Split Workspace (zero outer boxes trapping backdrop-filter) */}
      <main
        className={`relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 px-4 pt-3 sm:px-6 lg:grid-cols-[minmax(0,1fr)_396px] lg:gap-8 lg:pb-4 xl:grid-cols-[minmax(0,1fr)_420px] ${
          currentTrack && mobileTab !== 'player' ? 'pb-40 lg:pb-4' : 'pb-24 lg:pb-4'
        }`}
      >
        {/* Left/Center Live Music Stage — open canvas, zero border box */}
        <section
          className={`relative flex-col items-center justify-center py-2 sm:py-4 lg:flex lg:min-h-[calc(100dvh-104px)] ${
            mobileTab === 'player' || mobileTab === 'lyrics' ? 'flex' : 'hidden'
          }`}
        >
          {/* Floating Reactions Layer (vector glyphs, zero raw emojis) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
          >
            {sync.reactions.map((r) => (
              <div
                key={r.id}
                className="animate-reaction absolute bottom-20 flex items-center gap-1.5 rounded-full border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[var(--accent)] shadow-lg"
                style={
                  {
                    left: `${r.offsetLeft}%`,
                    '--drift-x': `${r.driftX}px`,
                  } as React.CSSProperties
                }
              >
                <ReactionGlyph emoji={r.emoji} size={16} />
                <span className="text-[11px] font-semibold text-[var(--ink-primary)]">
                  {r.displayName}
                </span>
              </div>
            ))}
          </div>

          {/* Action / room error banner */}
          {(sync.lastActionError || roomError) && (
            <div
              role="alert"
              className="mb-3 flex w-full max-w-md items-center justify-between gap-2 rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-medium text-[var(--accent)]"
            >
              <span>
                {sync.lastActionError
                  ? t.errors[sync.lastActionError] ?? t.errors.NETWORK_ERROR
                  : roomError}
              </span>
              <button
                type="button"
                onClick={() => {
                  sync.clearActionError();
                  setRoomError(null);
                }}
                aria-label={t.cancel}
                className="pressable -me-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          )}

          {/* Autoplay audio activation banner */}
          {sync.needsAudioUnlock && currentTrack && (
            <button
              type="button"
              onClick={() => void sync.unlockAudio()}
              className="pressable mb-4 flex h-11 items-center gap-2 rounded-full bg-[var(--accent-fill)] px-6 text-xs font-semibold text-white shadow-lg hover:bg-[var(--accent-fill-hover)]"
            >
              <Volume2 className="h-4 w-4" strokeWidth={1.75} />
              <span>{t.unlockAudioBtn}</span>
            </button>
          )}

          {/* EMPTY ROOM STATE */}
          {!currentTrack ? (
            <div className="flex max-w-md flex-col items-start py-12 text-start sm:items-center sm:text-center">
              <div className="mb-6 flex h-44 w-44 items-center justify-center rounded-[16px] border border-[var(--hairline-strong)] bg-[var(--bg-subtle)] text-[var(--ink-tertiary)] sm:h-52 sm:w-52">
                <Disc3 className="h-16 w-16" strokeWidth={1.25} />
              </div>
              <h2 className="text-xl font-bold text-[var(--ink-primary)] sm:text-2xl">
                {t.nothingPlaying}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                {t.nothingPlayingDesc}
              </p>
              {canControl ? (
                <button
                  type="button"
                  onClick={() => setAddMusicOpen(true)}
                  className="pressable mt-6 flex h-11 items-center gap-2 rounded-full bg-[var(--accent-fill)] px-6 text-sm font-semibold text-white hover:bg-[var(--accent-fill-hover)]"
                >
                  <Plus className="h-4 w-4" strokeWidth={2} />
                  <span>{t.addMusicBtn}</span>
                </button>
              ) : (
                <p className="mt-5 text-xs text-[var(--ink-tertiary)]">{t.hostOnlyHint}</p>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Lyrics Mode OR Mobile Lyrics Tab */}
              <div
                className={`h-[calc(100dvh-232px-env(safe-area-inset-bottom))] w-full justify-center lg:h-full ${
                  mobileTab === 'lyrics' ? 'flex' : 'hidden'
                } ${stageMode === 'lyrics' ? 'lg:flex' : 'lg:hidden'}`}
              >
                {renderLyricsContent()}
              </div>

              {/* Player Artwork Mode */}
              <div
                className={`w-full max-w-[460px] flex-col items-center ${
                  mobileTab === 'player' ? 'flex' : 'hidden'
                } ${stageMode === 'player' ? 'lg:flex' : 'lg:hidden'}`}
              >
                {/* Clean Album Sleeve — shared-element View Transition target */}
                <div
                  className={`sleeve-shadow relative aspect-square w-[min(68vw,256px)] overflow-hidden rounded-[16px] border border-[var(--hairline)] bg-[var(--bg-subtle)] transition-transform duration-700 sm:w-[264px] lg:w-[244px] xl:w-[272px] ${
                    playback.isPlaying ? 'scale-100' : 'scale-[0.96]'
                  }`}
                  style={{
                    transitionTimingFunction: 'var(--spring-hero)',
                    viewTransitionName: `room-cover-${room.code}`,
                  }}
                >
                  {coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={coverUrl}
                      alt={currentTrack.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                      <Music className="h-20 w-20" strokeWidth={1.25} />
                    </div>
                  )}

                  {sync.isBuffering && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <Loader2 className="h-8 w-8 animate-spin text-white" />
                    </div>
                  )}
                </div>

                {/* Track Title, Artist, Technical Metadata, Favorite & More */}
                <div className="mt-4 flex w-full items-start justify-between gap-2 sm:mt-5">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-xl font-bold text-[var(--ink-primary)] sm:text-2xl">
                      {currentTrack.title}
                    </h2>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm text-[var(--ink-secondary)]">
                      <p className="truncate">
                        <bdi>{currentTrack.artist}</bdi>
                        {currentTrack.album ? (
                          <span className="text-[var(--ink-tertiary)]">
                            {' '}— <bdi>{currentTrack.album}</bdi>
                          </span>
                        ) : null}
                      </p>
                      {currentTrack.artist === 'Unknown Artist' && (
                        <button
                          type="button"
                          onClick={openIdentifyModal}
                          aria-label={t.identifyTrack}
                          title={t.identifyTrack}
                          className="pressable -my-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                        >
                          <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-medium text-[var(--ink-tertiary)]">
                      <span className="mono-ltr rounded border border-[var(--hairline-strong)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--ink-secondary)]">
                        {currentTrack.lossless
                          ? `${currentTrack.codec ?? 'FLAC'}`
                          : currentTrack.codec ?? 'AUDIO'}
                      </span>
                      {currentTrack.bitrate && (
                        <span className="mono-ltr">{currentTrack.bitrate} kbps</span>
                      )}
                      {currentTrack.identifiedSource &&
                        currentTrack.identifiedSource !== 'tags' && (
                          <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                            <Sparkles className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.75} />
                            <span>{t.autoIdentified}</span>
                          </span>
                        )}
                      {playback.playbackRate !== 1 && (
                        <span className="mono-ltr font-semibold text-[var(--accent)]">
                          {playback.playbackRate}×
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(currentTrack.id)}
                      aria-label={isFav ? 'Remove favorite' : 'Favorite'}
                      aria-pressed={isFav}
                      className={`pressable flex h-11 w-11 items-center justify-center rounded-full hover:bg-[var(--bg-hover)] ${
                        isFav ? 'text-[var(--accent)]' : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      <StarIcon size={19} filled={isFav} />
                    </button>
                    <div ref={moreMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen((v) => {
                            const next = !v;
                            if (next) setSpeedOpen(false);
                            return next;
                          });
                          setStatsOpen(false);
                        }}
                        aria-label="More track options"
                        aria-haspopup="menu"
                        aria-expanded={moreOpen}
                        className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
                      </button>

                      {/* Solid elevated popover (never glass-on-glass) */}
                      {moreOpen && (
                        <div
                          role="menu"
                          className="animate-sheet-enter absolute top-12 end-0 z-30 w-56 overflow-hidden rounded-[16px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] p-1.5 text-xs shadow-xl"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={openIdentifyModal}
                            className="pressable flex min-h-[44px] w-full items-center gap-2.5 rounded-[10px] px-3 text-start font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            <Sparkles className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                            <span>{t.identifyTrack}</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreOpen(false);
                              setStatsOpen((v) => !v);
                            }}
                            className="pressable flex min-h-[44px] w-full items-center gap-2.5 rounded-[10px] px-3 text-start font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            <Info className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                            <span>{t.statsForNerds}</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreOpen(false);
                              setStageMode('lyrics');
                              setMobileTab('lyrics');
                            }}
                            className="pressable flex min-h-[44px] w-full items-center gap-2.5 rounded-[10px] px-3 text-start font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            <LyricsIcon size={16} className="text-[var(--ink-secondary)]" />
                            <span>{t.lyrics}</span>
                          </button>
                          <a
                            role="menuitem"
                            href={`/api/tracks/${currentTrack.id}/stream`}
                            download={`${currentTrack.artist} - ${currentTrack.title}`}
                            onClick={() => setMoreOpen(false)}
                            className="pressable flex min-h-[44px] w-full items-center gap-2.5 rounded-[10px] px-3 text-start font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            <Download className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                            <span>{t.downloadTrack}</span>
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Solid Stats for Nerds strip */}
                {statsOpen && (
                  <div className="mt-3 grid w-full grid-cols-2 gap-x-6 gap-y-2 border-y border-[var(--hairline)] py-3 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">{t.codec}</span>
                      <span className="mono-ltr font-semibold text-[var(--ink-primary)]">
                        {currentTrack.codec ?? '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">{t.bitrate}</span>
                      <span className="mono-ltr font-semibold text-[var(--ink-primary)]">
                        {currentTrack.bitrate ? `${currentTrack.bitrate} kbps` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">{t.sampleRate}</span>
                      <span className="mono-ltr font-semibold text-[var(--ink-primary)]">
                        {currentTrack.sampleRate
                          ? `${(currentTrack.sampleRate / 1000).toFixed(1)} kHz`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-tertiary)]">{t.fileSize}</span>
                      <span className="mono-ltr font-semibold text-[var(--ink-primary)]">
                        {formatBytes(currentTrack.fileSize)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Inline Active Lyric Preview Trigger */}
                <button
                  type="button"
                  onClick={() => {
                    setStageMode('lyrics');
                    setMobileTab('lyrics');
                  }}
                  className="pressable mt-2.5 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[12px] border border-[var(--hairline)] px-3.5 text-start hover:bg-[var(--bg-hover)]"
                >
                  <span
                    dir={activeLyricLine ? (activeLyricIsRtl ? 'rtl' : 'ltr') : dir}
                    className="truncate text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    {activeLyricLine || t.lyrics}
                  </span>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 text-[var(--ink-tertiary)] ${
                      dir === 'rtl' ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>

                {/* Surface #2: Floating Optical Liquid Glass Transport Deck */}
                <LiquidGlass
                  radius={24}
                  bevel={18}
                  strength={26}
                  frost={4}
                  mirrorCoverUrl={coverUrl}
                  className="mt-3 w-full p-3.5 sm:p-4"
                >
                  {/* Phase-Lock Scrubber (strictly LTR, 44px hit height) */}
                  <div className="media-ltr relative w-full">
                    {scrubValue !== null && (
                      <div
                        className="mono-ltr pointer-events-none absolute -top-7 -translate-x-1/2 rounded-full bg-[var(--ink-primary)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--bg-canvas)] shadow-md"
                        style={{ left: `${Math.max(8, Math.min(92, progressPct))}%` }}
                      >
                        {formatClock(scrubValue)}
                      </div>
                    )}
                    <div className="relative flex h-11 items-center">
                      <div className="relative h-[4px] w-full overflow-hidden rounded-full bg-[var(--hairline-strong)]">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-[var(--ink-tertiary)] opacity-45 transition-[width] duration-300"
                          style={{ width: `${sync.bufferedPct}%` }}
                        />
                        <div
                          className="relative h-full rounded-full bg-[var(--ink-primary)] transition-[width] duration-75"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      {/* Signature Studio Phase-Lock Tally Needle */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 h-3.5 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)]"
                        style={{ left: `${progressPct}%` }}
                      />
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
                          setScrubValue(Number(e.target.value));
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
                        className="livemusic-range absolute inset-0 h-11 w-full opacity-0 hover:opacity-100 focus-visible:opacity-100 active:opacity-100 disabled:cursor-not-allowed"
                        aria-label="Seek"
                      />
                    </div>
                    <div className="mono-ltr flex justify-between text-[11px] font-medium text-[var(--ink-secondary)]">
                      <span>{formatClock(effectiveTime)}</span>
                      <span>-{formatClock(Math.max(0, duration - effectiveTime))}</span>
                    </div>
                  </div>

                  {/* Transport Controls (strictly LTR, >=44px hit targets) */}
                  <div className="media-ltr mt-2 flex w-full items-center justify-between">
                    <button
                      type="button"
                      disabled={!canControl}
                      onClick={() => void sync.dispatchAction('toggle_shuffle')}
                      aria-label="Shuffle"
                      aria-pressed={playback.shuffle}
                      title="Shuffle"
                      className={`pressable flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-35 ${
                        playback.shuffle
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <ShuffleIcon size={19} />
                    </button>

                    <button
                      type="button"
                      disabled={!canControl}
                      onClick={() => void sync.dispatchAction('prev')}
                      aria-label="Previous"
                      title="Previous"
                      className="pressable flex h-12 w-12 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
                    >
                      <BackwardIcon size={26} />
                    </button>

                    <button
                      type="button"
                      disabled={!canControl}
                      onClick={() => void handlePlayPause()}
                      aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                      title={playback.isPlaying ? 'Pause' : 'Play'}
                      className="pressable flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)] shadow-md disabled:opacity-45"
                    >
                      {playback.isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
                    </button>

                    <button
                      type="button"
                      disabled={!canControl}
                      onClick={() => void sync.dispatchAction('next')}
                      aria-label="Next"
                      title="Next"
                      className="pressable flex h-12 w-12 items-center justify-center rounded-full text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
                    >
                      <ForwardIcon size={26} />
                    </button>

                    <button
                      type="button"
                      disabled={!canControl}
                      onClick={() => void handleCycleRepeat()}
                      aria-label={`Repeat: ${playback.repeatMode}`}
                      title={`Repeat: ${playback.repeatMode}`}
                      className={`pressable flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-35 ${
                        playback.repeatMode !== 'off'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {playback.repeatMode === 'one' ? (
                        <RepeatOneIcon size={19} />
                      ) : (
                        <RepeatIcon size={19} />
                      )}
                    </button>
                  </div>

                  {/* Utility Row: Volume + Lyrics + Speed */}
                  <div className="media-ltr mt-2 flex w-full items-center justify-between gap-2 border-t border-[var(--hairline)] pt-1.5">
                    <div className="flex min-w-0 max-w-[180px] flex-1 items-center gap-1">
                      <button
                        type="button"
                        onClick={sync.toggleMute}
                        aria-label={sync.muted ? 'Unmute' : 'Mute'}
                        className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <VolumeIcon level={sync.muted ? 0 : sync.volume} size={18} />
                      </button>
                      <div className="relative flex h-11 flex-1 items-center">
                        <div className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--hairline-strong)]">
                          <div
                            className="h-full rounded-full bg-[var(--ink-primary)]"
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
                          className="livemusic-range absolute inset-0 h-11 w-full opacity-0 hover:opacity-100 focus-visible:opacity-100 active:opacity-100"
                          aria-label="Volume"
                        />
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setStageMode('lyrics');
                          setMobileTab('lyrics');
                        }}
                        aria-label={t.lyrics}
                        title={t.lyrics}
                        className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <LyricsIcon size={18} />
                      </button>

                      <div ref={speedMenuRef} className="relative">
                        <button
                          type="button"
                          disabled={!canControl}
                          onClick={() =>
                            setSpeedOpen((v) => {
                              const next = !v;
                              if (next) setMoreOpen(false);
                              return next;
                            })
                          }
                          aria-label={`${t.speed}: ${playback.playbackRate}x`}
                          aria-haspopup="menu"
                          aria-expanded={speedOpen}
                          className="pressable mono-ltr flex h-11 min-w-[48px] items-center justify-center rounded-full px-2.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
                        >
                          {playback.playbackRate}×
                        </button>
                        {speedOpen && (
                          <div
                            role="menu"
                            className="animate-sheet-enter absolute bottom-12 right-0 z-30 flex flex-col gap-0.5 rounded-[14px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] p-1 shadow-xl"
                          >
                            {SPEED_OPTIONS.map((rate) => (
                              <button
                                key={rate}
                                type="button"
                                role="menuitemradio"
                                aria-checked={playback.playbackRate === rate}
                                onClick={() => {
                                  setSpeedOpen(false);
                                  void sync.dispatchAction('set_rate', { playbackRate: rate });
                                }}
                                className={`pressable mono-ltr flex h-11 min-w-[64px] items-center justify-center rounded-[10px] px-3 text-xs font-semibold ${
                                  playback.playbackRate === rate
                                    ? 'bg-[var(--accent-fill)] text-white'
                                    : 'text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]'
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

                  {/* Quick Vector Reactions Strip (zero raw emojis in toolbar, 44px hit area) */}
                  <div className="media-ltr mt-1 flex items-center justify-between border-t border-[var(--hairline)] pt-1">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void sync.dispatchAction('reaction', { emoji })}
                        aria-label={`React ${emoji}`}
                        className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                      >
                        <ReactionGlyph emoji={emoji} size={18} />
                      </button>
                    ))}
                  </div>
                </LiquidGlass>
              </div>
            </>
          )}
        </section>

        {/* Session Ledger Sidebar — Unboxed matte editorial column (zero glass box) */}
        <aside
          className={`flex-col ${
            mobileTab === 'queue' || mobileTab === 'social'
              ? currentTrack
                ? 'flex h-[calc(100dvh-232px-env(safe-area-inset-bottom))]'
                : 'flex h-[calc(100dvh-168px-env(safe-area-inset-bottom))]'
              : 'hidden'
          } lg:flex lg:h-[calc(100dvh-104px)] lg:border-s lg:border-[var(--hairline)] lg:ps-6`}
        >
          {/* Liquid Sliding Tabs */}
          <div className={`pb-3 ${mobileTab === 'queue' ? 'hidden lg:block' : 'block'}`}>
            <SlidingTabs
              ariaLabel="Room panel"
              value={sideTab}
              onChange={(next) => setSideTab(next)}
              className="hidden lg:flex"
              compact
              options={[
                {
                  value: 'queue',
                  label: (
                    <>
                      <QueueIcon size={15} />
                      <span>{t.queueTab}</span>
                    </>
                  ),
                },
                {
                  value: 'chat',
                  label: (
                    <>
                      <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t.chatTab}</span>
                    </>
                  ),
                },
                {
                  value: 'members',
                  label: (
                    <>
                      <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span className="mono-ltr">{snapshot.members.length}</span>
                    </>
                  ),
                },
              ]}
            />

            {/* Mobile Social sub-toggle */}
            <SlidingTabs
              ariaLabel="Social panel"
              value={sideTab === 'members' ? 'members' : 'chat'}
              onChange={(next) => setSideTab(next)}
              className="flex lg:hidden"
              compact
              options={[
                {
                  value: 'chat',
                  label: (
                    <>
                      <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t.chatTab}</span>
                    </>
                  ),
                },
                {
                  value: 'members',
                  label: (
                    <>
                      <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t.membersTab}</span>
                      <span className="mono-ltr opacity-70">({snapshot.members.length})</span>
                    </>
                  ),
                },
              ]}
            />
          </div>

          {/* Tab Body */}
          <div className="soft-scroll min-h-0 flex-1 overflow-y-auto py-1">
            {(sideTab === 'queue' || mobileTab === 'queue') &&
              !(mobileTab === 'social' && sideTab !== 'queue') && (
                <div className="flex h-full flex-col">
                  {canControl && (
                    <button
                      type="button"
                      onClick={() => setAddMusicOpen(true)}
                      className="pressable mb-4 flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--accent-fill)] text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)]"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2} />
                      <span>{t.addMusicBtn}</span>
                    </button>
                  )}

                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                      {t.upNext} ({snapshot.queue.length})
                    </span>
                    {canControl && snapshot.queue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void sync.dispatchAction('queue_clear')}
                        className="pressable flex h-11 items-center rounded-full px-3 text-xs font-medium text-[var(--ink-tertiary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                      >
                        {t.clearQueue}
                      </button>
                    )}
                  </div>

                  {snapshot.queue.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center border-t border-[var(--hairline)] py-12 text-center">
                      <p className="text-xs text-[var(--ink-secondary)]">{t.emptyQueue}</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
                      {snapshot.queue.map((track, idx) => {
                        const isCurrent = track.id === playback.currentTrackId;
                        return (
                          <div
                            key={`${track.id}-${idx}`}
                            className={`flex min-h-[64px] items-center gap-2.5 px-2 py-2 ${
                              isCurrent ? 'rounded-[12px] bg-[var(--accent-soft)]' : ''
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!canControl}
                              aria-label={`${t.playNow}: ${track.title} — ${track.artist}`}
                              onClick={() =>
                                void sync.dispatchAction('play', {
                                  trackId: track.id,
                                  positionSec: 0,
                                })
                              }
                              className="pressable flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-start disabled:cursor-default"
                            >
                              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
                                {track.coverFile ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={`/api/tracks/${track.id}/cover?v=${encodeURIComponent(track.coverFile)}`}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                                    <Music className="h-4 w-4" strokeWidth={1.75} />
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
                              </div>

                              <div className="min-w-0 flex-1">
                                <p
                                  className={`truncate text-xs font-semibold ${
                                    isCurrent ? 'text-[var(--accent)]' : 'text-[var(--ink-primary)]'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--ink-secondary)]">
                                  <span className="truncate">{track.artist}</span>
                                  <span className="mono-ltr shrink-0 text-[var(--ink-tertiary)]">
                                    {formatClock(track.duration)}
                                  </span>
                                </div>
                              </div>
                            </button>

                            {canControl && (
                              <div className="flex shrink-0 items-center">
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    aria-label="Move up"
                                    onClick={() =>
                                      void sync.dispatchAction('queue_reorder', {
                                        fromIndex: idx,
                                        toIndex: idx - 1,
                                      })
                                    }
                                    className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                )}
                                {idx < snapshot.queue.length - 1 && (
                                  <button
                                    type="button"
                                    aria-label="Move down"
                                    onClick={() =>
                                      void sync.dispatchAction('queue_reorder', {
                                        fromIndex: idx,
                                        toIndex: idx + 1,
                                      })
                                    }
                                    className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={t.removeFromQueue}
                                  title={t.removeFromQueue}
                                  onClick={() =>
                                    void sync.dispatchAction('queue_remove', { index: idx })
                                  }
                                  className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-tertiary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                                >
                                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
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
                <div className="flex-1 space-y-3 pb-4">
                  {snapshot.messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                      <p className="text-xs text-[var(--ink-secondary)]">{t.noMessages}</p>
                    </div>
                  ) : (
                    snapshot.messages.map((msg) => {
                      if (msg.type === 'system') {
                        return (
                          <div
                            key={msg.id}
                            className="py-1 text-center text-[11px] text-[var(--ink-tertiary)]"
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
                            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: msg.avatarColor }}
                          >
                            {msg.displayName.slice(0, 1).toUpperCase()}
                          </span>
                          <div
                            className={`max-w-[78%] rounded-[14px] px-3.5 py-2 text-xs leading-relaxed ${
                              isMine
                                ? 'bg-[var(--accent-fill)] text-white'
                                : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                            }`}
                          >
                            {!isMine && (
                              <p className="mb-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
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
              <div className="space-y-6">
                <div className="border-b border-[var(--hairline)] pb-5">
                  <p className="mb-2.5 text-xs font-semibold text-[var(--ink-secondary)]">
                    {t.inviteLink}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="mono-ltr flex h-11 flex-1 items-center truncate rounded-[12px] border border-[var(--hairline)] bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold tracking-[0.14em] text-[var(--ink-primary)]">
                      {room.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 text-xs font-semibold text-[var(--bg-canvas)]"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>{t.copied}</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{t.copyLink}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isHost && (
                  <div className="border-b border-[var(--hairline)] pb-5">
                    <p className="mb-2.5 text-xs font-semibold text-[var(--ink-secondary)]">
                      {t.controlMode}
                    </p>
                    <SlidingTabs
                      ariaLabel={t.controlMode}
                      value={room.controlMode}
                      compact
                      onChange={(next) => void handleToggleControlMode(next)}
                      options={[
                        {
                          value: 'collaborative',
                          label: (
                            <>
                              <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>{t.collaborative.split('(')[0].trim()}</span>
                            </>
                          ),
                        },
                        {
                          value: 'host_only',
                          label: (
                            <>
                              <Crown className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>{t.hostOnly.split('(')[0].trim()}</span>
                            </>
                          ),
                        },
                      ]}
                    />
                  </div>
                )}

                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--ink-secondary)]">
                    {t.membersTab} ({snapshot.members.length})
                  </p>
                  <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
                    {snapshot.members.map((member) => {
                      const isMemberHost = member.userId === room.hostId;
                      return (
                        <div
                          key={member.userId}
                          className="flex min-h-[58px] items-center gap-3 py-2"
                        >
                          <div className="relative">
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                              style={{ backgroundColor: member.avatarColor }}
                            >
                              {member.displayName.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-canvas)] bg-[var(--accent)]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                                {member.displayName}
                              </p>
                              {isMemberHost && (
                                <Crown
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                                  strokeWidth={1.75}
                                />
                              )}
                            </div>
                            <p className="truncate text-start text-[11px] text-[var(--ink-tertiary)]">
                              <span className="mono-ltr inline-block">@{member.username}</span>
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteRoom()}
                    className="pressable flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    <span>{t.deleteRoom}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Chat composer anchored at bottom when Chat tab active */}
          {((sideTab === 'chat' && mobileTab !== 'queue') ||
            (mobileTab === 'social' && sideTab !== 'members')) && (
            <div className="shrink-0 border-t border-[var(--hairline)] pt-3">
              <div className="media-ltr mb-2 flex items-center justify-between">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`React ${emoji}`}
                    onClick={() => void sync.dispatchAction('reaction', { emoji })}
                    className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  >
                    <ReactionGlyph emoji={emoji} size={17} />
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
                  aria-label={t.chatPlaceholder}
                  className="h-11 min-w-0 flex-1 rounded-full border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-4 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label={t.send}
                  disabled={sendingChat || !chatText.trim()}
                  className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-fill)] text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-40"
                >
                  <Send className={`h-4 w-4 ${dir === 'rtl' ? '-scale-x-100' : ''}`} strokeWidth={1.75} />
                </button>
              </form>
            </div>
          )}
        </aside>
      </main>

      {/* Mobile Persistent Mini-Player Bar (yields when a modal sheet opens to keep <= 3 glass surfaces) */}
      {currentTrack && mobileTab !== 'player' && !anyModalOpen && (
        <div className="fixed inset-x-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-30 lg:hidden">
          <LiquidGlass
            radius={20}
            bevel={16}
            strength={24}
            frost={4}
            mirrorCoverUrl={coverUrl}
            className="flex items-center gap-2 p-2"
          >
            <button
              type="button"
              onClick={() => setMobileTab('player')}
              className="pressable flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-start"
            >
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
                {coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={coverUrl}
                    alt={currentTrack.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                    <Music className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                  {currentTrack.title}
                </p>
                <p className="truncate text-[11px] text-[var(--ink-secondary)]">
                  {currentTrack.artist}
                </p>
              </div>
            </button>
            <div className="media-ltr flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                disabled={!canControl}
                onClick={() => void handlePlayPause()}
                className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)] disabled:opacity-45"
              >
                {playback.isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
              </button>
              <button
                type="button"
                aria-label="Next"
                disabled={!canControl}
                onClick={() => void sync.dispatchAction('next')}
                className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-primary)] disabled:opacity-40"
              >
                <ForwardIcon size={20} />
              </button>
            </div>
          </LiquidGlass>
        </div>
      )}

      {/* Surface #3: Mobile Floating Bottom Tab Dock (LiquidGlass capsule + SlidingTabs) */}
      {!anyModalOpen && (
        <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 lg:hidden">
          <LiquidGlass
            as="nav"
            aria-label="Room navigation"
            radius={9999}
            bevel={14}
            strength={24}
            frost={4}
            mirrorCoverUrl={coverUrl}
            className="p-1"
          >
            <SlidingTabs
              ariaLabel="Room sections"
              variant="bare"
              compact
              value={mobileTab}
              onChange={(next) => {
                setMobileTab(next);
                if (next === 'player') setStageMode('player');
                if (next === 'queue') setSideTab('queue');
                if (next === 'social') {
                  if (sideTab === 'queue') setSideTab('chat');
                  setUnreadChat(0);
                  const msgs = snapshot.messages;
                  lastSeenMessageIdRef.current = msgs.length > 0 ? msgs[msgs.length - 1].id : null;
                }
              }}
              options={[
                {
                  value: 'player',
                  label: (
                    <span className="flex flex-col items-center gap-0.5 text-[10px]">
                      <Disc3 className="h-[18px] w-[18px]" strokeWidth={1.75} />
                      <span>{t.navPlayer}</span>
                    </span>
                  ),
                },
                {
                  value: 'lyrics',
                  label: (
                    <span className="flex flex-col items-center gap-0.5 text-[10px]">
                      <LyricsIcon size={17} active={mobileTab === 'lyrics'} />
                      <span>{t.navLyrics}</span>
                    </span>
                  ),
                },
                {
                  value: 'queue',
                  label: (
                    <span className="flex flex-col items-center gap-0.5 text-[10px]">
                      <QueueIcon size={17} />
                      <span>{t.navQueue}</span>
                    </span>
                  ),
                },
                {
                  value: 'social',
                  badge: mobileTab !== 'social' ? unreadChat : 0,
                  label: (
                    <span className="flex flex-col items-center gap-0.5 text-[10px]">
                      <MessageSquare className="h-[17px] w-[17px]" strokeWidth={1.75} />
                      <span>{t.navSocial}</span>
                    </span>
                  ),
                },
              ]}
            />
          </LiquidGlass>
        </div>
      )}

      {/* Track Identification Modal Sheet (plain scrim parent so LiquidGlass refracts stage) */}
      {identifyOpen && currentTrack && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="identify-track-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-2 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIdentifyOpen(false);
          }}
        >
          <LiquidGlass
            radius={24}
            bevel={18}
            strength={20}
            frost={14}
            strong
            className="animate-sheet-enter flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden pb-safe sm:pb-0"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--hairline)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                <h3
                  id="identify-track-title"
                  className="text-sm font-bold text-[var(--ink-primary)] sm:text-base"
                >
                  {t.identifyTrack}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t.cancel}
                onClick={() => setIdentifyOpen(false)}
                className="pressable -m-1 flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} />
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
                  aria-label={t.identifySearchPlaceholder}
                  className="h-11 min-w-0 flex-1 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={identifyBusy}
                  className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--accent-fill)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
                >
                  {identifyBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.lyricsSearchBtn}</span>
                </button>
              </form>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  checked={refetchLyricsOnApply}
                  onChange={(e) => setRefetchLyricsOnApply(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent-fill)]"
                />
                <span>{t.refetchLyricsAfterApply}</span>
              </label>

              {identifyBusy ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-[var(--ink-secondary)]">
                  <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                  <span>{t.identifying}</span>
                </div>
              ) : identifyMessage ? (
                <p
                  role="alert"
                  className="border-y border-[var(--hairline)] py-8 text-center text-xs text-[var(--ink-secondary)]"
                >
                  {identifyMessage}
                </p>
              ) : (
                <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
                  {identifyCandidates.map((cand) => (
                    <div key={cand.id} className="flex items-center gap-3 py-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
                        {cand.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={cand.coverUrl}
                            alt={cand.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                            <Music className="h-4 w-4" strokeWidth={1.75} />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                          {cand.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--ink-secondary)]">
                          <bdi>{cand.artist}</bdi>
                          {cand.album ? (
                            <>
                              {' '}· <bdi>{cand.album}</bdi>
                            </>
                          ) : null}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-[10px] text-[var(--ink-tertiary)]">
                          <span className="mono-ltr font-semibold text-[var(--accent)]">
                            {cand.confidence}%
                          </span>
                          <span className="mono-ltr uppercase">{cand.source}</span>
                          {cand.duration > 0 && (
                            <span className="mono-ltr">{formatClock(cand.duration)}</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={applyingCandidateId !== null}
                        onClick={() => void handleApplyIdentifiedTrack(cand)}
                        className="pressable flex h-11 shrink-0 items-center justify-center rounded-full bg-[var(--ink-primary)] px-4 text-xs font-semibold text-[var(--bg-canvas)] disabled:opacity-55"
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
          </LiquidGlass>
        </div>
      )}

      <AddMusicModal
        open={addMusicOpen}
        onClose={() => setAddMusicOpen(false)}
        roomCode={room.code}
        onTrackAddedToRoom={handleAddLibraryTrack}
      />
      </div>
    </>
  );
}
