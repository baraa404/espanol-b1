import { renderFlashView } from "./features/flash.js";
import { renderPath } from "./features/path.js";
import { renderProgress } from "./features/progress.js";
import { refreshTtsOfflineStatus } from "./services/tts-offline.js";
import { refreshTracksOffline } from "./services/tracks-offline.js";
import { renderReadingList } from "./features/reading.js";
import { refreshGrammarLocks } from "./features/grammar.js";
import { state } from "./lib/state.js";
import { $, $$ } from "./lib/utils.js";

const VIEWS = {
  path: "view-path",
  lesson: "view-lesson",
  test: "view-test",
  flash: "view-flash",
  grammar: "view-grammar",
  reading: "view-reading",
  progress: "view-progress",
  settings: "view-settings",
};

const TAB_LABELS = {
  path: "Path",
  flash: "Words",
  grammar: "Grammar",
  reading: "Reading",
  progress: "Progress",
};

function notifyNavChange() {
  try {
    window.dispatchEvent(new CustomEvent("esb1:nav"));
  } catch (e) {}
}

function setActiveSubPane(viewName, subId) {
  const root = $(VIEWS[viewName]);
  if (!root) return null;
  const panes = $$("[data-sub]", root);
  if (!panes.length) return null;
  let shown = null;
  panes.forEach(function (pane) {
    const match = pane.dataset.sub === subId;
    pane.classList.toggle("hidden", !match);
    if (match) shown = pane;
  });
  return shown;
}

function animateEnter(el, cls) {
  if (!el) return;
  el.classList.remove("ios-enter", "ios-sub-enter");
  void el.offsetWidth;
  el.classList.add(cls || "ios-enter");
}

function showView(name) {
  if (!VIEWS[name]) name = "path";
  if (state.audio) state.audio.pause();
  if ("speechSynthesis" in window) try { speechSynthesis.cancel(); } catch (e) {}
  const changed = state.view !== name || !!state.sub;
  state.view = name;
  state.sub = null;

  for (const k in VIEWS) {
    $(VIEWS[k]).classList.toggle("hidden", k !== name);
  }
  setActiveSubPane(name, "hub");
  if (name === "reading") {
    const ro = $("readingOpen"), rl = $("readingListWrap");
    if (ro) ro.classList.add("hidden");
    if (rl) rl.classList.remove("hidden");
  }

  const activeNav =
    name === "lesson" || name === "test"
      ? "path"
      : name === "settings"
      ? (VIEWS[state.settingsFrom] ? state.settingsFrom : "progress")
      : name;

  $$(".navtab").forEach(function (b) {
    const on = b.dataset.nav === activeNav;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });

  document.body.classList.toggle("on-settings", name === "settings");
  const sb = $("settingsBack");
  if (sb && name === "settings") {
    sb.textContent = TAB_LABELS[state.settingsFrom] || "Progress";
  }

  if (name === "path") renderPath();
  if (name === "reading") renderReadingList();
  if (name === "flash") renderFlashView();
  if (name === "grammar") refreshGrammarLocks();
  if (name === "progress") renderProgress();
  if (name === "settings") {
    refreshTtsOfflineStatus();
    refreshTracksOffline();
  }

  if (changed && VIEWS[name]) {
    animateEnter($(VIEWS[name]), "ios-enter");
  }
  window.scrollTo(0, 0);
  notifyNavChange();
}

/**
 * Push a dedicated sub-screen inside the current tab view.
 * Adding a new section to any Hub only requires a `[data-sub="<id>"]` container
 * and calling `openSubView(viewName, id, { backLabel, title, onBack })`.
 */
function openSubView(viewName, subId, opts) {
  opts = opts || {};
  if (state.view !== viewName) showView(viewName);
  if ("speechSynthesis" in window) try { speechSynthesis.cancel(); } catch (e) {}
  state.sub = {
    view: viewName,
    id: subId,
    backLabel: opts.backLabel || TAB_LABELS[viewName] || "Back",
    title: opts.title || "",
    onBack: typeof opts.onBack === "function" ? opts.onBack : null,
  };
  const pane = setActiveSubPane(viewName, subId);
  animateEnter(pane, "ios-sub-enter");
  window.scrollTo(0, 0);
  notifyNavChange();
}

function closeSubView() {
  if (!state.sub) return false;
  if ("speechSynthesis" in window) try { speechSynthesis.cancel(); } catch (e) {}
  const cur = state.sub;
  if (cur.onBack) {
    cur.onBack();
    return true;
  }
  state.sub = null;
  const pane = setActiveSubPane(cur.view, "hub");
  if (cur.view === "flash") renderFlashView();
  if (cur.view === "grammar") refreshGrammarLocks();
  if (cur.view === "progress") renderProgress();
  if (cur.view === "settings") {
    refreshTtsOfflineStatus();
    refreshTracksOffline();
  }
  animateEnter(pane, "ios-enter");
  window.scrollTo(0, 0);
  notifyNavChange();
  return true;
}

export { showView, openSubView, closeSubView, TAB_LABELS };
