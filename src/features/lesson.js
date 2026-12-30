import {unitOf, UNITS} from "../data/content.js";
import {DATA, PAUSES, RULES, TRACKS} from "../data/course-data.js";
import {lessonTitle} from "../data/titles.js";
import {initLessonFlash, initPractice, lessonVocab, lookupSpanish, renderFinish} from "./study.js";
import {state} from "../lib/state.js";
import {award, db, flag, isTrackDone, markTrackDone, saveProgress, setFlag, setLastLesson, touchDay, unlocked} from "../lib/store.js";
import {bindSay, speakSpanish} from "../lib/tts.js";
import {$, $$, esc, fmt, toast} from "../lib/utils.js";
import {showView} from "../router.js";
import {checkTryPause, downloadTrack, refreshDownloadBtn, loadTrackAudio, refreshUpcoming, renderTranscript, updatePlayerUI} from "../services/player.js";
/* ---------- LESSON SHELL ---------- */
var STEPS=[["listen","Listen"],["learn","Learn"],["words","Words"],["practice","Practice"],["finish","Finish"]];
function pausePointCount(n){
 return (PAUSES[n]||[]).length;
}
function loadTryModePref(){
 try{return localStorage.getItem("esb1-try-mode")!=="0"}catch(e){return true}
}
function saveTryModePref(on){
 try{localStorage.setItem("esb1-try-mode",on?"1":"0")}catch(e){}
}
function syncTryButton(){
 var b=$("btnTryMode");
 if(!b)return;
 var show=state.track!==1&&pausePointCount(state.track)>0;
 b.classList.toggle("hidden",!show);
 var actions=$("listenActions");
 if(actions)actions.classList.toggle("single",!show);
 b.setAttribute("aria-pressed",state.tryMode?"true":"false");
 b.textContent=state.tryMode?"Pause & Try: On":"Pause & Try: Off";
 document.body.classList.toggle("try-on",!!(state.tryMode&&show));
}
function listenHeard(n){
 var p=db.progress[n];
 return !!(p&&(p.heard||p.pos>8||p.done));
}
function vocabMeta(n){
 var items=lessonVocab(n);
 var concepts=items.filter(function(it){return it.kind==="concept"}).length;
 if(concepts===items.length)return items.length+" study tips";
 if(concepts)return (items.length-concepts)+" words · "+concepts+" tips";
 return items.length+" words";
}
function openLesson(n){
 n=Math.min(90,Math.max(1,n|0));
 if(!unlocked(n)){toast("Finish lesson "+(n-1)+" first — the path unlocks in order.");showView("path");return}
 state.track=n;state.stepInit={};state.lessonXP=0;state.tryMode=loadTryModePref();setLastLesson(n);
 var u=UNITS[unitOf(n)];
 var pCount=pausePointCount(n);
 $("lessonHead").innerHTML="<p class=\"kicker\">Unit "+(unitOf(n)+1)+" · "+u.cefr+" · Lesson "+n+" of 90</p><h1>"+esc(lessonTitle(n))+"</h1>"+
  "<p class=\"meta\""+(n===1?" style=\"margin-bottom:18px\"":"")+">"+fmt(TRACKS[n-1].dur)+" audio · "+(n===1?"Introduction · listen only":vocabMeta(n)+" · "+((RULES[n]||[]).length)+" rules"+(pCount?" · "+pCount+" pauses":""))+"</p>";
 $("btnToLearn").classList.toggle("hidden",n===1);
 $("introFinish").classList.toggle("hidden",n!==1);
 renderStepper();
 showView("lesson");
 loadTrackAudio(n,true);
 refreshDownloadBtn(n);
 renderTranscript(n);
 syncTryButton();
 refreshUpcoming();
 var f=flag(n);
 var first=n===1?"listen":!f.listen?"listen":!f.learn?"learn":!f.words?"words":!f.practice?"practice":"finish";
 goStep(first,true);
}
/* Lesson 1 is the audio introduction. Learners who already listened or moved
   further in the old five-step flow can finish it without doing anything else. */
