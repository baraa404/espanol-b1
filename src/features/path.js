import {unitOf, UNITS} from "../data/content.js";
import {TRACKS} from "../data/course-data.js";
import {openLesson} from "./lesson.js";
import {openUnitTest} from "./study.js";
import {db, isTrackDone, nextTrackN, updateTopChips} from "../lib/store.js";
import {$, $$, esc} from "../lib/utils.js";
/* ---------- PATH ---------- */
var NODE_OFF=[0,30,52,30,0,-30,-52,-30,0,30];
var NODE_OFF_T=0;
function renderPath(){
 updateTopChips();
 var done=0;TRACKS.forEach(function(t){if(isTrackDone(t.n))done++});
 var next=nextTrackN();
 var pct=Math.round(done/90*100);
 var stage=done===0?"Not started":done<30?"A1 — foundations":done<60?"A2 — everyday & past":done<90?"B1 — real Spanish":"B1 path complete_hdr".replace("_hdr","");
 $("cefrWrap").innerHTML="<div class=\"cefr\"><div class=\"cefr-track\"><i class=\"cefr-fill\" style=\"width:"+pct+"%\"></i></div>"+
  "<div class=\"cefr-labels\"><span>A1</span><span>A2</span><span>B1</span></div></div>"+
  "<p class=\"meta\" style=\"margin-top:-8px\">"+done+" / 90 lessons · "+stage+"</p>";
 if(next<=90){
  var tt=TRACKS[next-1];
  $("todayCard").innerHTML="<div class=\"today\"><h2>Up next</h2><div class=\"meta\">"+esc(tt.title)+" · "+UNITS[unitOf(next)].cefr+" · " +
   Math.round(tt.dur/60*10)/10+" min listen + rules + words + practice</div>"+
   "<button class=\"btn primary\" id=\"btnToday\">Continue lesson "+next+" →</button>"+
   ((db.last&&db.last!==next)?" <button class=\"btn\" id=\"btnLast\">Back to lesson "+db.last+" (where you left off)</button>":"")+"</div>";
  $("btnToday").onclick=function(){openLesson(next)};
  var bl=$("btnLast");if(bl)bl.onclick=function(){openLesson(db.last)};
 }else{
  $("todayCard").innerHTML="<div class=\"today\"><h2>Path complete</h2><div class=\"meta\">All 90 lessons done. Keep your streak alive with flashcards, grammar drills and readings — that's what pushes A2 into solid B1 speaking.</div></div>";
 }
 var html="";
 UNITS.forEach(function(u,ui){
  var udone=0;for(var n=u.from;n<=u.to;n++)if(isTrackDone(n))udone++;
  var passed=db.XP.unitPassed[ui];
  html+="<div class=\"unit-head\" style=\"background:"+u.color+"\"><div class=\"u-row\"><div><div class=\"u-cefr\">UNIT "+(ui+1)+" · "+u.cefr+" · "+udone+"/10</div>"+
   "<h2>"+esc(u.title)+"</h2><p>"+esc(u.desc)+"</p></div>"+
   "<button class=\"unit-test-mini\" data-test=\""+ui+"\">"+(passed?"Test ✓":"Unit test")+"</button></div></div>";
  html+="<div class=\"path-nodes\">";
  var idx=0;
  for(var n2=u.from;n2<=u.to;n2++,idx++){
   var t=TRACKS[n2-1],dn=isTrackDone(n2),cur=(n2===next),ahead=(!dn&&n2>next),here=(n2===db.last&&!dn);
   var off=NODE_OFF[idx%NODE_OFF.length];
   html+="<div class=\"node-wrap\" style=\"margin-left:"+off+"px\"><button class=\"node-lesson "+(dn?"done":cur?"current":ahead?"locked":"")+(here?" lasthere":"")+"\" data-lesson=\""+n2+"\" aria-label=\"Lesson "+n2+": "+esc(t.title)+(ahead?" (not reached yet — tap to jump there)":"")+"\">"+
    (dn?"✓":n2)+"<small>"+(dn?"DONE":"LESSON")+"</small></button></div>";
   if(cur)html+="<div class=\"node-label\">"+esc(t.title.replace(/^Track \d+ — /,""))+"</div>";
   else if(here)html+="<div class=\"node-label lasthere-label\">You stopped here</div>";
  }
  html+="<div class=\"node-wrap\" style=\"margin-left:"+NODE_OFF_T+"px\"><button class=\"node-lesson testnode "+(passed?"done":udone<10?"locked":"")+"\" data-test=\""+ui+"\" aria-label=\"Unit "+(ui+1)+" test\">"+(passed?"✓":"★")+"<small>TEST</small></button></div>";
  if(passed)html+="<div class=\"node-label\">Unit "+(ui+1)+" test passed ✓</div>";
  html+="</div>";
 });
 $("units").innerHTML=html;
 $$("#units [data-lesson]").forEach(function(b){b.onclick=function(){openLesson(+b.dataset.lesson)}});
 $$("#units [data-test]").forEach(function(b){b.onclick=function(){openUnitTest(+b.dataset.test)}});
}

export {renderPath};
