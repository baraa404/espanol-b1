import { conjugate, PERSONS, TENSE_NAMES, VERBS } from "../lib/conjugation.js";
import { award, db, highestCompleted, touchDay } from "../lib/store.js";
import { speakSpanish } from "../lib/tts.js";
import { $, $$, esc, norm, pick, saveJSON, shuffle, toast, todayStr } from "../lib/utils.js";
import { openSubView } from "../router.js";

const TENSE_UNLOCK = { present: 10, imperfect: 46, future: 36, conditional: 41, preterite: 58, subjunctive: 69 };

const GRAMMAR_GUIDES = [
  {
    id: "object-pronouns",
    unlock: 8,
    title: "Object pronouns — lo, la, le",
    short: "Direct & indirect pronouns",
    html: "<p><i>Lo / la</i> = it, him, her (direct): <i>Lo veo mañana.</i></p>" +
      "<p><i>Le / les</i> = to him, her, them (indirect): <i>Le doy el libro.</i></p>" +
      "<p>They go <b>before</b> a conjugated verb, or attached to an infinitive, gerund, or command: <i>Quiero verlo. Estoy leyéndolo. Dímelo.</i></p>",
  },
  {
    id: "comparisons",
    unlock: 20,
    title: "Comparisons",
    short: "más…que, menos…que, tan…como",
    html: "<p><i>más … que</i> (more … than), <i>menos … que</i> (less … than), <i>tan … como</i> (as … as):</p>" +
      "<p><i>Este libro es más interesante que ese.</i></p>" +
      "<p>Irregulars: <i>bueno → mejor</i>, <i>malo → peor</i>, <i>grande → mayor</i>, <i>pequeño → menor</i>.</p>",
  },
  {
    id: "ser-estar",
    unlock: 29,
    title: "Ser vs Estar",
    short: "The two “to be” verbs",
    html: "<p><b>Ser</b> = identity, origin, description, time: <i>Soy de Egipto. Es importante.</i></p>" +
      "<p><b>Estar</b> = state, location, how you feel right now: <i>Estoy cansado. Está aquí.</i></p>" +
      "<p>Rule of thumb: if it describes a temporary state or location, use <b>estar</b>; if it defines what something <i>is</i>, use <b>ser</b>.</p>",
  },
  {
    id: "future-conditional",
    unlock: 36,
    title: "Future & conditional",
    short: "Going to, will, and would",
    html: "<p><b>Going to:</b> <i>voy a + infinitive</i> (everyday future).</p>" +
      "<p><b>Will:</b> infinitive + <i>-é, -ás, -á, -emos, -éis, -án</i>: <i>mañana hablaré</i>.</p>" +
      "<p><b>Would:</b> infinitive + <i>-ía, -ías, -ía, -íamos, -íais, -ían</i>: <i>me gustaría ir</i>.</p>",
  },
  {
    id: "gustar",
    unlock: 42,
    title: "Gustar — “it pleases me”",
    short: "Me gusta / me gustan",
    html: "<p>The thing liked is the subject: <i>Me gusta el café</i> (singular) / <i>Me gustan los libros</i> (plural).</p>" +
      "<p><i>Le gusta</i> = he/she/usted likes; <i>les gusta</i> = they like.</p>" +
      "<p>Same pattern: <i>interesar, parecer, encantar</i>.</p>",
  },
  {
    id: "por-para",
    unlock: 50,
    title: "Por vs Para",
    short: "The two “for” prepositions",
    html: "<p><b>Para:</b> destination/recipient, purpose, “in order to”, deadline: <i>Esto es para ti. Salgo para trabajar.</i></p>" +
      "<p><b>Por:</b> cause, exchange, through/around a place, “per”: <i>Gracias por venir. Lo compré por diez euros.</i></p>" +
      "<p><i>Por qué</i> = why, <i>porque</i> = because.</p>",
  },
  {
    id: "preterite-imperfect",
    unlock: 58,
    title: "Preterite vs Imperfect",
    short: "Two ways to talk about the past",
    html: "<p><b>Preterite:</b> completed past events with an end — <i>Ayer comí pizza.</i></p>" +
      "<p><b>Imperfect:</b> habits, background, ongoing past — <i>Cuando era niño, jugaba mucho.</i></p>" +
      "<p>Short interrupting action in preterite, scene around it in imperfect: <i>Caminaba por la calle cuando sonó el teléfono.</i></p>",
  },
  {
    id: "subjunctive",
    unlock: 69,
    title: "Present subjunctive",
    short: "Wishes, hopes & recommendations",
    html: "<p>After <i>quiero que, espero que, es importante que, prefiero que, ojalá</i> (+ person): <i>Quiero que vengas. Espero que tengas suerte.</i></p>" +
      "<p>Use the “yo form” stem with opposite endings (<i>hablar → hable</i>, <i>comer → coma</i>).</p>" +
      "<p>Also after <i>cuando</i> for future events: <i>Cuando llegue, te llamo.</i></p>",
  },
  {
    id: "commands",
    unlock: 72,
    title: "Commands (tú)",
    short: "Affirmative & negative imperatives",
    html: "<p>Affirmative tú command = <i>él</i> form: <i>habla, come, escribe</i>.</p>" +
      "<p>Irregulars: <i>haz, pon, sal, ven, ten, sé, ve, di</i>.</p>" +
      "<p>Negative commands use subjunctive: <i>no hables, no comas</i>. Attach pronouns in affirmatives: <i>hazlo, dímelo</i>.</p>",
  },
];

