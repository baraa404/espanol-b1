import {READINGS} from "../data/content.js";
import {award, db, reachedLesson, touchDay} from "../lib/store.js";
import {bindSay} from "../lib/tts.js";
import {$, $$, esc, norm, toast} from "../lib/utils.js";
/* ---------- Reading ---------- */
function readingOpen(r){return reachedLesson()>=(r.unlockAfter||1)}
function renderReadingList(){
 $("readingList").innerHTML=READINGS.map(function(r,i){
  var done=db.XP.awarded["read"+i];
  var open=readingOpen(r);
  return "<button class=\"read-card"+(open?"":" locked")+"\" data-read=\""+i+"\" "+(open?"":"aria-disabled=\"true\"")+"><span class=\"lvl\">"+r.lvl+"</span>"+(done?" ✓":"")+
   "<h3>"+esc(r.title)+"</h3><div class=\"meta\">"+(open?(r.mins+" min · "+r.qs.length+" questions"):("Unlocks after lesson "+(r.unlockAfter||1)))+"</div></button>"}).join("");
 $$("#readingList [data-read]").forEach(function(b){b.onclick=function(){
  var i=+b.dataset.read,r=READINGS[i];
  if(!readingOpen(r)){toast("This reading unlocks after lesson "+(r.unlockAfter||1)+".");return}
  openReading(i);
 }});
}
function sentencesOf(p){
 var m=p.match(/[^.!?…]+[.!?…]+["”)]?\s*/g);
 return m&&m.length?m.map(function(s){return s.trim()}).filter(Boolean):[p];
}
function openReading(i){
 var r=READINGS[i];
 if(!r||!readingOpen(r)){toast("That reading is still locked.");return}
 $("readingListWrap").classList.add("hidden");$("readingOpen").classList.remove("hidden");
 var paras=r.text.map(function(p){
  return "<p>"+sentencesOf(p).map(function(s){return "<span class=\"sent\" data-say=\""+esc(s)+"\" lang=\"es\">"+esc(s)+"</span> "}).join("")+"</p>"}).join("");
 var qs=r.qs.map(function(q,qi){
  var gloss=q[3]?" <span class=\"meta\">("+esc(q[3])+")</span>":"";
  return "<div class=\"qcard\" style=\"margin:12px 0\" data-q=\""+qi+"\"><p style=\"font-weight:700;margin:0 0 12px\">"+esc(q[0])+gloss+"</p><div class=\"opts\">"+
   q[1].map(function(o){return "<button class=\"opt\" data-ans=\""+q[2]+"\" data-val=\""+esc(o)+"\" data-q=\""+qi+"\">"+esc(o)+"</button>"}).join("")+"</div></div>"}).join("");
 $("readingBody").innerHTML="<span class=\"lvl\" style=\"display:inline-block;background:#e5f9d4;color:#3c7a00;font-weight:800;font-size:11px;border-radius:7px;padding:3px 8px\">"+r.lvl+"</span>"+
  "<h1 style=\"font-size:24px\">"+esc(r.title)+"</h1><div class=\"passage\">"+paras+"</div>"+
  "<p class=\"hint\">Tap a sentence to hear it.</p><h2 style=\"font-size:19px;margin:20px 0 4px\">Questions</h2>"+qs+
  "<div class=\"feedback\" id=\"readFeedback\"></div>"+
  "<button class=\"continue-btn\" id=\"readCheck\">Check answers</button>";
 bindSay($("readingBody"));
 var picked={};
 $$("#readingBody .opt").forEach(function(b){b.onclick=function(){
  var qi=b.dataset.q;picked[qi]=b.dataset.val;
  $$("#readingBody .opt[data-q=\""+qi+"\"]").forEach(function(x){x.style.outline=(x===b?"3px solid var(--blue)":"none")})}});
 $("readCheck").onclick=function(){
  var right=0;
  r.qs.forEach(function(q,qi){if(norm(picked[qi]||"")===norm(q[1][q[2]]))right++});
  $$("#readingBody .opt").forEach(function(b){
   var q=r.qs[+b.dataset.q];
   var isAns=norm(b.dataset.val)===norm(q[1][q[2]]),isPick=norm(picked[b.dataset.q]||"")===norm(b.dataset.val);
   if(isAns)b.classList.add("right");else if(isPick)b.classList.add("wrong")});
  var fb=$("readFeedback");fb.className="feedback "+(right===r.qs.length?"ok":"bad");
  fb.textContent=right+" / "+r.qs.length+" correct."+(right>=3?" ¡Bien!":" Read again — tap sentences to hear them, then retry.");
  if(right>=3)award("read"+i,20,"Reading: "+r.title);
  touchDay();
 };
 window.scrollTo(0,0);
}

export {openReading, renderReadingList};
