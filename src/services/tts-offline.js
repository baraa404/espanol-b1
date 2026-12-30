import manifest from "../data/tts-manifest.json";
import {$} from "../lib/utils.js";
/* Download every committed voice clip (public/tts/*.m4a) into the service worker cache
   ("espanol-b1-v3"), which serves cached clips offline, including Range requests. No API is used. */
var CACHE="espanol-b1-v3";
var running=false;
function clipUrls(){
 var seen={},out=[];
 Object.keys(manifest).forEach(function(k){var f=manifest[k];if(f&&!seen[f]){seen[f]=1;out.push(new URL("tts/"+f,location.href).href)}});
 return out;
}
function savedBytes(){try{return +localStorage.getItem("espanol-b1-tts-bytes")||0}catch(e){return 0}}
function rememberBytes(n){try{localStorage.setItem("espanol-b1-tts-bytes",String(n))}catch(e){}}
function mb(bytes){return (bytes/1e6).toFixed(1)+" MB"}
function setStatus(text){var el=$("ttsDownloadStatus");if(el)el.textContent=text}
function setBar(frac,show){
 var wrap=$("ttsProgressWrap"),bar=$("ttsProgressBar");if(!wrap||!bar)return;
 wrap.classList.toggle("hidden",!show);
 bar.style.width=Math.round(Math.max(0,Math.min(1,frac))*100)+"%";
}
function isClip(hit){return hit&&hit.ok&&(hit.headers.get("content-type")||"").indexOf("text/html")<0}
function clipKey(url){
 try{return new URL(url,location.href).pathname}catch(e){return String(url)}
}
async function savedState(){
 var urls=clipUrls();
 if(window.EspanolNative&&typeof window.EspanolNative.listSavedTtsClips==="function"){
  var list=JSON.parse(window.EspanolNative.listSavedTtsClips()||"[]");
  var haveNative={};
  for(var j=0;j<list.length;j++)haveNative[list[j]]=1;
  var savedNative=0,missingNative=[];
  for(var k=0;k<urls.length;k++){
   var fname=clipKey(urls[k]).split("/").pop();
   if(haveNative[fname])savedNative++;
   else missingNative.push(urls[k]);
  }
  return {urls:urls,saved:savedNative,missing:missingNative,bytes:0,native:true};
 }
 if(!("caches" in window))return {urls:urls,saved:0,missing:urls,bytes:0,unsupported:true};
 /* One keys() pass per cache. Matching every clip one by one is far too slow
    once thousands of clips are stored, and left the button on "Downloading 100%". */
 var names=await caches.keys();
 var order=[CACHE].concat(names.filter(function(n){return n!==CACHE}));
 var have={},seen={};
 for(var c=0;c<order.length;c++){
  var name=order[c];
  if(seen[name])continue;seen[name]=1;
  if(name!==CACHE&&names.indexOf(name)<0)continue;
  var cache=await caches.open(name);
  var reqs=await cache.keys();
  for(var i=0;i<reqs.length;i++){
   var path=clipKey(reqs[i].url);
   if(path.indexOf("/tts/")<0||have[path])continue;
   /* Presence is enough: the service worker and this download both refuse to
      store an HTML fallback under a clip URL. Do not call match() here; reading
      thousands of cached responses one by one can take many minutes. */
   have[path]=1;
  }
 }
 var saved=0,missing=[];
 for(var u=0;u<urls.length;u++){
  var key=clipKey(urls[u]);
  if(have[key])saved++;
  else missing.push(urls[u]);
 }
 return {urls:urls,saved:saved,missing:missing,bytes:0,native:false};
}
function fmtCount(n){try{return Number(n).toLocaleString("en-US")}catch(e){return String(n)}}
function setHubSub(text){var el=$("settingsVoicesSub");if(el)el.textContent=text}
async function refreshTtsOfflineStatus(){
 if(running)return;
 var btn=$("btnTtsDownload");if(!btn)return;
 try{
  var st=await savedState();
  if(st.unsupported){setStatus("This browser cannot store files for offline use.");setHubSub("Unavailable in this browser");btn.disabled=true;return}
  var totalStr=fmtCount(st.urls.length),savedStr=fmtCount(st.saved),missStr=fmtCount(st.missing.length);
  if(!st.missing.length){
   btn.disabled=!!st.native;
   btn.textContent="Saved offline ✓";
   setHubSub("All "+totalStr+" clips saved ✓");
   setStatus("All "+totalStr+" voice clips are saved on this device"+(!st.native&&savedBytes()?" ("+mb(savedBytes())+")":"")+".");
   setBar(1,false);
  }else if(st.saved){
   btn.disabled=false;
   btn.textContent="Download "+missStr+" remaining "+(st.missing.length===1?"clip":"clips");
   setHubSub(savedStr+" / "+totalStr+" saved · "+missStr+" new");
   setStatus(savedStr+" of "+totalStr+" voice clips saved. "+missStr+" new "+(st.missing.length===1?"clip":"clips")+" available on Wi-Fi.");
  }else{
   btn.disabled=false;
   btn.textContent="Download all voice clips";
   setHubSub("0 / "+totalStr+" saved (~37 MB)");
   setStatus("Not saved yet ("+totalStr+" clips).");
  }
 }catch(e){setStatus("Could not check offline storage.")}
}
async function downloadAllTts(){
 if(running)return;
 var btn=$("btnTtsDownload");
 running=true;btn.disabled=true;
 try{
  var st=await savedState();
  if(st.unsupported)throw new Error("unsupported");
  var cache=st.native?null:await caches.open(CACHE); /* in APK, LocalWebAssetResolver saves clips directly to disk */
  var todo=st.missing,total=st.urls.length,done=total-todo.length,bytes=st.bytes,idx=0,failed=0;
  if(todo.length){
   btn.textContent="Downloading…";
   setBar(done/total,true);
   setStatus("Downloading voice clips: "+done+" / "+total);
   var one=async function(url){
    for(var attempt=0;attempt<3;attempt++){
     try{
      var res=await fetch(url,{cache:"no-store"});
      var ct=(res.headers.get("content-type")||"").toLowerCase();
      if(!res.ok||ct.indexOf("text/html")>=0)throw new Error("bad response "+res.status);
      var blob=await res.blob();
      if(cache){
       await cache.put(url,new Response(blob,{headers:{"Content-Type":blob.type||"audio/mp4","Content-Length":String(blob.size),"Accept-Ranges":"bytes"}}));
      }
      bytes+=blob.size;
      return true;
     }catch(e){await new Promise(function(r){setTimeout(r,600*(attempt+1))})}
    }
    return false;
   };
   var worker=async function(){
    while(idx<todo.length){
     var url=todo[idx++];
     if(!(await one(url)))failed++;
     done++;
     setBar(done/total,true);
     btn.textContent="Downloading "+Math.round(done/total*100)+"%";
     setStatus("Downloading voice clips: "+done+" / "+total+" ("+mb(bytes)+")"+(failed?" · "+failed+" failed":""));
    }
   };
   await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
  }
  var after=await savedState();
  if(!after.missing.length){
   setBar(1,false);
   btn.textContent="Saved offline ✓";
   if(!after.native&&bytes)rememberBytes(bytes);
   setStatus("Done. All "+after.urls.length+" voice clips are saved on this device"+(!after.native&&bytes?" ("+mb(bytes)+")":"")+". They play offline.");
   running=false;btn.disabled=!!after.native;
   return;
  }else{
   btn.textContent="Retry download";
   setStatus("Download incomplete: "+after.missing.length+" of "+after.urls.length+" clips could not be saved. Check your connection and tap Retry download. Clips already saved are kept.");
  }
 }catch(e){
  btn.textContent="Retry download";
  setStatus("Download failed. The voice clips could not be saved. Check your connection and try again.");
 }
 running=false;btn.disabled=false;
}
function bindTtsOffline(){
 var btn=$("btnTtsDownload");if(!btn)return;
 btn.onclick=function(){downloadAllTts()};
}
export {bindTtsOffline, refreshTtsOfflineStatus};