function tenseOpen(t) { return highestCompleted() >= (TENSE_UNLOCK[t] || 0); }

function unlockedTensesCount() {
  return Object.keys(TENSE_UNLOCK).filter(tenseOpen).length;
}

function unlockedGuidesCount() {
  const h = highestCompleted();
  return GRAMMAR_GUIDES.filter(function (g) { return h >= g.unlock; }).length;
}

function renderGrammarHub() {
  const list = $("grammarHubList");
  if (!list) return;
  const openT = unlockedTensesCount();
  const totalT = Object.keys(TENSE_UNLOCK).length;
  const openG = unlockedGuidesCount();
  const todayCorrect = db.conj.day === todayStr() ? db.conj.correct : 0;

  const sections = [
    {
      id: "trainer",
      iconClass: "ic-green",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
      title: "Verb conjugation trainer",
      sub: openT ? (openT + " of " + totalT + " tenses · " + todayCorrect + " correct today") : "Unlocks after Lesson 10",
      open: function () {
        openSubView("grammar", "trainer", { backLabel: "Grammar", title: "Verb trainer" });
        refreshTenseOptions();
        if (!CONJ.cur || !tenseOpen(($("tenseSel") || {}).value)) newConjQuestion();
      },
    },
    {
      id: "guides",
      iconClass: "ic-blue",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
      title: "Grammar guides",
      sub: openG + " of " + GRAMMAR_GUIDES.length + " B1 topics unlocked",
      open: openGuidesSub,
    },
  ];

  list.innerHTML = sections.map(function (s) {
    return '<button type="button" class="ios-row ios-row-link" data-grammar-sec="' + s.id + '">' +
      '<span class="ios-icon ' + s.iconClass + '" aria-hidden="true">' + s.icon + '</span>' +
      '<span class="ios-row-label">' + esc(s.title) + '<small>' + esc(s.sub) + '</small></span>' +
      '<span class="ios-chevron" aria-hidden="true"></span>' +
    '</button>';
  }).join("");

  sections.forEach(function (s) {
    const btn = document.querySelector('[data-grammar-sec="' + s.id + '"]');
    if (btn) btn.onclick = s.open;
  });
}

