import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Generates dist/app-manifest.json after `next build` (static export).
 *
 * The Android APK checks https://espanol-b1.pages.dev/app-manifest.json on launch:
 * - If `version` matches the local copy, it opens offline immediately.
 * - If `version` changed, it downloads only the files whose SHA-256 hash changed,
 *   verifies each hash, and atomically activates the new bundle.
 *
 * Large media directories (`audio/` = 1.2 GB, `tts/` = 43 MB) are intentionally
 * excluded from the OTA shell manifest: TTS clips are pre-packaged in the APK
 * (and new clips cache on demand), and lesson MP3s are downloaded in-app.
 */

const DIST_DIR = path.resolve(process.cwd(), "dist");
const OUT_FILE = path.join(DIST_DIR, "app-manifest.json");
const EXCLUDE_PREFIXES = ["audio/", "tts/"];
const EXCLUDE_EXACT = new Set(["app-manifest.json"]);

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function walk(dir, base = "") {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (EXCLUDE_PREFIXES.some((p) => `${rel}/`.startsWith(p))) continue;
      results.push(...walk(path.join(dir, entry.name), rel));
    } else if (entry.isFile()) {
      if (EXCLUDE_EXACT.has(rel)) continue;
      if (EXCLUDE_PREFIXES.some((p) => rel.startsWith(p))) continue;
      results.push(rel);
    }
  }
  return results;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error("dist/ directory not found. Run `next build` first.");
  process.exit(1);
}

const relFiles = walk(DIST_DIR).sort();
const files = {};
const versionHasher = crypto.createHash("sha256");

let totalBytes = 0;
for (const rel of relFiles) {
  const full = path.join(DIST_DIR, rel);
  const data = fs.readFileSync(full);
  const hash = sha256(data);
  files[rel] = { hash, size: data.length };
  totalBytes += data.length;
  versionHasher.update(`${rel}:${hash}\n`);
}

const version = versionHasher.digest("hex").slice(0, 16);
let update = 0;
try { update = parseInt(fs.readFileSync(path.join(DIST_DIR, "version.txt"), "utf8").trim(), 10) || 0; } catch {}
const manifest = {
  schema: 1,
  version,
  update,
  builtAt: new Date().toISOString(),
  fileCount: relFiles.length,
  totalBytes,
  files,
};

fs.writeFileSync(OUT_FILE, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(
  `[app-manifest] update=#${update} version=${version} files=${relFiles.length} size=${(totalBytes / 1024 / 1024).toFixed(2)} MB -> dist/app-manifest.json`
);
