import {$} from "./utils.js";
var PERSONS=["yo","tú","él / ella / usted","nosotros/as","vosotros/as","ellos/ellas/ustedes"];
var VERBS=["hablar","comer","vivir","estudiar","trabajar","viajar","comprar","vender","aprender","escribir","salir","tener","poder","querer","saber","conocer","poner","venir","decir","hacer","ver","dar","preferir","sentir","volver","jugar","empezar","encontrar","pedir","seguir","dormir","contar","mostrar","traer","oír","ser","estar","ir","buscar","llegar","pensar","cerrar","recordar","esperar","cocinar","bailar","leer"];
var PRESENT_FULL={
 ser:["soy","eres","es","somos","sois","son"],estar:["estoy","estás","está","estamos","estáis","están"],
 ir:["voy","vas","va","vamos","vais","van"],tener:["tengo","tienes","tiene","tenemos","tenéis","tienen"],
 venir:["vengo","vienes","viene","venimos","venís","vienen"],poder:["puedo","puedes","puede","podemos","podéis","pueden"],
 querer:["quiero","quieres","quiere","queremos","queréis","quieren"],saber:["sé","sabes","sabe","sabemos","sabéis","saben"],
 ver:["veo","ves","ve","vemos","veis","ven"],dar:["doy","das","da","damos","dáis","dan"],
 decir:["digo","dices","dice","decimos","decís","dicen"],oír:["oigo","oyes","oye","oímos","oís","oyen"],
 hacer:["hago","haces","hace","hacemos","hacéis","hacen"]};
var PRESENT_PARTIAL={conocer:{0:"conozco"},salir:{0:"salgo"},poner:{0:"pongo"},traer:{0:"traigo"},
 empezar:{0:"empiezo"},buscar:{0:"busco"},llegar:{0:"llego"},seguir:{0:"sigo"}};
/* stem changes in present: stressed forms (0,1,2,5) unless "all" */
var STEM_E_IE={preferir:1,querer:1,sentir:1,empezar:1,pensar:1,cerrar:1};
var STEM_O_UE={poder:1,volver:1,encontrar:1,dormir:1,contar:1,mostrar:1,recordar:1};
var STEM_E_I={pedir:1,seguir:1,decir:1};
function replaceLast(s,from,to){var i=s.lastIndexOf(from);return i<0?s:s.slice(0,i)+to+s.slice(i+from.length)}
function stemChange(verb,stem,idx,tense){
 var stressed=[0,1,2,5].indexOf(idx)>=0;
 if(tense==="present"&&stressed){
  /* replace the LAST stem vowel (the one next to the ending): preferir -> prefiero, not priefero */
  if(STEM_E_I[verb])return replaceLast(stem,"e","i");
  if(STEM_E_IE[verb])return replaceLast(stem,"e","ie");
  if(STEM_O_UE[verb])return replaceLast(stem,"o","ue");
  if(verb==="jugar")return replaceLast(stem,"u","ue");
 }
 return stem;
}
var PRET_FULL={
 ser:["fui","fuiste","fue","fuimos","fuisteis","fueron"],ir:["fui","fuiste","fue","fuimos","fuisteis","fueron"],
 dar:["di","diste","dio","dimos","disteis","dieron"],estar:["estuve","estuviste","estuvo","estuvimos","estuvisteis","estuvieron"],
 tener:["tuve","tuviste","tuvo","tuvimos","tuvisteis","tuvieron"],poder:["pude","pudiste","pudo","pudimos","pudisteis","pudieron"],
 poner:["puse","pusiste","puso","pusimos","pusisteis","pusieron"],saber:["supe","supiste","supo","supimos","supisteis","supieron"],
 querer:["quise","quisiste","quiso","quisimos","quisisteis","quisieron"],hacer:["hice","hiciste","hizo","hicimos","hicisteis","hicieron"],
 venir:["vine","viniste","vino","vinimos","vinisteis","vinieron"],decir:["dije","dijiste","dijo","dijimos","dijisteis","dijeron"],
 traer:["traje","trajiste","trajo","trajimos","trajisteis","trajeron"],oír:["oí","oíste","oyó","oímos","oísteis","oyeron"]};
var PRET_3={dormir:{2:"durmió",5:"durmieron"},pedir:{2:"pidió",5:"pidieron"},seguir:{2:"siguió",5:"siguieron"},
 preferir:{2:"prefirió",5:"prefirieron"},sentir:{2:"sintió",5:"sintieron"}};
