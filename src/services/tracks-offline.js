import {TRACKS} from "../data/course-data.js";
import {UNITS} from "../data/content.js";
import {lessonName} from "../data/titles.js";
import {idbPut, idbDelete, idbSavedSizes} from "./player.js";
import {$, esc, toast} from "../lib/utils.js";

/* Progress page: download all lesson tracks, or a chosen set, into the same
   IndexedDB store ("complete-spanish" / "audio", AUDIO_VERSION 2) that the
   per-lesson "Download offline" button uses, so playback offline picks them up.
   Files come from the repo (audio/track-NN.mp3), never the CDN. */

/* Exact byte sizes of public/audio/track-NN.mp3 (enhanced 192 kbps files). */
var SIZES=[8019843,11491830,8998495,12214691,13556340,10200336,14765078,10881192,13154472,17951181,15655958,20012555,13872317,21850740,12962002,11005326,19265244,9863043,10130119,13485496,17599468,18978733,10049871,8271873,17460914,12588973,15493581,16381326,12654175,10815363,10083726,13922472,12568911,13126887,8204163,15913630,19200043,13557594,15244686,18235811,18882812,10186544,13093659,14570100,18520441,15609564,13812758,15844039,15591383,13521231,17761845,20893404,11977081,13992689,22549776,19781842,16561257,13177042,15436529,12146981,11504369,17116725,7161564,19302234,21751056,7151533,16875981,11750129,13676712,15804542,18253365,18736735,11612203,13148830,13445999,11785238,9967742,13536278,10312559,10311932,17194465,9698159,11790880,11338230,7001695,12931282,14829025,13868555,11950123,9916333];
var COUNT=TRACKS.length;
var STALL_MS=45000;

var saved={};        /* lesson number -> saved bytes */
var selected={};     /* lesson number -> true */
var running=false, cancelRequested=false, controllers=[], listBuilt=false;
var PARALLEL=3; /* lesson tracks downloaded at the same time */

function size(n){return SIZES[n-1]||0}
function fmtSize(b){return b>=1e9?(b/1e9).toFixed(2)+" GB":(b/1e6).toFixed(1)+" MB"}
function pad(n){return String(n).padStart(2,"0")}
function trackSrc(n){return new URL("audio/track-"+pad(n)+".mp3",location.href).href}
function allNums(){var a=[];for(var n=1;n<=COUNT;n++)a.push(n);return a}
function sum(list){return list.reduce(function(a,n){return a+size(n)},0)}
function savedNums(){return allNums().filter(function(n){return saved[n]})}
function selectedNums(){return allNums().filter(function(n){return selected[n]})}
function setText(id,t){var el=$(id);if(el)el.textContent=t}
function setBar(frac,show){
 var wrap=$("tracksProgressWrap"),bar=$("tracksProgressBar");if(!wrap||!bar)return;
 wrap.classList.toggle("hidden",!show);
 bar.style.width=Math.round(Math.max(0,Math.min(1,frac))*100)+"%";
}
function setStatus(t){setText("tracksDownloadStatus",t)}

async function loadSaved(){
 try{saved=await idbSavedSizes()}catch(e){saved={}}
 /* keys may be numbers; normalise */
 var norm={};Object.keys(saved).forEach(function(k){norm[+k]=saved[k]});saved=norm;
}

function buildList(){
 var box=$("tracksPickList");if(!box||listBuilt)return;
 var html="";
 UNITS.forEach(function(u,i){
  html+='<div class="tp-unit"><label class="tp-unit-head"><input type="checkbox" data-unit="'+i+'"> <b>Unit '+(i+1)+' · '+esc(u.title)+'</b> <span class="meta">Lessons '+u.from+'–'+u.to+'</span></label>';
  for(var n=u.from;n<=u.to&&n<=COUNT;n++){
   html+='<label class="tp-row" data-row="'+n+'"><input type="checkbox" data-lesson="'+n+'">'+
    '<span class="tp-name">'+n+'. '+esc(lessonName(n))+'</span>'+
    '<span class="tp-size">'+fmtSize(size(n))+'</span>'+
    '<span class="tp-saved" data-saved="'+n+'"></span></label>';
  }
  html+='</div>';
 });
 box.innerHTML=html;
 box.onchange=function(ev){
  var t=ev.target;if(!t||t.type!=="checkbox"||running)return;
  if(t.dataset.lesson){var n=+t.dataset.lesson;if(t.checked)selected[n]=true;else delete selected[n]}
  else if(t.dataset.unit){
   var u=UNITS[+t.dataset.unit];
   for(var k=u.from;k<=u.to&&k<=COUNT;k++){if(t.checked)selected[k]=true;else delete selected[k]}
  }
  renderSelection();
 };
 listBuilt=true;
}

