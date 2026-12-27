import {THEMES, UNITS} from "../data/content.js";
import {ATOMIC, RULES} from "../data/course-data.js";
import {goStep, openLesson} from "./lesson.js";
import {state} from "../lib/state.js";
import {award, db, flag, INTERVALS, markTrackDone, PRACTICE_PASS, saveSRS, saveXP, setFlag, touchDay, unitLessonsDone} from "../lib/store.js";
import {lessonName} from "../data/titles.js";
import {speakSpanish} from "../lib/tts.js";
import {$, $$, addDays, esc, norm, shuffle, todayStr} from "../lib/utils.js";
import {showView} from "../router.js";
/* Study: flashcards (SRS), practice exercises, unit tests */
function atomicItems(n){
 return (ATOMIC[n]||[]).map(function(a){
  var speakable=a[2]!=="concept"; /* concepts (incl. fake spellings like ehtá) are never pronounced as Spanish */
  return {id:"a"+n+"|"+norm(a[0]),front:a[0],back:a[1],es:speakable?a[0]:null,
   kind:a[2]||"",track:n,rule:a[3]||"",note:a[4]||""}});
}
function lessonVocab(n){return atomicItems(n)}
var ALL_ATOMIC=null;
function allAtomic(){if(ALL_ATOMIC)return ALL_ATOMIC;ALL_ATOMIC=[];for(var n=1;n<=90;n++)ALL_ATOMIC=ALL_ATOMIC.concat(atomicItems(n));return ALL_ATOMIC}
function themeItems(th){
 return th.words.map(function(w){return {id:"t|"+norm(th.name)+"|"+norm(w[0]),front:w[0],back:w[1],
  es:w[0],kind:th.name,track:0,exEs:w[2],exEn:w[3]}});
}
function allThemesItems(){var o=[];THEMES.forEach(function(t){o=o.concat(themeItems(t))});return o}
function srsGrade(item,got){
 var e=db.SRS[item.id]||{box:0};
 e.box=got?Math.min(5,e.box+1):1;
 e.due=addDays(todayStr(),INTERVALS[e.box]);
 db.SRS[item.id]=e;saveSRS();touchDay();
}
function srsStatus(item){var e=db.SRS[item.id];if(!e)return["new","NEW"];
 if(e.due&&e.due<=todayStr())return["due","DUE"];if(e.box>=3)return["known","KNOWN"];return["due","REVIEW"]}
function speakBtnHTML(es,label){return es?"<button class=\"speak-btn\" data-speak=\""+esc(es)+"\">▶ "+esc(label||"Hear it")+"</button>":""}

