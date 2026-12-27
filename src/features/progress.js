import {READINGS, UNITS} from "../data/content.js";
import {TRACKS} from "../data/course-data.js";
import {db, dueCount, isTrackDone, knownCount, saveProgress, saveSRS, saveXP, streakCount, updateTopChips} from "../lib/store.js";
import {$, esc, saveJSON, toast, todayStr} from "../lib/utils.js";
/* ---------- Progress ---------- */
function renderProgress(){
 updateTopChips();
 var done=0;TRACKS.forEach(function(t){if(isTrackDone(t.n))done++});
 var passed=Object.keys(db.XP.unitPassed).length;
 var reads=READINGS.filter(function(_,i){return db.XP.awarded["read"+i]}).length;
 $("progressBody").innerHTML="<div class=\"stat-grid\">"+
  "<div class=\"stat\"><div class=\"big\">"+db.XP.xp+"</div><div class=\"lab\">TOTAL XP</div></div>"+
  "<div class=\"stat\"><div class=\"big\">"+done+"/90</div><div class=\"lab\">LESSONS</div></div>"+
  "<div class=\"stat\"><div class=\"big\">"+streakCount()+"</div><div class=\"lab\">DAY STREAK</div></div>"+
  "<div class=\"stat\"><div class=\"big\">"+knownCount()+"</div><div class=\"lab\">WORDS KNOWN</div></div>"+
  "<div class=\"stat\"><div class=\"big\">"+dueCount()+"</div><div class=\"lab\">DUE TODAY</div></div>"+
  "<div class=\"stat\"><div class=\"big\">"+passed+"/9</div><div class=\"lab\">UNIT TESTS</div></div></div>"+
  "<div class=\"card\"><h2>Where am I?</h2><div class=\"meta\">"+
  (done<30?"A1: building your foundation — keep the path going.":done<60?"A2: everyday Spanish is clicking — past tense and opinions are the unlock here.":done<90?"B1 territory: future, subjunctive and real-world variety. Finish the last units and keep reviews daily.":"All 90 lessons finished. You have checked every box on the path: listening, rules, words, practice, tests, grammar drills and readings. Keep speaking daily to lock in B1.")+
  "<br><br>Readings finished: "+reads+" / "+READINGS.length+" · Conjugation today: "+(db.conj.day===todayStr()?db.conj.correct:0)+" correct</div></div>"+
  "<div class=\"card\"><h2>Units</h2>"+UNITS.map(function(u,i){
   var d=0;for(var n=u.from;n<=u.to;n++)if(isTrackDone(n))d++;
   return "<div class=\"word-row\"><span><b>"+(i+1)+". "+esc(u.title)+"</b></span><span class=\"w-en\">"+u.cefr+" · "+d+"/10"+(db.XP.unitPassed[i]?" · test ✓":"")+"</span></div>"}).join("")+"</div>";
}
function bindProgress(){
 $("btnExport").onclick=function(){
  $("ioBox").value=JSON.stringify({progress:db.progress,srs:db.SRS,xp:db.XP,flags:db.FLAGS,conj:db.conj});
  $("ioBox").select();toast("Progress copied — save it somewhere safe")};
 $("btnImport").onclick=function(){
  try{var d=JSON.parse($("ioBox").value);
   if(!d.progress||!d.xp)throw new Error("badfile");
   db.progress=d.progress;db.SRS=d.srs||{};db.XP=d.xp;db.FLAGS=d.flags||{};db.conj=d.conj||db.conj;
   saveProgress();saveSRS();saveXP();saveJSON("esb1-flags-v1",db.FLAGS);
   toast("Progress imported ✓");renderProgress();updateTopChips();
  }catch(e){toast("That doesn't look like an export file")}};
 $("btnReset").onclick=function(){
  if(!confirm("Reset ALL progress (lessons, XP, flashcards)? This can't be undone."))return;
  ["cs-progress","esb1-srs-v1","esb1-xp-v1","esb1-flags-v1","esb1-conj-v1"].forEach(function(k){try{localStorage.removeItem(k)}catch(e){}});
  location.reload()};
}

export {bindProgress, renderProgress};
