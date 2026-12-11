/** Client mirror of backend/src/utils/slots.js#validateAvailability (parity-tested). */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (s) => typeof s === 'string' && TIME_RE.test(s);
const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function validateAvailability(windows, slotMinutes = 15) {
  const problems = [];
  for (const [i, w] of windows.entries()) {
    if (!Number.isInteger(w.day) || w.day < 0 || w.day > 6) problems.push(`Window ${i + 1}: invalid day`);
    if (!isTime(w.start) || !isTime(w.end)) { problems.push(`Window ${i + 1}: use HH:MM times`); continue; }
    if (minutesOf(w.end) <= minutesOf(w.start)) problems.push(`Window ${i + 1}: end must be after start`);
    else if (minutesOf(w.end) - minutesOf(w.start) < slotMinutes) problems.push(`Window ${i + 1}: shorter than one ${slotMinutes}-minute slot`);
  }
  for (let day = 0; day < 7; day++) {
    const list = windows.filter((w) => w.day === day && isTime(w.start) && isTime(w.end)).sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
    for (let i = 1; i < list.length; i++) if (minutesOf(list[i].start) < minutesOf(list[i - 1].end)) problems.push(`Overlapping windows on day ${day}`);
  }
  return problems;
}