/* Generic flashcard session renderer */
function renderFlash(container,items,opts){
 opts=opts||{};
 var queue=items.slice(),total=queue.length,requeues={},grades={};
 var unique={};items.forEach(function(it){unique[it.id]=1});
 function doneCountReturn(){var c=0;for(var k in grades)if(grades[k]==="got")c++;return c}
 function drawDone(){
  var keys=Object.keys(grades),got=doneCountReturn(),missed=keys.length-got;
  var missedItems=items.filter(function(it){return grades[it.id]==="again"});
  if(opts.onDeckDone)opts.onDeckDone();
  container.innerHTML="<div class=\"deck-done\"><div class=\"big\">Deck done ✓</div>"+
   "<p class=\"meta\">"+got+" got it · "+missed+" to review again.<br>Got-it cards return in 1 → 3 → 7 → 14 → 30 days.</p>"+
   "<div class=\"row\" style=\"justify-content:center\">"+
   (missedItems.length?"<button class=\"btn primary\" data-act=\"missed\">Practice missed again</button>":"")+
   "<button class=\"btn\" data-act=\"again\">Review whole deck</button>"+
   (opts.onDone?"<button class=\"btn primary\" data-act=\"finish\">"+esc(opts.doneLabel||"Continue")+" →</button>":"")+
   "</div></div>";
  $$("[data-act]",container).forEach(function(b){b.onclick=function(){
   if(b.dataset.act==="missed")renderFlash(container,missedItems,opts);
   else if(b.dataset.act==="again")renderFlash(container,items,opts);
   else if(opts.onDone)opts.onDone();}});
  bindSpeak(container);
 }
 function draw(){
  if(!queue.length){drawDone();return}
  var it=queue[0],done=total-queue.length;
  var isSent=it.front.length>42||(it.front.split(" ").length>3);
  container.innerHTML="<div class=\"flash-progress\"><i style=\"width:"+Math.round(done/Math.max(1,total)*100)+"%\" id=\"fp\"></i></div>"+
   "<div class=\"flash-head\"><span>"+(done+1)+" / "+total+"</span><span>"+esc(it.kind==="concept"?"study tip":(it.kind||"word"))+(it.track?" · Lesson "+it.track:"")+"</span></div>"+
   "<div class=\"flash-card\" id=\"fcard\" role=\"button\" tabindex=\"0\" aria-label=\"Flashcard, tap to flip\"><div class=\"flash-inner\">"+
    "<div class=\"flash-face front\">"+(it.kind?"<div class=\"flash-kind\">"+esc(it.kind==="concept"?"study tip":it.kind)+"</div>":"")+
     "<div class=\"flash-front-text"+(isSent?" sentence":"")+"\" lang=\""+(it.es?"es":"en")+"\">"+esc(it.front)+"</div>"+
     (it.es?speakBtnHTML(it.es,"Hear Spanish"):"")+
     "<div class=\"flash-hint\">Say it out loud, then tap the card to flip</div></div>"+
    "<div class=\"flash-face back\">"+
     "<div class=\"flash-back-text\">"+esc(it.back)+"</div>"+
     (it.exEs?"<div class=\"flash-ex\" lang=\"es\">“"+esc(it.exEs)+"”<br>"+esc(it.exEn||"")+"</div>":"")+
     (it.es?speakBtnHTML(it.es,"Hear again"):"")+
     "<div class=\"flash-hint\">Still tap card to flip back</div></div>"+
   "</div></div>"+
   "<div class=\"flash-actions\"><button class=\"btn btn-again\" id=\"fAgain\">↺ Again</button><button class=\"btn btn-got\" id=\"fGot\">✓ Got it</button></div>";
  var card=$("fcard");
  card.onclick=function(e){if(e.target.closest&&e.target.closest("[data-speak]"))return;card.classList.toggle("flipped")};
  card.onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();card.classList.toggle("flipped")}};
  bindSpeak(container);
  function grade(got){
   srsGrade(it,got);grades[it.id]=got?"got":"again";queue.shift();
   if(!got&&(requeues[it.id]||0)<1&&queue.length>0){requeues[it.id]=1;queue.push(it)}
   draw();
  }
  $("fAgain").onclick=function(){grade(false)};
  $("fGot").onclick=function(){grade(true)};
 }
 if(!items.length){container.innerHTML="<p class=\"meta\">No words in this deck yet.</p>";return}
 draw();
}
function bindSpeak(root){
 $$("[data-speak]",root).forEach(function(b){if(b._b)return;b._b=1;
  b.addEventListener("click",function(ev){ev.stopPropagation();speakSpanish(b.dataset.speak)})});
}

/* lesson flashcards */
function initLessonFlash(n){
 var box=$("lessonFlash");
 var items=atomicItems(n);
 renderFlash(box,items,{doneLabel:"Continue to practice",
  onDeckDone:function(){
   setFlag(n,"words");
   var btn=$("btnToPractice");if(btn)btn.disabled=false;
  },
  onDone:function(){
  setFlag(n,"words");award("words"+n,15,n===1?"Study tips practiced":"Words practiced");
  var btn=$("btnToPractice");if(btn)btn.disabled=false;
  goStep("practice")}});
}

