// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Shared by both sites (identical copy in web/member and web/admin; CI checks they match): how dates and amounts read on screen.
// One format everywhere (2.14.0): "Tue, 8 Dec" (the year only when it is not this year), "Tue, 8 Dec, 08:33" when the time matters,
// and "R1 500" (a space between thousands, cents only when there are cents). Never 2026-12-08 on screen; date inputs keep their own.

/** A date from what the app stores: a Date, milliseconds, '2026-12-08' (a day, read at noon so it never slips a day), an ISO time,
 *  or a stored timestamp ({ toDate }, { toMillis }, { $date }). Null when it is not a date. */
export function toDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (typeof v.toDate === 'function') return toDate(v.toDate());
  if (typeof v.toMillis === 'function') return toDate(v.toMillis());
  if (v.$date) return toDate(v.$date);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return toDate(new Date(v + 'T12:00:00'));
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

// The weekday and month names in the reader's language (the member site passes its language's locale; the admin site uses English).
function names(d, loc) {
  let p = [];
  try { p = new Intl.DateTimeFormat(loc, { weekday: 'short', month: 'short' }).formatToParts(d); } catch { p = new Intl.DateTimeFormat('en-ZA', { weekday: 'short', month: 'short' }).formatToParts(d); }
  const part = (t) => ((p.find((x) => x.type === t) || {}).value || '').replace(/\.$/, '');
  return { wd: part('weekday'), mon: part('month') };
}
const pad = (n) => String(n).padStart(2, '0');

/** "Tue, 8 Dec", or "Tue, 8 Dec 2025" when it is not this year. '' for no date. */
export function fmtDay(v, loc = 'en-ZA', now = new Date()) {
  const d = toDate(v); if (!d) return '';
  const { wd, mon } = names(d, loc);
  return `${wd}, ${d.getDate()} ${mon}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
/** "Tue, 8 Dec, 08:33" (24-hour time), with the year when it is not this year. '' for no date. */
export function fmtWhen(v, loc = 'en-ZA', now = new Date()) {
  const d = toDate(v); if (!d) return '';
  return `${fmtDay(d, loc, now)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** "Dec 2026": a month on its own (charts and month lists). */
export function fmtMonth(v, loc = 'en-ZA') {
  const d = toDate(v); if (!d) return '';
  return `${names(d, loc).mon} ${d.getFullYear()}`;
}

/**
 * "R1,500", "R75", "R150.50", "−R75". 2.55.14: thousands with a comma, as the society writes R15,000 everywhere (it was a space that
 * did not break, so the page said "R15 000" next to "R15,000"). A comma does not let an amount split over two lines either.
 */
export function rand(n) {
  const v = Number(n || 0), cents = Math.round(Math.abs(v) * 100);
  const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${v < 0 && cents ? '−' : ''}R${whole}${cents % 100 ? '.' + pad(cents % 100) : ''}`;
}