function openGuidesSub() {
  openSubView("grammar", "guides", { backLabel: "Grammar", title: "Grammar guides" });
  const h = highestCompleted();
  const box = $("grammarGuidesList");
  if (!box) return;
  box.innerHTML = GRAMMAR_GUIDES.map(function (g, idx) {
    const isOpen = h >= g.unlock;
    return '<button type="button" class="ios-row ios-row-link' + (isOpen ? "" : " is-locked") + '" data-guide-idx="' + idx + '">' +
      '<span class="ios-row-label">' + esc(g.title) +
        '<small>' + esc(isOpen ? g.short : ("Unlocks after Lesson " + g.unlock)) + '</small>' +
      '</span>' +
      (isOpen ? '<span class="ios-chevron" aria-hidden="true"></span>' : '<span class="lock-pill">L' + g.unlock + '</span>') +
    '</button>';
  }).join("");

  $$("[data-guide-idx]", box).forEach(function (b) {
    b.onclick = function () {
      const g = GRAMMAR_GUIDES[+b.dataset.guideIdx];
      if (highestCompleted() < g.unlock) {
        toast("Finish lesson " + g.unlock + " to unlock this guide.");
        return;
      }
      openGuideDetail(g);
    };
  });
}

function openGuideDetail(g) {
  openSubView("grammar", "guide-detail", {
    backLabel: "Guides",
    title: g.title,
    onBack: openGuidesSub,
  });
  $("grammarGuideBody").innerHTML =
    '<p class="kicker">B1 Grammar Guide · Lesson ' + g.unlock + '+</p>' +
    '<h1>' + esc(g.title) + '</h1>' +
    '<div class="card guide-prose">' + g.html + '</div>';
}

function refreshTenseOptions() {
  const sel = $("tenseSel");
  if (!sel) return;
  Array.prototype.forEach.call(sel.options, function (o) {
    const open = tenseOpen(o.value);
    o.disabled = !open;
    o.textContent = o.textContent.replace(/ \(locked\)$/, "") + (open ? "" : " (locked)");
  });
  if (!tenseOpen(sel.value)) {
    const first = Array.prototype.filter.call(sel.options, function (o) { return !o.disabled; })[0];
    sel.value = first ? first.value : "present";
  }
  const note = $("grammarLockNote");
  if (note) {
    const openT = unlockedTensesCount();
    const totalT = Object.keys(TENSE_UNLOCK).length;
    note.textContent = openT === totalT
      ? "All tenses unlocked."
      : openT + " of " + totalT + " tenses unlocked — more open as you complete lessons.";
  }
}

/* Only drill verbs and persons the learner has met on the path. */
const VERB_LESSON = {
  hablar: 11, comer: 10, vivir: 18, estudiar: 20, trabajar: 50, viajar: 20, comprar: 27, vender: 12, aprender: 20, escribir: 20,
  salir: 13, tener: 10, poder: 13, querer: 4, saber: 9, conocer: 45, poner: 14, venir: 8, decir: 39, hacer: 13, ver: 7, dar: 24, preferir: 18, sentir: 23,
  volver: 74, jugar: 58, empezar: 16, encontrar: 16, pedir: 30, seguir: 75, dormir: 16, contar: 71, mostrar: 7, traer: 84, "oír": 84, ser: 29, estar: 29,
  ir: 6, buscar: 53, llegar: 61, pensar: 15, cerrar: 17, recordar: 67, esperar: 13, cocinar: 25, bailar: 41, leer: 68,
};
function reachedForGrammar() { return Math.max(highestCompleted(), 0); }
function availableVerbs() {
  const h = reachedForGrammar();
  const pool = VERBS.filter(function (v) { return (VERB_LESSON[v] || 1) <= h; });
  return pool.length ? pool : ["comer", "tener", "ir"];
}
function availablePersons() {
  const h = reachedForGrammar();
  if (h < 18) return [0, 1, 2, 5];
  if (h >= 90) return [0, 1, 2, 3, 4, 5];
  return [0, 1, 2, 3, 5];
}
function refreshVerbOptions() {
  const sel = $("verbSel");
  if (!sel) return;
  const pool = availableVerbs(), cur = sel.value;
  Array.prototype.forEach.call(sel.options, function (o) {
    if (!o.value) return;
    const ok = pool.indexOf(o.value) >= 0;
    o.disabled = !ok;
    o.hidden = !ok;
  });
  if (cur && pool.indexOf(cur) < 0) sel.value = "";
}

