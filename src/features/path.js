import {unitOf, UNITS} from "../data/content.js";
import {TRACKS} from "../data/course-data.js";
import {lessonName, lessonTitle} from "../data/titles.js";
import {openLesson} from "./lesson.js";
import {openUnitTest} from "./study.js";
import {cefrStage, db, hasStarted, isTrackDone, lessonsDoneCount, nextTrackN, unitLessonsDone, unlocked, updateTopChips} from "../lib/store.js";
import {$, $$, esc, toast} from "../lib/utils.js";
/* ---------- PATH ---------- */
var NODE_OFF=[0,30,52,30,0,-30,-52,-30,0,30];
var NODE_OFF_T=0;
function renderPath(){
 updateTopChips();
 var done=lessonsDoneCount();
 var next=nextTrackN();
 var pct=Math.round(done/90*100);
 var stage=cefrStage(done);
 $("cefrWrap").innerHTML="<div class=\"cefr\"><div class=\"cefr-track\"><i class=\"cefr-fill\" style=\"width:"+pct+"%\"></i></div>"+
  "<div class=\"cefr-labels\"><span>A1</span><span>A2</span><span>B1</span></div></div>"+
  "<p class=\"meta\" style=\"margin-top:-8px\">"+done+" / 90 lessons · "+stage+"</p>";
 if(next<=90){
  var started=hasStarted();
  var resume=db.last&&db.last!==next&&unlocked(db.last)&&!isTrackDone(db.last);
  var btnLabel=started?("Continue lesson "+next+" →"):("Start lesson 1 →");
  $("todayCard").innerHTML="<div class=\"today\"><div class=\"today-text\"><span class=\"today-kicker\">"+(started?"Continue · Lesson ":"Start here · Lesson ")+next+"</span>"+
   "<span class=\"today-title\">"+esc(lessonName(next))+"</span>"+
   "<span class=\"today-meta\">"+(next===1?"Introduction · listen only":Math.round(TRACKS[next-1].dur/60)+" min · "+UNITS[unitOf(next)].cefr)+"</span></div>"+
   "<button class=\"today-go\" id=\"btnToday\" aria-label=\""+(started?("Continue lesson "+next):"Start lesson 1")+"\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z\"/></svg></button>"+
   (resume?"<button class=\"today-resume\" id=\"btnLast\">Back to lesson "+db.last+"</button>":"")+"</div>";
 $("btnToday").onclick=function(){openLesson(next)};
  $("todayCard").querySelector(".today").onclick=function(e){if(e.target.closest("#btnLast"))return;openLesson(next)};
  var bl=$("btnLast");if(bl)bl.onclick=function(){openLesson(db.last)};
 }else{
  $("todayCard").innerHTML="<div class=\"today\"><h2>Path complete</h2><div class=\"meta\">All 90 lessons done. Keep your streak alive with flashcards, grammar drills and readings — that's what pushes A2 into solid B1 speaking.</div></div>";
 }
 var html="";
 UNITS.forEach(function(u,ui){
  var udone=0;for(var n=u.from;n<=u.to;n++)if(isTrackDone(n))udone++;
  var passed=db.XP.unitPassed[ui];
  var testOpen=unitLessonsDone(u.from,u.to);
  html+="<div class=\"unit-head\" style=\"background:"+u.color+"\"><div class=\"u-row\"><div><div class=\"u-cefr\">UNIT "+(ui+1)+" · "+u.cefr+" · "+udone+"/10</div>"+
   "<h2>"+esc(u.title)+"</h2><p>"+esc(u.desc)+"</p></div>"+
   "<button class=\"unit-test-mini"+(testOpen?"":" locked")+"\" data-test=\""+ui+"\">"+(passed?"Test ✓":(testOpen?"Unit test":"Test locked"))+"</button></div></div>";
  html+="<div class=\"path-nodes\">";
  var idx=0;
  for(var n2=u.from;n2<=u.to;n2++,idx++){
   var dn=isTrackDone(n2),cur=(n2===next),ahead=!unlocked(n2),here=(n2===db.last&&!dn&&unlocked(n2));
   var off=NODE_OFF[idx%NODE_OFF.length];
   html+="<div class=\"node-wrap\"><button class=\"node-lesson "+(dn?"done":cur?"current":ahead?"locked":"")+(here?" lasthere":"")+"\" style=\"transform:translateX("+off+"px)\" data-lesson=\""+n2+"\" aria-label=\"Lesson "+n2+": "+esc(lessonTitle(n2))+(ahead?" (locked — finish the previous lesson first)":"")+"\">"+
    (dn?"✓":n2)+"<small>"+(dn?"DONE":ahead?"LOCKED":"LESSON")+"</small></button>"+
    "<div class=\"node-caption\" style=\"transform:translateX("+off+"px)\">"+esc(lessonName(n2))+"</div></div>";
   if(here&&!cur)html+="<div class=\"node-label lasthere-label\">You stopped here</div>";
  }
  html+="<div class=\"node-wrap\" style=\"margin-left:"+NODE_OFF_T+"px\"><button class=\"node-lesson testnode "+(passed?"done":testOpen?"":"locked")+"\" data-test=\""+ui+"\" aria-label=\"Unit "+(ui+1)+" test"+(testOpen?"":" (locked)")+"\">"+(passed?"✓":"★")+"<small>TEST</small></button></div>";
  if(passed)html+="<div class=\"node-label\">Unit "+(ui+1)+" test passed ✓</div>";
  else if(!testOpen)html+="<div class=\"node-label\">Finish all 10 lessons to take the test</div>";
  html+="</div>";
 });
 $("units").innerHTML=html;
 $$("#units [data-lesson]").forEach(function(b){b.onclick=function(){
  var n=+b.dataset.lesson;
  if(!unlocked(n)){toast("Finish lesson "+(n-1)+" first — the path unlocks in order.");return}
  openLesson(n);
 }});
 $$("#units [data-test]").forEach(function(b){b.onclick=function(){
  var ui=+b.dataset.test,u=UNITS[ui];
  if(!unitLessonsDone(u.from,u.to)){toast("Finish lessons "+u.from+"–"+u.to+" to unlock this unit test.");return}
  openUnitTest(ui);
 }});
}

export {renderPath};