function renderSelection(){
 var box=$("tracksPickList");if(!box)return;
 box.querySelectorAll("input[data-lesson]").forEach(function(cb){
  var n=+cb.dataset.lesson;cb.checked=!!selected[n];cb.disabled=running;
  var badge=box.querySelector('[data-saved="'+n+'"]');
  if(badge){badge.textContent=saved[n]?"Saved ✓":"";badge.classList.toggle("on",!!saved[n])}
  var row=box.querySelector('[data-row="'+n+'"]');if(row)row.classList.toggle("is-saved",!!saved[n]);
 });
 box.querySelectorAll("input[data-unit]").forEach(function(cb){
  var u=UNITS[+cb.dataset.unit],all=true,some=false;
  for(var k=u.from;k<=u.to&&k<=COUNT;k++){if(selected[k])some=true;else all=false}
  cb.checked=all;cb.indeterminate=some&&!all;cb.disabled=running;
 });
 var sel=selectedNums(),need=sel.filter(function(n){return !saved[n]}),selSaved=sel.filter(function(n){return saved[n]});
 var txt=sel.length?sel.length+" selected"+(need.length?" · "+need.length+" to download ("+fmtSize(sum(need))+")":" · all selected lessons are already saved")+(selSaved.length&&need.length?" · "+selSaved.length+" already saved":""):"No lessons selected. Tick lessons below, or use a unit heading to tick a whole unit.";
 setText("tracksSelectionSummary",txt);
 var bs=$("btnTracksSelected");
 if(bs){bs.disabled=running||!need.length;bs.textContent=need.length?"Download selected ("+need.length+" · "+fmtSize(sum(need))+")":"Download selected"}
 var br=$("btnTracksRemove");
 if(br){br.disabled=running||!selSaved.length;br.textContent=selSaved.length?"Remove selected saved tracks ("+selSaved.length+")":"Remove selected saved tracks"}
 ["btnTracksSelectAll","btnTracksClear"].forEach(function(id){var b=$(id);if(b)b.disabled=running});
}

function renderSummary(){
 var sv=savedNums(),bytes=sv.reduce(function(a,n){return a+(saved[n]||0)},0);
 var missing=allNums().filter(function(n){return !saved[n]});
 setText("tracksSavedSummary",sv.length+" of "+COUNT+" lesson tracks saved on this device"+(sv.length?" ("+fmtSize(bytes)+")":"")+". "+
  (missing.length?"All "+COUNT+" tracks together are "+fmtSize(sum(allNums()))+"; the "+missing.length+" not saved yet are "+fmtSize(sum(missing))+".":"Every lesson track is saved."));
 var ba=$("btnTracksAll");
 if(ba){
  ba.disabled=running||!missing.length;
  ba.textContent=!missing.length?"All lesson tracks saved ✓":(sv.length?"Download the remaining "+missing.length+(missing.length===1?" track (":" tracks (")+fmtSize(sum(missing))+")":"Download all "+COUNT+" lesson tracks ("+fmtSize(sum(allNums()))+")");
 }
 var ball=$("btnTracksRemoveAll");if(ball)ball.disabled=running||!sv.length;
 var bc=$("btnTracksCancel");if(bc)bc.classList.toggle("hidden",!running);
}

async function refreshTracksOffline(){
 if(!$("tracksOfflineCard"))return;
 buildList();
 if(running){renderSelection();return}
 if(!("indexedDB" in window)){
  setText("tracksSavedSummary","This browser cannot store lesson tracks for offline use.");
  ["btnTracksAll","btnTracksSelected"].forEach(function(id){var b=$(id);if(b)b.disabled=true});
  return;
 }
 await loadSaved();
 renderSummary();renderSelection();
}

function isQuotaError(e){
 if(!e)return false;
 var n=e.name||"",m=String(e.message||e);
 return n==="QuotaExceededError"||/quota/i.test(n)||/quota|storage/i.test(m)&&/exceed|full/i.test(m);
}

