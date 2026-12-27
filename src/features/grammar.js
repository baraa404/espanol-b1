import {conjugate, PERSONS, TENSE_NAMES, VERBS} from "../lib/conjugation.js";
import {award, db} from "../lib/store.js";
import {$, $$, esc, norm, pick, saveJSON, shuffle, todayStr} from "../lib/utils.js";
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
 if(!CONJ.cur)newConjQuestion();
}


function getConjQuestion(){return CONJ.cur}

export {getConjQuestion, initGrammar};
