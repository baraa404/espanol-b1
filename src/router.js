import {renderFlashView} from "./features/flash.js";
import {renderPath} from "./features/path.js";
import {renderProgress} from "./features/progress.js";
import {refreshTtsOfflineStatus} from "./services/tts-offline.js";
import {refreshTracksOffline} from "./services/tracks-offline.js";
import {renderReadingList} from "./features/reading.js";
import {refreshGrammarLocks} from "./features/grammar.js";
import {state} from "./lib/state.js";
import {$, $$} from "./lib/utils.js";
var VIEWS={path:"view-path",lesson:"view-lesson",test:"view-test",flash:"view-flash",grammar:"view-grammar",reading:"view-reading",progress:"view-progress",settings:"view-settings"};
function showView(name){
 if(!VIEWS[name])name="path";
 if(state.audio)state.audio.pause();
 if("speechSynthesis" in window)try{speechSynthesis.cancel()}catch(e){}
 var changed=state.view!==name;
 state.view=name;
 for(var k in VIEWS)$(VIEWS[k]).classList.toggle("hidden",k!==name);
 $$(".navtab").forEach(function(b){var on=b.dataset.nav===name||(name==="lesson"&&b.dataset.nav==="path")||(name==="test"&&b.dataset.nav==="path")||(name==="settings"&&b.dataset.nav==="progress");
  b.classList.toggle("active",on);if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
 if(name==="path")renderPath();
 if(name==="reading")renderReadingList();
 if(name==="flash")renderFlashView();
 if(name==="grammar")refreshGrammarLocks();
 if(name==="progress")renderProgress();
 if(name==="settings"){refreshTtsOfflineStatus();refreshTracksOffline()}
 if(changed&&VIEWS[name]){var v=$(VIEWS[name]);v.classList.remove("ios-enter");void v.offsetWidth;v.classList.add("ios-enter");}
 window.scrollTo(0,0);
}

export {showView};