function introCanFinish(){
 var f=flag(1);
 return !!(listenHeard(1)||isTrackDone(1)||f.listen||f.learn||f.words||f.practice);
}
function completeIntro(){
 if(isTrackDone(1))return;
 setFlag(1,"listen");
 markTrackDone(1);
 touchDay();
 award("track1",50,"Introduction complete — lesson 2 unlocked");
 updateIntroUI();
}
function updateIntroUI(){
 if(state.track!==1)return;
 var a=state.audio;
 if(a&&a.dataset.track==="1"&&!a.paused&&a.currentTime>8){
  var p=db.progress[1]=db.progress[1]||{};
  if(!p.heard){p.heard=true;saveProgress()}
 }
 var done=isTrackDone(1),ready=introCanFinish(),b=$("btnIntroFinish");
 var label=done?"Next: Lesson 2 →":"Finish intro & start Lesson 2 →";
 var msg=done?"Introduction complete ✓ Lesson 2 is unlocked.":"When the track ends, Lesson 2 unlocks automatically.";
 if(b.textContent!==label)b.textContent=label;
 b.disabled=!ready;
 if($("introStatus").textContent!==msg)$("introStatus").textContent=msg;
}
function stepUnlocked(f,id){
 if(id==="listen")return true;
 if(id==="learn")return !!f.listen;
 if(id==="words")return !!f.learn;
 if(id==="practice")return !!f.words;
 if(id==="finish")return !!f.practice;
 return true;
}
function renderStepper(){
 var intro=state.track===1;
 $("stepper").classList.toggle("hidden",intro);
 $("stepBarFill").parentElement.classList.toggle("hidden",intro);
 if(intro){$("stepper").innerHTML="";updateIntroUI();return}
 var f=flag(state.track),html="";
 STEPS.forEach(function(s){
  var done=f[s[0]],on=s[0]===state.step,locked=!stepUnlocked(f,s[0]);
  if(s[0]==="listen"&&done&&!listenHeard(state.track))done=false;
  var cls=on?"on":done?"done":locked?"locked":"";
  html+="<button data-step=\""+s[0]+"\" class=\""+cls+"\">"+(done&&!on?"✓ ":"")+s[1]+"</button>"});
 $("stepper").innerHTML=html;
 $$("#stepper button").forEach(function(b){b.onclick=function(){goStep(b.dataset.step)}});
 var idx=STEPS.findIndex(function(s){return s[0]===state.step});
 $("stepBarFill").style.width=((idx+1)/STEPS.length*100)+"%";
}
function goStep(step,skipAward){
 var f=flag(state.track);
 if(state.track===1)step="listen";
 if(step==="learn"&&!f.listen){toast("Listen first, then learn the rules.");step="listen"}
 if(step==="words"&&!f.learn){toast("Read the rules before the word cards.");step=f.listen?"learn":"listen"}
 if(step==="practice"&&!f.words){toast("Grade the word cards before practice.");step=f.learn?"words":(f.listen?"learn":"listen")}
 if(step==="finish"&&!f.practice){toast("Practice is required to finish this lesson.");step=f.words?"practice":(f.learn?"words":(f.listen?"learn":"listen"))}
 var stepChanged=state.step!==step;
 state.step=step;
 STEPS.forEach(function(s){$("step-"+s[0]).classList.toggle("hidden",s[0]!==step)});
 if(stepChanged){var pane=$("step-"+step);if(pane){pane.classList.remove("ios-enter");void pane.offsetWidth;pane.classList.add("ios-enter");}}
 renderStepper();
 if(step!=="listen"){hideWordPop();hideTryBar()}
 if(step!=="listen"&&state.audio)state.audio.pause();
 if(step==="learn"&&!state.stepInit.learn){renderLearn(state.track);state.stepInit.learn=1}
 if(step==="words"&&!state.stepInit.words){initLessonFlash(state.track);state.stepInit.words=1}
 if(step==="practice"&&!state.stepInit.practice){initPractice(state.track);state.stepInit.practice=1}
 if(step==="finish"&&!state.stepInit.finish){renderFinish(state.track);state.stepInit.finish=1}
 var wordsBtn=$("btnToPractice");
 if(wordsBtn)wordsBtn.disabled=!flag(state.track).words;
 window.scrollTo(0,0);
 updatePlayerUI();
}

