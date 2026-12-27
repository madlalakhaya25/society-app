// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.108.0: what a correction is paired with (pairCorrection, paircorrection.js), in words. Payments by their number; money paid ahead that an
// admin added by hand has no number of its own, only its entry in the money ledger ("crd-BP-0042-1701590400000"), so an admin reads whose it is,
// how much and the day. Here on its own, because the proposals, Bank vs app, the money ledger and the closed month all say it. Never a name.
import { saShort } from './rules.js';
import { rand } from './fmt.js';

/** The ledger entry of money added by hand (ledger.creditEntryId): the member, and when it was added in milliseconds. */
export const HAND_ID = /^crd-(BP-\d{3,6})-(\d{10,14})$/;
/** Whose money added by hand this entry is, or ''. */
export const handBp = (id) => (HAND_ID.exec(String(id || '')) || [])[1] || '';
/** Whose it is, how much and the day, as an admin reads it; without the amount when only the id of the entry is known. */
const one = (id, h) => `${handBp(id)} (${[h && rand(h.amount), saShort(h && h.day ? Date.parse(`${h.day}T12:00:00+02:00`) : Number(HAND_ID.exec(id)[2]))].filter(Boolean).join(', ')})`;
/** "money added by hand for BP-0042 (23 Nov)": one entry, for a reason why not. */
export const handName = (id) => `money added by hand for ${one(id)}`;

/** Everything one correction is paired with. c: { payNos, entries (ledger ids), hands: [{ id, bp, amount, day }] when they are known }. */
export function pairedWords(c) {
  const pays = ((c && c.payNos) || []).join(', '), hands = ((c && c.hands) || []), ids = (c && c.entries) || [];
  const added = ids.map((id) => one(id, hands.find((h) => h && h.id === id))).join(', ');
  return [pays, added && `money added by hand for ${added}`].filter(Boolean).join(' and ');
}