const CONJ = { cur: null, correct: 0, total: 0 };

function letterTilesFor(word) {
  const letters = word.split(""), alpha = shuffle("aeioulnrstcdmpbg".split("")), extra = [], have = {};
  letters.forEach(function (c) { have[c.toLowerCase()] = 1; });
  alpha.forEach(function (c) { if (extra.length < 3 && !have[c]) { have[c] = 1; extra.push(c); } });
  const m = word.match(/[áéíóúñ]/i);
  if (m) {
    const plain = m[0].toLowerCase() === "ñ" ? "n" : m[0].normalize("NFD").charAt(0);
    if (extra.indexOf(plain) < 0) extra.push(plain);
  } else {
    const v = word.match(/[aeiou]/i);
    if (v) {
      const acc = { a: "á", e: "é", i: "í", o: "ó", u: "ú" }[v[0].toLowerCase()];
      if (extra.indexOf(acc) < 0) extra.push(acc);
    }
  }
  const all = shuffle(letters.concat(extra));
  if (all.join("") === letters.join("") && all.length > 1) all.push(all.shift());
  return all;
}

function newConjQuestion() {
  refreshTenseOptions();
  if (!tenseOpen($("tenseSel").value)) {
    $("conjPrompt").textContent = "Finish lesson 10 to unlock present-tense drills.";
    $("conjOpts").innerHTML = "";
    $("conjFeedback").textContent = "";
    return;
  }
  const tense = $("tenseSel").value;
  let sel = $("verbSel").value;
  refreshVerbOptions();
  const pool = availableVerbs();
  if (sel && pool.indexOf(sel) < 0) sel = "";
  const verb = sel || pick(pool);
  const persons = availablePersons();
  const idx = persons[Math.floor(Math.random() * persons.length)];
  const answer = conjugate(verb, tense, idx);
  const q = { verb: verb, tense: tense, idx: idx, answer: answer, done: false, letters: letterTilesFor(answer), placed: [] };
  CONJ.cur = q;
  $("conjPrompt").innerHTML = esc(verb) + " <small>" + esc(PERSONS[idx]) + " · " + esc(TENSE_NAMES[tense]) + "</small>";
  $("conjFeedback").textContent = "";
  $("conjFeedback").className = "feedback";
  $("conjTable").innerHTML = "";
  $("conjOpts").innerHTML =
    '<p class="q-help" style="text-align:center">Say the form out loud, then spell it with letters.</p>' +
    '<div class="btn-stack"><button class="speak-btn" id="conjSaid">I said it — show letters</button></div>' +
    '<div id="conjTiles" class="hidden">' +
      '<div class="tile-answer letters" id="conjAnswer" lang="es"></div>' +
      '<div class="tile-bank letters" id="conjBank" lang="es"></div>' +
      '<div class="btn-pair"><button class="btn primary" id="conjCheck" disabled>Check</button><button class="btn" id="conjClear">Clear</button></div>' +
    '</div>';
  $("conjSaid").onclick = function () {
    $("conjSaid").disabled = true;
    $("conjSaid").parentNode.classList.add("hidden");
    $("conjTiles").classList.remove("hidden");
    paintConjTiles();
  };
  $("conjCheck").onclick = checkConj;
  $("conjClear").onclick = function () { if (q.done) return; q.placed = []; paintConjTiles(); };
}

