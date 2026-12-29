import { loadJSON, saveJSON, todayStr, $, toast } from "./utils.js";
import { TRACKS } from "../data/course-data.js";

/* Storage keys are IDENTICAL to the single-file version, so progress and
   downloaded audio from the old site carry over on the same origin. */
export const db = {
  progress: loadJSON("cs-progress", {}),
  SRS: loadJSON("esb1-srs-v1", {}),
  FLAGS: loadJSON("esb1-flags-v1", {}),
  conj: loadJSON("esb1-conj-v1", { day: "", correct: 0, total: 0 }),
  last: loadJSON("esb1-last-v1", 0),
  XP: loadJSON("esb1-xp-v1", null),
  welcome: loadJSON("esb1-welcome-v1", 0),
};
if (!db.XP) {
  db.XP = { xp: 0, awarded: {}, unitPassed: {}, days: [], lastDay: "" };
  let done0 = 0;
  TRACKS.forEach(function (t) {
    if (db.progress[t.n] && db.progress[t.n].done) { done0++; db.XP.awarded["track" + t.n] = 1; }
  });
  db.XP.xp = done0 * 50;
}
if (!db.XP.unitPassed) db.XP.unitPassed = {};
if (!db.XP.awarded) db.XP.awarded = {};
if (!db.XP.days) db.XP.days = [];

export const INTERVALS = [0, 1, 3, 7, 14, 30];
export const PRACTICE_PASS = 70;
export function saveProgress() { saveJSON("cs-progress", db.progress); }
export function saveSRS() { saveJSON("esb1-srs-v1", db.SRS); }
export function saveXP() { saveJSON("esb1-xp-v1", db.XP); }
export function saveWelcome() { saveJSON("esb1-welcome-v1", db.welcome); }
export function flag(n) { return db.FLAGS[n] || (db.FLAGS[n] = {}); }
export function setFlag(n, k) { const f = flag(n); if (!f[k]) { f[k] = 1; saveJSON("esb1-flags-v1", db.FLAGS); } }
export function touchDay() {
  const t = todayStr();
  if (db.XP.lastDay !== t) { db.XP.lastDay = t; if (db.XP.days.indexOf(t) < 0) db.XP.days.push(t); db.XP.days.sort(); saveXP(); updateTopChips(); }
}
export function streakCount() {
  let n = 0; const d = new Date(); d.setHours(12, 0, 0, 0);
  const set = {}; db.XP.days.forEach(function (x) { set[x] = 1; });
  if (!set[todayStr(d)]) { d.setDate(d.getDate() - 1); if (!set[todayStr(d)]) return 0; }
  while (set[todayStr(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function award(key, amt, label) {
  if (db.XP.awarded[key]) return 0;
  db.XP.awarded[key] = 1; db.XP.xp += amt; saveXP(); updateTopChips();
  toast("+" + amt + " XP" + (label ? " — " + label : "")); return amt;
}
export function dueCount() { const t = todayStr(); let c = 0; for (const k in db.SRS) { if (k.indexOf("a1|") !== 0 && db.SRS[k].due && db.SRS[k].due <= t) c++; } return c; }
export function knownCount() { let c = 0; for (const k in db.SRS) { if (k.indexOf("a1|") !== 0 && db.SRS[k].box >= 3) c++; } return c; }
export function updateTopChips() {
  const x = $("xpChip"), s = $("streakChip"), d = $("dueChip"); if (!x) return;
  const streak = streakCount();
  x.textContent = "★ " + db.XP.xp + " XP";
  s.textContent = streak ? ("● " + streak + " day streak") : "● 0";
  d.textContent = "▦ " + dueCount() + " due";
}
export function isTrackDone(n) { return !!((db.progress[n] && db.progress[n].done) || db.XP.awarded["track" + n]); }
export function markTrackDone(n) { db.progress[n] = db.progress[n] || {}; db.progress[n].done = true; saveProgress(); }
export function nextTrackN() { for (let i = 1; i <= 90; i++) if (!isTrackDone(i)) return i; return 91; }
export function highestCompleted() {
  let h = 0;
  for (let i = 1; i <= 90; i++) if (isTrackDone(i)) h = i;
  return h;
}
export function lessonsDoneCount() {
  let c = 0;
  for (let i = 1; i <= 90; i++) if (isTrackDone(i)) c++;
  return c;
}
export function unlocked(n) { return n === 1 || isTrackDone(n) || isTrackDone(n - 1); }
export function unitLessonsDone(from, to) {
  for (let n = from; n <= to; n++) if (!isTrackDone(n)) return false;
  return true;
}
export function reachedLesson() {
  const next = nextTrackN();
  return next > 90 ? 90 : Math.max(highestCompleted(), next);
}
export function hasStarted() {
  if (db.last) return true;
  if (lessonsDoneCount()) return true;
  for (const k in db.FLAGS) { if (db.FLAGS[k] && Object.keys(db.FLAGS[k]).length) return true; }
  return false;
}
export function needsWelcome() { return !db.welcome && !hasStarted(); }
export function markWelcomed() { db.welcome = 1; saveWelcome(); }
export function setLastLesson(n) { db.last = n; saveJSON("esb1-last-v1", n); }
export function speakableAtomic(a) { return a[2] !== "concept"; }
export function cefrStage(done) {
  if (!done) return "Not started";
  if (done < 30) return "A1 — foundations";
  if (done < 60) return "A2 — everyday & past";
  if (done < 90) return "B1 — real Spanish";
  return "B1 path complete";
}
export function resetAllProgress() {
  ["cs-progress", "esb1-srs-v1", "esb1-xp-v1", "esb1-flags-v1", "esb1-conj-v1", "esb1-last-v1", "esb1-welcome-v1"].forEach(function (k) {
    try { localStorage.removeItem(k); } catch (e) {}
  });
}
