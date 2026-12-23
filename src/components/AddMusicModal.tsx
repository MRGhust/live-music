'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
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

  const fetchLibrary = useCallback(async (search = '') => {
    setLoadingLib(true);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const res = await fetch(`/api/tracks${qs}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { tracks: Track[] };
        setTracks(data.tracks ?? []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingLib(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMsg(null);
      setUploadStatus(null);
      setLastUploadedTrack(null);
      setUploadProgress(0);
      setAddedIds(new Set());
      void fetchLibrary('');
    }
  }, [open, initialTab, fetchLibrary]);

  useEffect(() => {
    if (!open || tab !== 'library') return;
    const timer = setTimeout(() => {
      void fetchLibrary(query);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, tab, open, fetchLibrary]);

  if (!open) return null;

  const isBusy = uploading || importing || ytmImportingId !== null;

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
        setTimeout(() => onClose(), 1100);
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
        setTimeout(() => onClose(), 800);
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
        setTimeout(() => onClose(), 1100);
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
    try {
      const res = await fetch(`/api/tracks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setTracks((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/[0.74] p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <div className="glass-modal flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl pb-safe sm:rounded-3xl sm:pb-0">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.09] px-5 py-4">
          <h3 className="text-base font-bold text-white">{t.addMusicBtn}</h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented tabs (4 tabs) */}
        <div className="shrink-0 px-3 pt-3.5 sm:px-5 sm:pt-4">
          <div className="grid grid-cols-4 gap-0.5 rounded-2xl bg-white/[0.07] p-1 text-[10px] font-semibold sm:text-xs">
            <button
              type="button"
              onClick={() => {
                setTab('upload');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1 rounded-xl py-2 transition-all sm:gap-1.5 ${
                tab === 'upload'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.uploadTab}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('ytmusic');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1 rounded-xl py-2 transition-all sm:gap-1.5 ${
                tab === 'ytmusic'
                  ? 'bg-[#FA233B] text-white shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Disc3 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.ytmTab}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('library');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1 rounded-xl py-2 transition-all sm:gap-1.5 ${
                tab === 'library'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Music className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.libraryTab}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('url');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1 rounded-xl py-2 transition-all sm:gap-1.5 ${
                tab === 'url'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Link2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.urlTab}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="soft-scroll flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'upload' && (
            <div className="space-y-4">
              <div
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
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-all sm:px-6 sm:py-10 ${
                  dragOver
                    ? 'border-[#FA586A] bg-[#FA586A]/10'
                    : 'border-white/[0.18] bg-white/[0.03] hover:border-white/35 hover:bg-white/[0.06]'
                }`}
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FA233B]/20 text-[#FA586A]">
                  {uploading ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Upload className="h-6 w-6" />
                  )}
                </div>
                <p className="text-sm font-semibold text-white">
                  {uploading ? `${t.uploading} (${uploadProgress}%)` : t.dropAudioHere}
                </p>
                <p className="mt-1.5 text-xs text-white/50">{t.dropAudioHint}</p>
                {uploading && (
                  <div className="mt-4 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#FA586A] transition-all duration-200"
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

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
                <input
                  type="text"
                  value={overrideTitle}
                  onChange={(e) => setOverrideTitle(e.target.value)}
                  placeholder={t.trackTitleOptional}
                  className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2.5 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
                <input
                  type="text"
                  value={overrideArtist}
                  onChange={(e) => setOverrideArtist(e.target.value)}
                  placeholder={t.artistOptional}
                  className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2.5 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
                <input
                  type="text"
                  value={overrideAlbum}
                  onChange={(e) => setOverrideAlbum(e.target.value)}
                  placeholder={t.albumOptional}
                  className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2.5 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
              </div>

              {roomCode && (
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-white/75">
                  <input
                    type="checkbox"
                    checked={playNow}
                    onChange={(e) => setPlayNow(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#FA233B]"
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
                  <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={ytmQuery}
                    onChange={(e) => setYtmQuery(e.target.value)}
                    placeholder={t.ytmSearchPlaceholder}
                    className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] py-2.5 ps-10 pe-3.5 text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={ytmSearching || !ytmQuery.trim()}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FA233B] px-4 py-2 text-xs font-bold text-white shadow-lg shadow-[#FA233B]/25 transition-colors hover:bg-[#ff3b52] disabled:opacity-50"
                >
                  {ytmSearching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.lyricsSearchBtn}</span>
                </button>
              </form>

              <p className="text-[11px] leading-relaxed text-white/45">{t.ytmHint}</p>

              {ytmSearching ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-white/60">
                  <Loader2 className="h-6 w-6 animate-spin text-[#FA586A]" />
                  <span>{t.ytmSearching}</span>
                </div>
              ) : ytmResults.length === 0 ? (
                <div className="py-10 text-center">
                  <Disc3 className="mx-auto mb-2.5 h-9 w-9 text-white/20" />
                  <p className="text-xs text-white/50">
                    {ytmSearched ? t.ytmNoResults : t.ytmSearchPlaceholder}
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {ytmResults.map((item) => {
                    const isImportingThis = ytmImportingId === item.videoId;
                    return (
                      <div
                        key={item.videoId}
                        className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5 transition-colors hover:bg-white/[0.08]"
                      >
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white/10">
                          {item.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 to-[#16161C] text-white/80">
                              <Disc3 className="h-5 w-5" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-white">
                            {item.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-white/55">
                            <span className="truncate">
                              {item.artist}
                              {item.album ? ` • ${item.album}` : ''}
                            </span>
                            {item.duration > 0 && (
                              <span className="media-ltr shrink-0 tabular-nums text-white/40">
                                {formatDuration(item.duration)}
                              </span>
                            )}
                          </div>
                          {isImportingThis && (
                            <p className="mt-0.5 text-[10px] font-medium text-[#FA586A]">
                              {t.ytmImporting}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {roomCode && (
                            <button
                              type="button"
                              disabled={ytmImportingId !== null}
                              onClick={() => void handleYtmImport(item, true)}
                              title={t.playNow}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 disabled:opacity-50"
                            >
                              {isImportingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5 fill-current" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={ytmImportingId !== null}
                            onClick={() => void handleYtmImport(item, false)}
                            title={t.addToQueue}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/85 transition-colors hover:bg-white/20 disabled:opacity-50"
                          >
                            {isImportingThis && !roomCode ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" />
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
                <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchLibrary}
                  className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] py-2.5 ps-10 pe-3.5 text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
              </div>

              {loadingLib ? (
                <div className="flex items-center justify-center py-12 text-white/50">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : tracks.length === 0 ? (
                <div className="py-12 text-center">
                  <Music className="mx-auto mb-2.5 h-8 w-8 text-white/25" />
                  <p className="text-sm font-medium text-white/70">{t.noTracksYet}</p>
                  <p className="mt-1 text-xs text-white/45">{t.noTracksDesc}</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {tracks.map((track) => {
                    const isAdded = addedIds.has(track.id);
                    const hasSynced = isSyncedLrc(track.lrcLyrics);
                    return (
                      <div
                        key={track.id}
                        className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5 transition-colors hover:bg-white/[0.08]"
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/10">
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
                              <span className="shrink-0 rounded bg-white/[0.12] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/80">
                                {track.codec ?? 'FLAC'}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-white/55">
                            <span className="truncate">
                              {track.artist}
                              {track.album ? ` • ${track.album}` : ''}
                            </span>
                            <span className="media-ltr shrink-0 tabular-nums text-white/40">
                              {formatDuration(track.duration)}
                            </span>
                            {hasSynced && (
                              <LyricsIcon size={11} active className="shrink-0 text-[#FA586A]" />
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {onTrackAddedToRoom && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleAddFromLibrary(track, true)}
                                title={t.playNow}
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleAddFromLibrary(track, false)}
                                title={t.addToQueue}
                                className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                                  isAdded
                                    ? 'bg-[#30D158]/20 text-[#30D158]'
                                    : 'bg-white/10 text-white/85 hover:bg-white/20'
                                }`}
                              >
                                {isAdded ? (
                                  <Check className="h-4 w-4" />
                                ) : (
                                  <Plus className="h-4 w-4" />
                                )}
                              </button>
                            </>
                          )}
                          {user && track.uploadedBy === user.id && !onTrackAddedToRoom && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteTrack(track.id)}
                              title={t.deleteTrack}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/45 hover:bg-[#FF453A]/20 hover:text-[#FF453A]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
                <label className="mb-1.5 block text-xs font-medium text-white/75">
                  {t.urlLabel}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={t.urlPlaceholder}
                  className="w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
                <input
                  type="text"
                  value={urlTitle}
                  onChange={(e) => setUrlTitle(e.target.value)}
                  placeholder={t.trackTitleOptional}
                  className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2.5 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
                <input
                  type="text"
                  value={urlArtist}
                  onChange={(e) => setUrlArtist(e.target.value)}
                  placeholder={t.artistOptional}
                  className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2.5 text-xs text-white placeholder-white/35 focus:border-[#FA586A] focus:outline-none"
                />
              </div>

              {roomCode && (
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-white/75">
                  <input
                    type="checkbox"
                    checked={playNow}
                    onChange={(e) => setPlayNow(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#FA233B]"
                  />
                  <span>{t.playImmediately}</span>
                </label>
              )}

              <button
                type="submit"
                disabled={importing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FA233B] py-3 text-sm font-semibold text-white shadow-lg shadow-[#FA233B]/30 transition-all hover:bg-[#ff3b52] disabled:opacity-60"
              >
                {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{importing ? t.importing : t.importBtn}</span>
              </button>
            </form>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/15 px-3.5 py-2.5 text-xs leading-relaxed text-[#FFB4AE]">
              {errorMsg}
            </div>
          )}

          {uploadStatus && (
            <div className="mt-4 rounded-2xl border border-[#30D158]/35 bg-[#30D158]/10 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#A3F7B5]">
                <Check className="h-4 w-4 shrink-0" />
                <span>{uploadStatus}</span>
              </div>
              {lastUploadedTrack && (
                <div className="mt-2.5 flex items-center gap-3 rounded-xl bg-black/30 p-2.5">
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/10">
                    {lastUploadedTrack.coverFile ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/tracks/${lastUploadedTrack.id}/cover`}
                        alt={lastUploadedTrack.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FA233B]/45 to-[#16161C]">
                        <Music className="h-4 w-4 text-white/75" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">
                      {lastUploadedTrack.title}
                    </p>
                    <p className="truncate text-[11px] text-white/60">
                      {lastUploadedTrack.artist}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {lastUploadedTrack.identifiedSource &&
                        lastUploadedTrack.identifiedSource !== 'tags' && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#FFD60A]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#FFD60A]">
                            <Sparkles className="h-2.5 w-2.5" />
                            <span>
                              {t.autoIdentified} ({lastUploadedTrack.identifiedSource})
                            </span>
                          </span>
                        )}
                      {lastUploadedTrack.lrcLyrics && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#FA586A]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#FF8A98]">
                          <LyricsIcon size={9} active />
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
      </div>
    </div>
  );
}
