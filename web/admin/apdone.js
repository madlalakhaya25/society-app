// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Approvals > Done (approvals.js): what this admin decided since the admin site was opened on this phone, newest first. Kept in memory
// only, nothing is stored; the full record is the activity log. Each: { key, title, amount, who, code, how }.
export const doneHere = [];
/** Note one thing this admin just decided. how: 'Accepted', 'Confirmed', 'Turned down', … The same thing decided twice shows the last. */
export function noteDone(x) {
  if (!x || !x.key) return;
  const i = doneHere.findIndex((d) => d.key === x.key && d.how === x.how);
  if (i >= 0) doneHere.splice(i, 1);
  doneHere.unshift(x);
  if (doneHere.length > 100) doneHere.length = 100;
}
