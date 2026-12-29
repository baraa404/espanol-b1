import {THEMES} from "../data/content.js";
import {allAtomic, allThemesItems, bindSpeak, renderFlash, srsStatus, themeItems} from "./study.js";
import {db, knownCount, reachedLesson, touchDay, updateTopChips} from "../lib/store.js";
import {$, $$, esc, norm, shuffle, toast, todayStr} from "../lib/utils.js";
/* ---------- Flashcards home ---------- */
function unlockedAtomic(){
 var max=reachedLesson();
 return allAtomic().filter(function(it){return it.track&&it.track!==1&&it.track<=max});
}
function unlockedThemes(){
 var max=reachedLesson();
 return THEMES.filter(function(t){return (t.unlockAfter||1)<=max});
}
function unlockedThemeItems(){
 var o=[];unlockedThemes().forEach(function(t){o=o.concat(themeItems(t))});
 return o;
}
function studyPool(){return unlockedAtomic().concat(unlockedThemeItems())}
function renderFlashView(){
 updateTopChips();
 var all=studyPool();
 var due=all.filter(function(it){var e=db.SRS[it.id];return e&&e.due&&e.due<=todayStr()});
 var fresh=all.filter(function(it){return !db.SRS[it.id]});
 var lockedLeft=allAtomic().filter(function(it){return it.track!==1}).length+allThemesItems().length-all.length;
 $("flashDueInfo").textContent=due.length+" due today · "+fresh.length+" new from lessons you have reached · "+knownCount()+" known (box 3+) · "+all.length+" words available"+(lockedLeft>0?" · "+lockedLeft+" still locked":"");
 if(!$("btnStudyDue").dataset.bound){
  $("btnStudyDue").dataset.bound=1;
  $("btnStudyDue").onclick=function(){
   touchDay();
   var poolNow=studyPool();
   var d=poolNow.filter(function(it){var e=db.SRS[it.id];return e&&e.due&&e.due<=todayStr()});
   var sess=shuffle(d).slice(0,30);
   if(sess.length<15){
    var current=reachedLesson();
    var nw=poolNow.filter(function(it){return !db.SRS[it.id]});
    nw.sort(function(a,b){
     var ac=(a.track===current||!a.track)?0:1,bc=(b.track===current||!b.track)?0:1;
     if(ac!==bc)return ac-bc;
     return (b.track||0)-(a.track||0);
    });
    sess=sess.concat(nw.slice(0,15-sess.length));
   }
   if(!sess.length){toast(poolNow.length?"Nothing due and nothing new — you're caught up!":"Listen to lesson 1 to unlock your first cards.");return}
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
 var open=unlockedThemes();
 if(!open.length){
  c.innerHTML="";
  $("themeBox").innerHTML="<p class=\"meta\">Themed word lists unlock as you move along the path. Start with lesson 1.</p>";
  return;
 }
 c.innerHTML=open.map(function(t,i){return "<button class=\"chip"+(i===0?" active":"")+"\" data-theme=\""+esc(t.name)+"\">"+esc(t.name)+"</button>"}).join("");
 $$("#themeChips [data-theme]").forEach(function(b){b.onclick=function(){
  $$("#themeChips .chip").forEach(function(x){x.classList.toggle("active",x===b)});
  var th=open.filter(function(t){return t.name===b.dataset.theme})[0];
  if(th)renderTheme(th)}});
 renderTheme(open[0]);
}
function renderTheme(th){
 var box=$("themeBox");
 var rows=th.words.map(function(w){
  return "<div class=\"theme-word\"><div><b lang=\"es\">"+esc(w[0])+"</b> <span class=\"meta\">— "+esc(w[1])+"</span>"+
   "<div class=\"meta\" lang=\"es\">“"+esc(w[2])+"”</div></div>"+
   "<button class=\"speak-sm\" data-speak=\""+esc(w[2])+"\">▶</button></div>"}).join("");
 box.innerHTML=rows+"<div class=\"row\"><button class=\"btn primary\" id=\"btnStudyTheme\">Study these as flashcards</button></div><div id=\"themeSession\"></div>";
 bindSpeak(box);
 $("btnStudyTheme").onclick=function(){
  touchDay();
  renderFlash($("themeSession"),themeItems(th),{doneLabel:"Done",onDone:function(){renderTheme(th)}});
  $("themeSession").scrollIntoView({behavior:"smooth"})};
}
function renderVocabBrowse(q){
 q=norm(q||"");
 var all=studyPool();
 var list=all.filter(function(it){return !q||norm(it.front).indexOf(q)>=0||norm(it.back).indexOf(q)>=0}).slice(0,80);
 $("vocabList").innerHTML=list.map(function(it){
  var st=srsStatus(it);
  return "<div class=\"word-row\"><span lang=\""+(it.es?"es":"en")+"\"><b>"+esc(it.front)+"</b> <span class=\"st st-"+st[0]+"\">"+st[1]+"</span></span>"+
   "<span class=\"w-en\">"+esc(it.back)+(it.es?" <button class=\"speak-sm\" data-speak=\""+esc(it.es)+"\" style=\"margin-left:6px\">▶</button>":"")+"</span></div>"}).join("")
  ||"<p class=\"meta\">"+(all.length?"No words match.":"No words yet — listen to the introduction in lesson 1 on the Path.")+"</p>";
 bindSpeak($("vocabList"));
 if(!flashBoundSearch){flashBoundSearch=true;
  $("vocabSearch").addEventListener("input",function(){renderVocabBrowse(this.value)})}
}

export {renderFlashView};