function hideWordPop(){var p=$("wordPop");if(p)p.classList.add("hidden")}
function hideTryBar(){var tb=$("tryPop");if(tb)tb.classList.add("hidden")}
function openWordPop(item,word){
 var pop=$("wordPop");if(!pop)return;
 $("wpWord").textContent=word||"";
 $("wpMeaning").textContent=item?item.back:"No saved meaning yet — listen for how the teacher uses it in this line.";
 $("wpMeta").textContent=item?((item.kind==="concept"?"study tip":(item.kind||"word"))+(item.track?" · Lesson "+item.track:"")+(item.note?" · "+item.note:"")):"";
 $("wpHear").style.display=(item&&item.es)?"":"none";
 pop.classList.remove("hidden");
}
function bindLessonEvents(){
 $("lessonBack").onclick=function(){hideWordPop();hideTryBar();showView("path")};
 $("btnPlay").onclick=function(){
  var tb=$("tryPop"),tryOpen=tb&&!tb.classList.contains("hidden");
  if(tryOpen&&state.trySeg>=0)state.revealed[state.trySeg]=1;
  hideTryBar();refreshUpcoming();
  if(state.audio.paused)state.audio.play().catch(function(){toast("Tap Download offline first if playback fails")});else state.audio.pause();updatePlayerUI(true)};
 var tryTimer=null;
 function startTryTimer(){if(tryTimer)return;tryTimer=setInterval(function(){checkTryPause()},60)}
 function stopTryTimer(){if(tryTimer){clearInterval(tryTimer);tryTimer=null}}
 if($("btnTryMode"))$("btnTryMode").onclick=function(){
  state.tryMode=!state.tryMode;
  saveTryModePref(state.tryMode);
  syncTryButton();
  if(!state.tryMode)hideTryBar();
  refreshUpcoming();
  toast(state.tryMode?"Pause & Try on — say it before you check":"Pause & Try off — free listening")};
 function tryCheck(){
  if(state.trySeg>=0)state.revealed[state.trySeg]=1;
  hideTryBar();refreshUpcoming();
  state.lastTryT=state.audio?(state.audio.currentTime||0):0;
  if(state.audio)state.audio.play().catch(function(){})}
 function tryRepeat(){
  var segs=DATA[state.track]||[],prev=(state.trySeg>=0)?segs[state.trySeg-1]:null;
  if(state.trySeg>=0)delete state.tryHandled[state.trySeg];
  hideTryBar();state.trySeg=-1;
  if(prev){
   var t0=Math.max(0,(prev[2]||0)-0.04);
   try{state.audio.currentTime=t0}catch(e){}
   state.lastTryT=t0;
   state.audio.play().catch(function(){})}}
 $("tryPopContinue").onclick=tryCheck;
 $("tryPopSkip").onclick=tryCheck;
 $("tryPopRepeat").onclick=tryRepeat;
 $("tryPop").addEventListener("click",function(e){if(e.target===$("tryPop"))tryCheck()});
 $("tryPopOff").onclick=function(){
  state.tryMode=false;
  saveTryModePref(false);
  syncTryButton();
  tryCheck();
  toast("Pause & Try off — free listening") };
 $("wpClose").onclick=hideWordPop;
 $("wpHear").onclick=function(){if(state.pop&&state.pop.item&&state.pop.item.es)speakSpanish(state.pop.item.es)};
 $("wpFromHere").onclick=function(){if(state.pop){try{state.audio.currentTime=state.pop.time+0.01;state.lastTryT=state.audio.currentTime}catch(e){}state.audio.play().catch(function(){})}hideWordPop()};
 $("btnBack10").onclick=function(){try{state.audio.currentTime=Math.max(0,state.audio.currentTime-10);state.lastTryT=state.audio.currentTime}catch(e){}};
 $("btnFwd10").onclick=function(){try{state.audio.currentTime=Math.min(state.audio.duration||1e9,state.audio.currentTime+10);state.lastTryT=state.audio.currentTime}catch(e){}};
 $("btnSpeed").onclick=function(){state.speedIdx=(state.speedIdx+1)%state.speeds.length;state.audio.playbackRate=state.speeds[state.speedIdx];$("btnSpeed").textContent=state.speeds[state.speedIdx]+"×"};
 $$("[data-text-mode]").forEach(function(b){b.onclick=function(){setTextMode(b.dataset.textMode)}});
 setTextMode(textMode());
 $("btnDownload").onclick=function(){downloadTrack(state.track)};
 $("seek").addEventListener("input",function(){$("tCur").textContent=fmt(this.value/1000*(state.audio.duration||TRACKS[state.track-1].dur))});
 $("seek").addEventListener("change",function(){try{state.audio.currentTime=this.value/1000*(state.audio.duration||TRACKS[state.track-1].dur);state.lastTryT=state.audio.currentTime}catch(e){}updatePlayerUI(true)});
 $("transcript").addEventListener("click",function(e){
  if(document.body.classList.contains("text-lines")){
   var seg=e.target.closest?e.target.closest(".seg"):null;
   if(seg&&seg.classList.contains("line-hidden")){seg.classList.add("line-shown");return}
  }
  var w=e.target.closest?e.target.closest(".w"):null;if(!w)return;
  if(!w.classList.contains("w-es")){
   hideWordPop();
   var jump=+w.dataset.t;
   if(!isFinite(jump))jump=0;
   try{state.audio.currentTime=Math.max(0,jump+0.01);state.lastTryT=state.audio.currentTime}catch(err){}
   state.audio.play().catch(function(){});
   return}
  var gi=+w.dataset.i,segIdx=state.flat[gi]?state.flat[gi].seg:-1;
  var segs=DATA[state.track]||[],seg=segs[segIdx],pos=gi-(state.segStart[segIdx]||0);
  var item=(seg&&seg[4]&&seg[4][pos])?lookupSpanish(seg[4],pos):null;
  state.pop={item:item,time:+w.dataset.t,word:(seg&&seg[4]&&seg[4][pos])?seg[4][pos][0]:w.textContent};
  openWordPop(item,state.pop.word);});
 $("btnIntroFinish").onclick=function(){
  if(state.track!==1)return;
  if(!introCanFinish()){toast("Listen to the introduction first.");return}
  completeIntro();
  if(state.audio)state.audio.pause();
  openLesson(2)};
 state.audio.addEventListener("timeupdate",updateIntroUI);
 $("btnToLearn").onclick=function(){
  if(state.track===1)return;
  setFlag(state.track,"listen");
  if(listenHeard(state.track))award("listen"+state.track,10,"Listening step done");
  else toast("Listen step passed without playing the audio — you can come back to it.");
  if(state.audio)state.audio.pause();goStep("learn")};
 $("btnToWords").onclick=function(){setFlag(state.track,"learn");award("learn"+state.track,10,"Rules learned");goStep("words")};
 $("btnToPractice").onclick=function(){
  if(!flag(state.track).words){toast("Grade every card with Again or Got it first.");return}
  goStep("practice")};
 state.audio.addEventListener("timeupdate",function(){updatePlayerUI()});
 state.audio.addEventListener("play",function(){state.lastTryT=state.audio.currentTime||0;startTryTimer();updatePlayerUI(true)});
 state.audio.addEventListener("pause",function(){stopTryTimer();updatePlayerUI(true)});
 state.audio.addEventListener("seeked",function(){state.lastTryT=state.audio.currentTime||0});
 state.audio.addEventListener("ended",function(){stopTryTimer();if(state.track){
  setFlag(state.track,"listen");
  if(state.track===1&&state.audio.dataset.track==="1"){
   var p=db.progress[1]=db.progress[1]||{};p.heard=true;saveProgress();
   completeIntro();updateIntroUI();
  }
  updatePlayerUI(true)}});
}

