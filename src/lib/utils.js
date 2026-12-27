var $=function(id){return document.getElementById(id)};
var $$=function(sel,root){return Array.prototype.slice.call((root||document).querySelectorAll(sel))};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function norm(s){return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim()}
function todayStr(d){d=d||new Date();var p=function(n){return (n<10?"0":"")+n};return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())}
function addDays(base,n){var d=new Date(base+"T12:00:00");d.setDate(d.getDate()+n);return todayStr(d)}
function fmt(s){s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+":"+("0"+(s%60)).slice(-2)}
function shuffle(a,seed){var a=a.slice(),s=seed||Math.random()*1e9;function rnd(){s=(s*1103515245+12345)%2147483648;return s/2147483648}
 for(var i=a.length-1;i>0;i--){var j=Math.floor(rnd()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}return a}
function pick(a){return a[Math.floor(Math.random()*a.length)]}
var store={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},
 set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
function loadJSON(k,def){try{var v=JSON.parse(store.get(k)||"null");return v==null?def:v}catch(e){return def}}
function saveJSON(k,v){store.set(k,JSON.stringify(v))}


var toastTimer=null;
function toast(msg){var t=$("toast");if(!t)return;t.textContent=msg;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.remove("show")},3200)}

export {$, $$, addDays, esc, fmt, loadJSON, norm, pick, saveJSON, shuffle, store, toast, todayStr};
