'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Disc3,
  Link2,
  Loader2,
  Music,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { isSyncedLrc } from '@/lib/lrc';
import type { Track } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { LyricsIcon } from './icons/BitChordIcons';
import { LiquidGlass } from './LiquidGlass';
import { SlidingTabs } from './SlidingTabs';

interface YtMusicResult {
  videoId: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  thumbnailUrl: string | null;
}

type ModalTab = 'upload' | 'library' | 'ytmusic' | 'url';

function formatDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function AddMusicModal({
  open,
  onClose,
  roomCode,
  onTrackAddedToRoom,
  onTrackUploaded,
  initialTab = 'upload',
}: {
  open: boolean;
  onClose: () => void;
  roomCode?: string;
  onTrackAddedToRoom?: (track: Track, playNow: boolean) => Promise<void> | void;
  onTrackUploaded?: (track: Track) => void;
  initialTab?: ModalTab;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [dragOver, setDragOver] = useState(false);
  const [playNow, setPlayNow] = useState(true);
  const [overrideTitle, setOverrideTitle] = useState('');
  const [overrideArtist, setOverrideArtist] = useState('');
  const [overrideAlbum, setOverrideAlbum] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [lastUploadedTrack, setLastUploadedTrack] = useState<Track | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Library tab
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loadingLib, setLoadingLib] = useState(false);
  const [query, setQuery] = useState('');
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  // YouTube Music tab
  const [ytmQuery, setYtmQuery] = useState('');
  const [ytmResults, setYtmResults] = useState<YtMusicResult[]>([]);
  const [ytmSearching, setYtmSearching] = useState(false);
  const [ytmSearched, setYtmSearched] = useState(false);
  const [ytmImportingId, setYtmImportingId] = useState<string | null>(null);

  // URL import tab
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [urlArtist, setUrlArtist] = useState('');
  const [importing, setImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBusy = uploading || importing || ytmImportingId !== null;

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(
    (delayMs: number) => {
      clearCloseTimer();
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, delayMs);
    },
    [clearCloseTimer, onClose]
  );

  const syncedTrackIds = useMemo(() => {
    const ids = new Set<string>();
    for (const track of tracks) {
      if (isSyncedLrc(track.lrcLyrics)) ids.add(track.id);
    }
    return ids;
  }, [tracks]);

  const fetchLibrary = useCallback(
    async (search = '') => {
      setLoadingLib(true);
      try {
        const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
        const res = await fetch(`/api/tracks${qs}`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { tracks: Track[] };
          setTracks(data.tracks ?? []);
        } else {
          setErrorMsg(t.errors.NETWORK_ERROR);
        }
      } catch {
        setErrorMsg(t.errors.NETWORK_ERROR);
      } finally {
        setLoadingLib(false);
      }
    },
    [t.errors.NETWORK_ERROR]
  );

  useEffect(() => {
    if (open) {
      clearCloseTimer();
      setTab(initialTab);
      setErrorMsg(null);
      setUploadStatus(null);
      setLastUploadedTrack(null);
      setUploadProgress(0);
      setAddedIds(new Set());
      void fetchLibrary('');
    } else {
      clearCloseTimer();
    }
    return clearCloseTimer;
  }, [open, initialTab, fetchLibrary, clearCloseTimer]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isBusy, onClose]);

  useEffect(() => {
    if (!open || tab !== 'library') return;
    const timer = setTimeout(() => {
      void fetchLibrary(query);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, tab, open, fetchLibrary]);

  if (!open) return null;

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    setUploading(true);
    setErrorMsg(null);
    setUploadStatus(null);
    setLastUploadedTrack(null);

    try {
      let lastTrack: Track | null = null;
      for (let i = 0; i < list.length; i += 1) {
        const file = list[i];
        const formData = new FormData();
        formData.append('file', file);
        if (list.length === 1 && overrideTitle.trim()) {
          formData.append('title', overrideTitle.trim());
        }
        if (list.length === 1 && overrideArtist.trim()) {
          formData.append('artist', overrideArtist.trim());
        }
        if (list.length === 1 && overrideAlbum.trim()) {
          formData.append('album', overrideAlbum.trim());
        }
        if (roomCode) {
          formData.append('roomCode', roomCode);
          formData.append('playNow', i === 0 && playNow ? 'true' : 'false');
        }

        const track = await new Promise<Track>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/tracks/upload');
          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable) {
              const overall = ((i + evt.loaded / evt.total) / list.length) * 100;
              setUploadProgress(Math.round(overall));
            }
          };
          xhr.onload = () => {
            try {
              const parsed = JSON.parse(xhr.responseText) as {
                track?: Track;
                error?: string;
              };
              if (xhr.status >= 200 && xhr.status < 300 && parsed.track) {
                resolve(parsed.track);
              } else {
                reject(new Error(parsed.error ?? 'UPLOAD_FAILED'));
              }
            } catch {
              reject(new Error('UPLOAD_FAILED'));
            }
          };
          xhr.onerror = () => reject(new Error('NETWORK_ERROR'));
          xhr.send(formData);
        });

        lastTrack = track;
        onTrackUploaded?.(track);
        setTracks((prev) => [track, ...prev]);
      }

      setUploadProgress(100);
      setUploadStatus(t.uploadSuccess);
      setLastUploadedTrack(lastTrack);
      setOverrideTitle('');
      setOverrideArtist('');
      setOverrideAlbum('');
      if (roomCode) {
        scheduleClose(1100);
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UPLOAD_FAILED';
      setErrorMsg(t.errors[code] ?? t.errors.UPLOAD_FAILED);
    } finally {
      setUploading(false);
    }
  };

  const handleYtmSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytmQuery.trim();
    if (!q) return;
    setYtmSearching(true);
    setYtmSearched(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/ytmusic/search?q=${encodeURIComponent(q)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as { results?: YtMusicResult[]; error?: string };
      if (!res.ok) {
        setErrorMsg(t.errors[data.error ?? 'YTM_SEARCH_FAILED'] ?? t.errors.YTM_SEARCH_FAILED);
        setYtmResults([]);
        return;
      }
      setYtmResults(data.results ?? []);
    } catch {
      setErrorMsg(t.errors.NETWORK_ERROR);
    } finally {
      setYtmSearching(false);
    }
  };

  const handleYtmImport = async (item: YtMusicResult, shouldPlayNow: boolean) => {
    if (ytmImportingId) return;
    setYtmImportingId(item.videoId);
    setErrorMsg(null);
    setUploadStatus(null);
    setLastUploadedTrack(null);

    try {
      const res = await fetch('/api/ytmusic/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: item.videoId,
          title: item.title,
          artist: item.artist,
          album: item.album,
          thumbnailUrl: item.thumbnailUrl,
          roomCode: roomCode || undefined,
          playNow: Boolean(roomCode && shouldPlayNow),
        }),
      });
      const data = (await res.json()) as { track?: Track; error?: string };
      if (!res.ok || !data.track) {
        const errCode = data.error ?? 'YTM_DOWNLOAD_FAILED';
        setErrorMsg(t.errors[errCode] ?? t.errors.YTM_DOWNLOAD_FAILED);
        return;
      }
      onTrackUploaded?.(data.track);
      setTracks((prev) => [data.track!, ...prev]);
      setLastUploadedTrack(data.track);
      setUploadStatus(t.uploadSuccess);
      if (roomCode && shouldPlayNow) {
        scheduleClose(800);
      }
    } catch {
      setErrorMsg(t.errors.NETWORK_ERROR);
    } finally {
      setYtmImportingId(null);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setImporting(true);
    setErrorMsg(null);
    setUploadStatus(null);
    setLastUploadedTrack(null);
    try {
      const res = await fetch('/api/tracks/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlInput.trim(),
          title: urlTitle.trim() || undefined,
          artist: urlArtist.trim() || undefined,
          roomCode: roomCode || undefined,
          playNow: Boolean(roomCode && playNow),
        }),
      });
      const data = (await res.json()) as { track?: Track; error?: string };
      if (!res.ok || !data.track) {
        setErrorMsg(t.errors[data.error ?? 'IMPORT_FAILED'] ?? t.errors.IMPORT_FAILED);
        return;
      }
      onTrackUploaded?.(data.track);
      setTracks((prev) => [data.track!, ...prev]);
      setLastUploadedTrack(data.track);
      setUploadStatus(t.uploadSuccess);
      setUrlInput('');
      setUrlTitle('');
      setUrlArtist('');
      if (roomCode) {
        scheduleClose(1100);
      }
    } catch {
      setErrorMsg(t.errors.NETWORK_ERROR);
    } finally {
      setImporting(false);
    }
  };

  const handleAddFromLibrary = async (track: Track, shouldPlay: boolean) => {
    if (!onTrackAddedToRoom) return;
    await onTrackAddedToRoom(track, shouldPlay);
    setAddedIds((prev) => new Set(prev).add(track.id));
    if (shouldPlay) {
      onClose();
    }
  };

  const handleDeleteTrack = async (id: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/tracks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setTracks((prev) => prev.filter((item) => item.id !== id));
      } else {
        setErrorMsg(t.errors.FORBIDDEN ?? t.errors.NETWORK_ERROR);
      }
    } catch {
      setErrorMsg(t.errors.NETWORK_ERROR);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-music-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-2 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <LiquidGlass
        radius={24}
        bevel={18}
        strength={20}
        frost={14}
        strong
        className="animate-sheet-enter flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden pb-safe sm:pb-0"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--hairline)] px-5 py-3.5">
          <h3 id="add-music-title" className="text-base font-bold text-[var(--ink-primary)]">
            {t.addMusicBtn}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="pressable -m-1 flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Liquid sliding 4-tab bar */}
        <div className="shrink-0 px-3 pt-3.5 sm:px-5 sm:pt-4">
          <SlidingTabs
            ariaLabel={t.addMusicBtn}
            value={tab}
            compact
            onChange={(next) => {
              setTab(next);
              setErrorMsg(null);
            }}
            options={[
              {
                value: 'upload',
                label: (
                  <>
                    <Upload className="hidden h-3.5 w-3.5 shrink-0 sm:block" strokeWidth={1.75} />
                    <span className="truncate">{t.uploadTab}</span>
                  </>
                ),
              },
              {
                value: 'ytmusic',
                label: (
                  <>
                    <Disc3 className="hidden h-3.5 w-3.5 shrink-0 sm:block" strokeWidth={1.75} />
                    <span className="truncate">{t.ytmTab}</span>
                  </>
                ),
              },
              {
                value: 'library',
                label: (
                  <>
                    <Music className="hidden h-3.5 w-3.5 shrink-0 sm:block" strokeWidth={1.75} />
                    <span className="truncate">{t.libraryTab}</span>
                  </>
                ),
              },
              {
                value: 'url',
                label: (
                  <>
                    <Link2 className="hidden h-3.5 w-3.5 shrink-0 sm:block" strokeWidth={1.75} />
                    <span className="truncate">{t.urlTab}</span>
                  </>
                ),
              },
            ]}
          />
        </div>

        {/* Body */}
        <div className="soft-scroll flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'upload' && (
            <div className="space-y-4">
              {/* Clean dashed dropzone — zero rounded-square icon tile above heading */}
              <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files?.length) {
                    void uploadFiles(e.dataTransfer.files);
                  }
                }}
                onClick={() => !uploading && fileInputRef.current?.click()}
                className={`pressable flex cursor-pointer flex-col items-start justify-center rounded-[16px] border border-dashed px-5 py-7 text-start transition-colors sm:py-9 ${
                  dragOver
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--hairline-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="flex items-center gap-2.5 text-[var(--ink-primary)]">
                  {uploading ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Upload className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.75} />
                  )}
                  <p className="text-sm font-semibold">
                    {uploading ? `${t.uploading} (${uploadProgress}%)` : t.dropAudioHere}
                  </p>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {t.dropAudioHint}
                </p>
                {uploading && (
                  <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--hairline)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-fill)] transition-[width] duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg,.opus,.aac,.webm"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void uploadFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={overrideTitle}
                  onChange={(e) => setOverrideTitle(e.target.value)}
                  placeholder={t.trackTitleOptional}
                  aria-label={t.trackTitleOptional}
                  className="h-11 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  value={overrideArtist}
                  onChange={(e) => setOverrideArtist(e.target.value)}
                  placeholder={t.artistOptional}
                  aria-label={t.artistOptional}
                  className="h-11 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  value={overrideAlbum}
                  onChange={(e) => setOverrideAlbum(e.target.value)}
                  placeholder={t.albumOptional}
                  aria-label={t.albumOptional}
                  className="h-11 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {roomCode && (
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={playNow}
                    onChange={(e) => setPlayNow(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent-fill)]"
                  />
                  <span>{t.playImmediately}</span>
                </label>
              )}
            </div>
          )}

          {tab === 'ytmusic' && (
            <div className="space-y-3.5">
              <form onSubmit={handleYtmSearch} className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-tertiary)]"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={ytmQuery}
                    onChange={(e) => setYtmQuery(e.target.value)}
                    placeholder={t.ytmSearchPlaceholder}
                    aria-label={t.ytmSearchPlaceholder}
                    className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] ps-10 pe-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={ytmSearching || !ytmQuery.trim()}
                  className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--accent-fill)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-45"
                >
                  {ytmSearching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.lyricsSearchBtn}</span>
                </button>
              </form>

              <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">{t.ytmHint}</p>

              {ytmSearching ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--ink-secondary)]">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                  <span>{t.ytmSearching}</span>
                </div>
              ) : ytmResults.length === 0 ? (
                <div className="border-y border-[var(--hairline)] py-10 text-center">
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {ytmSearched ? t.ytmNoResults : t.ytmSearchPlaceholder}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
                  {ytmResults.map((item) => {
                    const isImportingThis = ytmImportingId === item.videoId;
                    return (
                      <div
                        key={item.videoId}
                        className="flex min-h-[68px] items-center gap-3 py-2"
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
                          {item.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                              <Disc3 className="h-4 w-4" strokeWidth={1.75} />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                            {item.title}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                            <span className="truncate">
                              {item.artist}
                              {item.album ? ` · ${item.album}` : ''}
                            </span>
                            {item.duration > 0 && (
                              <span className="mono-ltr shrink-0 text-[var(--ink-tertiary)]">
                                {formatDuration(item.duration)}
                              </span>
                            )}
                          </div>
                          {isImportingThis && (
                            <p className="mt-0.5 text-[11px] font-medium text-[var(--accent)]">
                              {t.ytmImporting}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {roomCode && (
                            <button
                              type="button"
                              disabled={ytmImportingId !== null}
                              onClick={() => void handleYtmImport(item, true)}
                              aria-label={t.playNow}
                              title={t.playNow}
                              className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)] disabled:opacity-45"
                            >
                              {isImportingThis ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Play className="h-4 w-4 fill-current" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={ytmImportingId !== null}
                            onClick={() => void handleYtmImport(item, false)}
                            aria-label={t.addToQueue}
                            title={t.addToQueue}
                            className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                          >
                            {isImportingThis && !roomCode ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" strokeWidth={1.75} />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'library' && (
            <div className="space-y-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-tertiary)]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchLibrary}
                  aria-label={t.searchLibrary}
                  className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] ps-10 pe-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {loadingLib ? (
                <div className="flex items-center justify-center py-12 text-[var(--ink-tertiary)]">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                </div>
              ) : tracks.length === 0 ? (
                <div className="border-y border-[var(--hairline)] py-10 text-center">
                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    {t.noTracksYet}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-secondary)]">{t.noTracksDesc}</p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)]">
                  {tracks.map((track) => {
                    const isAdded = addedIds.has(track.id);
                    const hasSynced = syncedTrackIds.has(track.id);
                    return (
                      <div
                        key={track.id}
                        className="flex min-h-[68px] items-center gap-3 py-2"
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
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                              {track.title}
                            </p>
                            {track.lossless && (
                              <span className="mono-ltr shrink-0 rounded border border-[var(--hairline-strong)] px-1.5 py-0.5 text-[10px] font-medium uppercase text-[var(--ink-secondary)]">
                                {track.codec ?? 'FLAC'}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                            <span className="truncate">{track.artist}</span>
                            <span className="mono-ltr shrink-0 text-[var(--ink-tertiary)]">
                              {formatDuration(track.duration)}
                            </span>
                            {hasSynced && (
                              <LyricsIcon size={12} active className="shrink-0 text-[var(--accent)]" />
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {onTrackAddedToRoom && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleAddFromLibrary(track, true)}
                                aria-label={t.playNow}
                                title={t.playNow}
                                className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)]"
                              >
                                <Play className="h-4 w-4 fill-current" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleAddFromLibrary(track, false)}
                                aria-label={t.addToQueue}
                                title={t.addToQueue}
                                className={`pressable flex h-11 w-11 items-center justify-center rounded-full ${
                                  isAdded
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                                }`}
                              >
                                {isAdded ? (
                                  <Check className="h-4 w-4" strokeWidth={2} />
                                ) : (
                                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                                )}
                              </button>
                            </>
                          )}
                          {user && track.uploadedBy === user.id && !onTrackAddedToRoom && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteTrack(track.id)}
                              aria-label={t.deleteTrack}
                              title={t.deleteTrack}
                              className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-tertiary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'url' && (
            <form onSubmit={handleImportUrl} className="space-y-4">
              <div>
                <label
                  htmlFor="import-url-input"
                  className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
                >
                  {t.urlLabel}
                </label>
                <input
                  id="import-url-input"
                  type="url"
                  dir="ltr"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={t.urlPlaceholder}
                  className="h-11 w-full rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={urlTitle}
                  onChange={(e) => setUrlTitle(e.target.value)}
                  placeholder={t.trackTitleOptional}
                  aria-label={t.trackTitleOptional}
                  className="h-11 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  value={urlArtist}
                  onChange={(e) => setUrlArtist(e.target.value)}
                  placeholder={t.artistOptional}
                  aria-label={t.artistOptional}
                  className="h-11 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {roomCode && (
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={playNow}
                    onChange={(e) => setPlayNow(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent-fill)]"
                  />
                  <span>{t.playImmediately}</span>
                </label>
              )}

              <button
                type="submit"
                disabled={importing}
                className="pressable flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-fill)] text-sm font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-55"
              >
                {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{importing ? t.importing : t.importBtn}</span>
              </button>
            </form>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--accent)]"
            >
              {errorMsg}
            </div>
          )}

          {uploadStatus && (
            <div className="mt-4 border-t border-[var(--hairline)] pt-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2} />
                <span>{uploadStatus}</span>
              </div>
              {lastUploadedTrack && (
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--bg-subtle)]">
                    {lastUploadedTrack.coverFile ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/tracks/${lastUploadedTrack.id}/cover?v=${encodeURIComponent(lastUploadedTrack.coverFile)}`}
                        alt={lastUploadedTrack.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                        <Music className="h-4 w-4" strokeWidth={1.75} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                      {lastUploadedTrack.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--ink-secondary)]">
                      {lastUploadedTrack.artist}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)]">
                      {lastUploadedTrack.identifiedSource &&
                        lastUploadedTrack.identifiedSource !== 'tags' && (
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.75} />
                            <span>{t.autoIdentified}</span>
                          </span>
                        )}
                      {lastUploadedTrack.lrcLyrics && (
                        <span className="inline-flex items-center gap-1">
                          <LyricsIcon size={11} active className="text-[var(--accent)]" />
                          <span>
                            {isSyncedLrc(lastUploadedTrack.lrcLyrics)
                              ? t.syncedBadge
                              : t.plainBadge}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </LiquidGlass>
    </div>
  );
}
