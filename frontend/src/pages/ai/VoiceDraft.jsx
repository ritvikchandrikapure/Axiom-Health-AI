import { useEffect, useRef, useState } from 'react';
import { classifyVoice, voiceLanguages } from '../../lib/emergencyVoice.js';

// Optional general-health dictation. No automatic chat submission or audio upload to AXIOM.
export default function VoiceDraft({ disabled, onDraft }) {
 const [lang,setLang]=useState('en'),[consent,setConsent]=useState(false),[active,setActive]=useState(false),[status,setStatus]=useState('');
 const recognition=useRef(null),timer=useRef(null);
 const Speech=typeof window!=='undefined'&&(window.SpeechRecognition||window.webkitSpeechRecognition);
 function cleanup(){const r=recognition.current;recognition.current=null;clearTimeout(timer.current);if(r){r.onresult=r.onerror=r.onend=null;try{r.abort();}catch{}}}
 function stop(text='Microphone stopped.'){cleanup();setActive(false);setStatus(text);}
 useEffect(()=>{const hide=()=>{if(document.hidden)stop();};const pagehide=()=>stop();document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pagehide);return()=>{cleanup();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pagehide);};},[]);
 useEffect(()=>{if(disabled)stop();},[disabled]);
 function start(){if(disabled||!consent||!Speech||recognition.current)return;try{
  const r=new Speech();recognition.current=r;r.lang=voiceLanguages[lang];r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
  r.onresult=e=>{if(recognition.current!==r)return;const result=e.results?.[e.resultIndex??0];if(!result?.isFinal)return;const text=String(result[0]?.transcript??'').trim().slice(0,4000);if(!text){stop('No text recognized. Type your question instead.');return;}if(classifyVoice(text).urgent){stop('Possible emergency words heard. Call 112 if urgent; do not wait for AI. Nothing sent.');return;}onDraft(text);stop('Draft prepared. Review the text, acknowledge AI data sharing and send manually.');};
  r.onerror=()=>{if(recognition.current===r)stop('Speech recognition unavailable. Type instead.');};r.onend=()=>{if(recognition.current===r)stop('Listening ended.');};setActive(true);setStatus('Listening…');r.start();timer.current=setTimeout(()=>{if(recognition.current===r)stop('Listening timed out. Type instead.');},15000);
 }catch{stop('Unable to start microphone. Type instead.');}}
 return <details className="mb-3 rounded-xl border border-line p-3" onToggle={e=>{if(!e.currentTarget.open)stop();}}><summary className="cursor-pointer text-sm font-semibold">Voice question (optional, non-emergency only)</summary><div className="mt-2 space-y-2 text-sm">
 <p>Dictation may use your browser’s speech service. Never speak patient details.</p><a className="font-semibold text-danger underline" href="tel:112" onClick={()=>stop()}>Emergency? Call 112</a>
 <label className="block">Voice language <select value={lang} className="rounded border border-line bg-surface p-2" disabled={disabled||active} onChange={e=>{setLang(e.target.value);setConsent(false);}}><option value="en">English</option><option value="hi">हिंदी</option><option value="mr">मराठी</option></select></label>
 <label className="flex items-start gap-2"><input type="checkbox" checked={consent} disabled={disabled} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)stop();}}/>I agree to optional browser speech recognition.</label>
 <div className="flex flex-wrap gap-2"><button className="min-h-11 rounded-lg border border-line px-3 disabled:opacity-50" type="button" disabled={!Speech||disabled||active||!consent} onClick={start}>Dictate a question</button><button className="min-h-11 rounded-lg border border-line px-3 disabled:opacity-50" type="button" disabled={!active} onClick={()=>stop()}>Stop</button></div><p role="status" className="text-xs text-ink-muted">{!Speech?'Voice is not supported here. Type instead. ':''}{status}</p>
 </div></details>;
}
