import {conjugate, PERSONS, TENSE_NAMES, VERBS} from "../lib/conjugation.js";
import {award, db, highestCompleted, touchDay} from "../lib/store.js";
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
 var q={verb:verb,tense:tense,idx:idx,answer:conjugate(verb,tense,idx),done:false};
 CONJ.cur=q;
 $("conjPrompt").innerHTML=esc(verb)+" <small>"+esc(PERSONS[idx])+" · "+esc(TENSE_NAMES[tense])+"</small>";
 $("conjFeedback").textContent="";$("conjTable").innerHTML="";
 var opts=shuffle([q.answer].concat(conjDistractors(q)));
 $("conjOpts").innerHTML=opts.map(function(o){
  return "<button class=\"opt\" data-val=\""+esc(o)+"\">"+esc(o)+"</button>"}).join("");
 $$("#conjOpts .opt").forEach(function(b){b.onclick=function(){chooseConj(b)}});
}
function chooseConj(btn){
 if(!CONJ.cur||CONJ.cur.done)return;
 var q=CONJ.cur,val=btn.dataset.val,ok=norm(val)===norm(q.answer);
 CONJ.cur.done=true;CONJ.total++;
 $$("#conjOpts .opt").forEach(function(x){x.disabled=true;
  if(norm(x.dataset.val)===norm(q.answer))x.classList.add("right");
  else if(x===btn)x.classList.add("wrong")});
 if(db.conj.day!==todayStr())db.conj={day:todayStr(),correct:0,total:0};
 db.conj.total++;
 var fb=$("conjFeedback");
 touchDay();
 if(ok){CONJ.correct++;db.conj.correct++;
  fb.className="feedback ok";fb.innerHTML="✓ Correct — <b>"+esc(q.answer)+"</b>";
  if(db.conj.correct<=15)award("conjdaily"+todayStr()+"_"+db.conj.correct,5,"Conjugation drill");
 }else{fb.className="feedback bad";
  fb.innerHTML="✕ Not quite. “"+esc(q.verb)+"” ("+esc(PERSONS[q.idx])+", "+esc(TENSE_NAMES[q.tense])+") = <b>"+esc(q.answer)+"</b>"}
 saveJSON("esb1-conj-v1",db.conj);
 $("conjScore").textContent="This session: "+CONJ.correct+" / "+CONJ.total+" · Today: "+db.conj.correct+" / "+db.conj.total;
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