/* ---------- LEARN (written rules) ---------- */
function renderLearn(n){
 var rs=RULES[n]||[],html="<h2 style=\"font-size:22px;margin:4px 0 6px\">What this lesson teaches</h2>"+
  "<p class=\"tap-note\">Short rules from the audio — tap any example to hear it.</p>";
 rs.forEach(function(r,i){
  html+="<article class=\"rule\"><h3><span style=\"color:var(--faint);margin-right:8px\">"+(i+1)+"</span>"+esc(r.title)+"</h3>"+
   "<p>"+esc(r.explanation||"")+"</p>";
  (r.examples||[]).forEach(function(e){
   html+="<button class=\"ex\" data-say=\""+esc(e.es)+"\" lang=\"es\"><span class=\"ex-es\">"+esc(e.es)+"</span><span class=\"ex-en\">"+esc(e.en)+"</span></button>"});
  html+="</article>"});
 $("learnBody").innerHTML=html;
 bindSay($("learnBody"));
}

export {bindLessonEvents, goStep, openLesson, renderLearn, renderStepper};

function textMode(){try{return localStorage.getItem("esb1-text-mode")==="lines"?"lines":"all"}catch(e){return "all"}}
function setTextMode(mode){
 mode=mode==="lines"?"lines":"all";
 try{localStorage.setItem("esb1-text-mode",mode)}catch(e){}
 document.body.classList.toggle("text-lines",mode==="lines");
 document.body.classList.toggle("text-all",mode==="all");
 document.body.classList.remove("hide-text");
 $$("[data-text-mode]").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.textMode===mode?"true":"false")});
 refreshUpcoming();
}
