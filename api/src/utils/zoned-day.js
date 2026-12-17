'use strict';

/*
 * Calendar days in the shop's time zone.
 *
 * The API server runs in UTC, so "midnight" on the server is 6 PM in Mexico
 * City: a dashboard built from server-clock days rolled over to tomorrow at
 * 6 PM. These helpers find the real instant a shop's day, week, month or year
 * starts, whatever clock the server keeps.
 */

const FALLBACK_ZONE = 'America/Mexico_City';

function validZone(zone) {
  if (!zone || typeof zone !== 'string') return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch (e) {
    return null;
  }
}

// The zone's wall-clock fields at an instant.
function wallClock(instant, zone) {
  const parts = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
  })
    .formatToParts(instant)
    .forEach((p) => {
      parts[p.type] = p.value;
    });
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(parts.year),
    month: Number(parts.month) - 1,
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: weekdays[parts.weekday],
  };
}

// How far the zone's wall clock is ahead of UTC at an instant, in ms.
function offsetAt(instant, zone) {
  const w = wallClock(instant, zone);
  const asUtc = Date.UTC(w.year, w.month, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

// The instant the zone's clock reads 00:00 on year/month/day (month 0-based;
// day may overflow, as with Date.UTC).
function startOfDay(year, month, day, zone) {
  const guess = Date.UTC(year, month, day);
  let instant = guess - offsetAt(new Date(guess), zone);
  // A second pass settles days where the offset changes (DST) near midnight.
  instant = guess - offsetAt(new Date(instant), zone);
  return new Date(instant);
}

/*
 * The dashboard's period buttons as instants: today and yesterday are whole
 * days; week (from Sunday), month and year run up to now.
 */
function periodRange(filter, zone, now = new Date()) {
  const tz = validZone(zone) || FALLBACK_ZONE;
  const w = wallClock(now, tz);
  const dayRange = (offset) => {
    const start = startOfDay(w.year, w.month, w.day + offset, tz);
    const next = startOfDay(w.year, w.month, w.day + offset + 1, tz);
    return { start_date: start, end_date: new Date(next.getTime() - 1) };
  };

  switch (String(filter || '').toLowerCase()) {
    case 'yesterday':
      return dayRange(-1);
    case 'week':
      return { start_date: startOfDay(w.year, w.month, w.day - w.weekday, tz), end_date: now };
    case 'month':
      return { start_date: startOfDay(w.year, w.month, 1, tz), end_date: now };
    case 'year':
      return { start_date: startOfDay(w.year, 0, 1, tz), end_date: now };
    case 'day':
    case 'today':
    default:
      return dayRange(0);
  }
}

/*
 * A branch's own zone. Branches saved before the zone was asked for carry the
 * schema default, India's; for a shop outside India that is not a choice
 * anyone made, so its country's main zone is used instead.
 */
function branchZone(branch) {
  if (!branch) return null;
  const zone = validZone(branch.time_zone);
  const country = require('./branch-country')(branch);
  const indiaDefault = /^Asia\/(Kolkata|Calcutta)$/.test(zone || '');
  if (zone && !(indiaDefault && country && country !== 'IN')) return zone;
  const countryZones = { IN: 'Asia/Kolkata', MX: 'America/Mexico_City' };
  return countryZones[country] || zone;
}

/*
 * A custom period picked on the dashboard: whole days from `from` to `to`
 * (YYYY-MM-DD, the shop's calendar), both included. One date alone, or the
 * same date twice, is that single day. Reversed dates are swapped. Returns
 * null when a date is missing or not a real date.
 */
function customRange(from, to, zone) {
  const tz = validZone(zone) || FALLBACK_ZONE;
  const parse = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const check = new Date(Date.UTC(y, mo, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo || check.getUTCDate() !== d) {
      return null;
    }
    return { y, mo, d, t: check.getTime() };
  };
  let a = parse(from);
  let b = parse(to) || a;
  if (!a) return null;
  if (b.t < a.t) [a, b] = [b, a];
  const start = startOfDay(a.y, a.mo, a.d, tz);
  const next = startOfDay(b.y, b.mo, b.d + 1, tz);
  return { start_date: start, end_date: new Date(next.getTime() - 1) };
}

module.exports = {
  FALLBACK_ZONE,
  validZone,
  branchZone,
  wallClock,
  startOfDay,
  periodRange,
  customRange,
};
