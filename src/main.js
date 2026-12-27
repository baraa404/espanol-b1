import "./styles/main.css";
import { state } from "./lib/state.js";
import { $, $$ } from "./lib/utils.js";
import { db, touchDay, updateTopChips } from "./lib/store.js";
import { showView } from "./router.js";
import { bindLessonEvents, openLesson, goStep } from "./features/lesson.js";
import { openUnitTest, buildExercises } from "./features/study.js";
import { initGrammar, getConjQuestion } from "./features/grammar.js";
import { bindProgress } from "./features/progress.js";
import { renderReadingList, openReading } from "./features/reading.js";
import { TRACKS, DATA, RULES, ATOMIC } from "./data/course-data.js";
import { READINGS, THEMES } from "./data/content.js";
import { conjugate, VERBS, PERSONS } from "./lib/conjugation.js";

function init() {
  state.audio = $("audio");
  bindLessonEvents(); bindProgress(); initGrammar();
  $$(".navtab").forEach(function (b) { b.onclick = function () { showView(b.dataset.nav); touchDay(); }; });
  $("testBack").onclick = function () { showView("path"); };
  $("readingBack").onclick = function () {
    $("readingOpen").classList.add("hidden");
    $("readingListWrap").classList.remove("hidden");
    renderReadingList();
  };
  renderReadingList();
  touchDay(); updateTopChips();
  showView("path");
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
  /* deep links: ?go=lesson&n=2&step=practice | ?go=grammar|flash|reading|progress|test&u=0 */
  try {
    const q = new URLSearchParams(location.search), go = q.get("go");
    if (go === "lesson") {
      openLesson(Math.min(90, Math.max(1, parseInt(q.get("n") || "1", 10))));
      if (q.get("step")) goStep(q.get("step"));
    } else if (go === "test") openUnitTest(Math.min(8, Math.max(0, parseInt(q.get("u") || "0", 10))));
    else if (go === "reading" && q.get("i") !== null) {
      showView("reading");
      openReading(Math.min(READINGS.length - 1, Math.max(0, parseInt(q.get("i"), 10))));
    } else if (go) showView(go);
  } catch (e) { /* ignore deep-link errors */ }
  window.EspanolApp = { TRACKS, DATA, RULES, ATOMIC, READINGS, THEMES, VERBS, PERSONS,
    conjugate, buildExercises, state, db, getConjQuestion, openLesson, showView };
}
document.addEventListener("DOMContentLoaded", init);
