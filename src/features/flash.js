import { THEMES } from "../data/content.js";
import { allAtomic, allThemesItems, bindSpeak, renderFlash, srsStatus, themeItems } from "./study.js";
import { db, knownCount, reachedLesson, touchDay, updateTopChips } from "../lib/store.js";
import { $, $$, esc, norm, shuffle, toast, todayStr } from "../lib/utils.js";
import { openSubView, closeSubView } from "../router.js";

/* ---------- Words / Revisions Hub + Sub-screens ---------- */

const THEME_LABELS = {
  "Numbers & time": "Time & frequency",
  "Numbers": "Counting & numbers",
};
function themeLabel(th) {
  return THEME_LABELS[th.name] || th.name;
}

function unlockedAtomic() {
  const max = reachedLesson();
  return allAtomic().filter(function (it) { return it.track && it.track !== 1 && it.track <= max; });
}
function unlockedThemes() {
  const max = reachedLesson();
  return THEMES.filter(function (t) { return (t.unlockAfter || 1) <= max; });
}
function unlockedThemeItems() {
  let o = [];
  unlockedThemes().forEach(function (t) { o = o.concat(themeItems(t)); });
  return o;
}
function studyPool() { return unlockedAtomic().concat(unlockedThemeItems()); }

function startDueSession() {
  touchDay();
  const poolNow = studyPool();
  const d = poolNow.filter(function (it) { const e = db.SRS[it.id]; return e && e.due && e.due <= todayStr(); });
  let sess = shuffle(d).slice(0, 30);
  if (sess.length < 15) {
    const current = reachedLesson();
    const nw = poolNow.filter(function (it) { return !db.SRS[it.id]; });
    nw.sort(function (a, b) {
      const ac = (a.track === current || !a.track) ? 0 : 1;
      const bc = (b.track === current || !b.track) ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return (b.track || 0) - (a.track || 0);
    });
    sess = sess.concat(nw.slice(0, 15 - sess.length));
  }
  if (!sess.length) {
    toast(poolNow.length ? "You're caught up — nothing due right now!" : "Finish lesson 1 to unlock your first word cards.");
    return;
  }
  openSubView("flash", "review", { backLabel: "Words", title: "Daily review" });
  renderFlash($("flashMain"), shuffle(sess), {
    doneLabel: "Back to Words",
    onDone: function () { closeSubView(); },
  });
}

function renderFlashView() {
  updateTopChips();
  const all = studyPool();
  const due = all.filter(function (it) { const e = db.SRS[it.id]; return e && e.due && e.due <= todayStr(); });
  const fresh = all.filter(function (it) { return !db.SRS[it.id]; });
  const known = knownCount();
  const openTh = unlockedThemes();
  const hasStudy = due.length > 0 || fresh.length > 0;

  /* Top hero card: Daily Review */
  const heroKicker = due.length ? (due.length + " due today") : fresh.length ? "Daily review" : all.length ? "All caught up ✓" : "Locked";
  const heroTitle = hasStudy ? "Study flashcards" : all.length ? "Nothing due right now" : "Start Lesson 1 first";
  const heroMeta = all.length
    ? (fresh.length + " new · " + known + " known · " + all.length + " unlocked")
    : "Finish Lesson 1 on the Path to unlock your first cards.";

  $("flashHero").innerHTML =
    '<div class="today' + (hasStudy ? "" : " hero-muted") + '" id="flashHeroCard">' +
      '<div class="today-text">' +
        '<span class="today-kicker">' + esc(heroKicker) + '</span>' +
        '<span class="today-title">' + esc(heroTitle) + '</span>' +
        '<span class="today-meta">' + esc(heroMeta) + '</span>' +
      '</div>' +
      '<button type="button" class="today-go" id="btnStudyDue" aria-label="Start daily review"' + (hasStudy ? "" : " disabled") + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>' +
      '</button>' +
    '</div>';

  const heroBtn = $("btnStudyDue");
  if (heroBtn) heroBtn.onclick = startDueSession;
  const heroCard = $("flashHeroCard");
  if (heroCard && hasStudy) {
    heroCard.onclick = function (e) { if (e.target.closest("#btnStudyDue")) return; startDueSession(); };
  }

  /* Extensible Words Hub sections registry */
  const sections = [
    {
      id: "themes",
      iconClass: "ic-purple",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/><circle cx="19" cy="17" r="2"/></svg>',
      title: "Topic packs",
      sub: openTh.length + " of " + THEMES.length + " packs unlocked",
      open: openThemesSub,
    },
    {
      id: "browse",
      iconClass: "ic-blue",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>',
      title: "Word bank",
      sub: all.length + " words available · " + known + " known",
      open: openBrowseSub,
    },
  ];

  $("flashHubList").innerHTML = sections.map(function (s) {
    return '<button type="button" class="ios-row ios-row-link" data-flash-sec="' + s.id + '">' +
      '<span class="ios-icon ' + s.iconClass + '" aria-hidden="true">' + s.icon + '</span>' +
      '<span class="ios-row-label">' + esc(s.title) + '<small>' + esc(s.sub) + '</small></span>' +
      '<span class="ios-chevron" aria-hidden="true"></span>' +
    '</button>';
  }).join("");

  sections.forEach(function (s) {
    const btn = document.querySelector('[data-flash-sec="' + s.id + '"]');
    if (btn) btn.onclick = s.open;
  });
}