/* ---------- Exercises ---------- */
var STOP={el:1,la:1,los:1,las:1,un:1,una:1,unos:1,unas:1,yo:1,tú:1,tu:1,usted:1,nosotros:1,vosotros:1,ellos:1,ellas:1,es:1,son:1,esta:1,está:1,y:1,o:1,de:1,en:1,a:1,con:1,por:1,para:1,que:1,qué:1,como:1,pero:1,no:1,sí:1,si:1,mi:1,su:1,se:1,le:1,me:1,te:1,lo:1};
function trackExamples(ns){
 var out=[],seen={};
 (Array.isArray(ns)?ns:[ns]).forEach(function(n){
  (RULES[n]||[]).forEach(function(r){(r.examples||[]).forEach(function(e){
   if(e.es&&e.en&&!/^\s*to\b[^,]+,\s*I\s/i.test(e.en)){ /* skip pair-format artifacts like "to create, I create" */
    var k=norm(e.es);if(!seen[k]&&e.es.trim().split(/\s+/).length>=2){seen[k]=1;out.push({es:e.es,en:e.en,track:n})}}})});
 });
 return out;
}
/* Smart word lookup for the transcript popover: longest phrase first, then single word */
var LOOKUP=null;
function lookupSpanish(words,pos){
 if(!LOOKUP){LOOKUP={phrase:{},token:{}};
  allAtomic().concat(allThemesItems()).forEach(function(it){
   if(!it.es)return;var k=norm(it.es);
   if(!LOOKUP.phrase[k])LOOKUP.phrase[k]=it;
   k.split(" ").forEach(function(tok){if(tok.length>=3&&!LOOKUP.token[tok])LOOKUP.token[tok]=it});
  });}
 for(var len=Math.min(4,words.length-pos);len>=1;len--){
  var key=norm(words.slice(pos,pos+len).map(function(w){return w[0]}).join(" "));
  if(LOOKUP.phrase[key])return LOOKUP.phrase[key];
 }
 return LOOKUP.token[norm(words[pos][0])]||null;
}
function speakablePool(ns){
 var out=[];
 (Array.isArray(ns)?ns:[ns]).forEach(function(n){atomicItems(n).forEach(function(it){if(it.es&&it.front.length<60)out.push(it)})});
 return out.length?out:allAtomic().filter(function(it){return it.es});
}
function meaningPool(ns){
 return speakablePool(ns).filter(function(it){return norm(it.front)!==norm(it.back)});
}
function distractors(correct,n,count,arr){
 var seen={},opts=[];
 var pool=shuffle(arr.filter(function(x){return norm(x)!==norm(correct)}));
 for(var i=0;i<pool.length&&opts.length<count;i++){var k=norm(pool[i]);if(!seen[k]){seen[k]=1;opts.push(pool[i])}}
 return opts;
}
function cleanWord(w){return w.replace(/^[¿¡"“"]+|[.,;:!?…"”"”]+$/g,"")}
var TRACK1_QS=[
 ["What do you do when the teacher asks you a question in the audio?",
  ["Pause and build your own answer out loud before she says it","Just keep listening silently","Write every word down","Repeat it ten times to memorize it"],0],
 ["How does Language Transfer want you to learn — memorize or understand?",
  ["Understand and build it piece by piece","Memorize every translation","Translate word by word from English","Skip the examples"],0],
 ["Should you write the Spanish down while listening?",
  ["No — carry the language in your head","Yes, write everything","Only write the verbs","Only write before tests"],0],
 ["How much practice does the method suggest?",
  ["About 20 minutes a day, little and often","Three hours every Sunday","Once a week for 10 minutes","Only on holiday"],0],
 ["What should you do when you get tired or lost?",
  ["Stop, rest, and come back later","Push through for hours","Give up on the lesson","Memorize harder"],0],
 ["“Think slowly, learn ___” — how does the track finish that idea?",
  ["…quickly","…by writing","…by memorizing","…in silence"],0]
];
function buildExercises(ns,count,seedBase,types){
 types=types||["mc_es_en","mc_en_es","blank","listen"];
 if(ns===1||(Array.isArray(ns)&&ns.length===1&&ns[0]===1)){
  return TRACK1_QS.map(function(q,i){return {id:"t1_"+i,type:"mc_es_en",chip:"How to learn",prompt:q[0],
   options:shuffle(q[1]),answer:q[1][q[2]],es:"",en:"",track:1}});
 }
 var exs=trackExamples(ns),words=speakablePool(ns),meanings=meaningPool(ns);
 var exSh=shuffle(exs,(seedBase||7)*131),wSh=shuffle(meanings.length?meanings:words,(seedBase||7)*977);
 var out=[],ei=0,wi=0;
 function nextEx(){if(!exSh.length)return null;var e=exSh[ei%exSh.length];ei++;return e}
 function nextW(){if(!wSh.length)return null;var w=wSh[wi%wSh.length];wi++;return w}
 var guard=0;
 while(out.length<count&&guard++<count*4){
  var type=types[out.length%types.length],id="q"+out.length+"_"+type;
  if(type==="mc_es_en"||type==="mc_en_es"){
   var w=nextW();if(!w)continue;
   var src=type==="mc_es_en"?w.front:w.back,dst=type==="mc_es_en"?w.back:w.front;
   var poolSrc=meanings.length?meanings:words;
   var pool=(type==="mc_es_en"?poolSrc.map(function(x){return x.back}):poolSrc.map(function(x){return x.front}));
   var opts=shuffle([dst].concat(distractors(dst,w.id,3,pool)));
   out.push({id:id,type:type,chip:type==="mc_es_en"?"What does it mean?":"Choose the Spanish",
    prompt:src,options:opts,answer:dst,es:type==="mc_es_en"?w.es:w.front,en:w.back,track:w.track});
  }else if(type==="blank"){
   /* prefer 3+ word sentences; fall back to shorter phrases */
   var e2=null,fbEx=null,tries=0;
   while(tries++<Math.max(1,exSh.length)){var candEx=nextEx();if(!candEx)break;
    if(candEx.es.split(/\s+/).length>=3){e2=candEx;break}
    if(!fbEx)fbEx=candEx}
   e2=e2||fbEx;if(!e2)continue;
   var toks=e2.es.split(/\s+/),cands=toks.map(function(t,i){return{i:i,w:cleanWord(t)}})
    .filter(function(c){return c.w.length>=4&&!STOP[norm(c.w)]&&/[a-záéíóúñü]/i.test(c.w)});
   if(!cands.length)continue;
   cands.sort(function(a,b){return b.w.length-a.w.length});
   var c=cands[0],target=c.w;
   var pool2=[];exs.forEach(function(x){x.es.split(/\s+/).forEach(function(t){var cw=cleanWord(t);if(/^[^a-záéíóúñü]+$/i.test(cw)===false&&cw.length>=3)pool2.push(cw)})});
   var opts2=shuffle([target].concat(distractors(target,target,3,pool2)));
   var promptHtml=toks.map(function(t,i){return i===c.i?"<span class=\"blank\">_____</span>":esc(t)}).join(" ");
   out.push({id:id,type:type,chip:"Complete the sentence",promptHtml:promptHtml,prompt:e2.es,options:opts2,answer:target,es:e2.es,en:e2.en,track:e2.track,explain:e2.en});
  }else if(type==="listen"){
   var e3=nextEx();if(!e3)continue;
   var opts3=shuffle([e3.en].concat(distractors(e3.en,e3.es,3,exs.map(function(x){return x.en}))));
   out.push({id:id,type:type,chip:"Listen and choose the meaning",prompt:"Tap listen, then choose the meaning.",options:opts3,answer:e3.en,es:e3.es,en:e3.en,track:e3.track});
  }else if(type==="say"){
   var e4=nextEx();if(!e4)continue;
   out.push({id:id,type:type,chip:"Say it in Spanish",prompt:e4.en,answer:e4.es,es:e4.es,en:e4.en,track:e4.track});
  }
 }
 return out;
}

