import { READINGS } from "../data/content.js";
import { award, db, reachedLesson, touchDay } from "../lib/store.js";
import { bindSay } from "../lib/tts.js";
import { $, $$, esc, norm, toast } from "../lib/utils.js";

/* ---------- Reading Hub + Story Reader ---------- */

function readingOpen(r) { return reachedLesson() >= (r.unlockAfter || 1); }

function renderReadingList() {
  const levels = ["A1", "A2", "B1"];
  let html = "";
  levels.forEach(function (lvl) {
    const rows = [];
    READINGS.forEach(function (r, i) {
      if (r.lvl !== lvl) return;
      const done = db.XP.awarded["read" + i];
      const open = readingOpen(r);
      rows.push(
        '<button type="button" class="ios-row ios-row-link' + (open ? "" : " is-locked") + '" data-read="' + i + '">' +
          '<span class="ios-row-label">' + esc(r.title) + (done ? ' <span class="done-check">✓</span>' : "") +
            '<small>' + (open ? (r.mins + " min · " + r.qs.length + " questions") : ("Unlocks at lesson " + (r.unlockAfter || 1))) + '</small>' +
          '</span>' +
          (open ? '<span class="ios-chevron" aria-hidden="true"></span>' : '<span class="lock-pill">L' + (r.unlockAfter || 1) + '</span>') +
        '</button>'
      );
    });
    if (rows.length) {
      html += '<p class="ios-group-title">' + lvl + ' Stories</p>' +
        '<div class="ios-group hub-group">' + rows.join("") + '</div>';
    }
  });
  $("readingList").innerHTML = html;

  $$("#readingList [data-read]").forEach(function (b) {
    b.onclick = function () {
      const i = +b.dataset.read, r = READINGS[i];
      if (!readingOpen(r)) {
        toast("Unlocks at lesson " + (r.unlockAfter || 1) + ".");
        return;
      }
      openReading(i);
    };
  });
}

function sentencesOf(p) {
  const m = p.match(/[^.!?…]+[.!?…]+["”)]?\s*/g);
  return m && m.length ? m.map(function (s) { return s.trim(); }).filter(Boolean) : [p.trim()];
}

function openReading(i) {
  const r = READINGS[i];
  if (!r || !readingOpen(r)) { toast("That reading is still locked."); return; }
  $("readingListWrap").classList.add("hidden");
  $("readingOpen").classList.remove("hidden");
  try { window.dispatchEvent(new CustomEvent("esb1:nav")); } catch (e) {}

  const paras = r.text.map(function (p) {
    return "<p>" + sentencesOf(p).map(function (s) {
      return '<span class="sent" data-say="' + esc(s) + '" lang="es">' + esc(s) + '</span>';
    }).join(" ") + "</p>";
  }).join("");

  const qs = r.qs.map(function (q, qi) {
    const gloss = q[3] ? ' <span class="meta">(' + esc(q[3]) + ')</span>' : "";
    return '<div class="qcard" style="margin:12px 0" data-q="' + qi + '">' +
      '<p style="font-weight:700;margin:0 0 12px">' + esc(q[0]) + gloss + '</p>' +
      '<div class="opts">' +
        q[1].map(function (o) {
          return '<button class="opt" data-ans="' + q[2] + '" data-val="' + esc(o) + '" data-q="' + qi + '">' + esc(o) + '</button>';
        }).join("") +
      '</div></div>';
  }).join("");

  $("readingBody").innerHTML =
    '<p class="kicker">' + r.lvl + ' · ' + r.mins + ' min read</p>' +
    '<h1>' + esc(r.title) + '</h1>' +
    '<p class="hint" style="margin:0 0 12px">Tap any sentence to hear it.</p>' +
    '<div class="card passage">' + paras + '</div>' +
    '<h2 class="sec">Questions</h2>' + qs +
    '<div class="feedback" id="readFeedback"></div>' +
    '<button class="continue-btn" id="readCheck" disabled>Check answers</button>';

  bindSay($("readingBody"));
  const picked = {};
  const checkBtn = $("readCheck");
  $$("#readingBody .opt").forEach(function (b) {
    b.onclick = function () {
      const qi = b.dataset.q;
      picked[qi] = b.dataset.val;
      $$('#readingBody .opt[data-q="' + qi + '"]').forEach(function (x) {
        x.classList.toggle("picked", x === b);
      });
      checkBtn.disabled = Object.keys(picked).length < r.qs.length;
    };
  });
  checkBtn.onclick = function () {
    let right = 0;
    r.qs.forEach(function (q, qi) { if (norm(picked[qi] || "") === norm(q[1][q[2]])) right++; });
    $$("#readingBody .opt").forEach(function (b) {
      const q = r.qs[+b.dataset.q];
      const isAns = norm(b.dataset.val) === norm(q[1][q[2]]);
      const isPick = norm(picked[b.dataset.q] || "") === norm(b.dataset.val);
      b.classList.remove("right", "wrong");
      if (isAns) b.classList.add("right");
      else if (isPick) b.classList.add("wrong");
    });
    const fb = $("readFeedback");
    fb.className = "feedback " + (right >= 3 ? "ok" : "bad");
    fb.textContent = right + " / " + r.qs.length + " correct." + (right >= 3 ? " ¡Bien!" : " Tap sentences to listen again, then retry.");
    if (right >= 3) award("read" + i, 20, "Reading: " + r.title);
    touchDay();
  };
  window.scrollTo(0, 0);
}

export { openReading, renderReadingList };
