// Pre-generate every Spanish word/sentence with Deepgram Flux TTS so the app
// plays real voices offline (no browser robot voice, no network).
// Voice: flux-ernesto-es (Mexican male, confident+clear), expressivity=2.
// Pipeline: Flux returns lossless WAV 48kHz -> ffmpeg AAC 48kbps (.m4a, tiny + clear).
//   public/tts/<hash>.m4a        one file per unique text
//   src/data/tts-manifest.json   { "exact text": "<hash>.m4a" }
// Resumable: existing files are skipped. Usage:
//   node scripts/generate-tts.mjs --limit=5     # smoke test
//   node scripts/generate-tts.mjs               # everything
//   node scripts/generate-tts.mjs --voice=flux-eduardo-es --expressivity=2
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { loadApiKey, sleep, rootDir } from "./deepgram-lib.mjs";
import { THEMES, READINGS } from "../src/data/content.js";
import { VERBS, conjugate, TENSE_NAMES } from "../src/lib/conjugation.js";

const limitArg = process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1];
let voice = (process.argv.find((a) => a.startsWith("--voice=")) || "").split("=")[1] || "flux-ernesto-es";
const expressivity = (process.argv.find((a) => a.startsWith("--expressivity=")) || "").split("=")[1] || "2";

const rules = JSON.parse(readFileSync(path.join(rootDir, "src/data/rules.json"), "utf8"));
const atomic = JSON.parse(readFileSync(path.join(rootDir, "src/data/atomic.json"), "utf8"));

function collectTexts() {
  const set = new Set();
  const add = (t) => { if (t && t.trim()) set.add(t.trim()); };
  for (const rs of Object.values(rules)) for (const r of rs) for (const e of r.examples || []) add(e.es);
  for (const items of Object.values(atomic)) for (const a of items) if (a[2] !== "concept") add(a[0]);
  for (const th of THEMES) for (const w of th.words) { add(w[0]); add(w[2]); }
  for (const r of READINGS) for (const p of r.text) for (const s of p.match(/[^.!?…]+[.!?…]+["”)]?\s*/g) || []) add(s);
  /* authored combine-exercise answers live in src/features/study.js */
  try {
    const study = readFileSync(path.join(rootDir, "src/features/study.js"), "utf8");
    const bank = study.slice(study.indexOf("var COMBINE_BANK={"), study.indexOf("function bankCombine("));
    for (const m of bank.matchAll(/answer:"([^"]+)"/g)) add(m[1]);
  } catch {}
  /* conjugation trainer speaks the expected form */
  for (const verb of VERBS) {
    add(verb);
    for (const tense of Object.keys(TENSE_NAMES)) {
      for (let i = 0; i < 6; i++) add(conjugate(verb, tense, i));
    }
  }
  return [...set].filter((t) => t.length <= 300 && /[a-záéíóúñü]/i.test(t));
}

const ttsDir = path.join(rootDir, "public/tts");
mkdirSync(ttsDir, { recursive: true });
const manifestPath = path.join(rootDir, "src/data/tts-manifest.json");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
const hashOf = (t) => createHash("sha1").update(t).digest("hex").slice(0, 16);

let texts = collectTexts();
const totalChars = texts.reduce((a, t) => a + t.length, 0);
console.log(`${texts.length} unique texts, ${totalChars} chars`);
if (limitArg) texts = texts.slice(0, Number(limitArg));

loadApiKey(); // fail fast if key missing

function toAAC(wavPath, dest) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-y", "-v", "error", "-i", wavPath, "-c:a", "aac", "-b:a", "48k", dest]);
    p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("ffmpeg exit " + c))));
  });
}
const tmpDir = path.join(rootDir, "scripts/out/tts-tmp");
mkdirSync(tmpDir, { recursive: true });

async function speak(text, voiceName) {
  const key = loadApiKey();
  const q = `model=${voiceName}&encoding=linear16&container=wav&sample_rate=48000&expressivity=${expressivity}`;
  const res = await fetch(`https://api.deepgram.com/v2/speak?${q}`, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    const body = await res.text();
    const err = new Error(`TTS ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return Buffer.from(await res.arrayBuffer());
}

let done = 0, idx = 0;
async function worker(wid) {
  while (idx < texts.length) {
    const text = texts[idx++];
    const hash = hashOf(text);
    const file = hash + ".m4a";
    const dest = path.join(ttsDir, file);
    if (existsSync(dest) && manifest[text] === file) { done++; continue; }
    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const buf = await speak(text, voice); // lossless WAV from Flux
        const wavPath = path.join(tmpDir, hash + ".wav");
        writeFileSync(wavPath, buf);
        await toAAC(wavPath, dest); // -> tiny AAC 48k
        try { unlinkSync(wavPath); } catch {}
        manifest[text] = file;
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        if (e.status === 400) break; // bad request (model/param) — retrying won't help
        await sleep(1200 * (attempt + 1));
      }
    }
    if (lastErr) console.warn(`FAILED [${wid}] "${text.slice(0, 60)}": ${lastErr.message}`);
    else if (++done % 100 === 0) {
      writeFileSync(manifestPath, JSON.stringify(manifest));
      console.log(`[${done}/${texts.length}] …`);
    }
  }
}
await Promise.all(Array.from({ length: 25 }, (_, i) => worker(i + 1)));
writeFileSync(manifestPath, JSON.stringify(manifest));
console.log(`TTS DONE — ${Object.keys(manifest).length} clips in public/tts/, manifest -> src/data/tts-manifest.json (voice: ${voice}, expressivity: ${expressivity}, AAC 48k)`);