/* Generic quiz session renderer. opts: {title, retryWrong, onDone(stats)} */
function renderQuiz(container,exercises,opts){
 opts=opts||{};
 var queue=exercises.slice(),total=exercises.length,firstTry={},retried={},answered={};
 function pctDone(){return Math.round((total-queue.length)/Math.max(1,total)*100)}
 function finish(){
  var keys=Object.keys(firstTry);
  var correct=keys.filter(function(k){return firstTry[k]}).length;
  container.innerHTML="<div class=\"deck-done\"><div class=\"big\">"+esc(opts.doneTitle||"Done ✓")+"</div>"+
   "<p class=\"meta\">"+correct+" / "+keys.length+" right first try.</p>"+
   "<div class=\"row\" style=\"justify-content:center\"><button class=\"btn primary\" data-qact=\"done\">"+esc(opts.doneLabel||"Continue")+" →</button>"+
   "<button class=\"btn\" data-qact=\"again\">Redo</button></div></div>";
  $$("[data-qact]",container).forEach(function(b){b.onclick=function(){
   if(b.dataset.qact==="again")renderQuiz(container,exercises,opts);
   else if(opts.onDone)opts.onDone({correct:correct,total:keys.length,pct:keys.length?Math.round(correct/keys.length*100):100})}});
 }
 function draw(){
  if(!queue.length){finish();return}
  var ex=queue[0],isSay=ex.type==="say";
  var promptHtml=ex.promptHtml?("<div class=\"q-prompt\">"+ex.promptHtml+"</div>")
   :("<div class=\"q-prompt"+(ex.prompt.length<40?" big":"")+"\" "+(ex.type==="listen"?"":("lang=\""+(ex.type==="mc_en_es"||isSay&&false?"en":"es")+"\""))+">"+esc(ex.prompt)+"</div>");
  if(ex.type==="mc_en_es"||isSay)promptHtml=promptHtml.replace('lang="es"','lang="en"');
  var extra="";
  if(ex.type==="listen")extra="<div class=\"row\" style=\"margin:0 0 14px\"><button class=\"speak-btn\" id=\"qPlay\">▶ Listen</button></div>";
  if(isSay)extra="<div class=\"row\" style=\"margin:0 0 14px\"><button class=\"speak-btn\" id=\"qReveal\">Show answer</button>"+
   "<span id=\"micSlot\"></span></div><div id=\"micOut\" class=\"meta\"></div>";
  container.innerHTML="<div class=\"flash-progress\"><i style=\"width:"+pctDone()+"%\"></i></div>"+
   "<div class=\"flash-head\"><span>"+(opts.title||"Practice")+"</span><span>"+(answered[ex.id]?"":"")+(total-queue.length+1)+" / "+total+"</span></div>"+
   "<div class=\"qcard\"><span class=\"mode-chip\">"+esc(ex.chip)+"</span>"+promptHtml+extra+
   (isSay?"<div id=\"qAnswer\"></div>":"<div class=\"opts\">"+ex.options.map(function(o,i){
     return "<button class=\"opt\" data-opt=\""+esc(o)+"\" data-idx=\""+i+"\">"+esc(o)+"</button>"}).join("")+"</div>")+
   "<div class=\"feedback\" id=\"qFeedback\"></div><div id=\"qNext\"></div></div>";
  var fb=$("qFeedback"),nx=$("qNext");
  function markAndNext(wasRight,wasFirst){
   if(wasFirst&&!(ex.id in firstTry))firstTry[ex.id]=wasRight;
   answered[ex.id]=1;
   if(!wasRight&&opts.retryWrong&&!retried[ex.id]&&queue.length>1){retried[ex.id]=1;queue.push(ex)}
   queue.shift();
   nx.innerHTML="<button class=\"continue-btn\" id=\"qContinue\">Continue →</button>";
   $("qContinue").onclick=draw;
  }
  if(ex.type==="listen")$("qPlay").onclick=function(){speakSpanish(ex.es,0.8)};
  if(isSay){
   $("qReveal").onclick=function(){
    $("qAnswer").innerHTML="<div class=\"q-prompt big\" lang=\"es\">"+esc(ex.es)+"</div>"+
     "<div class=\"row\"><button class=\"speak-btn\" id=\"qHear\">▶ Hear it</button></div>";
    $("qHear").onclick=function(){speakSpanish(ex.es)};
    fb.innerHTML="Did you say it out loud?";
    nx.innerHTML="<div class=\"flash-actions\"><button class=\"btn btn-again\" id=\"qAgain\">↺ Not yet</button><button class=\"btn btn-got\" id=\"qGot\">✓ Got it</button></div>";
    $("qAgain").onclick=function(){markAndNext(false,true)};
    $("qGot").onclick=function(){markAndNext(true,true)};
   };
   setupMic(ex,$("micSlot"),$("micOut"));
   return;
  }
  $$(".opt",container).forEach(function(b){
   b.onclick=function(){
    if(b.disabled)return;
    var chosen=b.dataset.opt,right=norm(chosen)===norm(ex.answer);
    if(!(ex.id in firstTry))firstTry[ex.id]=right;
    $$(".opt",container).forEach(function(x){x.disabled=true;
     if(norm(x.dataset.opt)===norm(ex.answer))x.classList.add("right");
     else if(x===b)x.classList.add("wrong")});
    fb.className="feedback "+(right?"ok":"bad");
    fb.innerHTML=right?"✓ Correct!":"✕ Not quite — it's “"+esc(ex.answer)+"”."+(ex.en&&norm(ex.answer)!==norm(ex.en)?"<br><span class=\"meta\">"+esc(ex.es)+" = "+esc(ex.en)+"</span>":"");
    markAndNext(right,false);
   }});
 }
 if(!exercises.length){container.innerHTML="<p class=\"meta\">No exercises for this lesson yet.</p>";return}
 draw();
}
function setupMic(ex,slot,out){
 var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR||!slot)return;
 var btn=document.createElement("button");btn.className="btn";btn.textContent="● Say it (mic)";
 slot.appendChild(btn);
 btn.onclick=function(){
  var r=new SR();r.lang="es-ES";r.interimResults=false;btn.textContent="Listening…";
  r.onresult=function(ev){var said=ev.results[0][0].transcript;btn.textContent="● Say it (mic)";
   var a=norm(ex.es).split(" ").filter(Boolean),b=norm(said).split(" ");
   var hit=a.filter(function(w){return b.indexOf(w)>=0}).length;
   var pct=a.length?hit/a.length:0;
   out.innerHTML="You said: “"+esc(said)+"” — "+
    (npctCheck(pct)?"<b style=\"color:#3c7a00\">very close! Tap Show answer, then Got it.</b>":"the target is “"+esc(ex.es)+"”. Try again, then graded yourself honestly with Show answer.");
   try{speakSpanish(ex.es)}catch(e){}};
  r.onerror=function(){btn.textContent="● Say it (mic)";out.textContent="Mic isn't available here — use Show answer and grade yourself."};
  r.onend=function(){if(btn.textContent==="Listening…")btn.textContent="● Say it (mic)"};
  try{r.start()}catch(e){out.textContent="Mic isn't available here."}
 };
}
function npctCheck(p){return p>=0.65}

