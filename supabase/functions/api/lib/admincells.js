// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.29.0: a member's or next of kin's cellphone number changes only when a different full admin confirms it. The cellphone number
// (with the BP number and the secret code, or the last 4 digits for a sign-in link) is how someone signs in as the member, so it is
// guarded like money: the same steps as a credit change (admindoubles.adminAddCredit / adminCreditDecide). Nothing changes until it
// is confirmed (To do > Cellphone changes). Then the admin gets a WhatsApp message to send to the OLD number, so the member hears
// about it if they did not ask for it.
import * as codes from './codes.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, nextNo, withMember, notOwnBp } from './adminauth.js';
import { addReset } from './resets.js';
import * as rules from './rules.js';
import { isAlone, aloneMark, ALONE_WORDS } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on

const label = (c) => (c.who === 'main' ? 'the member' : `next of kin ${c.person || ''}`.trim());
const ending = (cell) => String(cell || '').slice(-4);

/**
 * Ask to change a cellphone number. who: 'main' (the member's own) or the next of kin's person id. Any admin may ask; a different
 * full admin confirms. Returns { no, note }.
 */
export async function askCellChange(sid, admin, m, { who, to }) {
  if (!m || !m.bp) fail('Member not found.');
  const cell = codes.normCell(to);
  if (!cell) fail('Please enter a valid cellphone number, for example 082 123 4567.');
  const p = who === 'main' ? null : (m.family || []).find((x) => x.id === who);
  if (who !== 'main' && !p) fail('Person not found.');
  if (p && p.role !== 'next-of-kin') fail('Only the next of kin has a cellphone number.');
  const from = codes.normCell(who === 'main' ? m.cell : p.cell);
  if (from === cell) fail('That is already the number on file.');
  const waiting = (await db().collection(`societies/${sid}/cellChanges`).where('bp', '==', m.bp).where('status', '==', 'to-check').get()).docs.map((d) => d.data());
  if (waiting.some((c) => c.who === who)) fail('A change of this cellphone number is already waiting for a different full admin (To do, Needs your approval). Confirm or turn that one down first.');
  const no = await nextNo(sid, 'nextCellChange', 'N-');
  await db().doc(`societies/${sid}/cellChanges/${no}`).create({ no, bp: m.bp, member: `${m.name || ''} ${m.surname || ''}`.trim(), who, ...(p ? { person: p.name } : {}),
    from, to: cell, status: 'to-check', askedBy: admin.name, askedByEmail: admin.email, at: new Date() });
  await log(sid, admin, 'Asked to change a cellphone number', `${no} ${m.bp} (${who === 'main' ? 'the member' : 'next of kin'}): number ending ${ending(from) || 'none'} to one ending ${ending(cell)}, waiting for a different full admin`);
  return { no, note: `Sent: a different full admin confirms the new cellphone number in To do, Needs your approval (${no}).` };
}

/**
 * A different full admin confirms a cellphone change (it is then made) or turns it down. Never the admin who asked, never for their
 * own membership. On confirming: the asker is kept on the member (resets.js: for 30 days they do not confirm payments sent from this
 * member's account), and the reply has a WhatsApp message for the old number.
 * 2.89.0: a super admin who confirms alone (admin.alone, alone.js) may confirm a change they asked for: kept on it (alone) and logged.
 */
export const adminCellDecide = onCall(async (req) => {
  const { sid, no, decision, note } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Confirm or Not accepted.');
  if (!/^N-\d{4,6}$/.test(String(no || ''))) fail('Unknown cellphone change.');
  const why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (decision === 'rejected' && why.length < 3) fail('Say why it is not accepted.');
  const ref = db().doc(`societies/${sid}/cellChanges/${no}`);
  const first = (await ref.get()).data();
  if (!first) fail('Cellphone change not found.');
  notOwnBp(admin, first.bp, 'a change of its cellphone number');
  let member = null;
  await withMember(sid, first.bp, async (m, tx) => {
    const c = (await tx.get(ref)).data();
    if (c.status !== 'to-check') fail('Another admin already dealt with this cellphone change.');
    const own = rules.sameAdmin(admin.email, c.askedByEmail);
    if (own && !isAlone(admin)) fail('You asked for this change yourself. A different full admin must confirm it.');
    tx.update(ref, { status: decision, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why, ...(own && decision === 'confirmed' ? { alone: aloneMark(admin) } : {}) });
    if (decision !== 'confirmed') { log(sid, admin, 'Did not accept a cellphone change', `${no} ${c.bp}: ${why}`, tx); return; }
    const p = c.who === 'main' ? null : (m.family || []).find((x) => x.id === c.who);
    if (c.who !== 'main' && !p) fail('The next of kin is no longer on the family list. Turn this change down.');
    const now = codes.normCell(c.who === 'main' ? m.cell : p.cell);
    if (now !== c.from) fail('The number on file changed after this was asked. Turn this change down, and ask again if it is still needed.');
    if (c.who === 'main') m.cell = c.to; else p.cell = c.to;
    addReset(m, 'cell', { name: c.askedBy, email: c.askedByEmail });
    log(sid, admin, 'Changed a cellphone number', `${no} ${c.bp} (${label(c)}): number ending ${ending(c.from) || 'none'} to one ending ${ending(c.to)}, asked by ${c.askedBy}${own ? ` · ${ALONE_WORDS}` : ''}`, tx);
    member = m;
  });
  if (decision !== 'confirmed') return { ok: true };
  // The old number is told, in case the member did not ask for this. The admin sends it (the app cannot send WhatsApp messages).
  const wa = first.from ? 'https://wa.me/27' + first.from.slice(1) + '?text=' + encodeURIComponent(oldNumberNotice(society, member, first)) : '';
  return { ok: true, wa };
});

/** The WhatsApp notice for the old number. No new number in it, only its last 4 digits. */
export function oldNumberNotice(society, m, c) {
  const whose = c.who === 'main' ? `your cellphone number for ${c.bp}` : `the next of kin's cellphone number for ${c.bp}`;
  return `${rules.hello(m)}. ${society.name || 'Our group'}: ${whose} was changed to a number ending ${ending(c.to)}. If you did not ask for this, please reply to this message or phone an admin today.`;
}
