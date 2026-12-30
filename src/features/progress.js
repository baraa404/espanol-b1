import { READINGS, UNITS } from "../data/content.js";
import { cefrStage, db, dueCount, isTrackDone, knownCount, lessonsDoneCount, resetAllProgress, saveProgress, saveSRS, saveXP, streakCount, updateTopChips } from "../lib/store.js";
import { $, esc, saveJSON, toast, todayStr } from "../lib/utils.js";
import { openSubView } from "../router.js";

/* ---------- Progress Hub + Units Sub-screen ---------- */

function stageNote(done) {
  if (done === 0) return "Start with Lesson 1 on the Path.";
  if (done < 30) return "Building your A1 foundation — keep going in order.";
  if (done < 60) return "Everyday A2 Spanish is clicking — keep your streak going.";
  if (done < 90) return "B1 territory — keep daily reviews up as you finish the final units.";
  return "All 90 lessons complete. Keep speaking daily to lock in B1.";
}

function renderProgress() {
  updateTopChips();
  const done = lessonsDoneCount();
  const passed = Object.keys(db.XP.unitPassed).length;
  const reads = READINGS.filter(function (_, i) { return db.XP.awarded["read" + i]; }).length;
  const conjToday = db.conj.day === todayStr() ? db.conj.correct : 0;

  $("progressBody").innerHTML =
    '<div class="stat-grid">' +
      '<div class="stat"><div class="big">' + db.XP.xp + '</div><div class="lab">TOTAL XP</div></div>' +
      '<div class="stat"><div class="big">' + done + '/90</div><div class="lab">LESSONS</div></div>' +
      '<div class="stat"><div class="big">' + streakCount() + '</div><div class="lab">DAY STREAK</div></div>' +
      '<div class="stat"><div class="big">' + knownCount() + '</div><div class="lab">KNOWN</div></div>' +
      '<div class="stat"><div class="big">' + dueCount() + '</div><div class="lab">DUE TODAY</div></div>' +
      '<div class="stat"><div class="big">' + passed + '/9</div><div class="lab">UNIT TESTS</div></div>' +
    '</div>' +
    '<div class="card">' +
      '<h2>' + esc(cefrStage(done)) + '</h2>' +
      '<p class="meta" style="margin:0 0 10px">' + esc(stageNote(done)) + '</p>' +
      '<p class="meta" style="margin:0">Readings: ' + reads + '/' + READINGS.length + ' · Verbs today: ' + conjToday + '</p>' +
    '</div>';

  const sub = $("progressUnitsSub");
  if (sub) sub.textContent = done + " / 90 lessons · " + passed + " / 9 tests";
}

function renderUnitsSub() {
  const rows = UNITS.map(function (u, i) {
    let d = 0;
    for (let n = u.from; n <= u.to; n++) if (isTrackDone(n)) d++;
    const testBadge = db.XP.unitPassed[i] ? ' · <span class="done-check">✓</span>' : "";
    return '<div class="unit-stat-row">' +
      '<div class="unit-stat-title"><b>' + (i + 1) + '. ' + esc(u.title) + '</b><small>Lessons ' + u.from + '–' + u.to + '</small></div>' +
      '<span class="unit-stat-meta">' + u.cefr + ' · ' + d + '/10' + testBadge + '</span>' +
    '</div>';
  }).join("");
  $("progressUnitsBody").innerHTML = '<div class="card">' + rows + '</div>';
}

function bindProgress() {
  const btnUnits = $("btnOpenUnits");
  if (btnUnits) {
    btnUnits.onclick = function () {
      renderUnitsSub();
      openSubView("progress", "units", { backLabel: "Progress", title: "Units" });
    };
  }
  $("btnExport").onclick = function () {
    $("ioBox").value = JSON.stringify({ progress: db.progress, srs: db.SRS, xp: db.XP, flags: db.FLAGS, conj: db.conj });
    $("ioBox").select();
    toast("Backup ready — copy and save it");
  };
  $("btnImport").onclick = function () {
    try {
      const d = JSON.parse($("ioBox").value);
      if (!d.progress || !d.xp) throw new Error("badfile");
      db.progress = d.progress;
      db.SRS = d.srs || {};
      db.XP = d.xp;
      db.FLAGS = d.flags || {};
      db.conj = d.conj || db.conj;
      saveProgress();
      saveSRS();
      saveXP();
      saveJSON("esb1-flags-v1", db.FLAGS);
      toast("Progress imported ✓");
      renderProgress();
      updateTopChips();
    } catch (e) {
      toast("That doesn't look like a backup file");
    }
  };
  $("btnReset").onclick = function () {
    if (!confirm("Reset ALL progress (lessons, XP, flashcards)? This can't be undone.")) return;
    resetAllProgress();
    location.reload();
  };
}

export { bindProgress, renderProgress };
