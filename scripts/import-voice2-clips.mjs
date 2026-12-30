// One-time import: runs only inside GitHub Actions during the release workflow.
// Downloads the regenerated voice2 dictionary clips, commits them to the
// voice2-dictionary-clips branch, and removes this import hook in the same commit.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";

if (process.env.GITHUB_ACTIONS !== "true") process.exit(0);

const ZIP_URL = "https://muse.ai/files/1411485862056331/1489764409375746/iuoypez4ysigs2gasx0vh0ga/espanol-b1-voice2-clips.zip";
const run = (cmd) => execSync(cmd, { stdio: "inherit" });

run(`curl -fL "${ZIP_URL}" -o /tmp/clips.zip`);
run("unzip -o /tmp/clips.zip");
const count = readdirSync("public/tts").filter((f) => f.endsWith(".m4a")).length;
if (count !== 4050) throw new Error(`Expected 4050 clips, found ${count}`);

// Restore the normal build script and drop one-time import/test files.
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
pkg.scripts.build = "next build && node scripts/generate-app-manifest.mjs";
writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
for (const p of ["scripts/import-voice2-clips.mjs", "scripts/import-voice2-clips.txt", "scripts/voice2-test.m4a"]) {
  rmSync(p, { force: true });
}

run('git config user.name "Milo"');
run('git config user.email "milo@users.noreply.github.com"');
run("git add public/tts scripts/generate-tts-milo.mjs package.json scripts/import-voice2-clips.mjs scripts/import-voice2-clips.txt scripts/voice2-test.m4a");
run('git commit -m "Regenerate dictionary clips with European Spanish female voice"');
run("git push origin HEAD:voice2-dictionary-clips");
console.log("Imported 4050 voice2 clips to voice2-dictionary-clips");