/* practice inside a lesson */
function initPractice(n){
 var box=$("practiceBox");
 var exs=buildExercises(n,10,n,["mc_es_en","blank","listen","mc_en_es"]); /* understand & read only — no writing/typing drills */
 renderQuiz(box,exs,{title:"Lesson "+n+" practice",retryWrong:true,doneTitle:"Practice done ✓",doneLabel:"See result",
  onDone:function(st){
   var passed=st.pct>=PRACTICE_PASS;
   if(!passed){
    box.innerHTML="<div class=\"card deck-done\"><div class=\"big\">Not yet — try again</div>"+
     "<p class=\"meta\">You got "+st.correct+" / "+st.total+" first try ("+st.pct+"%). You need "+PRACTICE_PASS+"% to finish lesson "+n+".</p>"+
     "<div class=\"row\" style=\"justify-content:center\"><button class=\"btn primary\" id=\"pracRetry\">Retry practice</button></div></div>";
    $("pracRetry").onclick=function(){state.stepInit.practice=0;initPractice(n)};
    return;
   }
   setFlag(n,"practice");
   award("practice"+n,20,"Practice complete");
   if(st.pct>=80)award("practiceBonus"+n,10,"80%+ first try");
   markTrackDone(n);award("track"+n,50,"Lesson "+n+" complete");
   goStep("finish");
  }});
}
function renderFinish(n){
 var f=flag(n);
 if(!f.practice){
  $("finishBox").innerHTML="<div class=\"card deck-done\"><div class=\"big\">Not finished yet</div>"+
   "<p class=\"meta\">Complete the Practice step to finish this lesson and unlock the next one.</p>"+
   "<div class=\"row\" style=\"justify-content:center\"><button class=\"btn primary\" id=\"finGoPractice\">Go to practice →</button></div></div>";
  $("finGoPractice").onclick=function(){goStep("practice")};return;
 }
 var items=atomicItems(n),concepts=items.filter(function(it){return it.kind==="concept"}).length;
 var wordBit=concepts===items.length?(items.length+" study tips"):(items.length+" cards");
 var rules=(RULES[n]||[]).length;
 var heard=!!(db.progress[n]&&(db.progress[n].heard||db.progress[n].pos>8));
 var listenBit=heard?"listening done":"audio not played yet — listen when you can";
 var nextHtml=n<90?"<button class=\"btn primary\" id=\"finNext\">Next lesson "+(n+1)+" →</button>":
  "<button class=\"btn primary\" id=\"finNext\">Back to path ★</button>";
 $("finishBox").innerHTML="<div class=\"card deck-done\"><div class=\"big\">Lesson "+n+" complete ✓</div>"+
  "<p class=\"meta\">"+esc(lessonName(n))+" · "+wordBit+" · "+rules+" rules · "+listenBit+".<br>"+
  "Cards you marked “Got it” will come back for review on schedule — that's how they stick.</p>"+
  "<div class=\"row\" style=\"justify-content:center\">"+nextHtml+
  "<button class=\"btn\" id=\"finRedoPractice\">Redo practice</button>"+
  "<button class=\"btn\" id=\"finPath\">Path</button></div></div>";
 $("finNext").onclick=function(){if(n<90)openLesson(n+1);else showView("path")};
 $("finPath").onclick=function(){showView("path")};
 $("finRedoPractice").onclick=function(){state.stepInit.practice=0;goStep("practice")};
}

