/* iOS-style top bar: floating Liquid Glass controls, a back button that lives in
   the bar, and a compact title that fades in once the large title scrolls away. */
import {state} from "../lib/state.js";
import {$} from "../lib/utils.js";

var TITLES={path:"Your path to B1",flash:"Flashcards",grammar:"Grammar trainer",reading:"Reading",progress:"Progress",settings:"Settings"};

function bindTopBar(){
 var bar=document.querySelector(".topbar");
 var back=$("topBack");
 var title=$("topTitle");
 if(!bar||!back)return;

 function source(){
  var v=state.view;
  if(v==="lesson")return $("lessonBack");
  if(v==="test")return $("testBack");
  if(v==="settings")return $("settingsBack");
  if(v==="reading"){var open=$("readingOpen");if(open&&!open.classList.contains("hidden"))return $("readingBack");}
  return null;
 }
 function largeTitle(){
  var v=state.view;
  if(v==="lesson")return document.querySelector("#lessonHead h1");
  if(v==="test")return document.querySelector("#testBox h1")||document.querySelector("#view-test h1");
  if(v==="reading"){var open=$("readingOpen");if(open&&!open.classList.contains("hidden"))return document.querySelector("#readingBody h1");}
  var sec=$("view-"+v);
  return sec?sec.querySelector("h1"):null;
 }
 function sync(){
  var src=source();
  back.classList.toggle("hidden",!src);
  bar.classList.toggle("has-back",!!src);
  if(src){
   var label=(src.textContent||"Back").trim();
   if(back.textContent!==label)back.textContent=label;
   back.setAttribute("aria-label","Back to "+label);
  }
  var h=largeTitle();
  var text="";
  if(h)text=h.textContent.trim();
  else text=TITLES[state.view]||"";
  if(state.view==="lesson"&&state.track)text="Lesson "+state.track;
  if(title.textContent!==text)title.textContent=text;
  var show=false;
  if(h){var r=h.getBoundingClientRect();show=r.bottom<bar.getBoundingClientRect().bottom-4;}
  else show=window.scrollY>40;
  bar.classList.toggle("scrolled",window.scrollY>4);
  bar.classList.toggle("show-title",show);
 }
 back.onclick=function(){var src=source();if(src)src.click();sync();};

 var queued=false;
 function schedule(){if(queued)return;queued=true;requestAnimationFrame(function(){queued=false;sync();});}
 window.addEventListener("scroll",schedule,{passive:true});
 window.addEventListener("resize",schedule);
 var mo=new MutationObserver(schedule);
 document.querySelectorAll(".view, #readingOpen, #lessonHead, #readingBody, #testBox").forEach(function(el){mo.observe(el,{attributes:true,attributeFilter:["class"],childList:true,subtree:el.id==="lessonHead"||el.id==="readingBody"||el.id==="testBox"});});
 sync();
}
export {bindTopBar};
