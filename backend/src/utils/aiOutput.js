import { z } from 'zod';

/** Pull the first balanced JSON object out of model text (tolerates code fences and chatter). */
export function extractJson(text) {
  const s = String(text ?? '').replace(/```(?:json)?/gi, '');
  const start = s.indexOf('{');
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(s.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}

// 0..1 as-is; 1 < x <= 100 is read as a percentage; anything else counts as 0 (unverified), the conservative choice.
const conf = z.preprocess((v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  if (n <= 1) return n;
  return n <= 100 ? n / 100 : 0;
}, z.number().min(0).max(1));
// One unreadable row must not discard the others; skipped rows are reported to the reviewer.
const lenient = (item, max) => z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => item.safeParse(x).success).slice(0, max) : []), z.array(item));
const str = (max) => z.string().trim().max(max);
const nullableStr = (max) => z.preprocess((v) => (v === '' || v === undefined ? null : v), z.string().trim().max(max).nullable()).catch(null);

const testRow = z.object({
  name: str(120).min(1), value: z.preprocess((v) => (v == null ? '' : String(v)), str(80)), unit: nullableStr(30), referenceRange: nullableStr(60),
  flag: z.enum(['normal', 'high', 'low', 'abnormal', 'unknown']).catch('unknown'), confidence: conf,
});
const medRow = z.object({ name: str(120).min(1), dosage: nullableStr(60), frequency: nullableStr(60), duration: nullableStr(60), confidence: conf });

export const extractionSchema = z.object({
  documentType: z.enum(['lab_report', 'prescription', 'imaging_report', 'discharge_summary', 'other']).catch('other'),
  reportDate: z.preprocess((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null), z.string().nullable()),
  sourceName: nullableStr(150),
  tests: lenient(testRow, 200),
  medications: lenient(medRow, 50),
  summary: str(1500).catch(''),
  overallConfidence: conf,
  warnings: lenient(str(300), 20),
});

const vitalNum = (min, max) => z.coerce.number().min(min).max(max).optional().catch(undefined);
export const noteDraftSchema = z.object({
  chiefComplaint: str(500).catch(''), notes: str(10000).catch(''), plan: str(4000).catch(''),
  vitals: z.object({
    systolic: vitalNum(40, 300), diastolic: vitalNum(20, 200), heartRate: vitalNum(20, 300), temperatureC: vitalNum(25, 45),
    spo2: vitalNum(40, 100), weightKg: vitalNum(0.3, 500), heightCm: vitalNum(20, 260), respiratoryRate: vitalNum(4, 80),
  }).catch({}),
  diagnoses: lenient(z.object({ description: str(200).min(2) }), 20),
  flags: lenient(str(300), 20),
});

export function parseExtraction(text) {
  const json = extractJson(text);
  if (!json) return { ok: false, error: 'The AI did not return readable structured data' };
  const parsed = extractionSchema.safeParse(json);
  if (!parsed.success) return { ok: false, error: 'The AI returned data in an unexpected shape' };
  const d = parsed.data;
  const skipped = ['tests', 'medications'].reduce((n, k) => n + Math.max(0, (Array.isArray(json[k]) ? json[k].length : 0) - d[k].length), 0);
  if (skipped) d.warnings = [...d.warnings, `${skipped} row(s) could not be read and were skipped. Check the original document.`];
  // The overall score can never exceed the weakest individual reading (conservative on purpose).
  const scores = [...d.tests.map((t) => t.confidence), ...d.medications.map((m) => m.confidence)];
  const overallConfidence = scores.length ? Math.min(d.overallConfidence, ...scores) : d.overallConfidence;
  return { ok: true, data: { ...d, overallConfidence } };
}

export function parseNoteDraft(text) {
  const json = extractJson(text);
  if (!json) return { ok: false, error: 'The AI did not return a readable draft' };
  const parsed = noteDraftSchema.safeParse(json);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: 'The AI returned a draft in an unexpected shape' };
}

export const confidenceBand = (c) => (c >= 0.85 ? 'high' : c >= 0.6 ? 'medium' : 'low');
