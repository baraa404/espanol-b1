import {DATA, PAUSES, TRACKS} from "../data/course-data.js";
import {state} from "../lib/state.js";
import {db, saveProgress} from "../lib/store.js";
import {$, $$, esc, fmt, toast} from "../lib/utils.js";
/* ---------- AUDIO (Language Transfer) + transcript ---------- */
var idbPromise=null,blobCache={};
function idb(){if(!idbPromise)idbPromise=new Promise(function(res,rej){
 var r=indexedDB.open("complete-spanish",1);
 r.onupgradeneeded=function(){r.result.createObjectStore("audio")};
 r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)}});return idbPromise}
/* Saved tracks are stored as {v, blob}. Copies saved before the enhanced
   192 kbps tracks (plain Blobs) are ignored, so the louder repo file plays
   and the lesson can be downloaded again. */
function idbGet(k){return idb().then(function(db){return new Promise(function(res,rej){
 var rq=db.transaction("audio").objectStore("audio").get(k);rq.onsuccess=function(){var v=rq.result;res(v&&v.v===AUDIO_VERSION&&v.blob?v.blob:null)};rq.onerror=function(){rej(rq.error)}})})}
var AUDIO_VERSION=2;
function idbPut(k,v){return idb().then(function(db){return new Promise(function(res,rej){
 var rq=db.transaction("audio","readwrite").objectStore("audio").put({v:AUDIO_VERSION,blob:v},k);rq.onsuccess=function(){res()};rq.onerror=function(){rej(rq.error)}})})}
/* Shared with the Progress page bulk download, so both save tracks the same way. */
function idbSavedSizes(){return idb().then(function(db){return new Promise(function(res,rej){
 var out={},rq=db.transaction("audio").objectStore("audio").openCursor();
 rq.onsuccess=function(){var c=rq.result;if(!c){res(out);return}
  var v=c.value;if(v&&v.v===AUDIO_VERSION&&v.blob&&v.blob.size)out[c.key]=v.blob.size;
  c.continue()};
 rq.onerror=function(){rej(rq.error)}})})}
function idbDelete(k){return idb().then(function(db){return new Promise(function(res,rej){
 var rq=db.transaction("audio","readwrite").objectStore("audio").delete(k);rq.onsuccess=function(){delete blobCache[k];res()};rq.onerror=function(){rej(rq.error)}})})}
function loadTrackAudio(n,streamOK){
 var t=TRACKS[n-1];
 function useBlob(blob){
  blobCache[n]=blob;
  if(state.audio.dataset.track===String(n)&&state.audio.src.indexOf("blob:")===0)return;
  var old=state.audio.src;if(old&&old.indexOf("blob:")===0)URL.revokeObjectURL(old);
  state.audio.src=URL.createObjectURL(blob);state.audio.dataset.track=String(n);
  var p=db.progress[n]||{};if(p.pos&&!p.done){state.audio.addEventListener("loadedmetadata",function(){try{state.audio.currentTime=p.pos}catch(e){updatePlayerUI()}},{once:true})}
  updatePlayerUI();
 }
 idbGet(n).then(function(b){if(b){useBlob(b);return}
  if(streamOK&&state.audio.dataset.track!==String(n)){
   /* premade offline file first (public/audio/track-NN.mp3), CDN stream as fallback */
   var localSrc="audio/track-"+String(n).padStart(2,"0")+".mp3";
   state.audio.dataset.track=String(n);
   var p2=db.progress[n]||{};
   if(p2.pos&&!p2.done){state.audio.addEventListener("loadedmetadata",function(){try{state.audio.currentTime=p2.pos}catch(e){updatePlayerUI()}},{once:true})}
   state.audio.addEventListener("error",function(){if(state.track===n){state.audio.src=t.url}},{once:true});
   state.audio.src=localSrc;
  }
  updatePlayerUI()}).catch(function(){if(state.audio.dataset.track!==String(n)){state.audio.src=t.url;state.audio.dataset.track=String(n)}updatePlayerUI()});
}
/* Download offline saves the lesson track that ships in the repo (public/audio/track-NN.mp3),
   not the Language Transfer CDN copy. */
