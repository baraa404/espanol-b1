import {$$, toast} from "./utils.js";
import manifest from "../data/tts-manifest.json";
/* Pre-generated Deepgram clips (Flux Eduardo, expressivity 2, AAC 48k) — offline voices.
   Manifest is written by scripts/generate-tts.mjs; missing entries fall back to the browser voice. */
var NORM_TTS={};
Object.keys(manifest).forEach(function(k){NORM_TTS[k.replace(/\s+/g," ").trim()]=manifest[k]});
var ttsAudio=null;
/* TTS + tap-to-speak binding (defined here, used everywhere) */
var esVoice=null;
function pickEsVoice(){var vs=("speechSynthesis" in window)?speechSynthesis.getVoices():[];
 esVoice=vs.filter(function(v){return /^es/i.test(v.lang)})[0]||null}
if("speechSynthesis" in window){pickEsVoice();speechSynthesis.onvoiceschanged=pickEsVoice}
function speakSpanish(text,rate){
 var file=manifest[text]||NORM_TTS[String(text).replace(/\s+/g," ").trim()];
 if(file){
  try{
   if(!ttsAudio)ttsAudio=new Audio();
   try{speechSynthesis.cancel()}catch(e){}
   ttsAudio.pause();ttsAudio.src="tts/"+file;ttsAudio.playbackRate=rate||0.92;
   ttsAudio.onerror=function(){browserSpeak(text,rate)};
   var pr=ttsAudio.play();if(pr&&pr.catch)pr.catch(function(){browserSpeak(text,rate)});
   return;
  }catch(e){/* fall through to browser voice */}
 }
 browserSpeak(text,rate);
}
function browserSpeak(text,rate){
 if(!("speechSynthesis" in window)){toast("Speech isn't available in this browser");return}
 try{speechSynthesis.cancel();var u=new SpeechSynthesisUtterance(text);u.lang="es-ES";u.rate=rate||0.85;
  if(!esVoice)pickEsVoice();if(esVoice)u.voice=esVoice;speechSynthesis.speak(u)}catch(e){toast("Speech isn't available in this browser")}
}
function bindSay(root){
 $$("[data-say]",root).forEach(function(b){
  if(b._sayBound)return;b._sayBound=1;
  b.addEventListener("click",function(ev){ev.stopPropagation();speakSpanish(b.dataset.say||b.textContent.trim())})});
}

export {bindSay, pickEsVoice, speakSpanish};
