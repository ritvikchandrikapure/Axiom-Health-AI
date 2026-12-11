import { useEffect, useRef, useState } from 'react';
import { Card, CardHeader, CardBody } from '../../components/ui/index.js';
import { classifyVoice, voiceLanguages, voiceTopics, guideLink, incidentSummary } from '../../lib/emergencyVoice.js';

const copy={
 en:{title:'Voice emergency navigation', consent:'Allow browser speech recognition. Audio may be processed by the browser provider outside this app. Speak only a short command, not personal or medical details.', listen:'Listen once', stop:'Stop microphone', prompt:'Try “accident”, “heart attack”, “unconscious” or “call 112”.', call:'Call 112 now', guide:'Open first-aid guide', fallback:'If voice fails, use the call link or choose a guide manually. Do not wait for recognition.'},
 hi:{title:'आवाज़ से आपातकालीन सहायता', consent:'ब्राउज़र को आवाज़ पहचानने की अनुमति दें। आवाज़ ब्राउज़र प्रदाता के सर्वर पर जा सकती है। केवल छोटा आदेश बोलें, निजी या मेडिकल जानकारी नहीं।',listen:'एक बार सुनें',stop:'माइक बंद करें',prompt:'बोलें: दुर्घटना, हार्ट अटैक, बेहोश या 112।',call:'अभी 112 पर कॉल करें',guide:'प्राथमिक सहायता गाइड खोलें',fallback:'आवाज़ काम न करे तो कॉल लिंक या गाइड चुनें। इंतज़ार न करें।'},
 mr:{title:'आवाजाद्वारे आपत्कालीन मदत',consent:'ब्राउझरला आवाज ओळखण्याची परवानगी द्या. आवाज ब्राउझर प्रदात्याच्या सर्व्हरवर जाऊ शकतो. फक्त छोटा आदेश बोला, वैयक्तिक किंवा वैद्यकीय माहिती नको.',listen:'एकदा ऐका',stop:'माइक बंद करा',prompt:'बोला: अपघात, हृदयविकार, बेशुद्ध किंवा 112.',call:'आत्ता 112 वर कॉल करा',guide:'प्रथमोपचार मार्गदर्शक उघडा',fallback:'आवाज काम करत नसल्यास कॉल लिंक किंवा मार्गदर्शक निवडा. वाट पाहू नका.'}
};
const button='min-h-12 rounded-xl border border-line px-4 py-3 text-sm font-semibold disabled:opacity-50';
const input='w-full min-h-12 rounded-xl border border-line bg-transparent p-3 text-sm';
export default function EmergencyVoice(){
 const [lang,setLang]=useState('en'),[consent,setConsent]=useState(false),[listening,setListening]=useState(false),[status,setStatus]=useState(''),[topic,setTopic]=useState('unknown'),[responsiveness,setResponsiveness]=useState('Unknown'),[breathing,setBreathing]=useState('Unknown'),[location,setLocation]=useState(''),[showNotes,setShowNotes]=useState(false);
 const current=useRef(null), timeout=useRef(null);
 const c=copy[lang], Speech=typeof window!=='undefined'&&(window.SpeechRecognition||window.webkitSpeechRecognition);
 function abort(){const r=current.current;current.current=null;clearTimeout(timeout.current);if(r){r.onresult=r.onerror=r.onend=null;try{r.abort();}catch{}}}
 function stop(message='Microphone stopped.'){abort();setListening(false);setStatus(message);}
 useEffect(()=>{const hide=()=>{if(document.hidden)stop('Microphone stopped when page became hidden.');};const pagehide=()=>stop();document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pagehide);return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pagehide);abort();};},[]);
 function listen(){
  if(!Speech||!consent||current.current)return;
  let r;
  try{r=new Speech();current.current=r;r.lang=voiceLanguages[lang];r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
   r.onresult=e=>{if(current.current!==r)return;const result=e.results?.[e.resultIndex??0];if(!result?.isFinal)return;const match=classifyVoice(result[0]?.transcript);setTopic(match.topic);setShowNotes(false);stop(match.ambiguous?'Multiple situations heard. Choose a guide manually. Call 112 if urgent.':match.urgent?'Possible emergency command heard. Call 112 now. Check the selected guide. No call was placed.':'Command not recognized. This does not mean it is safe. Call 112 if urgent or select a guide.');};
   r.onerror=()=>{if(current.current===r)stop('Voice unavailable or permission denied. Use manual controls; do not wait.');};
   r.onend=()=>{if(current.current===r)stop('Listening ended. Use manual controls if needed.');};
   setListening(true);setStatus('Listening for one short command…');r.start();timeout.current=setTimeout(()=>{if(current.current===r)stop('Voice timed out. Use the call link or manual guide.');},12000);
  }catch{stop('Unable to start microphone. Use manual controls.');}
 }
 const notes=incidentSummary({topic,responsiveness,breathing,location});
 return <Card><CardHeader title={c.title} description="Optional voice navigation, not diagnosis or automatic dispatch."/><CardBody className="space-y-4">
  <a href="tel:112" onClick={()=>stop()} className="flex min-h-14 items-center justify-center rounded-xl bg-red-700 px-4 py-3 font-bold text-white">{c.call}</a>
  <label className="block space-y-1 text-sm font-semibold">Language / भाषा<select className={input} value={lang} onChange={e=>{stop();setConsent(false);setLang(e.target.value);}}><option value="en">English</option><option value="hi">हिंदी</option><option value="mr">मराठी</option></select></label>
  <p className="text-sm">{c.prompt}</p>
  <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)stop();}}/>{c.consent}</label>
  <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={!Speech||!consent||listening} onClick={listen}>{c.listen}</button><button type="button" className={button} disabled={!listening} onClick={()=>stop()}>{c.stop}</button></div>
  <p role="status" className="break-words text-sm text-ink-muted">{!Speech?'Speech recognition is not supported in this browser. ':''}{status} {c.fallback}</p>
  <label className="block space-y-1 text-sm font-semibold">Choose / verify situation<select className={input} value={topic} onChange={e=>{setTopic(e.target.value);setShowNotes(false);}}>{Object.entries(voiceTopics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  <a className="block rounded-xl border border-line p-3 text-center font-semibold text-brand" href={guideLink(lang,topic)} onClick={()=>stop()}>{c.guide}</a>
  <details className="rounded-xl border border-line p-3" onToggle={e=>{if(!e.currentTarget.open)setShowNotes(false);}}><summary className="cursor-pointer font-semibold">Optional notes for emergency operator</summary><div className="mt-3 space-y-3"><p className="text-sm text-ink-muted">Call first. Read these notes to the operator. Nothing is saved or sent.</p>
   <label className="block text-sm">Responsiveness<select className={input} value={responsiveness} onChange={e=>{setResponsiveness(e.target.value);setShowNotes(false);}}>{['Unknown','Responds','Does not respond'].map(v=><option key={v}>{v}</option>)}</select></label>
   <label className="block text-sm">Breathing<select className={input} value={breathing} onChange={e=>{setBreathing(e.target.value);setShowNotes(false);}}>{['Unknown','Normal breathing','Not normal / only gasping'].map(v=><option key={v}>{v}</option>)}</select></label>
   <label className="block text-sm">Location / landmark<input className={input} value={location} maxLength={200} autoComplete="off" onChange={e=>{setLocation(e.target.value);setShowNotes(false);}}/></label>
   <div className="flex flex-wrap gap-2"><button className={button} type="button" onClick={()=>setShowNotes(true)}>Prepare notes</button><button className={button} type="button" onClick={()=>{stop();setLocation('');setTopic('unknown');setResponsiveness('Unknown');setBreathing('Unknown');setShowNotes(false);}}>Clear notes</button></div>
   {showNotes&&<pre className="whitespace-pre-wrap break-words rounded-xl border border-line p-3 text-sm">{notes}</pre>}
  </div></details>
 </CardBody></Card>;
}