function localTrackSrc(n){return "audio/track-"+String(n).padStart(2,"0")+".mp3"}
function refreshDownloadBtn(n){
 var btn=$("btnDownload");if(!btn)return;
 btn.disabled=false;btn.textContent="Download offline";
 idbGet(n).then(function(b){if(b&&state.track===n)btn.textContent="Saved offline ✓"}).catch(function(){});
}
function downloadTrack(n){
 var t=TRACKS[n-1],btn=$("btnDownload");btn.disabled=true;btn.textContent="Downloading…";
 fetch(localTrackSrc(n),{cache:"no-store"}).then(function(r){
  var ct=(r.headers.get("content-type")||"").toLowerCase();
  if(!r.ok||ct.indexOf("text/html")>=0)return fetch(t.url,{cache:"no-store"});
  return r}).then(function(r){if(!r.ok)throw new Error("fetch failed");
  var total=+r.headers.get("content-length")||t.size;
  if(!r.body||!r.body.getReader)return r.blob();
  var reader=r.body.getReader(),chunks=[],got=0;
  function pump(){return reader.read().then(function(x){if(x.done)return new Blob(chunks,{type:"audio/mpeg"});
   chunks.push(x.value);got+=x.value.length;btn.textContent="Downloading "+Math.round(got/total*100)+"%";return pump()})}
  return pump()}).then(function(blob){
  if(!blob||blob.size<100000)throw new Error("bad audio");
  return idbPut(n,blob).then(function(){return blob})})
 .then(function(blob){btn.textContent="Saved offline ✓";btn.disabled=false;delete blobCache[n];loadTrackAudio(n,true);toast("Lesson "+n+" saved offline")})
 .catch(function(){btn.textContent="Download failed — retry";btn.disabled=false;toast("Download failed. Check your connection and try again.")});
}
function renderTranscript(n){
 var segs=DATA[n]||[];state.flat=[];state.curSeg=-1;state.curWord=-1;state.loopSeg=-1;
 state.tryHandled={};state.revealed={};state.trySeg=-1;state.lastTryT=0;state.segStart=[];
 var tb=$("tryPop");if(tb)tb.classList.add("hidden");
 document.body.classList.toggle("try-on",!!(state.tryMode&&n!==1));
 var html="";
 segs.forEach(function(seg,si){
  var who=seg[0]?"Student":"Teacher";
  var lang=seg[1]==="mixed"?"EN · ES":(seg[1]||"en").toUpperCase();
  state.segStart[si]=state.flat.length;
  html+="<div class=\"seg upcoming"+((seg[1]==="es"||seg[1]==="mixed")?" seg-es":"")+"\" data-seg=\""+si+"\"><div class=\"seg-head\"><span class=\"who\">"+who+"<span class=\"lang\">"+lang+"</span></span>"+
   "</div><div class=\"words\">";
  (seg[4]||[]).forEach(function(w){
   var gi=state.flat.length;state.flat.push({start:w[1],end:w[2],seg:si});
   html+="<span class=\"w"+(w[3]===1?" w-es":"")+"\" data-i=\""+gi+"\" data-t=\""+w[1]+"\">"+esc(w[0])+"</span> ";
  });
  html+="</div></div>";
 });
 $("transcript").innerHTML=html;
 state.segEls=$$("#transcript .seg");state.wordEls=$$("#transcript .w");
}
function findWordIdx(t){var lo=0,hi=state.flat.length-1,ans=-1;while(lo<=hi){var mid=(lo+hi)>>1;if(state.flat[mid].start<=t){ans=mid;lo=mid+1}else hi=mid-1}return ans}
/* Smart Pause & Try check: reads pre-computed PAUSES[track] = [[studentSegIdx, stopAt, resumeAt], ...]
   and detects when playback crosses stopAt (never skips a tight pause even if timeupdate jumps). */
