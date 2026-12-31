'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  PlaybackState,
  RoomListener,
  RoomReaction,
  RoomSnapshot,
  Track,
} from '@/lib/types';

export type SyncStatus = 'syncing' | 'synced' | 'reconnecting';

export interface FloatingReaction extends RoomReaction {
  offsetLeft: number;
  driftX: number;
}

export interface UseSyncRoomResult {
  snapshot: RoomSnapshot | null;
  loading: boolean;
  error: string | null;
  roomClosed: boolean;
  passcodeRequired: { code: string; name: string } | null;
  syncStatus: SyncStatus;
  rttMs: number;
  driftMs: number;
  clockOffsetMs: number;
  currentTimeSec: number;
  audioDurationSec: number;
  bufferedPct: number;
  needsAudioUnlock: boolean;
  isBuffering: boolean;
  resyncing: boolean;
  volume: number;
  muted: boolean;
  reactions: FloatingReaction[];
  lastActionError: string | null;
  audioRef: React.RefCallback<HTMLAudioElement>;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  unlockAudio: () => Promise<void>;
  forceResync: () => Promise<void>;
  dispatchAction: (
    type: string,
    payload?: Record<string, unknown>
  ) => Promise<{ ok: boolean; error?: string }>;
  updateRoomSettings: (
    patch: Record<string, unknown>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteRoom: () => Promise<boolean>;
  submitPasscode: (passcode: string) => Promise<boolean>;
  clearActionError: () => void;
  getLivePosition: () => number;
}

function computeTargetPosition(
  playback: PlaybackState,
  estimatedServerNowMs: number,
  durationSec?: number
): number {
  let pos = playback.anchorPositionSec;
  if (playback.isPlaying && estimatedServerNowMs > playback.anchorServerTimeMs) {
    const elapsedSec = (estimatedServerNowMs - playback.anchorServerTimeMs) / 1000;
    pos += elapsedSec * (playback.playbackRate || 1);
  }
  if (pos < 0) pos = 0;
  if (durationSec && Number.isFinite(durationSec) && durationSec > 0 && pos > durationSec) {
    pos = durationSec;
  }
  return pos;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function useSyncRoom(roomCode: string, enabled: boolean): UseSyncRoomResult {
  const normalizedCode = roomCode.trim().toUpperCase();

  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roomClosed, setRoomClosed] = useState(false);
  const [passcodeRequired, setPasscodeRequired] = useState<{ code: string; name: string } | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [rttMs, setRttMs] = useState<number>(0);
  const [driftMs, setDriftMs] = useState<number>(0);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [bufferedPct, setBufferedPct] = useState<number>(0);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  const [volume, setVolumeState] = useState<number>(0.85);
  const [muted, setMuted] = useState<boolean>(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [lastActionError, setLastActionError] = useState<string | null>(null);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioRef = useCallback((node: HTMLAudioElement | null) => {
    audioElRef.current = node;
    setAudioEl(node);
  }, []);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const connectSseRef = useRef<(() => void) | null>(null);
  const lastDriftMsRef = useRef<number>(0);
  const reactionTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const resyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Monotonic performance.now()-based clock calibration refs
  const serverPerfOffsetRef = useRef<number>(0);
  const clockCalibratedRef = useRef<boolean>(false);
  const clockOffsetRef = useRef<number>(0);

  // Monotonic playback.version & transition guards
  const lastVersionRef = useRef<number>(0);
  const lastSyncedVersionRef = useRef<number>(0);
  const activeTrackIdRef = useRef<string | null>(null);
  const lastEndedSentRef = useRef<string | null>(null);
  const passcodeRef = useRef<string | null>(null);

  // Seek micro-lead scheduler & post-seek verification refs
  const scheduledPlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHardSeekAtRef = useRef<number>(0);
  const pendingSeekVerifyRef = useRef<{ version: number; attempts: number } | null>(null);

  snapshotRef.current = snapshot;
  clockOffsetRef.current = clockOffsetMs;

  const updateDriftMs = useCallback((nextMs: number, force = false) => {
    if (force || Math.abs(nextMs - lastDriftMsRef.current) >= 12) {
      lastDriftMsRef.current = nextMs;
      setDriftMs(nextMs);
    }
  }, []);

  const getEstimatedServerNow = useCallback((): number => {
    if (clockCalibratedRef.current && typeof performance !== 'undefined') {
      return performance.now() + serverPerfOffsetRef.current;
    }
    return Date.now() + clockOffsetRef.current;
  }, []);

  // Reset version guards and release preloaded audio when switching rooms or unmounting
  useEffect(() => {
    lastVersionRef.current = 0;
    lastSyncedVersionRef.current = 0;
    activeTrackIdRef.current = null;
    pendingSeekVerifyRef.current = null;
    if (scheduledPlayTimerRef.current) {
      clearTimeout(scheduledPlayTimerRef.current);
      scheduledPlayTimerRef.current = null;
    }
    return () => {
      if (preloadAudioRef.current) {
        preloadAudioRef.current.removeAttribute('src');
        preloadAudioRef.current.load();
        preloadAudioRef.current = null;
      }
      if (resyncTimerRef.current) {
        clearTimeout(resyncTimerRef.current);
        resyncTimerRef.current = null;
      }
      for (const timer of reactionTimersRef.current) {
        clearTimeout(timer);
      }
      reactionTimersRef.current.clear();
    };
  }, [normalizedCode]);

  // Load saved volume preference
  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem('livemusic_volume') ??
        window.localStorage.getItem('bitchord_volume');
      if (saved !== null) {
        const val = Number(saved);
        if (Number.isFinite(val) && val >= 0 && val <= 1) {
          setVolumeState(val);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const applyVolumeToEl = useCallback((vol: number, isMuted: boolean) => {
    const el = audioElRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, vol));
    el.muted = isMuted;
  }, []);

  const setVolume = useCallback(
    (v: number) => {
      const clamped = Math.max(0, Math.min(1, v));
      setVolumeState(clamped);
      const nextMuted = clamped === 0 ? true : false;
      setMuted(nextMuted);
      applyVolumeToEl(clamped, nextMuted);
      try {
        window.localStorage.setItem('livemusic_volume', String(clamped));
      } catch {
        // ignore
      }
    },
    [applyVolumeToEl]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      applyVolumeToEl(volume, next);
      return next;
    });
  }, [applyVolumeToEl, volume]);

  // Monotonic performance.now() NTP clock calibration (median of best 3 RTT samples)
  const calibrateClock = useCallback(async () => {
    const samples: Array<{ rtt: number; perfOffset: number; wallOffset: number }> = [];
    for (let i = 0; i < 5; i += 1) {
      try {
        const p0 = performance.now();
        const w0 = Date.now();
        const res = await fetch('/api/time', { cache: 'no-store' });
        const p3 = performance.now();
        const w3 = Date.now();
        if (!res.ok) continue;
        const data = (await res.json()) as { serverTime: number };
        const rtt = Math.max(0.5, p3 - p0);
        const perfOffset = data.serverTime - (p0 + p3) / 2;
        const wallOffset = data.serverTime - (w0 + w3) / 2;
        samples.push({ rtt, perfOffset, wallOffset });
      } catch {
        // skip failed ping
      }
    }
    if (samples.length > 0) {
      samples.sort((a, b) => a.rtt - b.rtt);
      const best = samples.slice(0, Math.min(3, samples.length));
      const medPerfOffset = median(best.map((s) => s.perfOffset));
      const medWallOffset = median(best.map((s) => s.wallOffset));
      serverPerfOffsetRef.current = medPerfOffset;
      clockCalibratedRef.current = true;
      clockOffsetRef.current = medWallOffset;
      setClockOffsetMs(medWallOffset);
      setRttMs(Math.round(best[0].rtt));
    }
  }, []);

  const clearScheduledPlay = useCallback(() => {
    if (scheduledPlayTimerRef.current) {
      clearTimeout(scheduledPlayTimerRef.current);
      scheduledPlayTimerRef.current = null;
    }
  }, []);

  const getLivePosition = useCallback((): number => {
    const snap = snapshotRef.current;
    if (!snap) return 0;
    return computeTargetPosition(
      snap.playback,
      getEstimatedServerNow(),
      snap.currentTrack?.duration || audioElRef.current?.duration || undefined
    );
  }, [getEstimatedServerNow]);

  // Apply authoritative playback state only if monotonic version is >= current
  const applyIncomingPlayback = useCallback(
    (incomingPlayback: PlaybackState, incomingTrack?: Track | null) => {
      if (incomingPlayback.version < lastVersionRef.current) {
        return;
      }
      lastVersionRef.current = incomingPlayback.version;
      setSnapshot((prev) => {
        if (!prev) return prev;
        if (incomingPlayback.version < prev.playback.version) {
          return prev;
        }
        return {
          ...prev,
          playback: incomingPlayback,
          currentTrack: incomingTrack !== undefined ? incomingTrack : prev.currentTrack,
        };
      });
    },
    []
  );

  // Reconcile HTML5 audio element with authoritative playback state
  const syncAudioNow = useCallback(
    async (hardSeekThreshold = 0.45, forceExplicit = false) => {
      const el = audioElRef.current;
      const snap = snapshotRef.current;
      if (!el || !snap) return;

      const { playback, currentTrack } = snap;
      const serverNow = getEstimatedServerNow();

      if (!currentTrack || !playback.currentTrackId) {
        clearScheduledPlay();
        if (!el.paused) el.pause();
        if (activeTrackIdRef.current !== null) {
          el.removeAttribute('src');
          el.load();
          activeTrackIdRef.current = null;
          setCurrentTimeSec(0);
          setAudioDurationSec(0);
          setBufferedPct(0);
          updateDriftMs(0, true);
        }
        return;
      }

      const versionChanged = playback.version !== lastSyncedVersionRef.current;
      const isVersionTransition = forceExplicit || versionChanged;
      if (versionChanged) {
        clearScheduledPlay();
        lastSyncedVersionRef.current = playback.version;
      }

      const desiredSrc = `/api/tracks/${currentTrack.id}/stream`;
      const trackSwitched = activeTrackIdRef.current !== currentTrack.id;
      if (trackSwitched) {
        activeTrackIdRef.current = currentTrack.id;
        el.src = desiredSrc;
        el.load();
        setAudioDurationSec(currentTrack.duration || 0);
        setBufferedPct(0);
        const initTarget = computeTargetPosition(
          playback,
          serverNow,
          currentTrack.duration
        );
        try {
          el.currentTime = initTarget;
        } catch {
          // Will snap inside loadedmetadata listener
        }
        setCurrentTimeSec(initTarget);
        pendingSeekVerifyRef.current = { version: playback.version, attempts: 0 };
      }

      const targetRate = playback.playbackRate || 1;
      const duration =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : currentTrack.duration;

      // Micro-lead scheduling: if anchorServerTimeMs is slightly in the future,
      // pause at the exact anchor point and resume simultaneously with every listener.
      const msUntilAnchor = playback.anchorServerTimeMs - serverNow;
      if (playback.isPlaying && msUntilAnchor > 20 && msUntilAnchor < 1800) {
        if (!el.paused) {
          el.pause();
        }
        el.playbackRate = targetRate;
        const anchorPos = Math.max(
          0,
          duration > 0 ? Math.min(playback.anchorPositionSec, duration) : playback.anchorPositionSec
        );
        if (el.readyState >= 1 && Math.abs((el.currentTime || 0) - anchorPos) > 0.08) {
          try {
            el.currentTime = anchorPos;
            lastHardSeekAtRef.current = performance.now();
          } catch {
            // Wait until metadata loads
          }
        }
        setCurrentTimeSec(anchorPos);
        updateDriftMs(0, true);
        pendingSeekVerifyRef.current = { version: playback.version, attempts: 0 };
        if (!scheduledPlayTimerRef.current) {
          scheduledPlayTimerRef.current = setTimeout(() => {
            scheduledPlayTimerRef.current = null;
            void syncAudioNow(0.08, true);
          }, Math.max(5, Math.round(msUntilAnchor)));
        }
        return;
      }

      const targetPos = computeTargetPosition(playback, serverNow, duration);

      if (playback.isPlaying) {
        const drift = targetPos - (el.currentTime || 0);
        const absDrift = Math.abs(drift);
        updateDriftMs(Math.round(drift * 1000));

        const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const cooldownElapsed = nowPerf - lastHardSeekAtRef.current > 1200;
        const activeThreshold = isVersionTransition ? 0.12 : hardSeekThreshold;

        if (
          absDrift >= activeThreshold &&
          el.readyState >= 1 &&
          (isVersionTransition || cooldownElapsed)
        ) {
          try {
            el.currentTime = targetPos;
            lastHardSeekAtRef.current = nowPerf;
            if (isVersionTransition) {
              pendingSeekVerifyRef.current = { version: playback.version, attempts: 0 };
            }
          } catch {
            // ignore seek failure until ready
          }
          el.playbackRate = targetRate;
        } else if (absDrift >= 0.035 && absDrift < 0.45 && el.readyState >= 2) {
          // Smooth pitch-preserved catch-up
          const nudge = Math.max(-0.06, Math.min(0.06, drift * 0.28));
          (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
          el.playbackRate = Math.max(0.5, Math.min(2.0, targetRate + nudge));
        } else if (Math.abs(el.playbackRate - targetRate) > 0.005) {
          el.playbackRate = targetRate;
        }

        if (el.paused) {
          try {
            await el.play();
            setNeedsAudioUnlock(false);
          } catch (err) {
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              setNeedsAudioUnlock(true);
            }
          }
        }
      } else {
        clearScheduledPlay();
        if (!el.paused) {
          el.pause();
        }
        el.playbackRate = targetRate;
        if (Math.abs((el.currentTime || 0) - targetPos) > 0.1 && el.readyState >= 1) {
          try {
            el.currentTime = targetPos;
          } catch {
            // ignore
          }
        }
        setCurrentTimeSec((prev) => (Math.abs(prev - targetPos) >= 0.05 ? targetPos : prev));
        updateDriftMs(0, true);
      }
    },
    [clearScheduledPlay, getEstimatedServerNow, updateDriftMs]
  );

  const unlockAudio = useCallback(async () => {
    const el = audioElRef.current;
    if (!el) return;
    applyVolumeToEl(volume, muted);
    setNeedsAudioUnlock(false);
    await syncAudioNow(0.1, true);
    if (
      snapshotRef.current?.playback.isPlaying &&
      !scheduledPlayTimerRef.current &&
      el.paused
    ) {
      try {
        await el.play();
      } catch {
        // ignore if nothing loaded
      }
    }
  }, [applyVolumeToEl, muted, syncAudioNow, volume]);

  const forceResync = useCallback(async () => {
    setResyncing(true);
    try {
      await calibrateClock();
      await syncAudioNow(0.08, true);
    } finally {
      if (resyncTimerRef.current) clearTimeout(resyncTimerRef.current);
      resyncTimerRef.current = setTimeout(() => {
        resyncTimerRef.current = null;
        setResyncing(false);
      }, 300);
    }
  }, [calibrateClock, syncAudioNow]);

  // Periodic calibration + re-calibrate on wake / reconnect
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      void calibrateClock();
    }, 25000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void calibrateClock().then(() => syncAudioNow(0.12, true));
      }
    };
    const onOnline = () => {
      void calibrateClock().then(() => syncAudioNow(0.12, true));
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [enabled, calibrateClock, syncAudioNow]);

  // Preload next track in queue for near-gapless transitions
  useEffect(() => {
    const snap = snapshot;
    if (!snap || snap.queue.length < 2) return;
    const currentId = snap.playback.currentTrackId;
    const idx = currentId ? snap.queue.findIndex((t) => t.id === currentId) : -1;
    const nextTrack = snap.queue[(idx + 1) % snap.queue.length];
    if (!nextTrack || nextTrack.id === currentId) return;

    if (!preloadAudioRef.current) {
      preloadAudioRef.current = new Audio();
      preloadAudioRef.current.preload = 'auto';
    }
    const targetSrc = `/api/tracks/${nextTrack.id}/stream`;
    if (!preloadAudioRef.current.src.endsWith(targetSrc)) {
      preloadAudioRef.current.src = targetSrc;
      preloadAudioRef.current.load();
    }
  }, [snapshot?.playback.currentTrackId, snapshot?.queue]);

  // Tight 250ms drift loop + delta-guarded 150ms UI progress & buffered-range updater
  useEffect(() => {
    if (!enabled) return;
    const driftInterval = setInterval(() => {
      const snap = snapshotRef.current;
      const el = audioElRef.current;
      if (!snap || !el) return;
      if (snap.playback.isPlaying && !scheduledPlayTimerRef.current) {
        if (!el.paused) {
          void syncAudioNow(0.45, false);
        }
      }
    }, 250);

    const uiInterval = setInterval(() => {
      const snap = snapshotRef.current;
      const el = audioElRef.current;
      if (!snap) return;
      if (el && snap.playback.currentTrackId) {
        const dur =
          Number.isFinite(el.duration) && el.duration > 0
            ? el.duration
            : snap.currentTrack?.duration || 0;
        if (dur > 0) {
          setAudioDurationSec((prev) => (Math.abs(prev - dur) >= 0.1 ? dur : prev));
          if (el.buffered && el.buffered.length > 0) {
            const ct = el.currentTime || 0;
            let maxEnd = 0;
            for (let i = 0; i < el.buffered.length; i += 1) {
              if (el.buffered.start(i) <= ct + 0.5 && el.buffered.end(i) > maxEnd) {
                maxEnd = el.buffered.end(i);
              }
            }
            if (maxEnd === 0) maxEnd = el.buffered.end(el.buffered.length - 1);
            const nextBuf = Math.max(0, Math.min(100, (maxEnd / dur) * 100));
            setBufferedPct((prev) => (Math.abs(prev - nextBuf) >= 0.5 ? nextBuf : prev));
          }
        }
        const nextTime =
          !el.paused && el.readyState >= 1
            ? el.currentTime
            : computeTargetPosition(snap.playback, getEstimatedServerNow(), dur || undefined);
        setCurrentTimeSec((prev) => (Math.abs(prev - nextTime) >= 0.08 ? nextTime : prev));
      } else {
        setCurrentTimeSec((prev) => (prev === 0 ? prev : 0));
        setBufferedPct((prev) => (prev === 0 ? prev : 0));
      }
    }, 150);

    return () => {
      clearInterval(driftInterval);
      clearInterval(uiInterval);
    };
  }, [enabled, syncAudioNow, getEstimatedServerNow]);

  // Sync audio element whenever authoritative playback state changes or audio element mounts
  useEffect(() => {
    if (!snapshot || !audioEl) return;
    void syncAudioNow(0.12, true);
  }, [
    audioEl,
    snapshot?.playback.currentTrackId,
    snapshot?.playback.isPlaying,
    snapshot?.playback.anchorPositionSec,
    snapshot?.playback.anchorServerTimeMs,
    snapshot?.playback.playbackRate,
    snapshot?.playback.version,
    syncAudioNow,
  ]);

  // Keep volume applied to audio element
  useEffect(() => {
    if (!audioEl) return;
    applyVolumeToEl(volume, muted);
  }, [audioEl, volume, muted, applyVolumeToEl]);

  const dispatchAction = useCallback(
    async (
      type: string,
      payload: Record<string, unknown> = {}
    ): Promise<{ ok: boolean; error?: string }> => {
      setLastActionError(null);
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(normalizedCode)}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, ...payload }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          playback?: PlaybackState;
          currentTrack?: Track | null;
        };
        if (!res.ok) {
          const code = data.error ?? 'NETWORK_ERROR';
          setLastActionError(code);
          return { ok: false, error: code };
        }
        // Apply immediately for zero-lag initiator response (SSE echo is idempotent via version guard)
        if (data.playback) {
          applyIncomingPlayback(data.playback, data.currentTrack);
        }
        return { ok: true };
      } catch {
        setLastActionError('NETWORK_ERROR');
        return { ok: false, error: 'NETWORK_ERROR' };
      }
    },
    [normalizedCode, applyIncomingPlayback]
  );

  // Wire audio element events including post-seek / post-buffer re-lock verification
  useEffect(() => {
    const el = audioEl;
    if (!el) return;

    const verifyPostSeekLock = () => {
      const snap = snapshotRef.current;
      const pending = pendingSeekVerifyRef.current;
      if (!snap || !pending || !snap.playback.isPlaying) return;
      if (pending.version !== snap.playback.version || pending.attempts >= 2) return;
      if (scheduledPlayTimerRef.current) return;

      const dur =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : snap.currentTrack?.duration || undefined;
      const targetPos = computeTargetPosition(snap.playback, getEstimatedServerNow(), dur);
      const drift = targetPos - (el.currentTime || 0);
      if (Math.abs(drift) > 0.14) {
        pendingSeekVerifyRef.current = {
          version: pending.version,
          attempts: pending.attempts + 1,
        };
        try {
          const leadCompensation = Math.min(0.12, Math.max(0, drift * 0.22));
          const corrected =
            dur && dur > 0
              ? Math.max(0, Math.min(dur, targetPos + leadCompensation))
              : Math.max(0, targetPos + leadCompensation);
          el.currentTime = corrected;
          lastHardSeekAtRef.current = performance.now();
        } catch {
          // ignore
        }
      } else {
        pendingSeekVerifyRef.current = null;
      }
    };

    const onLoadedMetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setAudioDurationSec(el.duration);
      }
      void syncAudioNow(0.1, true);
    };
    const onWaiting = () => setIsBuffering(true);
    const onPlaying = () => {
      setIsBuffering(false);
      setNeedsAudioUnlock(false);
      verifyPostSeekLock();
    };
    const onSeeked = () => {
      verifyPostSeekLock();
    };
    const onCanPlay = () => {
      setIsBuffering(false);
      verifyPostSeekLock();
    };
    const onEnded = () => {
      const snap = snapshotRef.current;
      if (!snap || !snap.playback.currentTrackId) return;
      const key = `${snap.playback.currentTrackId}:${snap.playback.version}`;
      if (lastEndedSentRef.current === key) return;
      lastEndedSentRef.current = key;
      void dispatchAction('track_ended', {
        trackId: snap.playback.currentTrackId,
        version: snap.playback.version,
      });
    };

    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('canplay', onCanPlay);
    el.addEventListener('ended', onEnded);

    return () => {
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('canplay', onCanPlay);
      el.removeEventListener('ended', onEnded);
    };
  }, [audioEl, dispatchAction, syncAudioNow, getEstimatedServerNow, enabled]);

  const fetchSnapshotHttp = useCallback(
    async (suppliedPasscode?: string) => {
      const headers: HeadersInit = {};
      if (suppliedPasscode) {
        headers['x-room-passcode'] = suppliedPasscode;
      }
      const res = await fetch(`/api/rooms/${encodeURIComponent(normalizedCode)}`, {
        cache: 'no-store',
        headers,
      });
      if (res.status === 404) {
        setError('ROOM_NOT_FOUND');
        setLoading(false);
        return false;
      }
      if (res.status === 403) {
        const data = (await res.json()) as {
          error?: string;
          roomMeta?: { code: string; name: string };
        };
        if (data.error === 'PASSCODE_REQUIRED' && data.roomMeta) {
          setPasscodeRequired(data.roomMeta);
          setLoading(false);
          return false;
        }
      }
      if (!res.ok) {
        setError('NETWORK_ERROR');
        setLoading(false);
        return false;
      }
      const data = (await res.json()) as RoomSnapshot;
      setPasscodeRequired(null);
      setError(null);
      if (data.playback.version >= lastVersionRef.current) {
        lastVersionRef.current = data.playback.version;
        setSnapshot(data);
      }
      setLoading(false);
      return true;
    },
    [normalizedCode]
  );

  const submitPasscode = useCallback(
    async (passcode: string): Promise<boolean> => {
      passcodeRef.current = passcode;
      await calibrateClock();
      const ok = await fetchSnapshotHttp(passcode);
      if (ok) {
        connectSseRef.current?.();
      }
      return ok;
    },
    [calibrateClock, fetchSnapshotHttp]
  );

  const pushReaction = useCallback((reaction: RoomReaction) => {
    const floating: FloatingReaction = {
      ...reaction,
      offsetLeft: 18 + Math.random() * 64,
      driftX: Math.round((Math.random() - 0.5) * 90),
    };
    setReactions((prev) => [...prev.slice(-24), floating]);
    const timer = setTimeout(() => {
      reactionTimersRef.current.delete(timer);
      setReactions((prev) => prev.filter((item) => item.id !== floating.id));
    }, 2500);
    reactionTimersRef.current.add(timer);
  }, []);

  // Connect to SSE stream with automatic reconnect + fallback polling
  useEffect(() => {
    if (!enabled || !normalizedCode) return;

    let cancelled = false;
    let es: EventSource | null = null;
    let retryDelay = 1200;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const connectSse = () => {
      if (cancelled) return;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (es) {
        es.close();
        es = null;
      }
      const qs = passcodeRef.current
        ? `?passcode=${encodeURIComponent(passcodeRef.current)}`
        : '';
      es = new EventSource(`/api/rooms/${encodeURIComponent(normalizedCode)}/events${qs}`);

      es.onopen = () => {
        if (cancelled) return;
        retryDelay = 1200;
        setSyncStatus('synced');
      };

      es.addEventListener('snapshot', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as RoomSnapshot;
          lastVersionRef.current = Math.max(lastVersionRef.current, data.playback.version);
          setSnapshot((prev) => {
            if (prev && data.playback.version < prev.playback.version) {
              return { ...data, playback: prev.playback, currentTrack: prev.currentTrack };
            }
            return data;
          });
          setPasscodeRequired(null);
          setError(null);
          setLoading(false);
          setSyncStatus('synced');
        } catch {
          // ignore bad payload
        }
      });

      es.addEventListener('playback', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            playback: PlaybackState;
            currentTrack: Track | null;
          };
          applyIncomingPlayback(data.playback, data.currentTrack);
        } catch {
          // ignore
        }
      });

      es.addEventListener('sync_beacon', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            playback: PlaybackState;
            currentTrack?: Track | null;
          };
          if (data.playback.version > lastVersionRef.current) {
            applyIncomingPlayback(data.playback, data.currentTrack);
          } else {
            void syncAudioNow(0.35, false);
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener('queue', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            queue: Track[];
            currentTrack: Track | null;
          };
          setSnapshot((prev) =>
            prev
              ? {
                  ...prev,
                  queue: data.queue,
                  currentTrack: data.currentTrack,
                }
              : prev
          );
        } catch {
          // ignore
        }
      });

      es.addEventListener('members', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            members: RoomListener[];
          };
          setSnapshot((prev) => (prev ? { ...prev, members: data.members } : prev));
        } catch {
          // ignore
        }
      });

      es.addEventListener('chat', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            message: ChatMessage;
          };
          setSnapshot((prev) => {
            if (!prev) return prev;
            if (prev.messages.some((m) => m.id === data.message.id)) return prev;
            return {
              ...prev,
              messages: [...prev.messages.slice(-149), data.message],
            };
          });
        } catch {
          // ignore
        }
      });

      es.addEventListener('reaction', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            reaction: RoomReaction;
          };
          pushReaction(data.reaction);
        } catch {
          // ignore
        }
      });

      es.addEventListener('room_settings', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as {
            room: RoomSnapshot['room'];
          };
          setSnapshot((prev) => (prev ? { ...prev, room: data.room } : prev));
        } catch {
          // ignore
        }
      });

      es.addEventListener('track_updated', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((evt as MessageEvent).data) as { track: Track };
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              currentTrack:
                prev.currentTrack?.id === data.track.id ? data.track : prev.currentTrack,
              queue: prev.queue.map((t) => (t.id === data.track.id ? data.track : t)),
            };
          });
        } catch {
          // ignore
        }
      });

      es.addEventListener('room_closed', () => {
        if (cancelled) return;
        setRoomClosed(true);
        es?.close();
      });

      es.onerror = () => {
        if (cancelled) return;
        setSyncStatus('reconnecting');
        es?.close();
        es = null;
        retryTimer = setTimeout(() => {
          retryDelay = Math.min(8000, Math.round(retryDelay * 1.6));
          connectSse();
        }, retryDelay);
      };
    };

    connectSseRef.current = connectSse;

    const boot = async () => {
      setLoading(true);
      setSyncStatus('syncing');
      // Await initial NTP calibration alongside first snapshot so playback NEVER starts uncalibrated
      const [, ok] = await Promise.all([
        calibrateClock(),
        fetchSnapshotHttp(passcodeRef.current ?? undefined),
      ]);
      if (ok && !cancelled) {
        connectSse();
      }
    };

    void boot();

    pollTimer = setInterval(() => {
      if (!cancelled && (!es || es.readyState === EventSource.CLOSED)) {
        void fetchSnapshotHttp(passcodeRef.current ?? undefined);
      }
    }, 10000);

    return () => {
      cancelled = true;
      connectSseRef.current = null;
      clearScheduledPlay();
      if (retryTimer) clearTimeout(retryTimer);
      if (pollTimer) clearInterval(pollTimer);
      es?.close();
    };
  }, [
    enabled,
    normalizedCode,
    calibrateClock,
    fetchSnapshotHttp,
    applyIncomingPlayback,
    syncAudioNow,
    pushReaction,
    clearScheduledPlay,
  ]);

  const updateRoomSettings = useCallback(
    async (patch: Record<string, unknown>) => {
      setLastActionError(null);
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(normalizedCode)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as {
          room?: RoomSnapshot['room'];
          error?: string;
        };
        if (!res.ok) {
          const code = data.error ?? 'NETWORK_ERROR';
          setLastActionError(code);
          return { ok: false, error: code };
        }
        if (data.room) {
          setSnapshot((prev) => (prev ? { ...prev, room: data.room! } : prev));
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'NETWORK_ERROR' };
      }
    },
    [normalizedCode]
  );

  const deleteRoom = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(normalizedCode)}`, {
        method: 'DELETE',
      });
      return res.ok;
    } catch {
      return false;
    }
  }, [normalizedCode]);

  const clearActionError = useCallback(() => setLastActionError(null), []);

  return {
    snapshot,
    loading,
    error,
    roomClosed,
    passcodeRequired,
    syncStatus,
    rttMs,
    driftMs,
    clockOffsetMs,
    currentTimeSec,
    audioDurationSec,
    bufferedPct,
    needsAudioUnlock,
    isBuffering,
    resyncing,
    volume,
    muted,
    reactions,
    lastActionError,
    audioRef,
    setVolume,
    toggleMute,
    unlockAudio,
    forceResync,
    dispatchAction,
    updateRoomSettings,
    deleteRoom,
    submitPasscode,
    clearActionError,
    getLivePosition,
  };
}
