// Transcribe Language Transfer tracks with Deepgram Nova-3 (language=multi, en+es hints,
// diarization, utterances) and convert to the app's transcript format:
//   DATA[track] = [[speaker(0 teacher/1 student), lang, start, end, [[word,start,end,isSpanish]]]]
//
// Usage:
//   node scripts/transcribe.mjs --only=2      # one track, inspect quality first
//   node scripts/transcribe.mjs --all         # all 90 (resumable: skips done tracks)
//   node scripts/transcribe.mjs --all --force # redo everything
// Raw Deepgram responses are kept in scripts/out/deepgram/ (gitignored).
// Output: src/data/transcript.json (backup of previous file saved alongside).
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { dgFetch, sleep, rootDir } from "./deepgram-lib.mjs";

const args = process.argv.slice(2);
const onlyArg = args.find((a) => a.startsWith("--only="))?.split("=")[1];
const force = args.includes("--force");
const tracks = JSON.parse(readFileSync(path.join(rootDir, "src/data/tracks.json"), "utf8"));
const outDir = path.join(rootDir, "scripts/out/deepgram");
mkdirSync(outDir, { recursive: true });
const dataPath = path.join(rootDir, "src/data/transcript.json");
const DATA = JSON.parse(readFileSync(dataPath, "utf8"));

const wanted = onlyArg ? tracks.filter((t) => t.n === Number(onlyArg)) : tracks;
if (!onlyArg && !args.includes("--all")) {
  console.error("Pass --only=<n> or --all"); process.exit(1);
}

async function transcribeTrack(track) {
  const q = new URLSearchParams({
    model: "nova-3", smart_format: "true", language: "multi",
    utterances: "true", diarize_model: "latest",
  });
  q.append("language_hint", "en"); q.append("language_hint", "es");
  return dgFetch(`/v1/listen?${q}`, { method: "POST", body: { url: track.url } });
}

// Convert Deepgram utterances -> app segments.
// Speakers are renamed by first appearance: first speaker = teacher (0), second = student (1);
// any extra diarization labels fold onto whichever of the two they overlap most (kept simple: 2nd+ -> student if it appears once, else teacher).
function convert(json) {
  const alts = json.results?.channels?.[0]?.alternatives?.[0];
  const utterances = json.results?.utterances?.length ? json.results.utterances
    : (alts?.words ? [{ speaker: 0, start: alts.words[0].start, end: alts.words[alts.words.length - 1].end, words: alts.words, transcript: alts.transcript }] : []);
  const spkMap = new Map();
  const mapSpk = (s) => {
    if (!spkMap.has(s)) spkMap.set(s, spkMap.size === 0 ? 0 : 1);
    return spkMap.get(s);
  };
  return utterances.map((u) => {
    const words = (u.words || []).map((w) => {
      const isEs = w.language ? w.language.startsWith("es") : null;
      return [w.punctuated_word || w.word, +w.start.toFixed(2), +w.end.toFixed(2), isEs ? 1 : 0, isEs === null ? null : isEs];
    });
    const esCount = words.filter((w) => w[4] === true).length;
    const enCount = words.filter((w) => w[4] === false).length;
    const lang = u.language ? (u.language.startsWith("es") ? "es" : "en")
      : esCount && enCount ? "mixed" : esCount ? "es" : "en";
    return [mapSpk(u.speaker ?? 0), lang, +u.start.toFixed(2), +u.end.toFixed(2), words.map((w) => w.slice(0, 4))];
  }).filter((s) => s[4].length);
}

let done = 0;
for (const track of wanted) {
  const rawPath = path.join(outDir, `track-${track.n}.json`);
  if (existsSync(rawPath) && !force) { console.log(`track ${track.n}: raw exists, converting`); }
  else {
    console.log(`track ${track.n}: transcribing (${track.url.slice(-24)}…)`);
    const json = await transcribeTrack(track);
    writeFileSync(rawPath, JSON.stringify(json));
    await sleep(400);
  }
  const json = JSON.parse(readFileSync(rawPath, "utf8"));
  const segs = convert(json);
  if (segs.length < 5) { console.warn(`track ${track.n}: suspiciously few segments (${segs.length}), keeping old transcript`); continue; }
  DATA[String(track.n)] = segs;
  done++;
  console.log(`track ${track.n}: ${segs.length} segments, done ${done}/${wanted.length}`);
}

// Write output (for a single-track run this updates just that track in the full file)
const bak = dataPath + ".pre-deepgram.bak";
if (!existsSync(bak)) copyFileSync(dataPath, bak);
writeFileSync(dataPath, JSON.stringify(DATA));
console.log(`wrote ${dataPath} (${done} track(s) updated). Previous version: ${bak}`);
