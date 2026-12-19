/**
 * Dates and times, shown in the signed-in user's time zone.
 *
 * The backend stores and sends timestamps in UTC ("2026-11-26T06:11:03Z"). Calendar dates
 * ("2026-11-30": closing date, date of birth…) have no time and are shown as they are.
 * AuthContext calls setUserTimeZone(user.tz) after sign-in; without a user time zone the
 * browser's own zone is used.
 *
 *   formatDateTime(value)    "26 Nov 2026, 11:41"   (UTC timestamp → user's zone)
 *   formatDate(value)        "30 Nov 2026"          (calendar date as is; timestamp → day in user's zone)
 *   formatAny(value)         either of the above, by the shape of the value (list cells…)
 *   toDateInputValue(value)  "2026-11-30"           (for <input type="date">, in the user's zone)
 *   zonedToUtcISO(date, time)                       (a wall-clock date/time of the user's zone → UTC ISO)
 *   todayInUserZone()        "2026-11-26"
 *   TIME_ZONES               every IANA zone the browser knows (for the user's time zone field)
 */

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
let userTimeZone = null;

export const setUserTimeZone = (tz) => {
  userTimeZone = tz || null;
};
export const getUserTimeZone = () => userTimeZone || browserZone();

export const TIME_ZONES = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
})();

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const LOCALE = 'en-GB'; // "26 Nov 2026, 11:41": day first, 24-hour clock

const isDateOnly = (value) => typeof value === 'string' && DATE_ONLY.test(value);
const isDateTime = (value) => value instanceof Date || (typeof value === 'string' && DATE_TIME.test(value));

const toInstant = (value) => {
  if (value instanceof Date) return value;
  // A timestamp without an offset is UTC (that is how the backend stores it).
  const text = String(value);
  return new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text}Z`);
};

/** Wall-clock parts of an instant in a time zone. */
const partsIn = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
};

export const formatDateTime = (value, empty = '') => {
  if (value === null || value === undefined || value === '') return empty;
  if (isDateOnly(value)) return formatDate(value, empty);
  const date = toInstant(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: getUserTimeZone(), day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date);
};

export const formatDate = (value, empty = '') => {
  if (value === null || value === undefined || value === '') return empty;
  const options = { day: '2-digit', month: 'short', year: 'numeric' };
  if (isDateOnly(value)) {
    // A calendar date is the same day everywhere: format it without any zone conversion.
    const [y, m, d] = value.split('-').map(Number);
    return new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
  }
  const date = toInstant(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: getUserTimeZone() }).format(date);
};

/** Formats list / card values that are dates or timestamps; anything else is returned unchanged. */
export const formatAny = (value) => {
  if (isDateOnly(value)) return formatDate(value);
  if (isDateTime(value)) return formatDateTime(value);
  return value;
};

const pad = (n) => String(n).padStart(2, '0');

export const toDateInputValue = (value) => {
  if (!value) return '';
  if (isDateOnly(value)) return value;
  const date = toInstant(value);
  if (Number.isNaN(date.getTime())) return '';
  const p = partsIn(date, getUserTimeZone());
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

export const todayInUserZone = () => toDateInputValue(new Date());

/** "2026-11-30" + "23:59:59" read as a time of the user's zone → the matching UTC instant (ISO string). */
export const zonedToUtcISO = (dateText, timeText = '00:00:00') => {
  const [y, m, d] = dateText.split('-').map(Number);
  const [hh = 0, mm = 0, ss = 0] = timeText.split(':').map(Number);
  const wanted = Date.UTC(y, m - 1, d, hh, mm, ss);
  const zone = getUserTimeZone();
  // Offset of the zone at that moment; a second pass settles daylight-saving edges.
  let instant = wanted;
  for (let i = 0; i < 2; i += 1) {
    const p = partsIn(new Date(instant), zone);
    const shownAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    instant += wanted - shownAsUtc;
  }
  return new Date(instant).toISOString();
};

/** An instant as "2026-12-21T09:30" in the user's zone (value of a datetime-local input); '' when empty. */
export const toDateTimeInputValue = (value) => {
  if (!value) return '';
  const date = toInstant(value);
  if (Number.isNaN(date.getTime())) return '';
  const p = partsIn(date, getUserTimeZone());
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
};

/** "2026-12-21T09:30" typed in the user's zone -> the UTC instant (ISO string); null when empty. */
export const fromDateTimeInputValue = (text) => {
  if (!text) return null;
  const [day, time = '00:00'] = text.split('T');
  return zonedToUtcISO(day, time.length === 5 ? `${time}:00` : time);
};