function paintConjTiles() {
  const q = CONJ.cur;
  if (!q) return;
  const ans = $("conjAnswer"), bk = $("conjBank");
  if (!ans) return;
  ans.innerHTML = q.placed.length
    ? q.placed.map(function (k, pos) { return '<button class="tile placed" data-pos="' + pos + '">' + esc(q.letters[k]) + '</button>'; }).join("")
    : '<span class="tile-placeholder">Tap letters below</span>';
  bk.innerHTML = q.letters.map(function (c, i) {
    const used = q.placed.indexOf(i) >= 0;
    return '<button class="tile letter' + (used ? " used" : "") + '" data-i="' + i + '"' + (used || q.done ? " disabled" : "") + '>' + esc(c) + '</button>';
  }).join("");
  $("conjCheck").disabled = !q.placed.length || q.done;
  if (q.done) return;
  $$(".tile[data-i]", bk).forEach(function (b) {
    b.onclick = function () {
      const i = +b.dataset.i;
      if (q.placed.indexOf(i) >= 0) return;
      q.placed.push(i);
      paintConjTiles();
    };
  });
  $$(".tile[data-pos]", ans).forEach(function (b) {
    b.onclick = function () { q.placed.splice(+b.dataset.pos, 1); paintConjTiles(); };
  });
}

function checkConj() {
  const q = CONJ.cur;
  if (!q || q.done || !q.placed.length) return;
  const val = q.placed.map(function (k) { return q.letters[k]; }).join("");
  const ok = norm(val) === norm(q.answer);
  const accentOff = ok && val.toLowerCase() !== String(q.answer).toLowerCase();
  q.done = true;
  CONJ.total++;
  if (db.conj.day !== todayStr()) db.conj = { day: todayStr(), correct: 0, total: 0 };
  db.conj.total++;
  const fb = $("conjFeedback");
  touchDay();
  if (ok) {
    CONJ.correct++;
    db.conj.correct++;
    fb.className = "feedback ok" + (accentOff ? " accent-note" : "");
    fb.innerHTML = (accentOff ? "✓ Right letters, watch the accent — " : "✓ Correct — ") +
      '<b lang="es">' + esc(q.answer) + '</b> <button class="speak-sm" id="conjHear" aria-label="Listen">▶</button>';
    if (db.conj.correct <= 15) award("conjdaily" + todayStr() + "_" + db.conj.correct, 5, "Conjugation drill");
  } else {
    fb.className = "feedback bad";
    fb.innerHTML = '✕ You built “' + esc(val) + '”. Answer: <b lang="es">' + esc(q.answer) + '</b> <button class="speak-sm" id="conjHear" aria-label="Listen">▶</button>';
  }
  const hb = $("conjHear");
  if (hb) hb.onclick = function () { speakSpanish(q.answer); };
  try { speakSpanish(q.answer); } catch (err) {}
  saveJSON("esb1-conj-v1", db.conj);
  $("conjScore").textContent = "Session: " + CONJ.correct + " / " + CONJ.total + " · Today: " + db.conj.correct + " / " + db.conj.total;
  paintConjTiles();
  drawConjTable();
}

function drawConjTable() {
  const q = CONJ.cur;
  if (!q) return;
  let html = '<table class="conj"><tr><th>Person</th><th>' + esc(q.verb) + ' — ' + esc(TENSE_NAMES[q.tense]) + '</th></tr>';
  PERSONS.forEach(function (p, i) {
    if (i === 4 && reachedForGrammar() < 90) return;
    const f = conjugate(q.verb, q.tense, i);
    html += '<tr' + (i === q.idx ? ' class="conj-hit"' : "") + '><td>' + esc(p) + '</td><td>' + esc(f) + '</td></tr>';
  });
  $("conjTable").innerHTML = html + '</table>';
}

function initGrammar() {
  const sel = $("verbSel");
  if (sel && !sel.dataset.bound) {
    sel.dataset.bound = 1;
    VERBS.forEach(function (v) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = v;
      sel.appendChild(o);
    });
  }
  $("conjNew").onclick = newConjQuestion;
  $("conjTableBtn").onclick = drawConjTable;
  $("tenseSel").onchange = newConjQuestion;
  $("verbSel").onchange = newConjQuestion;
  refreshGrammarLocks();
}

export function refreshGrammarLocks() {
  renderGrammarHub();
  refreshTenseOptions();
  if (!CONJ.cur || !tenseOpen(($("tenseSel") || {}).value)) newConjQuestion();
}

function getConjQuestion() { return CONJ.cur; }

export { getConjQuestion, initGrammar };
