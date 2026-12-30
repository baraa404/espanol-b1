import fs from "node:fs";
import path from "node:path";

/**
 * Copies the built web shell (dist/, excluding 1.2 GB audio/ and the ~50 MB
 * tts/ voice clips) into android/app/src/main/assets/web/ so the APK stays
 * small. Voice clips are downloaded in-app (Settings -> Offline voices) and
 * cached on disk by LocalWebAssetResolver; missing clips fetch on demand.
 */

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "dist");
const ASSETS_WEB = path.join(ROOT, "android", "app", "src", "main", "assets", "web");

if (!fs.existsSync(path.join(DIST_DIR, "app-manifest.json"))) {
  console.error("dist/app-manifest.json not found. Run `npm run build` first.");
  process.exit(1);
}

fs.rmSync(ASSETS_WEB, { recursive: true, force: true });
fs.mkdirSync(ASSETS_WEB, { recursive: true });

let copiedFiles = 0;
let copiedBytes = 0;

function copyDir(srcDir, dstDir, relPrefix = "") {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    // Skip lesson MP3 tracks (1.2 GB) and voice clips (~50 MB); users
    // download both in-app via Settings, keeping the APK small.
    if (rel === "audio" || rel.startsWith("audio/")) continue;
    if (rel === "tts" || rel.startsWith("tts/")) continue;

    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(src, dst, rel);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst);
      copiedFiles++;
      copiedBytes += fs.statSync(src).size;
    }
  }
}

copyDir(DIST_DIR, ASSETS_WEB);

console.log(
  `[android-assets] Copied ${copiedFiles} files (${(copiedBytes / 1024 / 1024).toFixed(1)} MB) into android/app/src/main/assets/web/`
);
