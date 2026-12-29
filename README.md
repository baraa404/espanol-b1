# Español B1 — Complete Spanish Course (A1 → B1)

A Duolingo-style learning app built around the 90 **Language Transfer**
audio lessons: listen with word-by-word synced transcripts, learn the
rules in writing, spaced-repetition flashcards, production practice
(say it, build it with word tiles, combine, create — no typing drills), unit tests, a verb
conjugation trainer, themed vocabulary and graded readings A1→B1.

Audio & transcripts © Language Transfer
(https://www.languagetransfer.org) — a free course.

## Run it

```bash
npm install
npm run dev        # Next.js dev server, http://localhost:3000
npm run build      # static Next.js export in dist/
npm start          # serve the export from dist/
```

Lesson 1 is an audio-only introduction; listening to it unlocks lesson 2.
Lessons 2–90 are a 5-step loop — Listen → Learn → Words → Practice → Finish.
A first visit shows a short welcome. Path nodes stay locked until the
previous lesson is finished (practice needs 7/10). **Pause & Try** (on by
default) pauses right after the teacher finishes each prompt and pops up a
*"Your turn — pronounce it!"* card: say your answer out loud, then tap
**"I said it — play to check"**. The first transcript line is visible;
upcoming lines stay blurred until you reach them. Tap any dotted-underlined
Spanish word for its meaning card. Green is current, gold ✓ means done,
grey is locked. Words, grammar tenses and readings unlock as you progress.

## Offline media (committed)

Track audio and voice clips are stored in the repo, so the site plays them
without an API key and without calling Deepgram.

```bash
npm run audio                # download the 90 LT tracks (plain conversion, no enhancement)
ORIG_DIR=/path/to/originals scripts/enhance-tracks.sh   # rebuild public/audio/track-NN.mp3 enhanced, 192 kbps mono
npm run tts                  # every word/sentence -> public/tts/*.m4a (AAC 48 kbps)
```

`DEEPGRAM_API_KEY` is only for generating clips ahead of time. Put it in
`.env.local` (see `.env.example`) and never commit it. The running site does
not read that key.

**Rule: after any content update, re-run `npm run tts`** (and `npm run audio`
if tracks change), then commit the new files. Generators are resumable and
only create missing clips.

TTS voice: Deepgram **Flux**, chosen final voice
**Ernesto** (`flux-ernesto-es`, expressivity 2), generated as lossless WAV
and transcoded to tiny AAC 48k files (4,050 clips in the manifest, about 37 MB).
`src/data/tts-manifest.json` maps each text to its clip; the app falls
back to the browser voice for anything missing. The production build
registers a service worker (`public/sw.js`) so the shell and media
(range/seek requests included) work fully offline.

Lesson tracks in `public/audio/` are the original Language Transfer recordings
after speech enhancement: DeepFilterNet3 noise reduction, gentle voice EQ,
compression, and loudness raised to about -14 LUFS with peaks limited below
about -1 dBFS. They are mono MP3 at 192 kbps, and duration and timing are
unchanged so transcript timings stay aligned. The player and each lesson's
“Download offline” button use these repo files (the Language Transfer CDN is
only a fallback). The Progress page has “Download all voice clips”, which saves
every word and sentence clip for offline playback.

## Structure

- Next.js (App Router) static export: `next.config.mjs` sets `output: "export"` and writes `dist/`
- `app/layout.jsx` — document head, appearance script, course stylesheet
- `app/page.jsx` + `app/course-markup.html` — the course markup (the old index.html body, unchanged)
- `app/course-boot.jsx` — client component that starts `src/main.js` after the markup is on the page
- `public/appearance.js` — Light / Dark / System, runs before paint
- `src/main.js` — boot, navigation wiring, deep links (`?go=lesson&n=2&step=practice`)
- `src/router.js` — view switching
- `src/lib/` — utils, shared state, progress/XP/flashcard store, TTS, conjugation engine
- `src/data/` — `course-data.js` (LT tracks/transcripts/rules/vocab JSON) + authored `content.js` (units, themes, readings)
- `src/services/player.js` — audio streaming/offline cache (IndexedDB) + transcript sync
- `src/features/` — path, lesson, study (flashcards/practice/tests), grammar, flashcards home, reading, progress
- `src/styles/main.css` — all styling (light + dark)

## Data

`src/data/*.json` was extracted from the original single-file site
(`npm run extract-data [path]`) and is committed in-project, so the app
needs no backend. Progress lives in `localStorage` under the same keys
as the single-file version (`cs-progress`, `esb1-*`), so progress and
downloaded tracks carry over when the build is served from the same origin.

## Android APK (offline-first with automatic website updates)

`android/` contains a lightweight Android WebView app (`com.baraa404.espanolb1`)
that pre-packages the web app shell plus all 4,050 TTS voice clips (~40 MB APK)
so it works offline right after install.

- **Automatic updates without rebuilding the APK:** `npm run build` runs
  `scripts/generate-app-manifest.mjs`, writing `dist/app-manifest.json` with a
  content hash for every app-shell file. On launch, the APK shows a native
  loading screen and checks `https://espanol-b1.pages.dev/app-manifest.json`
  with strict timeouts (3.5s connect/read, 5s manifest deadline, 25s update
  deadline, plus an "Open offline now" button after 2s).
- **Offline fallback:** If offline, slow, or unchanged, it opens the existing
  local bundle immediately. When the website updates, it downloads only changed
  files, verifies their SHA-256 hashes, swaps atomically, and serves everything
  on the same real origin so `localStorage` progress and IndexedDB lesson tracks
  stay intact.
- **Rebuild the APK:**

```bash
npm run android:apk
# or override the site URL:
SITE_URL=https://your-domain.example npm run android:apk
```

The signed APK is written to `android/release/espanol-b1.apk`.

