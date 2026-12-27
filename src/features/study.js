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

/* ---------- Exercises: production practice (say it, build it, combine, create) ----------
   No multiple choice and no typing. The learner produces Spanish:
   - say:     "How do you say …?" — say it out loud, reveal, compare, grade yourself honestly
   - build:   English sentence -> tap Spanish word tiles into order (checked automatically)
   - combine: join two ideas you know (…, but / and / because …) into one sentence, with tiles
   - create:  make your OWN sentence with given pieces (new words + known structures), say it,
              then compare with model sentences from lessons you have reached
   - fix:     a sentence with one mistake -> tap the word that is wrong, then tap the tile that fixes it
   Material only comes from lessons the learner has reached (plus the current lesson). */
function cleanWord(w){return w.replace(/^[¿¡"“”']+|[.,;:!?…"“”']+$/g,"")}
function toks(es){return String(es).replace(/[¿¡]/g,"").split(/\s+/).map(cleanWord).filter(Boolean)}
function wordCount(es){return toks(es).length}
function isSentence(e){
 if(!e.es||!e.en)return false;
 if(/→|=|\+|\//.test(e.es))return false;
 if((e.es.match(/,/g)||[]).length>=2)return false; /* form lists like "Hablé, habló, hablamos." */
 return wordCount(e.es)>=2;
}
function examplesOf(n){
 var out=[];
 (RULES[n]||[]).forEach(function(r){(r.examples||[]).forEach(function(e){
  if(isSentence(e)&&!/^\s*to\b[^,]+,\s*I\s/i.test(e.en))out.push({es:e.es.trim(),en:e.en.trim(),track:n})})});
 return out;
}
function range(a,b){var o=[];for(var i=a;i<=b;i++)o.push(i);return o}
function collectExamples(ns){
 var out=[],seen={};
 ns.forEach(function(n){examplesOf(n).forEach(function(e){var k=norm(e.es);if(!seen[k]){seen[k]=1;out.push(e)}})});
 return out;
}
function cleanEn(en){return String(en).replace(/\s*\((?:literally|lit\.)[^)]*\)/gi,"").trim()}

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

/* Lesson 1 teaches the method, not Spanish yet: recall the ideas by saying them. */
var TRACK1_QS=[
 ["The teacher asks the student a question in the audio. What do you do?","Pause, and build your own answer out loud before she says it."],
 ["Should you try to memorize, or understand?","Understand, and build the Spanish piece by piece."],
 ["Should you write the Spanish down while listening?","No. Carry the language in your head."],
 ["“Think slowly, learn ___.” How does the lesson finish that idea?","…quickly."],
 ["How much practice does the method suggest?","Little and often, about 20 minutes a day."],
 ["What should you do when you get tired or lost?","Stop, rest, and come back later."]
];

/* ---- tiles ---- */
function distractorWords(upto,exclude,count,seed){
 var ex={},pool=[],seen={};
 exclude.forEach(function(w){ex[norm(w)]=1});
 function add(w){w=cleanWord(w);var k=norm(w);if(!w||ex[k]||seen[k]||!/[a-záéíóúñü]/i.test(w)||w.length<2)return;seen[k]=1;pool.push(w)}
 for(var n=2;n<=upto;n++){
  atomicItems(n).forEach(function(it){if(it.es&&it.front.trim().split(/\s+/).length===1)add(it.front)});
 }
 collectExamples(range(2,upto)).forEach(function(e){toks(e.es).forEach(add)});
 return shuffle(pool,seed).slice(0,count);
}
function makeTiles(es,upto,extra,seed){
 var t=toks(es),d=distractorWords(upto,t.concat(extra||[]),t.length<=3?2:3,seed);
 return shuffle(t.concat(d),seed?seed*7+3:0);
}

/* letter tiles for single-word answers: spell the word you said by tapping letters */
function letterTiles(word,seed){
 var w=cleanWord(word).replace(/\s+/g," "),letters=w.split("");
 var alpha="aeioulnrstcdmpbgfvhz".split(""),extra=[],have={};
 letters.forEach(function(c){have[c.toLowerCase()]=1});
 shuffle(alpha,seed).forEach(function(c){if(extra.length<3&&!have[c]){have[c]=1;extra.push(/^[A-ZÁÉÍÓÚÑ]/.test(w)&&letters.length?c:c)}});
 if(/[áéíóúñ]/i.test(w)){ /* offer the unaccented twin as a trap, and vice versa */
  var m=w.match(/[áéíóú]/i);if(m){var plain=m[0].normalize("NFD").charAt(0);if(extra.indexOf(plain)<0)extra.push(plain)}}
 var all=letters.concat(extra);
 var sh=shuffle(all,seed?seed*3+1:0);
 if(sh.join("")===letters.join("")&&sh.length>1)sh.push(sh.shift());
 return sh;
}

/* ---- combine: sentences that join two ideas ---- */
var JOIN_ES=/,?\s+(pero|porque|cuando|y|o|aunque|si)\s+/i;
function combineSplit(e){
 var m=JOIN_ES.exec(e.es.replace(/^(cuando|si)\s+/i,""));
 if(!m)return null;
 var parts=e.es.split(/,\s+|\s+(?=pero\s|porque\s|y\s|aunque\s)/i).map(function(s){return s.trim()}).filter(Boolean);
 if(parts.length<2)return null;
 if(parts.some(function(p){return wordCount(p)<2}))return null;
 return parts;
}

/* ---- fix: one-word error built from contrasts the course itself teaches ---- */
var CONFUSE=[["es","está"],["soy","estoy"],["eres","estás"],["somos","estamos"],["ser","estar"],
 ["por","para"],["lo","la"],["los","las"],["el","la"],["un","una"],["mi","mis"],["su","sus"],
 ["muy","mucho"],["bien","bueno"],["sabe","conoce"],["sé","conozco"],["hay","está"],
 ["tengo","tiene"],["quiero","quiere"],["puedo","puede"],["voy","va"],["hablo","hablas"],["habla","hablan"],
 ["hablé","hablaba"],["comí","comía"],["fue","era"],["fui","iba"]];
function learnedTokens(upto){
 var set={};
 for(var n=2;n<=upto;n++)atomicItems(n).forEach(function(it){if(it.es)norm(it.front).split(" ").forEach(function(t){set[t]=1})});
 collectExamples(range(2,upto)).forEach(function(e){toks(e.es).forEach(function(t){set[norm(t)]=1})});
 return set;
}
function makeFix(e,upto,seed){
 var t=toks(e.es),learned=learnedTokens(upto),opts=[];
 t.forEach(function(w,i){
  var k=norm(w);
  CONFUSE.forEach(function(p){
   var a=norm(p[0]),b=norm(p[1]);
   if(k===a&&learned[b])opts.push({i:i,wrong:matchCase(w,p[1]),right:w});
   else if(k===b&&learned[a])opts.push({i:i,wrong:matchCase(w,p[0]),right:w});
  });
  /* person mix-up: -o (I) vs -a (he/she) for regular present forms */
  if(/^[a-záéíóúñ]{3,}o$/i.test(w)&&learned[k.slice(0,-1)+"a"]&&!/^(no|lo|yo|pero|cuando|como|cómo|algo|todo|poco|mucho|otro|esto|eso)$/i.test(w))
   opts.push({i:i,wrong:w.slice(0,-1)+"a",right:w});
 });
 if(!opts.length)return null;
 var o=shuffle(opts,seed)[0];
 var broken=t.slice();broken[o.i]=o.wrong;
 var choices=[o.right].concat(distractorWords(upto,t.concat([o.wrong]),2,seed+11));
 if(choices.map(norm).indexOf(norm(o.wrong))<0)choices.push(o.wrong);
 return {broken:broken,wrongIdx:o.i,wrong:o.wrong,right:o.right,choices:shuffle(choices,seed+5)};
}
function matchCase(model,w){return /^[A-ZÁÉÍÓÚÑ]/.test(model)?w.charAt(0).toUpperCase()+w.slice(1):w}

/* ---- create: pieces to build your own sentence with ----
   Pieces come from a real sentence of this lesson (or the unit), so they can actually be
   combined, plus one structure the learner already knows from earlier lessons. */
var CREATE_SKIP={el:1,la:1,los:1,las:1,un:1,una:1,y:1,o:1,de:1,a:1,en:1,que:1,qué:1,es:1,no:1,lo:1,se:1,me:1,te:1,yo:1,él:1,ella:1,tú:1,su:1,mi:1,al:1,del:1,le:1,les:1,nos:1};
function glossOf(w,upto){
 var k=norm(w);
 for(var n=2;n<=upto;n++){var items=atomicItems(n);for(var i=0;i<items.length;i++){if(items[i].es&&norm(items[i].front)===k)return items[i].back}}
 return "";
}
function createTask(lesson,upto,seed,used){
 var isReal=function(e){return wordCount(e.es)>=3&&/[.?!]$/.test(e.es)};
 var pool=examplesOf(lesson).filter(isReal);
 if(pool.length<1)pool=collectExamples(range(Math.max(2,lesson-2),lesson)).filter(isReal);
 if(pool.length<1)pool=examplesOf(lesson).filter(function(e){return wordCount(e.es)>=3});
 if(!pool.length)pool=collectExamples(range(2,upto)).filter(function(e){return wordCount(e.es)>=2});
 if(!pool.length)return null;
 var fresh=pool.filter(function(e){return !used[norm(e.es)]});
 var base=shuffle(fresh.length?fresh:pool,seed)[0];
 used[norm(base.es)]=1;
 var content=toks(base.es).filter(function(w){return !CREATE_SKIP[norm(w)]});
 if(content.length<2)content=toks(base.es).filter(function(w){return norm(w)!=="es"});
 if(content.length<2)content=toks(base.es);
 var pieces=shuffle(content,seed+1).slice(0,2).map(function(w){return {es:w.toLowerCase(),en:glossOf(w,upto)}});
 /* anchor: a useful structure from earlier lessons, so the learner combines old + new */
 var ANCHORS=[[4,"quiero","I want"],[4,"no quiero","I do not want"],[6,"intento","I am trying to"],[7,"voy a","I am going to"],
  [9,"puedo","I can"],[10,"tengo que","I have to"],[15,"quieres","do you want"],[15,"quiero saber","I want to know"],
  [21,"he","I have (done)"],[30,"tengo que","I have to"],[36,"voy a","I am going to"],[41,"me gustaría","I would like"],
  [44,"me gusta","I like"],[69,"quiero que","I want (someone) to"],[70,"necesito","I need"],[77,"es importante","it is important"],
  [79,"ojalá","hopefully"]];
 var anchors=ANCHORS.filter(function(a){return a[0]<lesson&&toks(base.es).map(norm).indexOf(norm(a[1].split(" ")[0]))<0})
  .map(function(a){return {es:a[1],en:a[2],old:1}});
 if(anchors.length>3)anchors=anchors.slice(-3);
 /* keep only anchors that really combine with one of the pieces somewhere in reached lessons */
 var reachEx=collectExamples(range(2,upto)).map(function(e){return " "+norm(e.es)+" "});
 anchors=anchors.filter(function(a){var na=" "+norm(a.es).split(" ")[0]+" ";
  return pieces.some(function(p){var np=norm(p.es);return reachEx.some(function(s){return s.indexOf(na)>=0&&s.indexOf(" "+np)>=0&&s.indexOf(na)<s.indexOf(" "+np)})})});
 if(anchors.length)pieces.push(shuffle(anchors,seed+3)[0]);
 var models=[base].concat(modelsFor(pieces,upto,seed,base)).slice(0,3);
 return {pieces:pieces,models:models,track:base.track};
}
function modelsFor(pieces,upto,seed,base){
 var exs=collectExamples(range(2,upto)),scored=[];
 exs.forEach(function(e){
  if(base&&norm(e.es)===norm(base.es))return;
  var s=0,ne=" "+norm(e.es)+" ";
  pieces.forEach(function(p){var np=norm(p.es);if(!np)return;
   if(ne.indexOf(" "+np+" ")>=0)s+=3;
   else np.split(" ").forEach(function(t){if(t.length>3&&ne.indexOf(" "+t.slice(0,Math.max(3,t.length-2)))>=0)s+=1})});
  if(s>=3)scored.push({e:e,s:s})});
 scored.sort(function(a,b){return b.s-a.s});
 return scored.slice(0,2).map(function(x){return x.e});
}

/* Build a production session.
   ns: lesson number, or array of lesson numbers (unit test). */
function buildExercises(ns,count,seedBase){
 count=count||10;
 var seed=(seedBase||7)*131+17;
 var isUnit=Array.isArray(ns);
 var list=isUnit?ns.slice():[ns];
 var cur=list[list.length-1],first=list[0];
 if(!isUnit&&cur===1){
  return TRACK1_QS.map(function(q,i){return {id:"t1_"+i,type:"recall",chip:"Remember the idea",
   prompt:q[0],answer:q[1],es:"",en:q[1],track:1}});
 }
 var upto=cur;
 var curEx=collectExamples(isUnit?list:range(Math.max(2,cur-1),cur)).filter(function(e){return e.track>=Math.max(2,isUnit?first:cur-1)});
 var allEx=collectExamples(range(2,upto));
 var earlier=allEx.filter(function(e){return isUnit?(e.track<first):(e.track<cur-1)});
 if(!curEx.length)curEx=allEx.slice();
 var curSh=shuffle(curEx,seed),earSh=shuffle(earlier,seed+1),allSh=shuffle(allEx,seed+2);
 var used={};
 /* only unused sentences: a session never repeats the same sentence */
 function take(pools,pred){
  for(var p=0;p<pools.length;p++){var pool=pools[p];
   for(var i=0;i<pool.length;i++){var e=pool[i];if(used[norm(e.es)])continue;if(pred&&!pred(e))continue;used[norm(e.es)]=1;return e}}
  return null;
 }
 /* single words / short chunks of the lessons reached, for "How do you say …?" when sentences run out */
 var wordPool=[];
 (function(){
  var seenW={};
  var order=isUnit?list.slice().reverse():[cur,cur-1].concat(range(2,Math.max(2,cur-2)).reverse());
  order.forEach(function(n){if(n<2)return;atomicItems(n).forEach(function(it){
   if(!it.es||/→|=|\+|,|\//.test(it.front)||norm(it.front)===norm(it.back))return;
   var k=norm(it.front);if(seenW[k])return;seenW[k]=1;wordPool.push({es:it.front,en:it.back,track:n})})});
 })();
 var wordSh=shuffle(wordPool,seed+9),wi=0;
 function nextWord(){
  while(wi<wordSh.length){var w=wordSh[wi++];if(!used["w:"+norm(w.es)]){used["w:"+norm(w.es)]=1;return w}}
  return null;
 }
 var multi=function(e){return wordCount(e.es)>=3};
 var longer=function(e){return wordCount(e.es)>=3&&wordCount(e.es)<=12};
 var pattern=isUnit
  ?["build","say","combine","build","say","fix","create","build","say","combine"]
  :["build","say","build","say","combine","build","create","say","fix","say"];
 var out=[],ci=0,guard=0;
 function sayItem(id,chip,e,review){
  var it={id:id,type:"say",chip:chip,prompt:cleanEn(e.en),answer:e.es,es:e.es,en:e.en,track:e.track,review:!!review};
  if(wordCount(e.es)>=2)it.tiles=makeTiles(e.es,upto,null,seed+out.length+1);
  else{it.letters=letterTiles(e.es,seed+out.length+1)}
  return it;
 }
 function pushSay(review){
  var e1=take(review?[earSh,curSh,allSh]:[curSh,allSh]);
  var id="q"+out.length+"_say";
  if(!e1){var w=nextWord();if(!w)return false;
   out.push(sayItem(id,"How do you say it?",w,false));return true}
  out.push(sayItem(id,review?"Review · How do you say it?":"How do you say it?",e1,!!review));
  return true;
 }
 function pushBuild(e,chip){
  out.push({id:"q"+out.length+"_build",type:"build",chip:chip||"Build the sentence",prompt:cleanEn(e.en),
   answer:e.es,es:e.es,en:e.en,track:e.track,tiles:makeTiles(e.es,upto,null,seed+out.length)});
 }
 while(out.length<count&&guard++<count*6){
  var type=pattern[out.length%pattern.length];
  var review=(!isUnit&&earSh.length&&(out.length===3||out.length===7));
  if(type==="say"){
   if(!pushSay(review))break;
  }else if(type==="build"){
   var e2=take(review?[earSh,allSh,curSh]:[curSh,allSh],longer)||take(review?[earSh,allSh,curSh]:[curSh,allSh]);
   if(!e2){if(!pushSay(review))break;continue}
   pushBuild(e2,review?"Review · Build the sentence":null);
  }else if(type==="combine"){
   var e3=take(isUnit?[curSh,earSh,allSh]:[curSh,allSh,earSh],function(e){return !!combineSplit(e)});
   if(!e3){var e3b=take([curSh,allSh],multi);if(e3b){pushBuild(e3b);continue}if(!pushSay(false))break;continue}
   out.push({id:"q"+out.length+"_combine",type:"combine",chip:"Combine into one sentence",prompt:cleanEn(e3.en),parts:combineSplit(e3),
    answer:e3.es,es:e3.es,en:e3.en,track:e3.track,tiles:makeTiles(e3.es,upto,null,seed+out.length)});
  }else if(type==="create"){
   var lessonForPieces=isUnit?list[(list.length-1-(ci++))%list.length]:cur;
   if(lessonForPieces<2)lessonForPieces=2;
   var ct=createTask(lessonForPieces,upto,seed+out.length*13,used);
   if(!ct||ct.pieces.length<2){if(!pushSay(false))break;continue}
   out.push({id:"q"+out.length+"_create",type:"create",chip:"Create your own sentence",prompt:"Make your own sentence in Spanish using these pieces:",
    pieces:ct.pieces,models:ct.models,answer:ct.models.length?ct.models[0].es:"",es:ct.models.length?ct.models[0].es:"",en:"",track:ct.track});
  }else if(type==="fix"){
   var fx=null,e4=null,tries=0;
   while(!fx&&tries++<12){var c=take([curSh,allSh],multi);if(!c)break;fx=makeFix(c,upto,seed+tries);if(fx)e4=c}
   if(!fx){var e4b=take([curSh,allSh],longer);if(e4b){pushBuild(e4b);continue}if(!pushSay(false))break;continue}
   out.push({id:"q"+out.length+"_fix",type:"fix",chip:"Find and fix the mistake",prompt:cleanEn(e4.en),fix:fx,answer:e4.es,es:e4.es,en:e4.en,track:e4.track});
  }
 }
 return out;
}

/* Generic production session renderer. opts: {title, retryWrong, onDone(stats), intro} */
function renderQuiz(container,exercises,opts){
 opts=opts||{};
 var queue=exercises.slice(),total=exercises.length,firstTry={},retried={},introShown=false;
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
 function record(ex,right){
  if(!(ex.id in firstTry))firstTry[ex.id]=right;
  if(!right&&opts.retryWrong&&!retried[ex.id]&&queue.length>0){retried[ex.id]=1;queue.push(ex)}
  queue.shift();
 }
 function continueBtn(nx){
  nx.innerHTML="<button class=\"continue-btn\" id=\"qContinue\">Continue →</button>";
  $("qContinue").onclick=draw;
 }
 function selfGrade(nx,fb,ex,question){
  fb.innerHTML=esc(question);
  nx.innerHTML="<div class=\"flash-actions\"><button class=\"btn btn-again\" id=\"qAgain\">↺ Not yet</button><button class=\"btn btn-got\" id=\"qGot\">✓ I got it</button></div>";
  $("qAgain").onclick=function(){record(ex,false);draw()};
  $("qGot").onclick=function(){record(ex,true);draw()};
 }
 function answerHTML(ex){
  return "<div class=\"model-label\">Answer</div><div class=\"q-prompt big model-es\" lang=\"es\">"+esc(ex.es)+"</div>"+
   (ex.en&&norm(ex.en)!==norm(ex.es)?"<div class=\"meta\" style=\"margin:-8px 0 10px\">"+esc(ex.en)+"</div>":"")+
   "<div class=\"row\"><button class=\"speak-btn\" data-hear=\""+esc(ex.es)+"\">▶ Hear it</button></div>";
 }
 function bindHear(root){$$("[data-hear]",root).forEach(function(b){b.onclick=function(){speakSpanish(b.dataset.hear)}})}

 function draw(){
  if(!queue.length){finish();return}
  var ex=queue[0];
  var head="<div class=\"flash-progress\"><i style=\"width:"+pctDone()+"%\"></i></div>"+
   "<div class=\"flash-head\"><span>"+esc(opts.title||"Practice")+"</span><span>"+(total-queue.length+1)+" / "+total+"</span></div>";
  var intro=(!introShown&&opts.intro)?"<p class=\"practice-intro\">"+opts.intro+"</p>":"";
  introShown=true;
  var body="";
  if(ex.type==="say"||ex.type==="recall"){
   body="<div class=\"q-prompt"+(ex.prompt.length<40?" big":"")+"\" lang=\"en\">"+esc(ex.prompt)+"</div>"+
    "<p class=\"q-help\">"+(ex.type==="recall"?"Answer out loud in your own words, then check.":"Say it out loud in Spanish <b>before</b> you look. Then build what you said with the tiles to check it.")+"</p>"+
    "<div class=\"row\"><button class=\"btn primary\" id=\"qReveal\">"+(ex.type==="recall"?"I answered — show the idea":"I said it — check with tiles")+"</button><span id=\"micSlot\"></span></div>"+
    "<div id=\"micOut\" class=\"meta\"></div><div id=\"qAnswer\"></div>";
  }else if(ex.type==="build"||ex.type==="combine"){
   body="<div class=\"q-prompt"+(ex.prompt.length<40?" big":"")+"\" lang=\"en\">"+esc(ex.prompt)+"</div>"+
    
    "<p class=\"q-help\">"+(ex.type==="combine"?"Join them into <b>one</b> Spanish sentence. ":"")+"Tap the words in order. Tap a placed word to take it back. Some tiles are extra.</p>"+
    "<div class=\"tile-answer\" id=\"tileAnswer\" aria-label=\"Your sentence\" lang=\"es\"></div>"+
    "<div class=\"tile-bank\" id=\"tileBank\" lang=\"es\"></div>"+
    "<div class=\"row\"><button class=\"btn primary\" id=\"tileCheck\" disabled>Check</button><button class=\"btn\" id=\"tileClear\">Clear</button></div>";
  }else if(ex.type==="create"){
   body="<div class=\"q-prompt\">"+esc(ex.prompt)+"</div>"+
    "<div class=\"pieces create-pieces\">"+ex.pieces.map(function(p){
      return "<span class=\"piece cue\"><b lang=\"es\">"+esc(p.es)+"</b>"+(p.en?"<small>"+esc(p.en)+"</small>":"")+(p.old?"<em>earlier lesson</em>":"")+"</span>"}).join("")+"</div>"+
    "<p class=\"q-help\">Build a sentence of your own out loud. Use at least two of the pieces, and add anything else you know (like <i>quiero</i>, <i>no</i>, <i>voy a</i>). Any correct sentence counts.</p>"+
    "<div class=\"row\"><button class=\"btn primary\" id=\"qReveal\">I made one — show model sentences</button></div><div id=\"qAnswer\"></div>";
  }else if(ex.type==="fix"){
   body="<div class=\"meta\" style=\"margin-bottom:6px\">This should mean: <b lang=\"en\">"+esc(ex.prompt)+"</b></div>"+
    "<div class=\"fix-sentence\" id=\"fixSentence\" lang=\"es\"></div>"+
    "<p class=\"q-help\" id=\"fixHelp\">One word is wrong. <b>Tap the wrong word.</b></p>"+
    "<div class=\"tile-bank\" id=\"fixChoices\" lang=\"es\"></div>";
  }
  container.innerHTML=head+intro+"<div class=\"qcard\" data-type=\""+ex.type+"\"><span class=\"mode-chip\">"+esc(ex.chip)+"</span>"+body+
   "<div class=\"feedback\" id=\"qFeedback\"></div><div id=\"qNext\"></div></div>";
  var fb=$("qFeedback"),nx=$("qNext");

  if(ex.type==="say"||ex.type==="recall"){
   $("qReveal").onclick=function(){
    $("qReveal").disabled=true;
    if(ex.type==="recall"){
     $("qAnswer").innerHTML="<div class=\"model-label\">The idea</div><div class=\"q-prompt model-es\">"+esc(ex.answer)+"</div>";
     selfGrade(nx,fb,ex,"Did you remember the idea?");return;
    }
    var letters=!!ex.letters;
    /* the tiles are the check now: hide the "I said it" button and mic so they sit higher on a phone */
    var rb=$("qReveal");if(rb&&rb.parentNode)rb.parentNode.classList.add("hidden");
    var help0=document.querySelector(".qcard .q-help");if(help0)help0.classList.add("hidden");
    $("qAnswer").innerHTML="<p class=\"q-help\">"+(letters?"Now spell the word you said by tapping the letters.":"Now build what you said by tapping the words in order.")+" Some tiles are extra.</p>"+
     "<div class=\"tile-answer"+(letters?" letters":"")+"\" id=\"tileAnswer\" aria-label=\"Your answer\" lang=\"es\"></div>"+
     "<div class=\"tile-bank"+(letters?" letters":"")+"\" id=\"tileBank\" lang=\"es\"></div>"+
     "<div class=\"row\"><button class=\"btn primary\" id=\"tileCheck\" disabled>Check</button><button class=\"btn\" id=\"tileClear\">Clear</button></div>";
    drawTiles(ex,fb,nx,letters);
   };
   if(ex.type==="say")setupMic(ex,$("micSlot"),$("micOut"));
   return;
  }
  if(ex.type==="create"){
   $("qReveal").onclick=function(){
    $("qReveal").disabled=true;
    var h="<div class=\"model-label\">Model sentences from lessons you've reached</div>";
    if(ex.models.length)ex.models.forEach(function(m){
     h+="<div class=\"model-row\"><div><span lang=\"es\" class=\"w-es\">"+esc(m.es)+"</span><br><span class=\"meta\">"+esc(m.en)+"</span></div>"+
      "<button class=\"speak-btn\" data-hear=\""+esc(m.es)+"\">▶</button></div>"});
    else h+="<p class=\"meta\">Check that your sentence uses the pieces and that the verb ending matches who does the action.</p>";
    $("qAnswer").innerHTML=h;bindHear($("qAnswer"));
    selfGrade(nx,fb,ex,"Was your sentence correct, and did it use the pieces?");
   };
   return;
  }
  if(ex.type==="build"||ex.type==="combine"){drawTiles(ex,fb,nx);return}
  if(ex.type==="fix"){drawFix(ex,fb,nx);return}
 }

 function drawTiles(ex,fb,nx,letters){
  var bank=(letters?ex.letters:ex.tiles).map(function(w,i){return {w:w,i:i,used:false}}),placed=[];
  var sep=letters?"":" ";
  var ans=$("tileAnswer"),bk=$("tileBank"),checked=false;
  function paint(){
   ans.innerHTML=placed.length?placed.map(function(t,k){return "<button class=\"tile placed\" data-k=\""+k+"\">"+esc(t.w)+"</button>"}).join(""):
    "<span class=\"tile-placeholder\">"+(letters?"Your word appears here":"Your sentence appears here")+"</span>";
   bk.innerHTML=bank.map(function(t){return "<button class=\"tile"+(t.used?" used":"")+"\" data-i=\""+t.i+"\""+(t.used?" disabled":"")+">"+esc(t.w)+"</button>"}).join("");
   $("tileCheck").disabled=!placed.length;
   $$(".tile[data-i]",bk).forEach(function(b){b.onclick=function(){var t=bank[+b.dataset.i];if(t.used||checked)return;t.used=true;placed.push(t);paint()}});
   $$(".tile[data-k]",ans).forEach(function(b){b.onclick=function(){if(checked)return;var t=placed.splice(+b.dataset.k,1)[0];t.used=false;paint()}});
  }
  $("tileClear").onclick=function(){if(checked)return;placed.forEach(function(t){t.used=false});placed=[];paint()};
  $("tileCheck").onclick=function(){
   if(checked||!placed.length)return;checked=true;
   var got=placed.map(function(t){return norm(t.w)}).join(sep),want=letters?norm(cleanWord(ex.es)).replace(/ /g,""):toks(ex.es).map(norm).join(" ");
   var right=got===want;
   if(letters&&!right){ /* accents: accept the right letters with a missing accent, but say so */
    var strip=function(s){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"")};
    if(strip(placed.map(function(t){return t.w.toLowerCase()}).join(""))===strip(cleanWord(ex.es).toLowerCase()))right=true;
   }
   $$(".tile",ans).forEach(function(b){b.disabled=true});
   $$(".tile",bk).forEach(function(b){b.disabled=true});
   $("tileCheck").disabled=true;$("tileClear").disabled=true;
   ans.classList.add(right?"right":"wrong");
   fb.className="feedback "+(right?"ok":"bad");
   if(right){fb.innerHTML="✓ Correct! <span lang=\"es\">"+esc(ex.es)+"</span> <button class=\"speak-btn\" data-hear=\""+esc(ex.es)+"\">▶ Hear it</button>";bindHear(fb);speakSpanish(ex.es)}
   else{
    /* point at the first word that differs */
    var g=placed.map(function(t){return norm(t.w)}),wt=toks(ex.es),at=0;
    while(at<g.length&&at<wt.length&&g[at]===norm(wt[at]))at++;
    fb.innerHTML="✕ Not quite."+(letters?" You built “"+esc(placed.map(function(t){return t.w}).join(""))+"”.":(at<placed.length?" Your word "+(at+1)+" was “"+esc(placed[at].w)+"”.":""))+"<br>The sentence is: <b lang=\"es\">"+esc(ex.es)+"</b> <button class=\"speak-btn\" data-hear=\""+esc(ex.es)+"\">▶ Hear it</button>";
    bindHear(fb);speakSpanish(ex.es);
   }
   record(ex,right);
   continueBtn(nx);
  };
  paint();
 }

 function drawFix(ex,fb,nx){
  var f=ex.fix,stage=1,pickedWrong=false,done=false;
  var sent=$("fixSentence"),ch=$("fixChoices");
  function paintSentence(showFixed){
   sent.innerHTML=f.broken.map(function(w,i){
    var cls="fix-word";
    if(showFixed&&i===f.wrongIdx)return "<button class=\""+cls+" fixed\" disabled>"+esc(f.right)+"</button>";
    if(pickedWrong&&i===f.wrongIdx)cls+=" picked-wrong";
    return "<button class=\""+cls+"\" data-i=\""+i+"\""+(stage>1||done?" disabled":"")+">"+esc(w)+"</button>"}).join(" ");
   if(stage===1)$$(".fix-word",sent).forEach(function(b){b.onclick=function(){
    var i=+b.dataset.i;
    if(i===f.wrongIdx){pickedWrong=true;stage=2;paintSentence(false);
     $("fixHelp").innerHTML="Yes, “<b lang=\"es\">"+esc(f.wrong)+"</b>” is the mistake. <b>Now tap the word that fixes it.</b>";
     paintChoices()}
    else{
     done=true;pickedWrong=false;
     $$(".fix-word",sent).forEach(function(x){x.disabled=true;if(+x.dataset.i===f.wrongIdx)x.classList.add("picked-wrong");if(x===b)x.classList.add("miss")});
     fb.className="feedback bad";
     fb.innerHTML="✕ The mistake was “"+esc(f.wrong)+"”, which should be “"+esc(f.right)+"”.<br>Correct: <b lang=\"es\">"+esc(ex.es)+"</b> <button class=\"speak-btn\" data-hear=\""+esc(ex.es)+"\">▶ Hear it</button>";
     bindHear(fb);speakSpanish(ex.es);record(ex,false);continueBtn(nx);
    }}});
  }
  function paintChoices(){
   ch.innerHTML=f.choices.map(function(w,i){return "<button class=\"tile\" data-c=\""+i+"\">"+esc(w)+"</button>"}).join("");
   $$(".tile",ch).forEach(function(b){b.onclick=function(){
    if(done)return;done=true;
    var w=f.choices[+b.dataset.c],right=norm(w)===norm(f.right);
    $$(".tile",ch).forEach(function(x){x.disabled=true;if(norm(f.choices[+x.dataset.c])===norm(f.right))x.classList.add("right");else if(x===b)x.classList.add("wrong")});
    paintSentence(true);
    fb.className="feedback "+(right?"ok":"bad");
    fb.innerHTML=(right?"✓ Fixed! ":"✕ Not quite — it should be “"+esc(f.right)+"”. ")+"Correct: <b lang=\"es\">"+esc(ex.es)+"</b> <button class=\"speak-btn\" data-hear=\""+esc(ex.es)+"\">▶ Hear it</button>";
    bindHear(fb);speakSpanish(ex.es);record(ex,right);continueBtn(nx);
   }});
  }
  paintSentence(false);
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
    (npctCheck(pct)?"<b style=\"color:#3c7a00\">very close! Now show the answer and compare.</b>":"the target is “"+esc(ex.es)+"”. Try again, then show the answer and compare.");
   try{speakSpanish(ex.es)}catch(e){}};
  r.onerror=function(){btn.textContent="● Say it (mic)";out.textContent="Mic isn't available here — say it out loud, then show the answer."};
  r.onend=function(){if(btn.textContent==="Listening…")btn.textContent="● Say it (mic)"};
  try{r.start()}catch(e){out.textContent="Mic isn't available here."}
 };
}
function npctCheck(p){return p>=0.65}

var PRACTICE_INTRO="Here you <b>produce</b> Spanish: say how to say things, build and combine sentences, fix mistakes, and make your own. Say answers out loud before you check.";

/* practice inside a lesson */
function initPractice(n){
 var box=$("practiceBox");
 var exs=buildExercises(n,10,n); /* production: say it, build it, combine, create, fix — no typing */
 renderQuiz(box,exs,{title:"Lesson "+n+" practice",retryWrong:true,doneTitle:"Practice done ✓",doneLabel:"See result",intro:n===1?"Lesson 1 is about <b>how</b> to learn. Answer each question out loud in your own words, then check the idea.":PRACTICE_INTRO,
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
 var exs=buildExercises(ns,10,100+ui);
 $("testBox").innerHTML="<p class=\"kicker\">Unit "+(ui+1)+" test · "+u.cefr+"</p><h1 style=\"font-size:24px;margin:2px 0 4px\">"+esc(u.title)+"</h1>"+
  "<p class=\"meta\">10 exercises from lessons "+u.from+"–"+u.to+": say it, build it, combine and create. Get 7+ to pass — no pressure, retry anytime.</p><div id=\"testQuiz\"></div>";
 renderQuiz($("testQuiz"),exs,{title:"Unit "+(ui+1)+" test",retryWrong:false,doneTitle:"Test finished",doneLabel:"See result",intro:PRACTICE_INTRO,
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
