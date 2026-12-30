// Regenerate every dictionary clip in src/data/tts-manifest.json with Milo's
// chosen Spanish voice, keeping the exact same public/tts/<hash>.m4a filenames
// so app code and the offline cache contract need no changes.
//
// Voice: avocado_v2:MAI_01_es_es — European Spanish, feminine, warm
// ("voice 2", picked by baraa on 2026-12-30 after comparing five Spanish
// voices and dropping the male voice 1; the default Milo voice mispronounced e.g. "normal"/"legal" in
// English, so this Spanish voice + --language es is mandatory).
//
// Pipeline: /opt/hatch/bin/tts speak (mp3) -> ffmpeg AAC mono 64kbps (.m4a).
// Two texts still refuse every bare form and were finished by hand on
// 2026-12-30: "elijas" via "¿Elijas?", "oírás" trimmed from "Tú oírás.".
// Resumable: existing valid files are skipped; failures retry with backoff;
// a rate-limit/refusal response stops the run instead of hammering the service.
// Usage:
//   node scripts/generate-tts-milo.mjs --limit=5   # smoke test
//   node scripts/generate-tts-milo.mjs             # everything (4,050 clips)
import { readFileSync, existsSync, mkdirSync, statSync, unlinkSync, renameSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VOICE = "avocado_v2:MAI_01_es_es";
const CONCURRENCY = 4;
const MAX_RETRIES = 3;

const limitArg = process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1];
const limit = limitArg ? parseInt(limitArg, 10) : Infinity;

const manifest = JSON.parse(readFileSync(path.join(rootDir, "src/data/tts-manifest.json"), "utf8"));
const outDir = path.join(rootDir, "public/tts");
const tmpDir = path.join(rootDir, "public/tts/.tmp-milo");
mkdirSync(tmpDir, { recursive: true });

function isValid(file) {
  try {
    if (!existsSync(file) || statSync(file).size < 1000) return false;
    const head = readFileSync(file).subarray(4, 8).toString("latin1");
    return head === "ftyp"; // m4a container
  } catch {
    return false;
  }
}

function run(cmd, args, stdinText) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => resolve({ code: -1, out, err: String(e) }));
    p.on("close", (code) => resolve({ code, out, err }));
    if (stdinText != null) p.stdin.write(stdinText);
    p.stdin.end();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let stopped = null; // set on rate limit / refusal: stop taking new work

async function generateOne(text, filename) {
  const dest = path.join(outDir, filename);
  if (isValid(dest)) return "skipped";
  const mp3 = path.join(tmpDir, filename.replace(/\.m4a$/, ".mp3"));
  const partial = path.join(tmpDir, filename);
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    if (stopped) return "stopped";
    // A few short Spanish words (dar, yo, sigo…) get misclassified as an
    // unsupported language when bare; a trailing period fixes the detection
    // without changing the spoken word, so retry refused texts with one.
    const spoken =
      attempt === 2 && !/[.!?…]$/.test(text) ? text + "."
      : attempt >= 3 ? "¡" + text.replace(/[.!?…]+$/, "") + "!"
      : text;
    const tts = await run("/opt/hatch/bin/tts", [
      "speak", "--language", "es", "--voice", VOICE,
      "--output", mp3, "--text-stdin",
    ], spoken);
    if (tts.code !== 0) {
      const msg = (tts.out + tts.err).slice(-500);
      if (/rate.?limit|429|too many|refus|quota/i.test(msg)) {
        stopped = `rate limit / refusal on "${text}": ${msg}`;
        return "stopped";
      }
      if (attempt === MAX_RETRIES) return `failed: ${msg}`;
      await sleep(2000 * attempt);
      continue;
    }
    const ff = await run("ffmpeg", [
      "-y", "-v", "error", "-i", mp3,
      "-ac", "1", "-c:a", "aac", "-b:a", "64k",
      "-movflags", "+faststart", partial,
    ]);
    try { unlinkSync(mp3); } catch {}
    if (ff.code !== 0 || !isValid(partial)) {
      if (attempt === MAX_RETRIES) return `failed: ffmpeg ${ff.err.slice(-300)}`;
      await sleep(1000 * attempt);
      continue;
    }
    renameSync(partial, dest);
    return attempt > 1 ? "retried-ok" : "ok";
  }
}

const entries = Object.entries(manifest).slice(0, limit);
let done = 0, ok = 0, skipped = 0, retried = 0;
const failures = [];
const started = Date.now();
let next = 0;

async function worker() {
  while (next < entries.length && !stopped) {
    const [text, filename] = entries[next++];
    const result = await generateOne(text, filename);
    done++;
    if (result === "ok") ok++;
    else if (result === "skipped") skipped++;
    else if (result === "retried-ok") { ok++; retried++; }
    else if (result.startsWith("failed")) failures.push(`${text} -> ${filename}: ${result}`);
    if (done % 100 === 0 || done === entries.length) {
      const mins = ((Date.now() - started) / 60000).toFixed(1);
      console.log(`[${done}/${entries.length}] ok=${ok} skipped=${skipped} retried=${retried} failed=${failures.length} elapsed=${mins}m`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));
if (stopped) {
  console.error(`STOPPED: ${stopped}`);
  console.error(`Progress kept: ${ok + skipped}/${entries.length} done. Re-run to resume.`);
  process.exit(2);
}
console.log(`DONE ${done}/${entries.length} ok=${ok} skipped=${skipped} retried=${retried} failed=${failures.length}`);
for (const f of failures) console.error("FAIL " + f);
process.exit(failures.length ? 1 : 0);
