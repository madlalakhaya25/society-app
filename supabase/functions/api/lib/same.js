// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.65.0: did a document change? Saves write only what changed (adminauth withMember, roster.put), and the hold check opens a
// transaction only when it will change something (admincalls applyCredit). These say whether two values would be saved the same.

/**
 * A value as text, the same whatever order its keys are in, with dates as the store saves them ({ $date }): a Date and a Timestamp
 * for the same moment are the same; keys whose value is undefined are left out, as the store leaves them out. The server's time
 * (FieldValue.serverTimestamp()) is never the same as anything read, so a value holding it always counts as changed.
 */
export function canon(v) {
  if (v === undefined || typeof v === 'function') return 'null';
  if (typeof v === 'symbol') return '{"$serverTime":true}';
  if (v instanceof Date) return JSON.stringify({ $date: Number.isNaN(v.getTime()) ? null : v.toISOString() });
  if (v && typeof v.toMillis === 'function') return JSON.stringify({ $date: new Date(v.toMillis()).toISOString() });
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function').sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** Would a and b be saved the same? */
export const same = (a, b) => canon(a) === canon(b);

/**
 * A copy to try a change on (the hold check's dry run): objects and lists are new, dates too; a Timestamp is kept as it is (it never
 * changes). The original is never changed by what is done to the copy.
 */
export function copy(v) {
  if (v instanceof Date) return new Date(v.getTime());
  if (Array.isArray(v)) return v.map(copy);
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
  return v;
}
