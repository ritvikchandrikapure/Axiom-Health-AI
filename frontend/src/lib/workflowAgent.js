// Navigation intent only. This is not a symptom checker and never determines that someone is safe.
export const TASKS = Object.freeze({
  appointments: {label:'View upcoming appointments', path:'/patient/appointments', permission:'self:appointments:manage', read:true},
  doctors: {label:'Browse clinic doctors', path:'/patient/appointments', permission:'self:appointments:manage', read:true},
  followups: {label:'View pending follow-ups', path:'/patient/care-plan', permission:'self:records:read', read:true},
  reports: {label:'Check report review status', path:'/patient/care-plan', permission:'self:records:read', read:true},
  booking: {label:'Open appointment booking or changes', path:'/patient/appointments', permission:'self:appointments:manage'},
  report_help: {label:'Open report terminology assistance', path:'/patient/care-plan', permission:'self:records:read'},
  preventive: {label:'Open preventive healthcare', path:'/patient/preventive', permission:'self:records:read'},
  family: {label:'Open family safety', path:'/patient/family-safety', permission:'self:records:read'},
  connected: {label:'Open connected healthcare services', path:'/patient/connected', permission:'self:records:read'},
});
const emergency = /\b(?:sos|112|108|ambulance|accident|heart\s*attack|cardiac arrest|chest (?:pain|pressure|tightness)|unconscious|behosh|behos|not breathing|can[’']?t breathe|cannot breathe|difficulty breathing|stroke|severe bleeding|overdose|suicid\w*|kill myself|self.harm|seene? (?:me|mein|mai) dard|saans (?:nahi|nhi|nahin)|sans (?:nahi|nhi))\b|आपात|बेहोश|अपघात|दिल का दौरा|हृदयविकाराचा झटका|सीने में दर्द|छातीत दुख|स[ााँं]+स नहीं|श्वास घेत|खून नहीं रुक|आत्महत्या/i;
const rules = [
  ['booking', /\b(?:book|reschedule|cancel|booking|cancelation|cancellation)\b|बुक|रद्द/i],
  ['followups', /follow[ -]?ups?|फॉलो.?अप|पुनर्भेट/i],
  ['report_help', /(?:explain|meaning|samjha|समझा|अर्थ).*(?:report|cbc|hemoglobin|रिपोर्ट|अहवाल)|(?:report|cbc|hemoglobin|रिपोर्ट|अहवाल).*(?:explain|meaning|samjha|समझा|अर्थ)/i],
  ['reports', /\breports?\b|रिपोर्ट|अहवाल/i],
  ['appointments', /\bappointments?\b|अपॉइंटमेंट|अपॉइंटमेन्ट|भेटी/i],
  ['doctors', /\b(?:doctors?|speciality|specialty|directory)\b|डॉक्टर|विशेषज्ञ/i],
  ['preventive', /\b(?:reminders?|vaccination|health tracking)\b|टीका|लसीकरण/i],
  ['family', /family safety|safety check|trusted contact|परिवार सुरक्षा/i],
  ['connected', /\b(?:pharmacy|lab test|home sample|insurance|beds?)\b|फार्मेसी|बीमा/i],
];
export function planWorkflow(input) {
  const text = String(input ?? '').trim();
  if (!text || text.length > 300) return {kind:'unknown'};
  if (emergency.test(text)) return {kind:'emergency'};
  const matches = rules.filter(([, pattern])=>pattern.test(text)).map(([key])=>key);
  // Explicit booking is navigation only; a report explanation is not personal report interpretation.
  if (matches.includes('booking') && matches.every(x=>['booking','appointments','doctors'].includes(x))) return {kind:'task',tool:'booking'};
  if (matches.includes('report_help') && matches.every(x=>['report_help','reports'].includes(x))) return {kind:'task',tool:'report_help'};
  return matches.length === 1 ? {kind:'task',tool:matches[0]} : {kind:'unknown'};
}
