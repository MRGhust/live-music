'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { detectLangFromList } from './langDetect';
import type { AppLang } from './types';

export interface Translations {
  brandName: string;
  brandTagline: string;
  // Nav & Auth
  signIn: string;
  createAccount: string;
  signOut: string;
  username: string;
  usernamePlaceholder: string;
  displayName: string;
  displayNamePlaceholder: string;
  password: string;
  passwordPlaceholder: string;
  avatarColor: string;
  haveAccount: string;
  needAccount: string;
  authRequiredTitle: string;
  authRequiredDesc: string;
  profile: string;
  themeLight: string;
  themeDark: string;
  toggleTheme: string;
  retry: string;
  // Lobby
  heroTitle: string;
  heroSubtitle: string;
  createRoom: string;
  joinRoom: string;
  joinByCodePlaceholder: string;
  publicRooms: string;
  noPublicRooms: string;
  noPublicRoomsDesc: string;
  listeners: string;
  tracksInQueue: string;
  hostLabel: string;
  hostOnly: string;
  collaborative: string;
  privateRoom: string;
  playingNow: string;
  idleRoom: string;
  siteLibrary: string;
  uploadMusic: string;
  searchLibrary: string;
  noTracksYet: string;
  noTracksDesc: string;
  // Create room modal
  roomName: string;
  roomNamePlaceholder: string;
  roomDesc: string;
  roomDescPlaceholder: string;
  visibility: string;
  publicVisibility: string;
  privateVisibility: string;
  controlMode: string;
  hostOnlyDesc: string;
  collaborativeDesc: string;
  roomPasscode: string;
  roomPasscodePlaceholder: string;
  cancel: string;
  create: string;
  save: string;
  // Room player
  backToLobby: string;
  copyCode: string;
  copied: string;
  synced: string;
  syncing: string;
  reconnecting: string;
  resyncNow: string;
  resyncing: string;
  unlockAudioTitle: string;
  unlockAudioBtn: string;
  nothingPlaying: string;
  nothingPlayingDesc: string;
  addMusicBtn: string;
  hostOnlyHint: string;
  lyrics: string;
  noLyrics: string;
  noLyricsDesc: string;
  fetchLyrics: string;
  editLyrics: string;
  saveLyrics: string;
  lyricsPlaceholder: string;
  fetchingLyrics: string;
  lyricsNotFound: string;
  lyricsSearchPlaceholder: string;
  lyricsSearchBtn: string;
  lyricsCandidates: string;
  lyricsOffset: string;
  syncedBadge: string;
  plainBadge: string;
  lyricsSource: string;
  instrumentalBreak: string;
  statsForNerds: string;
  codec: string;
  bitrate: string;
  sampleRate: string;
  fileSize: string;
  downloadTrack: string;
  speed: string;
  lossless: string;
  // Track identification
  identifyTrack: string;
  identifying: string;
  identifyMatchFound: string;
  identifyNoMatch: string;
  identifySearchPlaceholder: string;
  selectMatch: string;
  autoIdentified: string;
  editTrackInfo: string;
  refetchLyricsAfterApply: string;
  applyChanges: string;
  confidence: string;
  // Mobile nav
  navPlayer: string;
  navLyrics: string;
  navQueue: string;
  navSocial: string;
  // Side panel tabs
  queueTab: string;
  chatTab: string;
  membersTab: string;
  upNext: string;
  clearQueue: string;
  playNow: string;
  addToQueue: string;
  removeFromQueue: string;
  emptyQueue: string;
  chatPlaceholder: string;
  send: string;
  noMessages: string;
  roomSettings: string;
  inviteLink: string;
  copyLink: string;
  deleteRoom: string;
  confirmDeleteRoom: string;
  roomClosed: string;
  passcodePromptTitle: string;
  passcodePromptDesc: string;
  enterPasscode: string;
  unlockRoom: string;
  // Add Music Modal
  uploadTab: string;
  libraryTab: string;
  ytmTab: string;
  urlTab: string;
  ytmSearchPlaceholder: string;
  ytmSearching: string;
  ytmNoResults: string;
  ytmImporting: string;
  ytmHint: string;
  dropAudioHere: string;
  dropAudioHint: string;
  uploading: string;
  uploadSuccess: string;
  trackTitleOptional: string;
  artistOptional: string;
  albumOptional: string;
  urlLabel: string;
  urlPlaceholder: string;
  importBtn: string;
  importing: string;
  playImmediately: string;
  deleteTrack: string;
  addedToQueue: string;
  // Errors
  errors: Record<string, string>;
  systemEvents: {
    addedTrack: (user: string, title: string) => string;
    modeHostOnly: string;
    modeCollaborative: string;
  };
  formatTimeAgo: (ts: number) => string;
}

