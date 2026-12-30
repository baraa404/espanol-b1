<div align="center">

<img src="public/app-logo-192.png" width="96" alt="Español B1 logo">

# 🇪🇸 Español B1

### Complete Spanish Course — A1 → B1, fully offline

**90 Language Transfer lessons** with word-by-word synced transcripts,
spaced-repetition flashcards, production practice, a conjugation trainer,
graded readings — and **4,050 native-voice clips** for every word and sentence.

[![Live site](https://img.shields.io/badge/Live-espanol--b1.pages.dev-2ea44f?style=for-the-badge)](https://espanol-b1.pages.dev)
[![Android APK](https://img.shields.io/badge/Android-offline--first_APK-3ddc84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/baraa404/espanol-b1/releases)
[![Next.js](https://img.shields.io/badge/Next.js-static_export-000000?style=for-the-badge&logo=next.js)](https://nextjs.org)

</div>

---


## 📸 Screenshots

<div align="center">
<img src="docs/screenshots/path.png" width="300" alt="Learning path">
&nbsp;&nbsp;
<img src="docs/screenshots/lesson.png" width="300" alt="Lesson with synced transcript">
</div>

## ✨ What it does

| | |
|---|---|
| 🎧 **Listen** | All 90 Language Transfer tracks, speech-enhanced to about −14 LUFS, with **word-by-word synced transcripts** — upcoming lines stay blurred so you listen first, read second |
| 🗣️ **Pause & Try** | Playback pauses after every teacher prompt: say your answer out loud, then tap **"I said it — play to check"** |
| 👆 **Tap any word** | Dotted-underlined Spanish words open a meaning card and play the word in a clear European Spanish voice |
| 🃏 **Flashcards** | Spaced repetition over atomic pieces only — no composed sentences, so every card teaches something new |
| 🧩 **Practice** | Say it, build it with word tiles, combine, create — **no typing drills**. Practice needs 7/10 to unlock the next lesson |
| 📖 **Readings & vocab** | Graded readings A1→B1 and themed vocabulary that unlock as you progress |
| 🔤 **Conjugation trainer** | Drill verb tenses as they unlock along the path |
| 📴 **Fully offline** | Download lesson tracks and all 4,050 voice clips once; progress, audio and clips survive reloads |

Lesson 1 is an audio-only introduction. Lessons 2–90 follow a 5-step loop:
**Listen → Learn → Words → Practice → Finish**, on a locked path — green is
current, gold ✓ is done, grey is locked.

## 🚀 Run it

```bash
npm install
npm run dev        # Next.js dev server, http://localhost:3000
npm run build      # static Next.js export in dist/
npm start          # serve the export from dist/
```

No backend, no API key at runtime. Progress lives in `localStorage`
(`cs-progress`, `esb1-*`), lesson tracks in IndexedDB, voice clips in
Cache Storage — all keyed to the site origin, so downloads and progress
carry over between deploys on the same address.

## 📱 Android APK (offline-first, auto-updating)

`android/` is a lightweight WebView app (`com.baraa404.espanolb1`, Android 7.0+)
that pre-packages only the app shell (~5 MB of assets), so the APK stays
small. Voice clips (~50 MB) download in-app from **Settings → Offline
voices** and cache on disk; missing clips also fetch on demand while online.

- On launch it checks `https://espanol-b1.pages.dev/app-manifest.json`
  (generated at build time with a content hash per file) with strict timeouts.
- Website updates download only changed files, verify SHA-256 hashes, and swap
  atomically — **no APK rebuild needed** for content or UI changes.
- Offline or slow? It opens the local bundle immediately, with an
  **"Open offline now"** button after 2 seconds.

```bash
npm run android:apk    # signed APK -> android/release/espanol-b1.apk
```

Releases are built by GitHub Actions (`.github/workflows/release-apk.yml`)
on version tags.

## 🔊 Audio & voice clips

All media is committed to the repo, so the site plays everything without an
API key:

- **Lesson tracks** (`public/audio/track-NN.mp3`) — original Language Transfer
  recordings after DeepFilterNet3 noise reduction, voice EQ, compression and
  loudness normalization. Duration and timing are unchanged, so transcript
  sync stays aligned.
- **Voice clips** (`public/tts/*.m4a`) — 4,050 word/sentence clips in a clear
  European Spanish female voice, mapped by `src/data/tts-manifest.json`.
  Anything missing falls back to the browser voice.

Regenerate media only when content changes (generators are resumable and
only create missing files):

```bash
npm run audio    # download the 90 LT tracks
npm run tts      # regenerate missing voice clips
```

## 🗂️ Structure

```
app/                  Next.js App Router shell (static export to dist/)
src/main.js           boot, navigation, deep links (?go=lesson&n=2&step=practice)
src/router.js         view switching
src/lib/              state, progress/XP/flashcard store, TTS, conjugation engine
src/data/             course data (tracks, transcripts, rules, vocab, readings)
src/services/         audio player, offline cache (IndexedDB), transcript sync
src/features/         path, lesson, study, grammar, flashcards, reading, progress
public/audio/         90 enhanced lesson tracks
public/tts/           4,050 voice clips
public/sw.js          service worker — shell + media work fully offline
android/              offline-first Android app with website OTA updates
scripts/              media generation, APK build, app-manifest generation
```

## 🙏 Credits

Audio & transcripts © [Language Transfer](https://www.languagetransfer.org) —
a free course. This app is a study companion built around their Complete
Spanish course; go support them.

<div align="center">

**[▶ Start learning](https://espanol-b1.pages.dev)**

</div>