var IMPF_FULL={ser:["era","eras","era","éramos","erais","eran"],ir:["iba","ibas","iba","íbamos","ibais","iban"],
 ver:["veía","veías","veía","veíamos","veíais","veían"]};
var FUT_STEM={tener:"tendr",poder:"podr",salir:"saldr",poner:"pondr",hacer:"har",decir:"dir",venir:"vendr",saber:"sabr",querer:"querr"};
var SUBJ_FULL={ser:["sea","seas","sea","seamos","seáis","sean"],estar:["esté","estés","esté","estemos","estéis","estén"],
 ir:["vaya","vayas","vaya","vayamos","vayáis","vayan"],saber:["sepa","sepas","sepa","sepamos","sepáis","sepan"],
 dar:["dé","des","dé","demos","deis","den"]};
function orthBeforeE(stem,verb){ /* -car/-gar/-zar spelling before e (subjunctive, preterite yo) */
 if(/(car|gar)$/.test(verb)){if(/c$/.test(stem))stem=stem.slice(0,-1)+"qu";else if(/g$/.test(stem))stem=stem+"u"}
 else if(/zar$/.test(verb)&&/z$/.test(stem))stem=stem.slice(0,-1)+"c";
 return stem;
}
function conjugate(verb,tense,idx){
 var type=verb.slice(-2),stem=verb.slice(0,-2),form;
 if(tense==="present"&&PRESENT_FULL[verb])return PRESENT_FULL[verb][idx];
 if(tense==="preterite"&&PRET_FULL[verb])return PRET_FULL[verb][idx];
 if(tense==="imperfect"&&IMPF_FULL[verb])return IMPF_FULL[verb][idx];
 if(tense==="subjunctive"&&SUBJ_FULL[verb])return SUBJ_FULL[verb][idx];
 if(tense==="preterite"&&PRET_3[verb]&&PRET_3[verb][idx]!==undefined)return PRET_3[verb][idx];
 if(tense==="future"||tense==="conditional"){
  var bst=FUT_STEM[verb]||verb;
  var endF=tense==="future"?["é","ás","á","emos","éis","án"]:["ía","ías","ía","íamos","íais","ían"];
  return bst+endF[idx];
 }
 if(tense==="subjunctive"){
  var yo=conjugate(verb,"present",0);
  var sstem;
  var stressedChange=STEM_E_IE[verb]||STEM_O_UE[verb]||verb==="jugar";
  if(idx===3||idx===4){
   if(STEM_E_IE[verb]&&type==="ir")sstem=replaceLast(stem,"e","i");       /* prefiramos, sintamos */
   else if(STEM_O_UE[verb]&&type==="ir")sstem=replaceLast(stem,"o","u"); /* durmamos */
   else if(stressedChange)sstem=stem;                                    /* queramos, podamos, pensemos */
   else sstem=/o$/.test(yo)?yo.slice(0,-1):stem;
  }
  else sstem=/o$/.test(yo)?yo.slice(0,-1):stem;
  if(type==="ar")sstem=orthBeforeE(sstem,verb);
  var ends=type==="ar"?["e","es","e","emos","éis","en"]:["a","as","a","amos","áis","an"];
  return sstem+ends[idx];
 }
 /* regular present / preterite / imperfect */
 var ends;
 if(tense==="present")ends=type==="ar"?["o","as","a","amos","áis","an"]:type==="er"?["o","es","e","emos","éis","en"]:["o","es","e","imos","ís","en"];
 else if(tense==="preterite")ends=type==="ar"?["é","aste","ó","amos","asteis","aron"]:["í","iste","ió","imos","isteis","ieron"];
 else ends=type==="ar"?["aba","abas","aba","ábamos","abais","aban"]:["ía","ías","ía","íamos","íais","ían"];
 var st=stemChange(verb,stem,idx,tense);
 if(tense==="preterite"&&idx===0&&type==="ar")st=orthBeforeE(st,verb);
 form=st+ends[idx];
 if(tense==="present"&&PRESENT_PARTIAL[verb]&&PRESENT_PARTIAL[verb][idx])return PRESENT_PARTIAL[verb][idx];
 return form;
}
var TENSE_NAMES={present:"Present",preterite:"Preterite (past)",imperfect:"Imperfect (past habit)",
 future:"Future",conditional:"Conditional",subjunctive:"Present subjunctive (wishes)"};

export {PERSONS, TENSE_NAMES, VERBS, conjugate};
