import { languages, topicIds, selectGuide, localVoice } from './content.js';
import { CACHE_NAME, PUBLIC_FILES } from './offline-policy.js';
const $ = id => document.getElementById(id);
const language = $('language'), topic = $('topic');
let speaking = null;
function stopVoice(){if ('speechSynthesis' in window) window.speechSynthesis.cancel();speaking=null;$('voiceStatus').textContent='';}
function render(){
  stopVoice();
  const l = languages[language.value] ?? languages.en;
  document.documentElement.lang = l.lang;
  for (const k of ['heading','call','warning','topicLabel','disclaimer']) $(k).textContent = l[k];
  for (const id of topicIds) topic.querySelector(`option[value="${id}"]`).textContent = l.topics[id].title;
  const g=selectGuide(language.value,topic.value);
  $('guideTitle').textContent=g.title;
  $('steps').replaceChildren(...g.steps.map(step=>{const li=document.createElement('li');li.textContent=step;return li;}));
}
language.addEventListener('change',render);topic.addEventListener('change',render);
$('stop').addEventListener('click',stopVoice);
$('speak').addEventListener('click',()=>{
  stopVoice();
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {$('voiceStatus').textContent='Voice not supported. Read the visible guide.';return;}
  const voice = localVoice(speechSynthesis.getVoices(),language.value);
  if (!voice) {$('voiceStatus').textContent='No matching local voice installed. Read the guide. / स्थानीय आवाज़ उपलब्ध नहीं / स्थानिक आवाज उपलब्ध नाही.';return;}
  const g=selectGuide(language.value,topic.value);
  const utterance=new SpeechSynthesisUtterance([g.title,...g.steps].join(' '));
  utterance.voice=voice;utterance.lang=voice.lang;speaking=utterance;
  utterance.onend=()=>{if(speaking===utterance){speaking=null;$('voiceStatus').textContent='Playback finished.';}};
  utterance.onerror=()=>{if(speaking===utterance){speaking=null;$('voiceStatus').textContent='Voice unavailable. Read the visible guide.';}};
  speechSynthesis.speak(utterance);$('voiceStatus').textContent='Reading public guide. Stop playback when speaking to the emergency operator.';
});
window.addEventListener('pagehide',stopVoice);
const base=new URL('./',location.href);
async function saved(){
  if(!('caches' in window)||!('serviceWorker' in navigator))return false;
  const reg=await navigator.serviceWorker.getRegistration(base.href);
  if(!reg?.active || reg.scope!==base.href || !(await caches.has(CACHE_NAME)))return false;
  const cache=await caches.open(CACHE_NAME);
  return (await Promise.all(PUBLIC_FILES.map(f=>cache.match(new URL(f,base).href)))).every(Boolean);
}
async function showSaved(){if(await saved())$('offlineStatus').textContent='Public guide saved in this browser. Bookmark this exact page and test it offline before relying on it. Browser storage can be cleared.';}
$('save').addEventListener('click',async()=>{
  const b=$('save');b.disabled=true;$('offlineStatus').textContent='Preparing public guide…';
  try{
    if(!window.isSecureContext||!('serviceWorker' in navigator)||!('caches' in window))throw new Error('unsupported');
    await navigator.serviceWorker.register(new URL('sw.js',base),{scope:base.href,type:'module',updateViaCache:'none'});
    // Bounded polling; a successful registration alone is not proof assets are cached.
    let ready=false;
    for(let i=0;i<40;i++){if(await saved()){ready=true;break;}await new Promise(r=>setTimeout(r,250));}
    if(!ready)throw new Error('not ready');
    await showSaved();
  }catch{$('offlineStatus').textContent='Offline guide not verified. Try online on HTTPS or localhost, or use the printed guide. Do not rely on offline availability.';}finally{b.disabled=false;}
});
const [initialLanguage, initialTopic] = location.hash.slice(1).split('/');
if (Object.hasOwn(languages,initialLanguage)) language.value=initialLanguage;
if (topicIds.includes(initialTopic)) topic.value=initialTopic;
render();showSaved().catch(()=>{});
