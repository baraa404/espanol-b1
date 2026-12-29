import {state} from "../lib/state.js";
import {$} from "../lib/utils.js";

var PLAY='<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>';
var PAUSE='<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>';

function visible(el){return !!el&&!el.classList.contains("hidden")&&el.getClientRects().length>0}

function bindFloatingPlayer(){
 var audio=state.audio;
 if(!audio||$("floatingPlay"))return;
 var btn=document.createElement("button");
 btn.type="button";
 btn.id="floatingPlay";
 btn.className="floating-play hidden";
 document.body.appendChild(btn);

 var wrap=document.querySelector(".wrap");
 var nav=document.querySelector(".bottomnav");
 var lastLabel="",queued=false;

 function relevant(){
  return state.view==="lesson"&&state.step==="listen"&&!!state.track&&
   audio.dataset.track===String(state.track)&&!!audio.getAttribute("src")&&
   !$("view-lesson").classList.contains("hidden");
 }

 function sync(){
  queued=false;
  var playing=!audio.paused&&!audio.ended;
  var label=playing?"Pause":(!audio.ended&&audio.currentTime>0)?"Resume":"Play";
  if(label!==lastLabel){
   lastLabel=label;
   btn.innerHTML=(playing?PAUSE:PLAY)+"<span>"+label+"</span>";
   var aria=label==="Pause"?"Pause lesson audio":label==="Resume"?"Resume lesson audio":"Play lesson audio";
   btn.setAttribute("aria-label",aria);
   btn.title=aria;
  }

  var active=relevant();
  if(wrap)wrap.classList.toggle("has-floating-play",active);
  var blocked=visible($("welcome"))||visible($("tryPop"));
  btn.classList.toggle("hidden",!active||blocked);
  if(!active||blocked)return;

  var bottom=nav?window.innerHeight-nav.getBoundingClientRect().top+12:78;
  var pop=$("wordPop");
  if(visible(pop))bottom=Math.max(bottom,window.innerHeight-pop.getBoundingClientRect().top+12);
  place(bottom);

  /* Keep the floating control clear of the lesson's own controls. */
  var controls=[].slice.call(document.querySelectorAll("#step-listen .player, #introFinish button, #btnToLearn, #lessonBack, #stepper"));
  for(var i=0;i<controls.length;i++){
   var r=btn.getBoundingClientRect(),moved=false;
   for(var j=0;j<controls.length;j++){
    var c=controls[j];
    if(!visible(c))continue;
    var cr=c.getBoundingClientRect();
    if(r.left<cr.right&&r.right>cr.left&&r.top<cr.bottom+6&&r.bottom>cr.top-6){
     bottom=window.innerHeight-cr.top+12;
     place(bottom);
     moved=true;
     break;
    }
   }
   if(!moved)break;
  }
  /* On a very short screen there may be no room above the popups. */
  var top=document.querySelector(".topbar");
  var minTop=top?top.getBoundingClientRect().bottom:0;
  if(btn.getBoundingClientRect().top<minTop)btn.classList.add("hidden");
 }

 function place(bottom){btn.style.bottom=Math.round(bottom)+"px"}
 function schedule(){if(!queued){queued=true;requestAnimationFrame(sync)}}

 btn.addEventListener("click",function(){
  if(!relevant())return;
  $("btnPlay").click();
  sync();
 });
 ["play","playing","pause","ended","loadedmetadata","loadstart","seeked"].forEach(function(e){audio.addEventListener(e,schedule)});
 audio.addEventListener("timeupdate",function(){
  if((!audio.paused&&!audio.ended)!==(lastLabel==="Pause"))schedule();
 });

 var observer=new MutationObserver(schedule);
 ["view-lesson","step-listen","welcome","wordPop","tryPop","introFinish","btnToLearn","stepper"].forEach(function(id){
  var el=$(id);if(el)observer.observe(el,{attributes:true,attributeFilter:["class"]});
 });
 observer.observe(audio,{attributes:true,attributeFilter:["src","data-track"]});
 window.addEventListener("scroll",schedule,{passive:true});
 window.addEventListener("resize",schedule);
 window.addEventListener("pageshow",schedule);
 if("ResizeObserver" in window){
  var ro=new ResizeObserver(schedule);
  if(nav)ro.observe(nav);
  if($("wordPop"))ro.observe($("wordPop"));
 }
 sync();
}
export {bindFloatingPlayer};
