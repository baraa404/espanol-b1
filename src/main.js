import "./styles/main.css";
import { state } from "./lib/state.js";
import { $, $$ } from "./lib/utils.js";
import { db, markWelcomed, needsWelcome, unitLessonsDone, unlocked, updateTopChips } from "./lib/store.js";
import { showView, openSubView } from "./router.js";
import { bindLessonEvents, openLesson, goStep } from "./features/lesson.js";
import { openUnitTest, buildExercises } from "./features/study.js";
import { initGrammar, getConjQuestion } from "./features/grammar.js";
import { bindFloatingPlayer } from "./features/floating-player.js";
import { bindTopBar } from "./features/topbar.js";
import { bindProgress } from "./features/progress.js";
import { bindTtsOffline, refreshTtsOfflineStatus } from "./services/tts-offline.js";
import { bindTracksOffline, refreshTracksOffline } from "./services/tracks-offline.js";
import { renderReadingList, openReading } from "./features/reading.js";
import { TRACKS, DATA, RULES, ATOMIC } from "./data/course-data.js";
import { READINGS, THEMES, UNITS } from "./data/content.js";
import { conjugate, VERBS, PERSONS } from "./lib/conjugation.js";

function hideWelcome() {
  var el = $("welcome");
  if (el) el.classList.add("hidden");
}
function showWelcome() {
  var el = $("welcome");
  if (el) el.classList.remove("hidden");
}
function bindWelcome() {
  var start = $("welcomeStart"), skip = $("welcomeSkip");
  if (start) start.onclick = function () { markWelcomed(); hideWelcome(); openLesson(1); };
  if (skip) skip.onclick = function () { markWelcomed(); hideWelcome(); showView("path"); };
}

function init() {
  state.audio = $("audio");
  fetch("version.txt", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
    var el = $("appVersion"); if (el) el.textContent = "Update #" + t.trim();
  }).catch(function () {});
  bindLessonEvents(); bindProgress(); bindTtsOffline(); bindTracksOffline(); initGrammar(); bindWelcome();
  $$(".navtab").forEach(function (b) { b.onclick = function () { showView(b.dataset.nav); }; });
  /* Settings: opened from the gear in the glass navigation bar or the row on Progress. */
  function openSettings() {
    if (state.view !== "settings") {
      state.settingsFrom =
        state.view === "lesson" || state.view === "test"
          ? "path"
          : state.view || "progress";
    }
    showView("settings");
  }
  $("btnSettings").onclick = openSettings;
  $("btnOpenSettings").onclick = openSettings;
  $("settingsBack").onclick = function () {
    showView(state.settingsFrom === "settings" ? "progress" : state.settingsFrom);
  };
  $$("[data-settings-sub]").forEach(function (btn) {
    btn.onclick = function () {
      const subId = btn.dataset.settingsSub;
      const titles = { voices: "Word voices", tracks: "Lesson tracks", data: "Backup & data" };
      openSubView("settings", subId, { backLabel: "Settings", title: titles[subId] || "Settings" });
      if (subId === "voices") refreshTtsOfflineStatus();
      if (subId === "tracks") refreshTracksOffline();
    };
  });
  $("testBack").onclick = function () { showView("path"); };
  $("readingBack").onclick = function () {
    $("readingOpen").classList.add("hidden");
    $("readingListWrap").classList.remove("hidden");
    renderReadingList();
    try { window.dispatchEvent(new CustomEvent("esb1:nav")); } catch (e) {}
  };
  renderReadingList();
  bindFloatingPlayer();
  bindTopBar();
  updateTopChips();
  showView("path");
  if (needsWelcome()) showWelcome();
  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator && !window.EspanolNative) {
    var registerSW = function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    };
    /* The Next.js client boot can run after the load event, so register now if the page is already loaded. */
    if (document.readyState === "complete") registerSW();
    else window.addEventListener("load", registerSW);
  }
  /* deep links: ?go=lesson&n=2&step=practice | ?go=grammar|flash|reading|progress|test&u=0 */
  try {
    const q = new URLSearchParams(location.search), go = q.get("go");
    if (go === "lesson") {
      var n = Math.min(90, Math.max(1, parseInt(q.get("n") || "1", 10) || 1));
      if (!unlocked(n)) { showView("path"); }
      else {
        hideWelcome();
        openLesson(n);
        if (q.get("step")) goStep(q.get("step"));
      }
    } else if (go === "test") {
      var ui = Math.min(8, Math.max(0, parseInt(q.get("u") || "0", 10) || 0));
      if (unitLessonsDone(UNITS[ui].from, UNITS[ui].to)) { hideWelcome(); openUnitTest(ui); }
      else showView("path");
    } else if (go === "reading" && q.get("i") !== null) {
      hideWelcome();
      showView("reading");
      openReading(Math.min(READINGS.length - 1, Math.max(0, parseInt(q.get("i"), 10) || 0)));
    } else if (go === "grammar" || go === "flash" || go === "reading" || go === "progress" || go === "settings" || go === "path") {
      hideWelcome();
      showView(go);
    } else if (go) {
      showView("path");
    }
  } catch (e) { showView("path"); }
  window.EspanolApp = { TRACKS, DATA, RULES, ATOMIC, READINGS, THEMES, VERBS, PERSONS,
    conjugate, buildExercises, state, db, getConjQuestion, openLesson, showView };
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