const fa: Translations = {
  brandName: 'لایو میوزیک',
  brandTagline: 'پخش هماهنگ و کم‌تاخیر موسیقی آنلاین',
  signIn: 'ورود',
  createAccount: 'ساخت حساب',
  signOut: 'خروج',
  username: 'نام کاربری',
  usernamePlaceholder: 'مثلاً ali_music',
  displayName: 'نام نمایشی',
  displayNamePlaceholder: 'نامی که دوستان می‌بینند',
  password: 'رمز عبور',
  passwordPlaceholder: 'حداقل ۴ کاراکتر',
  avatarColor: 'رنگ آواتار',
  haveAccount: 'حساب کاربری دارید؟ وارد شوید',
  needAccount: 'حساب ندارید؟ ثبت‌نام کنید',
  authRequiredTitle: 'ورود به لایو میوزیک',
  authRequiredDesc: 'برای ساخت اتاق، پخش همزمان موزیک و چت با دوستان وارد حساب خود شوید یا یک حساب رایگان بسازید.',
  profile: 'پروفایل',
  themeLight: 'روشن',
  themeDark: 'تیره',
  toggleTheme: 'تغییر پوسته',
  retry: 'تلاش مجدد',
  heroTitle: 'موسیقی را همزمان با دوستان بشنوید',
  heroSubtitle: 'پخش فوق‌العاده همزمان و کم‌تاخیر موسیقی با تشخیص هوشمند آهنگ، متن هماهنگ پیشرفته و چت زنده در اتاق‌های اختصاصی.',
  createRoom: 'ساخت اتاق جدید',
  joinRoom: 'ورود به اتاق',
  joinByCodePlaceholder: 'کد ۶ حرفی اتاق',
  publicRooms: 'اتاق‌های فعال عمومی',
  noPublicRooms: 'هنوز اتاق فعالی وجود ندارد',
  noPublicRoomsDesc: 'اولین اتاق را بسازید و کد آن را برای دوستانتان بفرستید.',
  listeners: 'شنونده',
  tracksInQueue: 'آهنگ در صف',
  hostLabel: 'میزبان',
  hostOnly: 'فقط میزبان (DJ)',
  collaborative: 'مشارکتی (همه اعضا)',
  privateRoom: 'خصوصی',
  playingNow: 'در حال پخش',
  idleRoom: 'آماده پخش',
  siteLibrary: 'کتابخانه موزیک سایت',
  uploadMusic: 'آپلود موزیک',
  searchLibrary: 'جستجو در عنوان، خواننده یا آلبوم...',
  noTracksYet: 'کتابخانه هنوز خالی است',
  noTracksDesc: 'اولین فایل MP3، FLAC یا M4A را آپلود کنید تا روی هاست سایت با کمترین تاخیر پخش شود.',
  roomName: 'نام اتاق',
  roomNamePlaceholder: 'مثلاً دورهمی شبانه',
  roomDesc: 'توضیحات (اختیاری)',
  roomDescPlaceholder: 'سبک موسیقی یا حال‌وهوای اتاق...',
  visibility: 'دسترسی اتاق',
  publicVisibility: 'عمومی (در صفحه اصلی نمایش داده شود)',
  privateVisibility: 'خصوصی (ورود با لینک یا رمز)',
  controlMode: 'کنترل پخش و صف',
  hostOnlyDesc: 'فقط میزبان می‌تواند آهنگ را عوض کند، عقب/جلو ببرد یا صف را تغییر دهد.',
  collaborativeDesc: 'همه اعضای اتاق می‌توانند آهنگ اضافه کنند و پخش را کنترل کنند.',
  roomPasscode: 'رمز عبور اتاق (اختیاری)',
  roomPasscodePlaceholder: 'برای قفل کردن اتاق رمز بگذارید',
  cancel: 'انصراف',
  create: 'ایجاد اتاق',
  save: 'ذخیره تغییرات',
  backToLobby: 'لابی',
  copyCode: 'کپی کد',
  copied: 'کپی شد!',
  synced: 'هماهنگ',
  syncing: 'همگام‌سازی',
  reconnecting: 'اتصال مجدد...',
  resyncNow: 'همگام‌سازی مجدد',
  resyncing: 'در حال سینک...',
  unlockAudioTitle: 'مرورگر پخش خودکار صدا را متوقف کرد',
  unlockAudioBtn: 'شروع پخش همزمان',
  nothingPlaying: 'آهنگی در حال پخش نیست',
  nothingPlayingDesc: 'یک موزیک از دستگاه خود آپلود کنید، از کتابخانه سایت انتخاب کنید یا لینک مستقیم وارد کنید.',
  addMusicBtn: 'افزودن / آپلود موزیک',
  hostOnlyHint: 'این اتاق در حالت کنترل میزبان است',
  lyrics: 'متن آهنگ',
  noLyrics: 'متن آهنگی ثبت نشده',
  noLyricsDesc: 'متن هماهنگ را به‌صورت هوشمند از چندین منبع (LRCLIB، NetEase و…) جستجو کنید یا فایل LRC وارد نمایید.',
  fetchLyrics: 'تشخیص هوشمند متن',
  editLyrics: 'ویرایش LRC',
  saveLyrics: 'ذخیره متن',
  lyricsPlaceholder: '[00:12.00] خط اول متن آهنگ...',
  fetchingLyrics: 'در حال جستجو...',
  lyricsNotFound: 'متن هماهنگی پیدا نشد. جستجوی دستی را امتحان کنید یا متن را وارد نمایید.',
  lyricsSearchPlaceholder: 'نام آهنگ یا خواننده برای جستجوی متن...',
  lyricsSearchBtn: 'جستجو',
  lyricsCandidates: 'نسخه‌های پیشنهادی متن',
  lyricsOffset: 'تنظیم زمان متن',
  syncedBadge: 'هماهنگ',
  plainBadge: 'ساده',
  lyricsSource: 'منبع',
  instrumentalBreak: 'بخش بی‌کلام',
  statsForNerds: 'جزئیات فنی پخش',
  codec: 'کدک',
  bitrate: 'بیت‌ریت',
  sampleRate: 'نرخ نمونه‌برداری',
  fileSize: 'حجم فایل',
  downloadTrack: 'دانلود فایل',
  speed: 'سرعت پخش',
  lossless: 'بی‌افت',
  identifyTrack: 'تشخیص هوشمند آهنگ',
  identifying: 'در حال شناسایی آهنگ...',
  identifyMatchFound: 'آهنگ شناسایی شد',
  identifyNoMatch: 'تطابق دقیقی پیدا نشد. عبارت دیگری جستجو کنید.',
  identifySearchPlaceholder: 'نام آهنگ، خواننده یا بخشی از متن...',
  selectMatch: 'انتخاب',
  autoIdentified: 'شناسایی خودکار',
  editTrackInfo: 'ویرایش اطلاعات آهنگ',
  refetchLyricsAfterApply: 'دریافت خودکار متن هماهنگ پس از اعمال',
  applyChanges: 'اعمال اطلاعات',
  confidence: 'تطابق',
  navPlayer: 'پخش‌کننده',
  navLyrics: 'متن',
  navQueue: 'صف پخش',
  navSocial: 'چت و اتاق',
  queueTab: 'صف پخش',
  chatTab: 'چت زنده',
  membersTab: 'اعضا',
  upNext: 'آهنگ‌های بعدی',
  clearQueue: 'پاک کردن صف',
  playNow: 'پخش الان',
  addToQueue: 'افزودن به صف',
  removeFromQueue: 'حذف از صف',
  emptyQueue: 'صف پخش خالی است',
  chatPlaceholder: 'پیام خود را بنویسید...',
  send: 'ارسال',
  noMessages: 'هنوز پیامی ارسال نشده. گفتگو را شروع کنید!',
  roomSettings: 'تنظیمات اتاق',
  inviteLink: 'لینک دعوت',
  copyLink: 'کپی لینک دعوت',
  deleteRoom: 'حذف اتاق',
  confirmDeleteRoom: 'آیا مطمئن هستید که می‌خواهید این اتاق را برای همیشه حذف کنید؟',
  roomClosed: 'این اتاق توسط میزبان بسته شد.',
  passcodePromptTitle: 'اتاق دارای رمز عبور است',
  passcodePromptDesc: 'برای ورود به این اتاق رمز عبور را وارد کنید.',
  enterPasscode: 'رمز اتاق...',
  unlockRoom: 'ورود به اتاق',
  uploadTab: 'آپلود فایل',
  libraryTab: 'کتابخانه',
  ytmTab: 'یوتوب موزیک',
  urlTab: 'لینک مستقیم',
  ytmSearchPlaceholder: 'نام آهنگ یا خواننده در یوتوب موزیک...',
  ytmSearching: 'در حال جستجو در یوتوب موزیک...',
  ytmNoResults: 'نتیجه‌ای پیدا نشد. عبارت دیگری را امتحان کنید.',
  ytmImporting: 'در حال دریافت روی سرور...',
  ytmHint: 'آهنگ ابتدا روی سرور سایت ذخیره می‌شود و سپس برای همه به‌صورت همزمان پخش می‌گردد.',
  dropAudioHere: 'فایل‌های موزیک را اینجا رها کنید یا کلیک کنید',
  dropAudioHint: 'پشتیبانی از MP3, FLAC, M4A, WAV, OGG تا ۱۰۰ مگابایت — شناسایی خودکار نام، کاور و متن',
  uploading: 'در حال آپلود، شناسایی آهنگ و جستجوی متن...',
  uploadSuccess: 'با موفقیت به هاست اضافه شد',
  trackTitleOptional: 'نام آهنگ (اختیاری)',
  artistOptional: 'نام خواننده (اختیاری)',
  albumOptional: 'نام آلبوم (اختیاری)',
  urlLabel: 'لینک مستقیم فایل صوتی',
  urlPlaceholder: 'https://example.com/song.mp3',
  importBtn: 'دریافت و میزبانی روی سرور',
  importing: 'در حال دانلود و شناسایی روی سرور...',
  playImmediately: 'پخش بلافاصله پس از افزودن',
  deleteTrack: 'حذف فایل',
  addedToQueue: 'به صف اضافه شد',
  errors: {
    INVALID_USERNAME: 'نام کاربری باید بین ۳ تا ۲۴ حرف انگلیسی، عدد یا _ . - باشد.',
    INVALID_DISPLAY_NAME: 'نام نمایشی باید بین ۱ تا ۴۰ کاراکتر باشد.',
    INVALID_PASSWORD: 'رمز عبور باید حداقل ۴ کاراکتر باشد.',
    USERNAME_TAKEN: 'این نام کاربری قبلاً انتخاب شده است.',
    INVALID_CREDENTIALS: 'نام کاربری یا رمز عبور اشتباه است.',
    UNAUTHORIZED: 'لطفاً ابتدا وارد حساب خود شوید.',
    FORBIDDEN: 'شما اجازه انجام این عملیات را ندارید.',
    HOST_ONLY: 'در این اتاق فقط میزبان اجازه کنترل پخش دارد.',
    INVALID_ROOM_NAME: 'نام اتاق باید بین ۱ تا ۶۰ کاراکتر باشد.',
    ROOM_NOT_FOUND: 'اتاق مورد نظر پیدا نشد.',
    PASSCODE_REQUIRED: 'رمز عبور اتاق نادرست است.',
    MISSING_FILE: 'فایل صوتی انتخاب نشده است.',
    EMPTY_FILE: 'فایل انتخاب شده خالی است.',
    FILE_TOO_LARGE: 'حجم فایل نباید بیشتر از ۱۰۰ مگابایت باشد.',
    UNSUPPORTED_FORMAT: 'فرمت فایل صوتی پشتیبانی نمی‌شود.',
    INVALID_URL: 'لینک وارد شده معتبر نیست.',
    BLOCKED_URL: 'امکان دانلود از این آدرس وجود ندارد.',
    DOWNLOAD_FAILED: 'دانلود فایل از لینک ناموفق بود.',
    UNREACHABLE_URL: 'دسترسی به سرور لینک ممکن نشد.',
    QUEUE_EMPTY: 'ابتدا یک آهنگ به صف اضافه کنید.',
    UPLOAD_FAILED: 'آپلود فایل ناموفق بود.',
    IMPORT_FAILED: 'دریافت فایل از لینک ناموفق بود.',
    INVALID_VIDEO_ID: 'شناسه ویدیو یوتوب نامعتبر است.',
    YTM_SEARCH_FAILED: 'جستجو در یوتوب موزیک ناموفق بود.',
    YTM_DOWNLOAD_FAILED: 'دریافت فایل صوتی از یوتوب موزیک ناموفق بود.',
    YTM_TIMEOUT: 'زمان دانلود از یوتوب موزیک به پایان رسید.',
    YTM_BOT_CHECK: 'یوتوب دانلود مستقیم از IP سرور ابری را موقتاً محدود کرده (تأیید ربات). می‌توانید روی سرور شخصی/خانگی اجرا کنید، متغیر YOUTUBE_COOKIE را تنظیم کنید یا فایل آهنگ را مستقیم آپلود نمایید.',
    NETWORK_ERROR: 'خطا در ارتباط با سرور.',
  },
  systemEvents: {
    addedTrack: (user, title) => `${user} آهنگ «${title}» را اضافه کرد`,
    modeHostOnly: 'حالت کنترل به «فقط میزبان» تغییر یافت',
    modeCollaborative: 'حالت کنترل به «مشارکتی (همه اعضا)» تغییر یافت',
  },
  formatTimeAgo: (ts: number) => {
    const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diff < 60) return 'همین الان';
    if (diff < 3600) return `${Math.floor(diff / 60)} دقیقه پیش`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} ساعت پیش`;
    return `${Math.floor(diff / 86400)} روز پیش`;
  },
};

const en: Translations = {
  brandName: 'Live Music',
  brandTagline: 'Ultra-low-latency synchronized listening',
  signIn: 'Sign In',
  createAccount: 'Create Account',
  signOut: 'Sign Out',
  username: 'Username',
  usernamePlaceholder: 'e.g. ali_music',
  displayName: 'Display Name',
  displayNamePlaceholder: 'Name shown to friends',
  password: 'Password',
  passwordPlaceholder: 'At least 4 characters',
  avatarColor: 'Avatar Color',
  haveAccount: 'Already have an account? Sign in',
  needAccount: 'New here? Create an account',
  authRequiredTitle: 'Welcome to Live Music',
  authRequiredDesc: 'Sign in or create a free account to host rooms, sync playback, and chat live with friends.',
  profile: 'Profile',
  themeLight: 'Light',
  themeDark: 'Dark',
  toggleTheme: 'Switch theme',
  retry: 'Retry',
  heroTitle: 'Listen together, perfectly in sync',
  heroSubtitle: 'Ultra-synced live listening rooms with smart track recognition, studio-grade synced lyrics, and real-time chat.',
  createRoom: 'Create Room',
  joinRoom: 'Join Room',
  joinByCodePlaceholder: '6-char room code',
  publicRooms: 'Live Public Rooms',
  noPublicRooms: 'No live rooms right now',
  noPublicRoomsDesc: 'Create the first room and share the code with your friends.',
  listeners: 'listening',
  tracksInQueue: 'in queue',
  hostLabel: 'Host',
  hostOnly: 'Host DJ',
  collaborative: 'Collaborative',
  privateRoom: 'Private',
  playingNow: 'Playing now',
  idleRoom: 'Ready',
  siteLibrary: 'Hosted Music Library',
  uploadMusic: 'Upload Audio',
  searchLibrary: 'Search title, artist, or album...',
  noTracksYet: 'Library is empty',
  noTracksDesc: 'Upload your first MP3, FLAC, or M4A track to stream directly from this host with low latency.',
  roomName: 'Room Name',
  roomNamePlaceholder: 'e.g. Late Night Vibes',
  roomDesc: 'Description (optional)',
  roomDescPlaceholder: 'Genre or mood...',
  visibility: 'Visibility',
  publicVisibility: 'Public (listed in lobby)',
  privateVisibility: 'Private (invite link or passcode)',
  controlMode: 'Playback Control',
  hostOnlyDesc: 'Only the room host can play, pause, seek, or edit the queue.',
  collaborativeDesc: 'Everyone in the room can add tracks and control playback.',
  roomPasscode: 'Room Passcode (optional)',
  roomPasscodePlaceholder: 'Protect this room with a passcode',
  cancel: 'Cancel',
  create: 'Create Room',
  save: 'Save Changes',
  backToLobby: 'Lobby',
  copyCode: 'Copy code',
  copied: 'Copied!',
  synced: 'Synced',
  syncing: 'Syncing',
  reconnecting: 'Reconnecting...',
  resyncNow: 'Re-sync now',
  resyncing: 'Syncing...',
  unlockAudioTitle: 'Autoplay paused by browser',
  unlockAudioBtn: 'Tap to Sync Audio',
  nothingPlaying: 'Nothing is playing',
  nothingPlayingDesc: 'Upload audio from your device, pick from the hosted library, or import a direct URL.',
  addMusicBtn: 'Add / Upload Music',
  hostOnlyHint: 'Host-only control mode is active',
  lyrics: 'Lyrics',
  noLyrics: 'No lyrics yet',
  noLyricsDesc: 'Auto-detect synced lyrics across LRCLIB, NetEase & more, or paste your own LRC timestamps.',
  fetchLyrics: 'Smart Fetch',
  editLyrics: 'Edit LRC',
  saveLyrics: 'Save Lyrics',
  lyricsPlaceholder: '[00:12.00] First line of lyrics...',
  fetchingLyrics: 'Searching...',
  lyricsNotFound: 'No matching lyrics found. Try manual search or paste LRC text.',
  lyricsSearchPlaceholder: 'Search song title or artist for lyrics...',
  lyricsSearchBtn: 'Search',
  lyricsCandidates: 'Available Lyric Versions',
  lyricsOffset: 'Lyrics Timing',
  syncedBadge: 'Synced',
  plainBadge: 'Plain',
  lyricsSource: 'Source',
  instrumentalBreak: 'Instrumental',
  statsForNerds: 'Stats for Nerds',
  codec: 'Codec',
  bitrate: 'Bitrate',
  sampleRate: 'Sample Rate',
  fileSize: 'File Size',
  downloadTrack: 'Download File',
  speed: 'Speed',
  lossless: 'Lossless',
  identifyTrack: 'Identify Track',
  identifying: 'Identifying track...',
  identifyMatchFound: 'Track identified',
  identifyNoMatch: 'No strong match found. Try a custom search.',
  identifySearchPlaceholder: 'Search song title or artist...',
  selectMatch: 'Apply',
  autoIdentified: 'Auto-identified',
  editTrackInfo: 'Edit Track Info',
  refetchLyricsAfterApply: 'Auto-fetch synced lyrics after applying',
  applyChanges: 'Apply Info',
  confidence: 'Match',
  navPlayer: 'Player',
  navLyrics: 'Lyrics',
  navQueue: 'Queue',
  navSocial: 'Social',
  queueTab: 'Queue',
  chatTab: 'Chat',
  membersTab: 'Members',
  upNext: 'Up Next',
  clearQueue: 'Clear Queue',
  playNow: 'Play Now',
  addToQueue: 'Add to Queue',
  removeFromQueue: 'Remove',
  emptyQueue: 'Queue is empty',
  chatPlaceholder: 'Send a message...',
  send: 'Send',
  noMessages: 'No messages yet. Say hello!',
  roomSettings: 'Room Settings',
  inviteLink: 'Invite Link',
  copyLink: 'Copy Invite Link',
  deleteRoom: 'Delete Room',
  confirmDeleteRoom: 'Are you sure you want to permanently delete this room?',
  roomClosed: 'This room was closed by the host.',
  passcodePromptTitle: 'Passcode Protected Room',
  passcodePromptDesc: 'Enter the room passcode to join this listening session.',
  enterPasscode: 'Passcode...',
  unlockRoom: 'Enter Room',
  uploadTab: 'Upload',
  libraryTab: 'Library',
  ytmTab: 'YT Music',
  urlTab: 'Direct URL',
  ytmSearchPlaceholder: 'Search song or artist on YouTube Music...',
  ytmSearching: 'Searching YouTube Music...',
  ytmNoResults: 'No results found. Try a different search.',
  ytmImporting: 'Downloading to server...',
  ytmHint: 'The track is downloaded to the server first, then streamed in sync to everyone.',
  dropAudioHere: 'Drop audio files here or click to browse',
  dropAudioHint: 'MP3, FLAC, M4A, WAV, OGG up to 100 MB — auto-identifies tags, cover & lyrics',
  uploading: 'Uploading, identifying track & fetching lyrics...',
  uploadSuccess: 'Uploaded to server',
  trackTitleOptional: 'Title (optional)',
  artistOptional: 'Artist (optional)',
  albumOptional: 'Album (optional)',
  urlLabel: 'Direct Audio URL',
  urlPlaceholder: 'https://example.com/song.mp3',
  importBtn: 'Download & Host Locally',
  importing: 'Downloading & identifying...',
  playImmediately: 'Play immediately after adding',
  deleteTrack: 'Delete',
  addedToQueue: 'Added to queue',
  errors: {
    INVALID_USERNAME: 'Username must be 3–24 characters (letters, numbers, _ . -).',
    INVALID_DISPLAY_NAME: 'Display name must be 1–40 characters.',
    INVALID_PASSWORD: 'Password must be at least 4 characters.',
    USERNAME_TAKEN: 'That username is already taken.',
    INVALID_CREDENTIALS: 'Invalid username or password.',
    UNAUTHORIZED: 'Please sign in first.',
    FORBIDDEN: 'You do not have permission for this action.',
    HOST_ONLY: 'Only the host can control playback in this room.',
    INVALID_ROOM_NAME: 'Room name must be 1–60 characters.',
    ROOM_NOT_FOUND: 'Room not found.',
    PASSCODE_REQUIRED: 'Incorrect room passcode.',
    MISSING_FILE: 'No audio file selected.',
    EMPTY_FILE: 'Selected file is empty.',
    FILE_TOO_LARGE: 'File size must be under 100 MB.',
    UNSUPPORTED_FORMAT: 'Unsupported audio format.',
    INVALID_URL: 'Please enter a valid http/https URL.',
    BLOCKED_URL: 'Cannot download from this address.',
    DOWNLOAD_FAILED: 'Could not download audio from URL.',
    UNREACHABLE_URL: 'Could not reach the provided URL.',
    QUEUE_EMPTY: 'Add a track to the queue first.',
    UPLOAD_FAILED: 'Upload failed.',
    IMPORT_FAILED: 'URL import failed.',
    INVALID_VIDEO_ID: 'Invalid YouTube video ID.',
    YTM_SEARCH_FAILED: 'YouTube Music search failed.',
    YTM_DOWNLOAD_FAILED: 'Could not download audio from YouTube Music.',
    YTM_TIMEOUT: 'YouTube Music download timed out.',
    YTM_BOT_CHECK: 'YouTube is requiring bot verification for this cloud server IP. Set YOUTUBE_COOKIE on the server, self-host on a residential IP, or upload the audio file directly.',
    NETWORK_ERROR: 'Network error. Please try again.',
  },
  systemEvents: {
    addedTrack: (user, title) => `${user} added "${title}"`,
    modeHostOnly: 'Control mode changed to Host DJ',
    modeCollaborative: 'Control mode changed to Collaborative',
  },
  formatTimeAgo: (ts: number) => {
    const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  },
};

interface LanguageContextValue {
  lang: AppLang;
  dir: 'rtl' | 'ltr';
  t: Translations;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  localizeSystemMessage: (displayName: string, rawText: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const STORAGE_KEY = 'livemusic_lang';

export function LanguageProvider({
  children,
  initialLang = 'en',
}: {
  children: React.ReactNode;
  initialLang?: AppLang;
}) {
  const [lang, setLangState] = useState<AppLang>(initialLang);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'fa') {
        setLangState(saved);
        return;
      }
      const browserLangs = [
        ...(navigator.languages ?? []),
        navigator.language,
      ];
      setLangState(detectLangFromList(browserLangs));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.dataset.lang = lang;
    document.title =
      lang === 'fa'
        ? 'لایو میوزیک — پخش همزمان موسیقی'
        : 'Live Music — Synchronized Listening';
  }, [lang]);

  const setLang = (next: AppLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const toggleLang = () => setLang(lang === 'fa' ? 'en' : 'fa');

  const value = useMemo<LanguageContextValue>(() => {
    const t = lang === 'fa' ? fa : en;
    const localizeSystemMessage = (displayName: string, rawText: string) => {
      if (rawText === 'MODE_HOST_ONLY') return t.systemEvents.modeHostOnly;
      if (rawText === 'MODE_COLLABORATIVE') return t.systemEvents.modeCollaborative;
      const addedMatch = rawText.match(/^added "(.+)"$/);
      if (addedMatch) return t.systemEvents.addedTrack(displayName, addedMatch[1]);
      return rawText;
    };
    return {
      lang,
      dir: lang === 'fa' ? 'rtl' : 'ltr',
      t,
      setLang,
      toggleLang,
      localizeSystemMessage,
    };
  }, [lang]);

  return React.createElement(LanguageContext.Provider, { value }, children);
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}
