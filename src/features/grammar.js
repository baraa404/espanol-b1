import {conjugate, PERSONS, TENSE_NAMES, VERBS} from "../lib/conjugation.js";
import {award, db, highestCompleted, touchDay} from "../lib/store.js";
import {speakSpanish} from "../lib/tts.js";
import {$, $$, esc, norm, pick, saveJSON, shuffle, todayStr} from "../lib/utils.js";
var TENSE_UNLOCK={present:10,imperfect:46,future:36,conditional:41,preterite:58,subjunctive:69};
function tenseOpen(t){return highestCompleted()>=(TENSE_UNLOCK[t]||0)}
function refreshTenseOptions(){
 var sel=$("tenseSel");if(!sel)return;
 Array.prototype.forEach.call(sel.options,function(o){
  var open=tenseOpen(o.value);
  o.disabled=!open;
  o.textContent=o.textContent.replace(/ \(locked\)$/,"")+(open?"":" (locked)");
 });
 if(!tenseOpen(sel.value)){
  var first=Array.prototype.filter.call(sel.options,function(o){return !o.disabled})[0];
  sel.value=first?first.value:"present";
 }
 var note=$("grammarLockNote");
 if(note){
  var locked=Object.keys(TENSE_UNLOCK).filter(function(t){return !tenseOpen(t)});
  note.textContent=locked.length
   ?"Tenses unlock as you finish the matching lessons. Present opens after lesson 10; later tenses follow the path."
   :"All tenses on this trainer are unlocked.";
 }
 var refs=document.querySelectorAll("#view-grammar details.ref");
 refs.forEach(function(d){
  var need=+d.getAttribute("data-unlock")||0;
  d.classList.toggle("locked-ref",highestCompleted()<need);
  if(highestCompleted()<need)d.removeAttribute("open");
 });
}
var CONJ={cur:null,correct:0,total:0};
function conjDistractors(q){
 var pool=[],seen={};
 function add(f){if(f&&norm(f)!==norm(q.answer)&&!seen[norm(f)]){seen[norm(f)]=1;pool.push(f)}}
 [0,1,2,3,4,5].forEach(function(i){add(conjugate(q.verb,q.tense,i))});
 ["present","preterite","imperfect","future","conditional","subjunctive"].forEach(function(t){
  if(t!==q.tense)add(conjugate(q.verb,t,q.idx))});
 return shuffle(pool).slice(0,3);
}
/* Production drill: say the form out loud, then spell it with letter tiles (checked automatically). No multiple choice, no typing. */
function letterTilesFor(word){
 var letters=word.split(""),alpha=shuffle("aeioulnrstcdmpbg".split("")),extra=[],have={};
 letters.forEach(function(c){have[c.toLowerCase()]=1});
 alpha.forEach(function(c){if(extra.length<3&&!have[c]){have[c]=1;extra.push(c)}});
 var m=word.match(/[áéíóúñ]/i);
 if(m){var plain=m[0].toLowerCase()==="ñ"?"n":m[0].normalize("NFD").charAt(0);if(extra.indexOf(plain)<0)extra.push(plain)}
 else{var v=word.match(/[aeiou]/i);if(v){var acc={"a":"á","e":"é","i":"í","o":"ó","u":"ú"}[v[0].toLowerCase()];if(extra.indexOf(acc)<0)extra.push(acc)}}
 var all=shuffle(letters.concat(extra));
 if(all.join("")===letters.join("")&&all.length>1)all.push(all.shift());
 return all;
}
function newConjQuestion(){
 refreshTenseOptions();
 if(!tenseOpen($("tenseSel").value)){
  $("conjPrompt").textContent="Finish lesson 10 to unlock present-tense drills.";
  $("conjOpts").innerHTML="";$("conjFeedback").textContent="";
  return;
 }
 var tense=$("tenseSel").value,sel=$("verbSel").value;
 var verb=sel||pick(VERBS);
 var idx=Math.floor(Math.random()*6);
 var q={verb:verb,tense:tense,idx:idx,answer:conjugate(verb,tense,idx),done:false,letters:letterTilesFor(conjugate(verb,tense,idx)),placed:[]};
 CONJ.cur=q;
 $("conjPrompt").innerHTML=esc(verb)+" <small>"+esc(PERSONS[idx])+" · "+esc(TENSE_NAMES[tense])+"</small>";
 $("conjFeedback").textContent="";$("conjFeedback").className="feedback";$("conjTable").innerHTML="";
 $("conjOpts").innerHTML="<p class=\"q-help\" style=\"text-align:center\">Say the form out loud, then spell it by tapping letters. Tap a placed letter to take it back.</p>"+
  "<div class=\"row\" style=\"justify-content:center;margin-bottom:10px\"><button class=\"speak-btn\" id=\"conjSaid\">I said it — show the letters</button></div>"+
  "<div id=\"conjTiles\" class=\"hidden\"><div class=\"tile-answer letters\" id=\"conjAnswer\" lang=\"es\"></div><div class=\"tile-bank letters\" id=\"conjBank\" lang=\"es\"></div>"+
  "<div class=\"row\" style=\"justify-content:center\"><button class=\"btn primary\" id=\"conjCheck\" disabled>Check</button><button class=\"btn\" id=\"conjClear\">Clear</button></div></div>";
 $("conjSaid").onclick=function(){$("conjSaid").disabled=true;$("conjSaid").parentNode.classList.add("hidden");$("conjTiles").classList.remove("hidden");paintConjTiles()};
 $("conjCheck").onclick=checkConj;
 $("conjClear").onclick=function(){if(q.done)return;q.placed=[];paintConjTiles()};
}
function paintConjTiles(){
 var q=CONJ.cur;if(!q)return;
 var ans=$("conjAnswer"),bk=$("conjBank");if(!ans)return;
 ans.innerHTML=q.placed.length?q.placed.map(function(k){return "<button class=\"tile placed\" data-k=\""+k+"\">"+esc(q.letters[k])+"</button>"}).join(""):"<span class=\"tile-placeholder\">Your form appears here</span>";
 bk.innerHTML=q.letters.map(function(c,i){var used=q.placed.indexOf(i)>=0;return "<button class=\"tile letter"+(used?" used":"")+"\" data-i=\""+i+"\""+(used||q.done?" disabled":"")+">"+esc(c)+"</button>"}).join("");
 $("conjCheck").disabled=!q.placed.length||q.done;
 if(q.done)return;
 $$(".tile[data-i]",bk).forEach(function(b){b.onclick=function(){var i=+b.dataset.i;if(q.placed.indexOf(i)>=0)return;q.placed.push(i);paintConjTiles()}});
 $$(".tile[data-k]",ans).forEach(function(b){b.onclick=function(){q.placed.splice(+b.dataset.k,1);paintConjTiles()}});
}
function checkConj(){
 var q=CONJ.cur;
 if(!q||q.done||!q.placed.length)return;
 var val=q.placed.map(function(k){return q.letters[k]}).join("");
 var ok=norm(val)===norm(q.answer);
 q.done=true;CONJ.total++;
 if(db.conj.day!==todayStr())db.conj={day:todayStr(),correct:0,total:0};
 db.conj.total++;
 var fb=$("conjFeedback");
 touchDay();
 if(ok){CONJ.correct++;db.conj.correct++;
  fb.className="feedback ok";fb.innerHTML="✓ Correct — <b lang=\"es\">"+esc(q.answer)+"</b> <button class=\"speak-btn\" id=\"conjHear\">▶ Hear it</button>";
  if(db.conj.correct<=15)award("conjdaily"+todayStr()+"_"+db.conj.correct,5,"Conjugation drill");
 }else{fb.className="feedback bad";
  fb.innerHTML="✕ You built “"+esc(val)+"”. “"+esc(q.verb)+"” ("+esc(PERSONS[q.idx])+", "+esc(TENSE_NAMES[q.tense])+") = <b lang=\"es\">"+esc(q.answer)+"</b> <button class=\"speak-btn\" id=\"conjHear\">▶ Hear it</button>"}
 var hb=$("conjHear");if(hb)hb.onclick=function(){speakSpanish(q.answer)};
 try{speakSpanish(q.answer)}catch(err){}
 saveJSON("esb1-conj-v1",db.conj);
 $("conjScore").textContent="This session: "+CONJ.correct+" / "+CONJ.total+" · Today: "+db.conj.correct+" / "+db.conj.total;
 paintConjTiles();
 drawConjTable(true);
}
function drawConjTable(keep){
 var q=CONJ.cur;if(!q)return;
 var html="<table class=\"conj\"><tr><th>Person</th><th>"+esc(q.verb)+" — "+esc(TENSE_NAMES[q.tense])+"</th></tr>";
 PERSONS.forEach(function(p,i){var f=conjugate(q.verb,q.tense,i);
  html+="<tr"+(i===q.idx?" style=\"font-weight:800;background:#d7ffb8\"":"")+"><td>"+esc(p)+"</td><td>"+esc(f)+"</td></tr>"});
 $("conjTable").innerHTML=html+"</table>";
}
function initGrammar(){
 var sel=$("verbSel");
 if(!sel.dataset.bound){sel.dataset.bound=1;
  VERBS.forEach(function(v){var o=document.createElement("option");o.value=v;o.textContent=v;sel.appendChild(o)})}
 $("conjNew").onclick=newConjQuestion;
 $("conjTableBtn").onclick=function(){drawConjTable()};
 $("tenseSel").onchange=newConjQuestion;$("verbSel").onchange=newConjQuestion;
 refreshTenseOptions();
 if(!CONJ.cur)newConjQuestion();
}

export function refreshGrammarLocks(){refreshTenseOptions();if(!CONJ.cur||!tenseOpen(($("tenseSel")||{}).value))newConjQuestion()}


function getConjQuestion(){return CONJ.cur}

export {getConjQuestion, initGrammar};
