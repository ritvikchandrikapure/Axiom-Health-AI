// Navigation only: never diagnose, place a call, or send an alert from a transcript.
export const voiceLanguages = Object.freeze({ en:'en-IN', hi:'hi-IN', mr:'mr-IN' });
export const voiceTopics = Object.freeze({
  unresponsive:'Unresponsive person', chest:'Possible chest / heart emergency', accident:'Accident / heavy bleeding', unknown:'Not specified'
});
const patterns = {
  call: /\b(?:112|one one two|sos|ambulance|emergency|help)\b|मदद|मदती|एम्बुलेंस|अॅम्ब्युलन्स|रुग्णवाहिका|आपत्काल|आपातकाल|\b(?:madad|bachao)\b/iu,
  unresponsive: /\b(?:unconscious|unresponsive|collapsed|not breathing|behosh|behos|saans nahi)\b|बेहोश|बेशुद्ध|साँस नहीं|सांस नहीं|श्वास नाही|शुद्धीत नाही/iu,
  chest: /\b(?:heart attack|chest pain|seene mein dard|seene me dard|heartattract)\b|हार्ट अटैक|सीने में दर्द|छाती में दर्द|छातीत दुख|हृदयविकार/iu,
  accident: /\b(?:accident|bleeding|crash|khoon|khun)\b|दुर्घटना|एक्सीडेंट|अपघात|खून|रक्तस्राव/iu
};
export function classifyVoice(value) {
  const text=String(value??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}]+/gu,' ').trim().slice(0,1000);
  const matches=['unresponsive','chest','accident'].filter(k=>patterns[k].test(text));
  return {topic:matches.length===1?matches[0]:'unknown', urgent:matches.length>0||patterns.call.test(text), ambiguous:matches.length>1};
}
export function guideLink(language,topic) {
  const l=Object.hasOwn(voiceLanguages,language)?language:'en';
  const t=['unresponsive','chest','accident'].includes(topic)?topic:'';
  // Hash only: no private data or query parameters in the offline cache key.
  return `/emergency-offline/index.html#${l}${t?'/'+t:''}`;
}
export function incidentSummary({topic, responsiveness, breathing, location}={}) {
  const allowedResponse=['Responds','Does not respond','Unknown'];
  const allowedBreathing=['Normal breathing','Not normal / only gasping','Unknown'];
  const safe=(v,allowed)=>allowed.includes(v)?v:'Unknown';
  const where=String(location??'').replace(/[\r\n\u0000-\u001f]+/g,' ').trim().slice(0,200);
  return ['Emergency call notes — caller observations, not a diagnosis',`Situation: ${Object.hasOwn(voiceTopics,topic)?voiceTopics[topic]:voiceTopics.unknown}`,`Responsiveness: ${safe(responsiveness,allowedResponse)}`,`Breathing: ${safe(breathing,allowedBreathing)}`,`Location / landmark: ${where||'Tell the operator your location'}`,'No call or dispatch is confirmed by this application.'].join('\n');
}
