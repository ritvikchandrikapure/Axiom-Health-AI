const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Allergy safety net: flags prescription items whose medicine name contains a recorded allergen
 * (or the reverse). Intentionally conservative string matching; it is a warning aid, not a drug database.
 */
export function findAllergyConflicts(items, allergies) {
  const out = [];
  for (const item of items) {
    const med = norm(item.medicine);
    for (const a of allergies) {
      const sub = norm(a.substance);
      if (sub.length < 3 || med.length < 3) continue;
      const tokens = med.split(' ');
      if (med.includes(sub) || sub.includes(med) || tokens.some((t) => t.length >= 4 && (sub.includes(t) || t.includes(sub)))) {
        out.push({ medicine: item.medicine, substance: a.substance, severity: a.severity, reaction: a.reaction });
      }
    }
  }
  return out;
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** { field: { from, to } } for the fields that actually changed. Used for amendment history. */
export function diffFields(before, after, fields) {
  const changes = {};
  for (const f of fields) if (f in after && !same(before[f], after[f])) changes[f] = { from: before[f] ?? null, to: after[f] };
  return changes;
}

export const AMENDABLE_FIELDS = ['chiefComplaint', 'vitals', 'diagnoses', 'notes', 'plan'];
export const rxNumber = (seq) => `RX-${String(seq).padStart(6, '0')}`;