function openThemesSub() {
  openSubView("flash", "themes", { backLabel: "Words", title: "Topic packs" });
  renderThemeList();
}

function renderThemeList() {
  const max = reachedLesson();
  const list = $("themeList");
  const openItems = [];
  const lockedItems = [];

  THEMES.forEach(function (th, idx) {
    const need = th.unlockAfter || 1;
    const isOpen = need <= max;
    const row =
      '<button type="button" class="ios-row ios-row-link' + (isOpen ? "" : " is-locked") + '" data-theme-idx="' + idx + '">' +
        '<span class="ios-row-label">' + esc(themeLabel(th)) +
          '<small>' + (isOpen ? (th.words.length + " words") : ("Unlocks at lesson " + need)) + '</small>' +
        '</span>' +
        (isOpen ? '<span class="ios-chevron" aria-hidden="true"></span>' : '<span class="lock-pill">L' + need + '</span>') +
      '</button>';
    if (isOpen) openItems.push(row);
    else lockedItems.push(row);
  });

  let html = "";
  if (openItems.length) {
    html += '<p class="ios-group-title">Unlocked (' + openItems.length + ')</p>' +
      '<div class="ios-group hub-group">' + openItems.join("") + '</div>';
  }
  if (lockedItems.length) {
    html += '<p class="ios-group-title">Coming up (' + lockedItems.length + ')</p>' +
      '<div class="ios-group hub-group">' + lockedItems.join("") + '</div>';
  }
  list.innerHTML = html;

  $$("[data-theme-idx]", list).forEach(function (b) {
    b.onclick = function () {
      const th = THEMES[+b.dataset.themeIdx];
      const need = th.unlockAfter || 1;
      if (need > reachedLesson()) {
        toast("Unlocks after lesson " + (need - 1) + ".");
        return;
      }
      openThemeDetail(th);
    };
  });
}

function openThemeDetail(th) {
  openSubView("flash", "theme-detail", {
    backLabel: "Topics",
    title: themeLabel(th),
    onBack: function () { openThemesSub(); },
  });
  $("themeDetailHead").innerHTML =
    '<h1>' + esc(themeLabel(th)) + '</h1>' +
    '<p class="sub">' + th.words.length + ' words with example sentences. Tap ▶ to listen.</p>';
  renderTheme(th);
}

function renderTheme(th) {
  const box = $("themeBox");
  const rows = th.words.map(function (w) {
    return '<div class="theme-word"><div><b lang="es">' + esc(w[0]) + '</b> <span class="meta">— ' + esc(w[1]) + '</span>' +
      '<div class="meta" lang="es">“' + esc(w[2]) + '”</div></div>' +
      '<button type="button" class="speak-sm" data-speak="' + esc(w[2]) + '" aria-label="Listen">▶</button></div>';
  }).join("");
  box.innerHTML =
    '<div class="btn-stack" style="margin-bottom:14px"><button class="btn primary" id="btnStudyTheme">Study as flashcards</button></div>' +
    '<div id="themeSession"></div>' +
    '<div class="card">' + rows + '</div>';
  bindSpeak(box);
  $("btnStudyTheme").onclick = function () {
    touchDay();
    renderFlash($("themeSession"), themeItems(th), {
      doneLabel: "Done",
      onDone: function () { renderTheme(th); },
    });
    $("themeSession").scrollIntoView({ behavior: "smooth" });
  };
}

let flashBoundSearch = false;
function openBrowseSub() {
  openSubView("flash", "browse", { backLabel: "Words", title: "Word bank" });
  const input = $("vocabSearch");
  if (input && !flashBoundSearch) {
    flashBoundSearch = true;
    input.addEventListener("input", function () { renderVocabBrowse(this.value); });
  }
  renderVocabBrowse(input ? input.value : "");
}

function renderVocabBrowse(q) {
  q = norm(q || "");
  const all = studyPool();
  const list = all.filter(function (it) {
    return !q || norm(it.front).indexOf(q) >= 0 || norm(it.back).indexOf(q) >= 0;
  }).slice(0, 100);
  $("vocabList").innerHTML = list.map(function (it) {
    const st = srsStatus(it);
    return '<div class="word-row">' +
      '<div class="word-main"><span lang="' + (it.es ? "es" : "en") + '"><b>' + esc(it.front) + '</b> <span class="st st-' + st[0] + '">' + st[1] + '</span></span>' +
      '<span class="w-en">' + esc(it.back) + '</span></div>' +
      (it.es ? '<button type="button" class="speak-sm" data-speak="' + esc(it.es) + '" aria-label="Listen">▶</button>' : "") +
    '</div>';
  }).join("") || '<p class="meta">' + (all.length ? "No words match your search." : "No words yet — finish Lesson 1 on the Path.") + '</p>';
  bindSpeak($("vocabList"));
}

export { renderFlashView };
