/**
 * Timezone-safe appointment slot maths using only Intl (no date library).
 * Working hours are stored as local wall-clock times ("10:00") and converted to real UTC instants
 * for the organization's time zone, including daylight-saving days.
 */
const DTF_CACHE = new Map();
const dtf = (tz) => {
  if (!DTF_CACHE.has(tz)) {
    DTF_CACHE.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  return DTF_CACHE.get(tz);
};

export function isValidTimeZone(tz) {
  try { dtf(tz); return true; } catch { return false; }
}

function offsetMinutes(utcMs, tz) {
  const p = Object.fromEntries(dtf(tz).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** "2026-07-01" + "09:00" in `tz` -> Date (UTC instant). */
export function zonedToUtc(dateStr, timeStr, tz) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = offsetMinutes(guess, tz);
  let utc = guess - first * 60000;
  const second = offsetMinutes(utc, tz);
  if (second !== first) utc = guess - second * 60000; // crossed a DST boundary
  return new Date(utc);
}

/** UTC instant -> "YYYY-MM-DD" as seen on the wall clock in `tz`. */
export function zonedDateString(date, tz) {
  const p = Object.fromEntries(dtf(tz).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Weekday (0=Sunday) of a calendar date string, independent of any time zone. */
export const weekdayOf = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

export const addDays = (dateStr, n) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (s) => typeof s === 'string' && TIME_RE.test(s);
const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Validates weekly availability windows: [{ day:0-6, start:"HH:MM", end:"HH:MM" }]. Returns a list of problems. */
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

/**
 * Slots for one local calendar date.
 * `booked` = [{ start: Date, end: Date }] of active appointments. A slot is unavailable if it overlaps any of them
 * or begins before now + minLeadMinutes.
 */
export function generateSlots({ date, windows, slotMinutes, tz, booked = [], now = new Date(), minLeadMinutes = 0 }) {
  const day = weekdayOf(date);
  const out = [];
  const step = slotMinutes * 60000;
  for (const w of windows.filter((x) => x.day === day)) {
    let cur = zonedToUtc(date, w.start, tz).getTime();
    const end = zonedToUtc(date, w.end, tz).getTime();
    for (; cur + step <= end; cur += step) {
      const s = new Date(cur); const e = new Date(cur + step);
      const taken = booked.some((b) => b.start < e && b.end > s);
      const tooSoon = cur < now.getTime() + minLeadMinutes * 60000;
      out.push({ start: s.toISOString(), end: e.toISOString(), available: !taken && !tooSoon });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