/* ---------- Unit test ---------- */
function openUnitTest(ui){
 var u=UNITS[ui],ns=[];for(var n=u.from;n<=u.to;n++)ns.push(n);
 if(!unitLessonsDone(u.from,u.to)){showView("path");return}
 showView("test");
 var exs=buildExercises(ns,10,100+ui,["mc_es_en","mc_en_es","blank","listen"]);
 $("testBox").innerHTML="<p class=\"kicker\">Unit "+(ui+1)+" test · "+u.cefr+"</p><h1 style=\"font-size:24px;margin:2px 0 4px\">"+esc(u.title)+"</h1>"+
  "<p class=\"meta\">10 questions from lessons "+u.from+"–"+u.to+". Get 7+ to pass — no pressure, retry anytime.</p><div id=\"testQuiz\"></div>";
 renderQuiz($("testQuiz"),exs,{title:"Unit "+(ui+1)+" test",retryWrong:false,doneTitle:"Test finished",doneLabel:"See result",
  onDone:function(st){
   var passed=st.pct>=70;
   if(passed&&!db.XP.unitPassed[ui]){db.XP.unitPassed[ui]=todayStr();saveXP();award("unittest"+ui,50,"Unit "+(ui+1)+" test passed")}
   $("testQuiz").innerHTML="<div class=\"card deck-done\"><div class=\"big\">"+(passed?"Unit passed ✓":"Not yet — keep going")+"</div>"+
    "<p class=\"meta\">You scored "+st.correct+" / "+st.total+" ("+st.pct+"%).<br>"+
    (passed?(ui<UNITS.length-1?"Unit "+(ui+2)+" is already on the path — this test is your checkpoint. ¡Bien hecho!":"You finished the last unit test. ¡Bien hecho!"):"Review the flashcards for lessons "+u.from+"–"+u.to+" and try again — the test only pulls from what you already studied.")+"</p>"+
    "<div class=\"row\" style=\"justify-content:center\"><button class=\"btn\" id=\"testRetry\">Retry test</button>"+
    "<button class=\"btn primary\" id=\"testPath\">Back to path →</button></div></div>";
   $("testRetry").onclick=function(){openUnitTest(ui)};
   $("testPath").onclick=function(){showView("path")};
  }});
}

export {allAtomic, allThemesItems, atomicItems, bindSpeak, buildExercises, initLessonFlash, initPractice, lessonVocab, lookupSpanish, openUnitTest, renderFinish, renderFlash, renderQuiz, speakBtnHTML, srsGrade, srsStatus, themeItems};