/* Fetch one track with progress; abort if cancelled or if no data arrives for STALL_MS. */
async function fetchTrack(n,onBytes){
 var controller=new AbortController();controllers.push(controller);
 var stalled=false,timer=null;
 function arm(){clearTimeout(timer);timer=setTimeout(function(){stalled=true;try{controller.abort()}catch(e){}},STALL_MS)}
 try{
  arm();
  var res=await fetch(trackSrc(n),{signal:controller.signal,cache:"no-store"}); /* no-store: the service worker passes it straight through and does not keep a second copy */
  var ct=(res.headers.get("content-type")||"").toLowerCase();
  if(!res.ok||ct.indexOf("text/html")>=0||ct.indexOf("text/plain")>=0)throw new Error("bad response "+res.status);
  var blob;
  if(res.body&&res.body.getReader){
   var reader=res.body.getReader(),chunks=[],got=0;
   while(true){
    var x=await reader.read();
    if(x.done)break;
    arm();chunks.push(x.value);got+=x.value.length;onBytes(got);
   }
   blob=new Blob(chunks,{type:"audio/mpeg"});
  }else{blob=await res.blob();onBytes(blob.size)}
  clearTimeout(timer);
  controllers=controllers.filter(function(c){return c!==controller});
  if(blob.size!==size(n))throw new Error("incomplete file ("+blob.size+" of "+size(n)+" bytes)");
  return blob;
 }catch(e){
  clearTimeout(timer);
  controllers=controllers.filter(function(c){return c!==controller});
  if(stalled){var se=new Error("stalled");se.stalled=true;throw se}
  throw e;
 }
}

async function storageShortfall(need){
 try{
  if(navigator.storage&&navigator.storage.estimate){
   var est=await navigator.storage.estimate();
   if(est&&est.quota){var free=est.quota-(est.usage||0);if(free<need+20e6)return {free:free,need:need}}
  }
 }catch(e){}
 return null;
}

async function downloadTracks(list,label){
 if(running)return;
 var todo=list.filter(function(n){return !saved[n]});
 var skipped=list.length-todo.length;
 if(!todo.length){setStatus(list.length?"Those lesson tracks are already saved on this device.":"Select at least one lesson first.");return}
 if(navigator.onLine===false){setStatus("You are offline. Connect to the internet to download lesson tracks.");return}
 running=true;cancelRequested=false;
 renderSummary();renderSelection();
 setBar(0,true);
 var totalBytes=sum(todo),doneBytes=0,doneCount=0,failed=[],stopped=null;
 try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){})}catch(e){}
 var short=await storageShortfall(totalBytes);
 if(short){
  running=false;setBar(0,false);
  setStatus("Not enough free space on this device: this download needs about "+fmtSize(short.need)+", but only about "+fmtSize(Math.max(0,short.free))+" is free. Free up space, or select fewer lessons.");
  renderSummary();renderSelection();return;
 }
 var partial={}, next=0, netFails=0;
 function progress(){
  var cur=doneBytes;Object.keys(partial).forEach(function(k){cur+=partial[k]});
  cur=Math.min(cur,totalBytes);
  var active=Object.keys(partial).map(Number).sort(function(a,b){return a-b});
  setBar(cur/totalBytes,true);
  setStatus("Downloading "+label+": "+(active.length>1?"lessons ":"lesson ")+active.join(", ")+" · "+doneCount+" of "+todo.length+" done · "+fmtSize(cur)+" of "+fmtSize(totalBytes)+" ("+Math.round(cur/totalBytes*100)+"%)"+(skipped?" · "+skipped+" already saved, skipped":""));
 }
 async function one(n){
  var ok=false,lastErr=null;
  for(var attempt=0;attempt<3&&!ok&&!cancelRequested&&!stopped;attempt++){
   if(attempt)await new Promise(function(r){setTimeout(r,800*attempt)});
   partial[n]=0;progress();
   try{
    var blob=await fetchTrack(n,function(got){partial[n]=Math.min(got,size(n));progress()});
    if(cancelRequested)break;
    try{await idbPut(n,blob)}catch(e){
     if(isQuotaError(e)){stopped="storage";break}
     throw e;
    }
    saved[n]=blob.size;ok=true;doneBytes+=blob.size;doneCount++;netFails=0;
    renderSelection();
    var sv=savedNums();setText("tracksSavedSummary",sv.length+" of "+COUNT+" lesson tracks saved on this device.");
   }catch(e){
    lastErr=e;
    if(cancelRequested)break;
    if(isQuotaError(e)){stopped="storage";break}
   }
  }
  delete partial[n];
  if(!ok&&!cancelRequested&&!stopped){
   failed.push(n);netFails++;
   /* Network gone: stop instead of failing through every remaining track. */
   if(navigator.onLine===false||((lastErr&&(lastErr.stalled||lastErr instanceof TypeError))&&netFails>=2))stopped="network";
  }
  progress();
 }
 async function worker(){
  while(next<todo.length&&!cancelRequested&&!stopped){
   var n=todo[next++];
   await one(n);
  }
 }
 progress();
 var workers=[];for(var w=0;w<Math.min(PARALLEL,todo.length);w++)workers.push(worker());
 await Promise.all(workers);
 await loadSaved();
 running=false;controllers=[];
 var svNow=savedNums();
 var left=todo.filter(function(n){return !saved[n]});
 setBar(doneCount/todo.length,false);
 if(cancelRequested){
  setStatus("Cancelled. "+doneCount+" lesson track"+(doneCount===1?"":"s")+" saved in this download. "+svNow.length+" of "+COUNT+" are saved on this device. Tracks already saved are kept; start again to continue.");
 }else if(stopped==="storage"){
  setStatus("Stopped: this device is out of storage space. "+svNow.length+" of "+COUNT+" lesson tracks are saved. Free up space or remove some saved tracks, then try again.");
 }else if(stopped==="network"){
  setStatus("Stopped: the connection failed while downloading. "+svNow.length+" of "+COUNT+" lesson tracks are saved. Check your connection and tap download again; saved tracks are skipped.");
 }else if(left.length){
  setStatus("Download incomplete: lesson"+(left.length===1?" ":"s ")+left.join(", ")+" could not be saved. Check your connection and try again. Tracks already saved are kept.");
 }else{
  setStatus("Done. "+doneCount+" lesson track"+(doneCount===1?"":"s")+" downloaded"+(skipped?" ("+skipped+" already saved, skipped)":"")+". "+svNow.length+" of "+COUNT+" lesson tracks are saved on this device. They play offline.");
  toast("Lesson tracks saved offline ✓");
 }
 renderSummary();renderSelection();
}

