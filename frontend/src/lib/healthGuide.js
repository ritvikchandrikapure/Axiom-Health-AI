// Educational helpers only. No clinical interpretation or triage score.
export const reportTerms = [
  { name: 'CBC', en: 'A group of tests that measures blood cells and related components.', hi: 'खून की कोशिकाओं और उनसे जुड़े घटकों की जाँच का समूह।', url: 'https://medlineplus.gov/lab-tests/complete-blood-count-cbc/' },
  { name: 'Hemoglobin (Hb)', en: 'Measures the oxygen-carrying protein in red blood cells.', hi: 'लाल रक्त कोशिकाओं में ऑक्सीजन ले जाने वाले प्रोटीन की मात्रा।', url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/' },
  { name: 'Reference range', en: 'The comparison interval printed by the laboratory. It can differ across labs and patient groups.', hi: 'लैब द्वारा दिया गया तुलना का अंतराल। यह अलग लैब और मरीज समूहों में बदल सकता है।', url: 'https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/' },
  { name: 'WBC', en: 'White blood cell count, one component of a CBC.', hi: 'सफेद रक्त कोशिकाओं की संख्या, CBC का एक हिस्सा।', url: 'https://medlineplus.gov/lab-tests/complete-blood-count-cbc/' },
  { name: 'Platelets', en: 'Blood cell fragments involved in clotting, measured in a CBC.', hi: 'रक्त के थक्के बनने में मदद करने वाले कोशिका अंश, जिनकी CBC में जाँच होती है।', url: 'https://medlineplus.gov/lab-tests/complete-blood-count-cbc/' },
];
export const departments = [
  { id: 'general', en: 'General / family medicine', hi: 'सामान्य / पारिवारिक चिकित्सा', match: /general (medicine|physician|practice)|family (medicine|physician)|internal medicine|primary care/i },
  { id: 'skin', en: 'Skin care (dermatology)', hi: 'त्वचा रोग विशेषज्ञ', match: /dermatolog|skin/i },
  { id: 'eye', en: 'Eye care (ophthalmology)', hi: 'नेत्र रोग विशेषज्ञ', match: /ophthalmolog|eye/i },
  { id: 'child', en: 'Child care (pediatrics)', hi: 'बाल रोग विशेषज्ञ', match: /p(ae|e)diatr|child/i },
  { id: 'bones', en: 'Bones and joints (orthopedics)', hi: 'हड्डी और जोड़ विशेषज्ञ', match: /ortho(pae|pe)d|orthopaed|orthoped/i },
  { id: 'dental', en: 'Dental care', hi: 'दंत चिकित्सा', match: /dentist|dental|dentistry/i },
  { id: 'ent', en: 'Ear, nose and throat (ENT)', hi: 'कान, नाक और गला विशेषज्ञ', match: /\bent\b|otolaryng/i },
  { id: 'women', en: 'Gynecology / obstetrics', hi: 'स्त्री रोग / प्रसूति विशेषज्ञ', match: /gyn(ae|e)colog|obstetric/i },
];
export function filterDepartment(doctors, department) {
  const entry = departments.find((d) => d.id === department);
  if (!entry || !Array.isArray(doctors)) return [];
  return doctors.filter((d) => typeof d?.specialty === 'string' && entry.match.test(d.specialty));
}
export function comparePrintedRange(value, low, high) {
  const strings = [value, low, high].map((x) => String(x ?? '').trim());
  if (strings.some((x) => !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(x))) return null;
  const [v, l, h] = strings.map(Number);
  if (![v,l,h].every(Number.isFinite) || l > h) return null;
  return v < l ? 'below' : v > h ? 'above' : 'within';
}
