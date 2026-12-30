/* iOS-style top bar: floating Liquid Glass controls, a back button that lives in
   the bar (supporting both full views and pushed sub-screens), and a compact
   centered title that fades in once the large title scrolls away. */
import { state } from "../lib/state.js";
import { closeSubView } from "../router.js";
import { $ } from "../lib/utils.js";

const TITLES = {
  path: "Your path to B1",
  flash: "Words",
  grammar: "Grammar",
  reading: "Reading",
  progress: "Progress",
  settings: "Settings",
};

function bindTopBar() {
  const bar = document.querySelector(".topbar");
  const back = $("topBack");
  const title = $("topTitle");
  if (!bar || !back) return;

  function backInfo() {
    if (state.sub && state.sub.view === state.view) {
      return {
        label: state.sub.backLabel || "Back",
        action: function () { closeSubView(); },
      };
    }
    const v = state.view;
    let src = null;
    if (v === "lesson") src = $("lessonBack");
    else if (v === "test") src = $("testBack");
    else if (v === "settings") src = $("settingsBack");
    else if (v === "reading") {
      const open = $("readingOpen");
      if (open && !open.classList.contains("hidden")) src = $("readingBack");
    }
    if (!src) return null;
    return {
      label: (src.textContent || "Back").trim(),
      action: function () { src.click(); },
    };
  }

  function largeTitle() {
    const v = state.view;
    if (v === "lesson") return document.querySelector("#lessonHead h1");
    if (v === "test") return document.querySelector("#testBox h1") || document.querySelector("#view-test h1");
    if (v === "reading") {
      const open = $("readingOpen");
      if (open && !open.classList.contains("hidden")) return document.querySelector("#readingBody h1");
    }
    const sec = $("view-" + v);
    if (!sec) return null;
    if (state.sub && state.sub.view === v) {
      const pane = sec.querySelector('[data-sub="' + state.sub.id + '"]');
      if (pane) return pane.querySelector("h1");
    }
    const hub = sec.querySelector('[data-sub="hub"]');
    return hub ? hub.querySelector("h1") : sec.querySelector("h1");
  }

  function sync() {
    const info = backInfo();
    back.classList.toggle("hidden", !info);
    bar.classList.toggle("has-back", !!info);
    if (info) {
      if (back.textContent !== info.label) back.textContent = info.label;
      back.setAttribute("aria-label", "Back to " + info.label);
    }

    const h = largeTitle();
    let text = "";
    if (state.view === "lesson" && state.track) text = "Lesson " + state.track;
    else if (state.sub && state.sub.view === state.view && state.sub.title) text = state.sub.title;
    else if (h) text = h.textContent.trim();
    else text = TITLES[state.view] || "";

    if (title.textContent !== text) title.textContent = text;

    let show = false;
    if (h) {
      const r = h.getBoundingClientRect();
      show = r.bottom < bar.getBoundingClientRect().bottom - 4;
    } else {
      show = window.scrollY > 40;
    }
    bar.classList.toggle("scrolled", window.scrollY > 4);
    bar.classList.toggle("show-title", show);
  }

  back.onclick = function () {
    const info = backInfo();
    if (info) info.action();
    sync();
  };

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      sync();
    });
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("esb1:nav", schedule);
  const mo = new MutationObserver(schedule);
  document.querySelectorAll(".view, #readingOpen, #lessonHead, #readingBody, #testBox").forEach(function (el) {
    mo.observe(el, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      subtree: el.id === "lessonHead" || el.id === "readingBody" || el.id === "testBox",
    });
  });
  sync();
}

export { bindTopBar };