function checkTryPause(){
 if(!state.audio||!state.track||state.track===1||!state.tryMode||state.loopSeg>=0||state.audio.paused)return false;
 var tb=$("tryPop");if(tb&&!tb.classList.contains("hidden"))return false;
 var list=PAUSES[state.track];if(!list||!list.length)return false;
 var t=state.audio.currentTime||0;
 var prev=state.lastTryT;
 state.lastTryT=t;
 if(t<=prev)return false;
 /* Ignore large manual seeks forward (> 1.5s jump) so scrubbing doesn't trigger an old prompt */
 if(t-prev>1.5)return false;
 for(var i=0;i<list.length;i++){
  var pt=list[i],stuIdx=pt[0],stopAt=pt[1],resumeAt=pt[2];
  if(state.tryHandled[stuIdx])continue;
  if(prev<stopAt&&t>=stopAt){
   state.tryHandled[stuIdx]=1;
   state.trySeg=stuIdx;
   state.audio.pause();
   try{state.audio.currentTime=resumeAt}catch(e){}
   state.lastTryT=resumeAt;
   var segsT=DATA[state.track]||[];
   var curS=segsT[stuIdx-1];
   var pr=$("tryPrompt");
   if(pr)pr.textContent=curS?(curS[4]||[]).map(function(w){return w[0]}).join(" "):"Say your answer in Spanish";
   if(tb)tb.classList.remove("hidden");
   if(state.segEls[stuIdx])state.segEls[stuIdx].scrollIntoView({block:"center",behavior:"smooth"});
   updatePlayerUI(true);
   return true;
  }
 }
 return false;
}
function updatePlayerUI(force){
 if(!state.audio||!state.track)return;
 var t=state.audio.currentTime||0,dur=state.audio.duration||TRACKS[state.track-1].dur;
 $("tCur").textContent=fmt(t);$("tDur").textContent=fmt(dur);
 var sk=$("seek");if(document.activeElement!==sk)sk.value=dur?Math.round(t/dur*1000):0;
 $("btnPlay").textContent=state.audio.paused?"▶":"❚❚";
 var wi=findWordIdx(t);
 if(wi!==state.curWord||force){
  state.wordEls.forEach(function(el,i){el.classList.toggle("current",i===wi);if(i<wi)el.classList.add("spoken");else if(i>wi)el.classList.remove("spoken")});
  state.curWord=wi;
  if(wi>=0&&state.flat[wi]){var si=state.flat[wi].seg;
   if(si!==state.curSeg){if(state.segEls[state.curSeg])state.segEls[state.curSeg].classList.remove("active");state.curSeg=si;
    if(state.segEls[si]){state.segEls[si].classList.add("active");
     if(!state.audio.paused&&state.segEls[si].scrollIntoView)state.segEls[si].scrollIntoView({block:"center",behavior:"smooth"})}
    refreshUpcoming();}}
 }
 checkTryPause();
 if(state.loopSeg>=0){var sg=(DATA[state.track]||[])[state.loopSeg];if(sg&&t>=sg[3]-0.04){try{state.audio.currentTime=sg[2]+0.02}catch(e){}}}
 var now=Date.now();
 if(now-state.lastSaveT>3000&&t>0){state.lastSaveT=now;var p=db.progress[state.track]=db.progress[state.track]||{};p.pos=t;if(t>8)p.heard=true;saveProgress()}
}

function refreshUpcoming(){
 var reached=Math.max(state.curSeg,0);
 var lineMode=document.body.classList.contains("text-lines");
 state.segEls.forEach(function(el,i){
  var unreached=i>reached && !state.revealed[i];
  el.classList.toggle("upcoming", unreached);
  el.classList.toggle("line-hidden", lineMode && unreached && !el.classList.contains("line-shown"));
 });
}
export {checkTryPause, idbGet, idbPut, idbDelete, idbSavedSizes, localTrackSrc, downloadTrack, refreshDownloadBtn, findWordIdx, loadTrackAudio, refreshUpcoming, renderTranscript, updatePlayerUI};
