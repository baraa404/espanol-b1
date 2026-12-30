import fs from "node:fs";
import path from "node:path";

/**
 * Reads every segment of every lesson (2–90) in src/data/transcript.json and
 * computes smart "Pause & Try" trigger points -> src/data/pauses.json.
 *
 * Format:
 *   { "<lessonN>": [[studentSegIdx, stopAtSec, resumeAtSec], ...], ... }
 *
 * Rules:
 * - Includes real pronunciation / recall prompts where the teacher asks in EN/mixed
 *   and the student attempts Spanish.
 * - Includes cognate/short teacher prompts ending in ":" or "?" even when Deepgram
 *   tagged the teacher word as "es" (e.g. "Metal:", "Natal:", "It's natural?").
 * - Includes mis-tagged single-word Spanish attempts after a colon prompt
 *   (e.g. "Cultural:" -> "Culturial?").
 * - Skips pure English acknowledgements/fillers ("Yes.", "Yeah.", "Oh.", "Ah!", "Yep.", "Sorry!").
 * - Skips English yes/no answers ("Is soon right now?" -> "No.") while keeping
 *   actual "how do you say no?" prompts.
 * - Skips echoes where the teacher just explicitly gave/spelled the exact word.
 * - Computes exact stopAt right after the teacher's last syllable and BEFORE the
 *   student starts speaking, plus resumeAt right before the student's first syllable.
 */

const ROOT = process.cwd();
const TRANSCRIPT_PATH = path.join(ROOT, "src", "data", "transcript.json");
const OUT_PATH = path.join(ROOT, "src", "data", "pauses.json");

const data = JSON.parse(fs.readFileSync(TRANSCRIPT_PATH, "utf8"));

const textOf = (s) => (s[4] || []).map((w) => w[0]).join(" ").replace(/\s+/g, " ").trim();
const norm = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const PURE_ACK_RE =
  /^(ok(ay)?|yeah|yes|yep|yup|right|uh\s*huh|mm\s*hmm|mhm|hmm+|hm+|oh+|ah+|aha|got\s+it|i\s+see|sure|great|nice|cool|good|sorry|what|really|wow|exactly|totally|true|makes\s+sense|wait|oh\s+(ok(ay)?|yeah|right|yes|i\s+see)|yeah\s+(yeah|ok(ay)?|right)|right\s+(yeah|ok(ay)?)|yes\s+(yes|yeah)|thank(s|\s+you)|bye|hello|hi|huh|eh|um+|uh+|er+|hah+|haha+)[.!?,…\-\s]*$/i;
const NO_ONLY_RE = /^no[.!?,…\s]*$/i;
const GIVEAWAY_RE =
  /(in spanish\s+(is|it'?s|we say)|the word for\b.{1,30}\bis\b|is called\b|means\b|pronounced\b|spelled\b|for example\b|to give you an example|is written\b|you write it\b)/i;
const SPELLED_OUT_RE = /\b[a-z](?:-[a-z]){2,}\b/i;

function shouldPause(segs, i) {
  const cur = segs[i];
  const nxt = segs[i + 1];
  if (!cur || !nxt || cur[0] !== 0 || nxt[0] !== 1) return false;

  const ct = textOf(cur);
  const nt = textOf(nxt);
  const cn = norm(ct);
  const nn = norm(nt);
  if (!nn) return false;

  // Skip pure acknowledgements / interjections / fillers
  if (PURE_ACK_RE.test(nt)) return false;

  // Skip plain "No." unless the teacher asked how to say "no" in Spanish
  if (NO_ONLY_RE.test(nt)) {
    const askingNo = /(say\s+no|no\s+in\s+spanish|for\s+no|how\s+do\s+you\s+say\s+["“']?no)/i.test(ct);
    if (!askingNo) return false;
  }

  // Student tagged as English-only
  if (nxt[1] === "en") {
    // Keep short attempts right after a colon prompt like "Cultural:" -> "Culturial?"
    if (cur[1] === "es" && /:\s*$/.test(ct) && nn.split(" ").length <= 3) {
      return true;
    }
    return false;
  }

  // Teacher tagged as Spanish
  if (cur[1] === "es") {
    // Cognate / short prompt ending with ":" or "?" (e.g. "Metal:", "It's natural?")
    if (/[:?]\s*$/.test(ct)) {
      return true;
    }
    // Skip echo repeats of the exact same word or hyphen-spelled words ("N-a-d-a, nada.")
    if (cn === nn || SPELLED_OUT_RE.test(ct)) {
      return false;
    }
    // Keep drills where teacher gives a cue and student produces something different in Spanish
    if (nxt[1] === "es" && nn.length >= 2) {
      // Skip "Like connotación." -> "Oh double n's." style comments
      if (/^like\b/i.test(ct)) return false;
      return true;
    }
    return false;
  }

  // Skip when the teacher just gave away the exact answer and student echoes it
  const nWords = nn.split(" ").length;
  const lastTeacherWords = cn.split(" ").slice(-nWords).join(" ");
  if (nn.length >= 2 && lastTeacherWords === nn && GIVEAWAY_RE.test(ct) && !/[:?]\s*$/.test(ct)) {
    return false;
  }

  return true;
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

const out = {};
let totalPoints = 0;

for (let n = 2; n <= 90; n++) {
  const segs = data[n] || [];
  const points = [];
  for (let i = 0; i < segs.length - 1; i++) {
    if (!shouldPause(segs, i)) continue;
    const cur = segs[i];
    const nxt = segs[i + 1];
    const teacherEnd = Math.max(
      cur[3] || 0,
      cur[4] && cur[4].length ? cur[4][cur[4].length - 1][2] : 0
    );
    const nxtStart =
      nxt[4] && nxt[4].length ? Math.min(nxt[2] || nxt[4][0][1], nxt[4][0][1]) : nxt[2] || 0;
    const gap = nxtStart - teacherEnd;

    let stopAt;
    if (gap >= 0.14) {
      stopAt = teacherEnd + 0.06;
    } else if (gap > 0) {
      stopAt = teacherEnd + gap * 0.45;
    } else {
      stopAt = Math.min(teacherEnd, nxtStart);
    }
    const resumeAt = Math.max(0, nxtStart - 0.03);
    points.push([i + 1, round2(stopAt), round2(resumeAt)]);
    totalPoints++;
  }
  out[String(n)] = points;
}

fs.writeFileSync(OUT_PATH, JSON.stringify(out), "utf8");
const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
console.log(`[pauses] Generated ${totalPoints} smart pause points across 89 lessons (${kb} KB) -> src/data/pauses.json`);
