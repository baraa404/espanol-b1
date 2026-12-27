import {THEMES} from "../data/content.js";
import {allAtomic, allThemesItems, bindSpeak, renderFlash, srsStatus, themeItems} from "./study.js";
import {db, knownCount, touchDay, updateTopChips} from "../lib/store.js";
import {$, $$, esc, norm, shuffle, toast, todayStr} from "../lib/utils.js";
/* ---------- Flashcards home ---------- */
function renderFlashView(){
 updateTopChips();touchDay();
 var all=allAtomic().concat(allThemesItems());
 var due=all.filter(function(it){var e=db.SRS[it.id];return e&&e.due&&e.due<=todayStr()});
 var fresh=all.filter(function(it){return !db.SRS[it.id]});
 $("flashDueInfo").textContent=due.length+" due today · "+fresh.length+" new words available · "+knownCount()+" known (box 3+) · "+all.length+" total words";
 if(!$("btnStudyDue").dataset.bound){
  $("btnStudyDue").dataset.bound=1;
  $("btnStudyDue").onclick=function(){
   var d=allAtomic().concat(allThemesItems()).filter(function(it){var e=db.SRS[it.id];return e&&e.due&&e.due<=todayStr()});
   var pool=shuffle(d),sess=pool.slice(0,30);
   if(sess.length<15){var nw=shuffle(allAtomic().concat(allThemesItems()).filter(function(it){return !db.SRS[it.id]}));sess=sess.concat(nw.slice(0,15-sess.length))}
   if(!sess.length){toast("Nothing due and nothing new — you're caught up!");return}
   renderFlash($("flashMain"),shuffle(sess),{doneLabel:"Back to flashcards",onDone:function(){renderFlashView()}});
   $("flashMain").scrollIntoView({behavior:"smooth"});
  };
 }
 renderThemeChips();
 renderVocabBrowse($("vocabSearch").value);
}
var flashBoundSearch=false;
function renderThemeChips(){
 var c=$("themeChips");
 c.innerHTML=THEMES.map(function(t,i){return "<button class=\"chip"+(i===0?" active":"")+"\" data-theme=\""+i+"\">"+esc(t.name)+"</button>"}).join("");
 $$("#themeChips [data-theme]").forEach(function(b){b.onclick=function(){
  $$("#themeChips .chip").forEach(function(x){x.classList.toggle("active",x===b)});
  renderTheme(THEMES[+b.dataset.theme])}});
 renderTheme(THEMES[0]);
}
function renderTheme(th){
 var box=$("themeBox");
 var rows=th.words.map(function(w,i){
  return "<div class=\"theme-word\"><div><b lang=\"es\">"+esc(w[0])+"</b> <span class=\"meta\">— "+esc(w[1])+"</span>"+
   "<div class=\"meta\" lang=\"es\">“"+esc(w[2])+"”</div></div>"+
   "<button class=\"speak-sm\" data-speak=\""+esc(w[2])+"\">▶</button></div>"}).join("");
 box.innerHTML=rows+"<div class=\"row\"><button class=\"btn primary\" id=\"btnStudyTheme\">Study these as flashcards</button></div><div id=\"themeSession\"></div>";
 bindSpeak(box);
 $("btnStudyTheme").onclick=function(){
  renderFlash($("themeSession"),themeItems(th),{doneLabel:"Done",onDone:function(){renderTheme(th)}});
  $("themeSession").scrollIntoView({behavior:"smooth"})};
}
function renderVocabBrowse(q){
 q=norm(q||"");
 var all=allAtomic().concat(allThemesItems());
 var list=all.filter(function(it){return !q||norm(it.front).indexOf(q)>=0||norm(it.back).indexOf(q)>=0}).slice(0,80);
 $("vocabList").innerHTML=list.map(function(it){
  var st=srsStatus(it);
  return "<div class=\"word-row\"><span lang=\""+(it.es?"es":"en")+"\"><b>"+esc(it.front)+"</b> <span class=\"st st-"+st[0]+"\">"+st[1]+"</span></span>"+
   "<span class=\"w-en\">"+esc(it.back)+(it.es?" <button class=\"speak-sm\" data-speak=\""+esc(it.es)+"\" style=\"margin-left:6px\">▶</button>":"")+"</span></div>"}).join("")
  ||"<p class=\"meta\">No words match.</p>";
 bindSpeak($("vocabList"));
 if(!flashBoundSearch){flashBoundSearch=true;
  $("vocabSearch").addEventListener("input",function(){renderVocabBrowse(this.value)})}
}

export {renderFlashView};
