// Download all 90 Language Transfer tracks and compress them for offline use:
//   public/audio/track-01.mp3 ... track-90.mp3  (48 kbps mono — plenty for speech)
// Resumable: tracks whose final file exists are skipped.
// Usage: node scripts/download-audio.mjs [--keep-orig] [--bitrate=48k]
import { readFileSync, existsSync, mkdirSync, statSync, unlinkSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { rootDir, sleep } from "./deepgram-lib.mjs";

const keepOrig = process.argv.includes("--keep-orig");
const bitrate = (process.argv.find((a) => a.startsWith("--bitrate=")) || "").split("=")[1] || "48k";
const tracks = JSON.parse(readFileSync(path.join(rootDir, "src/data/tracks.json"), "utf8"));
const outDir = path.join(rootDir, "public/audio");
const origDir = path.join(outDir, ".orig");
mkdirSync(origDir, { recursive: true });

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-y", "-v", "error", ...args], { stdio: "inherit" });
    p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("ffmpeg exit " + c))));
  });
}

async function download(url, dest) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      const { writeFileSync } = await import("node:fs");
      writeFileSync(dest, buf);
      return buf.length;
    } catch (e) {
      console.warn(`  retry ${attempt}: ${e.message}`);
      await sleep(1500 * attempt);
    }
  }
  throw new Error("failed: " + url);
}

let done = 0, bytes = 0;
const queue = tracks.filter((t) => {
  const fn = path.join(outDir, `track-${String(t.n).padStart(2, "0")}.mp3`);
  return !existsSync(fn);
});
console.log(`${queue.length} tracks to download (of ${tracks.length})`);
let idx = 0;
async function worker(wid) {
  while (idx < queue.length) {
    const t = queue[idx++];
    const name = `track-${String(t.n).padStart(2, "0")}.mp3`;
    const finalPath = path.join(outDir, name);
    const origPath = path.join(origDir, name);
    if (!existsSync(origPath)) await download(t.url, origPath);
    await ffmpeg(["-i", origPath, "-ac", "1", "-b:a", bitrate, finalPath]);
    if (!keepOrig) { try { unlinkSync(origPath); } catch {} }
    bytes += statSync(finalPath).size;
    console.log(`[${wid}] ${name} done — ${++done}/${queue.length} (${(bytes / 1048576).toFixed(0)} MB so far)`);
  }
}
await Promise.all([worker(1), worker(2), worker(3), worker(4)]);
try { const { rmdirSync } = await import("node:fs"); rmdirSync(origDir); } catch {}
console.log(`ALL AUDIO READY in public/audio/ — ${(bytes / 1048576).toFixed(0)} MB compressed`);
