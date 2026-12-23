# Live Music (لایو میوزیک)

Synchronized low-latency online music listening rooms with smart multi-provider track recognition, studio-grade synced lyrics, live chat, and an authentic frosted-glass UI.

## Features

- **Synchronized Listening Rooms**: Real-time SSE playback sync with monotonic `performance.now()` NTP clock calibration, micro-lead anchor scheduling on play/seek/track change, post-seek re-lock, and one-tap re-sync.
- **Smart Track Identification**: Automatic Persian mojibake repair, filename/watermark cleanup, and parallel matching across **iTunes**, **Deezer**, **MusicBrainz**, and **LRCLIB** with automatic cover art fetching.
- **Multi-Source Synced Lyrics**: Parallel search across **LRCLIB**, **NetEase**, and **Lyrics.ovh** with enhanced word-tag stripping, per-line RTL/LTR detection, instrumental break indicators, version picker, and timing offset nudge (`-0.5s` / `+0.5s`).
- **Auto Browser Language**: Automatically defaults to Persian (`fa` / RTL) or English (`en` / LTR) based on `Accept-Language` and `navigator.languages`, with a manual toggle (`فا / EN`).
- **Mobile-First Layout**: 4-tab mobile bottom navigation (Player, Lyrics, Queue, Social), persistent mini-player bar, bottom-sheet modals, and buffer-aware scrubber.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Production Build

```bash
npm run build
npm start
```

The server binds to `0.0.0.0` and uses `$PORT` (default `8080`).
