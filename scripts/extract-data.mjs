// Regenerate src/data/*.json from the original single-file site.
// Usage: node scripts/extract-data.mjs [path-to-complete-spanish-website.html]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const srcFile = process.argv[2] || "/home/baraa/spanish-course/spanish-A1-B1.html";
const html = readFileSync(srcFile, "utf8");
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "src", "data");
for (const [name, file] of [["TRACKS","tracks.json"],["DATA","transcript.json"],["RULES","rules.json"],["ATOMIC","atomic.json"]]) {
  const m = html.match(new RegExp("var " + name + "\\s*=\\s*(.*);\\n", "s"));
  if (!m) throw new Error("missing " + name);
  writeFileSync(path.join(outDir, file), JSON.stringify(JSON.parse(m[1])));
  console.log("wrote", file);
}