function cancelDownload(){
 if(!running)return;
 cancelRequested=true;
 setStatus("Cancelling…");
 controllers.slice().forEach(function(c){try{c.abort()}catch(e){}})
}

async function removeTracks(list){
 if(running)return;
 var targets=list.filter(function(n){return saved[n]});
 if(!targets.length){setStatus("None of the selected lessons are saved on this device.");return}
 var bytes=targets.reduce(function(a,n){return a+(saved[n]||0)},0);
 if(!confirm("Remove "+targets.length+" saved lesson track"+(targets.length===1?"":"s")+" ("+fmtSize(bytes)+") from this device? You can download them again later."))return;
 var errs=0;
 for(var i=0;i<targets.length;i++){try{await idbDelete(targets[i])}catch(e){errs++}}
 await loadSaved();
 setStatus(errs?"Some tracks could not be removed.":"Removed "+(targets.length-errs)+" saved lesson track"+(targets.length-errs===1?"":"s")+" ("+fmtSize(bytes)+").");
 renderSummary();renderSelection();
}

function bindTracksOffline(){
 if(!$("tracksOfflineCard"))return;
 buildList();
 $("btnTracksAll").onclick=function(){downloadTracks(allNums(),"all tracks")};
 $("btnTracksSelected").onclick=function(){downloadTracks(selectedNums(),"selected tracks")};
 $("btnTracksCancel").onclick=function(){cancelDownload()};
 $("btnTracksSelectAll").onclick=function(){allNums().forEach(function(n){selected[n]=true});renderSelection()};
 $("btnTracksClear").onclick=function(){selected={};renderSelection()};
 $("btnTracksRemove").onclick=function(){removeTracks(selectedNums())};
 $("btnTracksRemoveAll").onclick=function(){removeTracks(savedNums())};
 window.addEventListener("online",function(){if(!running&&$("view-progress")&&!$("view-progress").classList.contains("hidden"))refreshTracksOffline()});
}
export {bindTracksOffline, refreshTracksOffline};
