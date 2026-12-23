// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The next of kin takes over when the main member dies (the owner, 23 December 2026). The family keeps its BP number, its dates and the
// joining fee paid; what is owed, money paid ahead, holds and payments stay on the BP number. Never automatic: a full admin speaks to
// the family and asks, a different full admin approves (fixes.js), never for their own family.
//   adminKin  { op: 'see', bp }                        who died, who would take over, and what is in the way
//             { op: 'ask', bp, personId, agreed, reason }  ask a different full admin (nothing changes yet)
//             { op: 'undo', bp, reason }                ask to put back a takeover that chose the wrong person
// What changes on the member (withMember, so the roster follows):
//   name, surname, cell   the next of kin's; their entry leaves the family list (not to "removed")
//   mainSince             the day their own waiting period counts from (waiting.js mainEntry): their date, never the late member's
//   pastMain              [{ …the late member's own fields (OWN), kin: the entry as it was, at, by }]: the record, and what undo puts back
//   cv, code, sign-in link  every session ends, and the old secret code and links stop working: the late member can no longer be
//                         signed in as. The admin sends the new main member a sign-in link; they choose their own code and say yes to
//                         the rules and the privacy notice themselves.
// The late member's support request, its contribution, the payments to the family and Help to finish are not read or written, except
// to check that the request is approved and its contribution has opened (before that, one admin can still set it back, and the checks
// at approval read the member as they are now).
import * as codes from './codes.js';
import * as rules from './rules.js';
import * as waiting from './waiting.js';
import * as ledger from './ledger.js';
import { listNameParts, personKey } from './names.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { registerFix, askFix, fixOnce } from './fixes.js';
import { addReset } from './resets.js';
import { sameOnList } from './twice.js';

/** What belongs to the main member as a person, not to the membership: kept in pastMain, and put back by an undo. */
const OWN = ['name', 'surname', 'cell', 'idHash', 'idLast4', 'idBy', 'mainRequestNo', 'mainDeceasedAt', 'mainNameRejectedNo', 'mainRejectedNo', 'mainFixedAt', 'mainFixedBy', 'previousName', 'mainOriginalName', 'mainSince', 'popia', 'rules'];
const LIST_MAX = 14;
const full = (m) => `${m.name || ''} ${m.surname || ''}`.trim();
const nextOfKin = (m) => (m.family || []).find((p) => p.role === 'next-of-kin');
const doc = (sid, path) => db().doc(`societies/${sid}/${path}`);
const rowsOf = async (q) => (await q.limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());

/** The other member this person already is, or null: nobody holds two BP numbers. A pair marked "not the same person" is left out. */
function alreadyMember(m, kin, members, notSame) {
  const no = new Set(notSame || []), key = personKey(kin.name), cell = codes.normCell(kin.cell);
  return (members || []).find((o) => o && o.bp !== m.bp && o.status !== 'left' && !no.has([`${m.bp}:${kin.id}`, `${o.bp}:main`].sort().join('~'))
    && ((key && personKey(full(o)) === key) || (cell && codes.normCell(o.cell) === cell && waiting.samePerson(full(o), kin.name)))) || null;
}
/**
 * What stops the takeover, in plain words that say what to do ([] when nothing does). Plain values, so the tests can check it.
 *   request: the late member's request   kinRequest: a request about the next of kin, if any   members: every member
 *   notSame: the "not the same person" marks   cells, approvals: this membership's changes that still wait
 */
export function kinBlocks(m, { request = null, kinRequest = null, members = [], notSame = [], cells = [], approvals = [] } = {}, today = waiting.today()) {
  if (m.status !== 'active') return ['This membership is not active.'];
  if (!m.mainRequestNo || !m.mainDeceasedAt || !request || !['approved', 'paid'].includes(request.status)) return ['The main member\'s death is not approved yet. Report it and approve it first (To do, Support requests).'];
  if (request.status === 'approved' && !request.callId) return [`${request.no} waits in line. The next of kin can take over once its contribution has opened.`];
  const kin = nextOfKin(m), out = [];
  if (!kin) return ['There is no next of kin on the family list. Ask the family who takes over. If that person is on the list, tap them and choose Make next of kin, then add their cellphone number. If not, add them as next of kin first.'];
  if (kin.deceasedAt || (kinRequest && kinRequest.status !== 'rejected')) return [`${kin.name}, the next of kin, has passed away or has a support request. Ask the family who takes over, and make that person the next of kin first.`];
  if (!listNameParts(kin.name).first) out.push(`${kin.name} has no surname on the list. Correct the name first, exactly as on their ID.`);
  if (!codes.normCell(kin.cell)) out.push(`${kin.name} has no cellphone number. Add it first (tap them on the family list); they sign in with it.`);
  if (waiting.isDay(kin.born) && kin.born > `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`) out.push(`${kin.name} is younger than 18. Ask the family for an adult, and make that person the next of kin first.`);
  const other = alreadyMember(m, kin, members, notSame);
  if (other) out.push(`${kin.name} is already the main member of ${other.bp}, and nobody can hold two BP numbers. Ask the family who else can take over, and make that person the next of kin. If it is a different person with the same name, mark them "Not the same person" in To do, Possible doubles, first.`);
  if (cells.length) out.push('A cellphone change for this membership waits for approval. Approve it or turn it down first (To do, Needs your approval).');
  if (approvals.some((a) => ['main', kin.id].includes(a.personId) || a.keepId === kin.id)) out.push('A family change about the main member or the next of kin waits for approval. Finish it first (To do, Family changes).');
  return out;
}
/** What stops putting a takeover back, or ''. */
export function undoBlock(m) {
  const was = (m.pastMain || []).slice(-1)[0];
  if (!was) return 'Nobody took over this membership.';
  if (m.status !== 'active') return 'This membership is not active.';
  if (m.mainRequestNo || m.mainDeceasedAt) return `There is a support request for ${full(m)} now, so this cannot be put back.`;
  if ((m.family || []).filter((p) => !p.deceasedAt).length >= LIST_MAX) return `The family list already has ${LIST_MAX} people, so ${full(m)} has no place on it. Remove someone who should not be there first.`;
  if (sameOnList(full(m), m.family || [], [], was.kin.id)) return `${full(m)} is also on the family list now. Remove that entry first.`;
  return '';
}

/**
 * To do, "Main member passed away" (full admins): the memberships nobody took over yet, and a new main member who has not signed in
 * yet (they have not said yes to the privacy notice), with their own number for the sign-in link.
 */
export const kinRows = (members) => (members || []).filter((m) => m && m.status === 'active' && (m.mainDeceasedAt || ((m.pastMain || []).length && !m.popia)))
  .map((m) => ({ bp: m.bp, name: full(m), ...(m.mainDeceasedAt ? { died: m.mainDeceasedAt, no: m.mainRequestNo || '' } : { signIn: true }) })).sort((a, b) => (a.bp < b.bp ? -1 : 1));

/** Read what kinBlocks needs, for this member. get: a transaction's own read, for the request that is checked again on saving. */
async function facts(sid, m, get = (ref) => ref.get()) {
  const kin = nextOfKin(m), one = async (no) => (no ? (await get(doc(sid, `requests/${no}`))).data() : null) || null;
  return { request: await one(m.mainRequestNo), kinRequest: await one(kin && kin.requestNo) };
}
async function around(sid, bp) {
  const [members, notSame, cells, approvals] = await Promise.all([rowsOf(db().collection(`societies/${sid}/members`)),
    doc(sid, 'private/notdup').get().then((d) => (d.data() || {}).keys || []),
    rowsOf(db().collection(`societies/${sid}/cellChanges`).where('bp', '==', bp)).then((l) => l.filter((c) => c.status === 'to-check')),
    rowsOf(db().collection(`societies/${sid}/approvals`).where('bp', '==', bp)).then((l) => l.filter((a) => a.status === 'waiting'))]);
  return { members, notSame, cells, approvals };
}

/**
 * Nobody signs in with what was used before: sessions, the secret code, a sign-in link, a buddy link, a waiting ask for a new code and
 * the late member's on-hold choice go. Reads first, then returns the writes (a transaction reads before it writes).
 */
async function closeSignIn(sid, m, tx, now) {
  const code = doc(sid, `private/codes/members/${m.bp}`), link = doc(sid, `private/links/members/${m.bp}`), buddy = doc(sid, `private/buddy/members/${m.bp}`);
  const choice = doc(sid, `pledges/${m.bp}`), ask = doc(sid, `codeRequests/${m.bp}`);
  const [b, c, a] = [(await tx.get(buddy)).data(), (await tx.get(choice)).data(), (await tx.get(ask)).data()];
  return () => {
    m.cv = (Number(m.cv) || 0) + 1;
    delete m.familyOpenUntil;
    tx.delete(code); tx.delete(link);
    if (b && b.hash) { tx.delete(doc(sid, `private/buddy/links/${b.hash}`)); tx.set(buddy, { ...b, hash: '' }); }
    if (c && c.choice) tx.set(choice, { bp: m.bp, choice: '', at: now });
    if (a && a.status === 'waiting') tx.set(ask, { ...a, status: 'dismissed', doneBy: 'System (new main member)', doneAt: now });
  };
}

/** Make the takeover (approved by the second full admin). Everything is checked again: the records may have changed since it was asked. */
export async function takeOver(sid, admin, { bp, personId, name }) {
  const near = await around(sid, bp), now = new Date();
  await withMember(sid, bp, async (m, tx) => {
    const blocks = kinBlocks(m, { ...near, ...(await facts(sid, m, (ref) => tx.get(ref))) });
    if (blocks.length) fail(blocks[0]);
    const kin = nextOfKin(m);
    if (kin.id !== personId || kin.name !== name) fail('The next of kin changed after this was asked. Turn this down, and ask again for the right person.');
    const close = await closeSignIn(sid, m, tx, now), late = full(m), parts = listNameParts(kin.name), day = waiting.countedDay(kin);
    const was = Object.fromEntries(OWN.filter((f) => m[f] != null).map((f) => [f, m[f]]));
    m.pastMain = (m.pastMain || []).concat([{ ...was, kin, at: now, by: admin.name }]);
    for (const f of OWN) delete m[f];
    const own = { name: parts.first, surname: parts.surname, cell: codes.normCell(kin.cell), previousName: kin.previousName, mainOriginalName: kin.originalName, mainFixedAt: kin.fixedAt, mainFixedBy: kin.fixedBy,
      mainNameRejectedNo: kin.nameRejectedNo, mainRejectedNo: kin.rejectedNo,
      // Their own date, so nobody skips the 30 days by taking over. The day asked for counts when a super admin verified it.
      mainSince: day && day !== waiting.dayOf(kin.addedAt) ? new Date(`${day}T12:00:00+02:00`) : kin.addedAt };
    for (const [f, v] of Object.entries(own)) if (v != null) m[f] = v;
    m.family = (m.family || []).filter((p) => p.id !== kin.id);
    addReset(m, 'cell', { name: admin.askedBy || admin.name, email: admin.email }, now);
    fixOnce(tx, sid, admin);
    close();
    log(sid, admin, 'The next of kin took over', `${bp}: ${kin.name} is the main member now, after the death of ${late} (${was.mainRequestNo}). Same BP number and dates. Old sign-ins and the old code ended`, tx);
  });
  return { ok: true, bp, kin: 'done' };
}
registerFix('kinTakeover', { label: 'The next of kin takes over', run: (sid, admin, society, d) => takeOver(sid, admin, d) });

/** Put a takeover back (the wrong person was chosen). The person goes back on the list with their own date. */
export async function undoTakeOver(sid, admin, { bp, requestNo, name }) {
  const now = new Date();
  await withMember(sid, bp, async (m, tx) => {
    const block = undoBlock(m);
    if (block) fail(block);
    const { kin, at, by, ...was } = m.pastMain.slice(-1)[0], who = full(m);
    if (was.mainRequestNo !== requestNo || who !== name) fail('This membership changed after this was asked. Turn this down, and ask again if it is still needed.');
    const close = await closeSignIn(sid, m, tx, now);
    const role = nextOfKin(m) ? 'dependent' : 'next-of-kin';
    const back = { ...kin, name: who, role, ...(m.cell ? { cell: m.cell } : {}) };
    // A name corrected, or a request not accepted, while they were the main member stays on them.
    for (const [f, v] of Object.entries({ previousName: m.previousName, originalName: m.mainOriginalName, fixedAt: m.mainFixedAt, fixedBy: m.mainFixedBy, nameRejectedNo: m.mainNameRejectedNo, rejectedNo: m.mainRejectedNo })) if (v != null) back[f] = v;
    for (const f of OWN) { if (was[f] != null) m[f] = was[f]; else delete m[f]; }
    m.family = (m.family || []).concat([back]);
    m.pastMain = m.pastMain.slice(0, -1);
    if (!m.pastMain.length) delete m.pastMain;
    addReset(m, 'cell', { name: admin.askedBy || admin.name, email: admin.email }, now);
    fixOnce(tx, sid, admin);
    close();
    log(sid, admin, 'Put a takeover back', `${bp}: ${who} is on the family list again, and ${full(m)} (${requestNo}) is the late main member. Sign-ins and the code ended`, tx);
  });
  return { ok: true, bp, kin: 'undone' };
}
registerFix('kinUndo', { label: 'Put a takeover back', run: (sid, admin, society, d) => undoTakeOver(sid, admin, d) });

export const adminKin = onCall(async (req) => {
  const { sid, op, personId, agreed, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const bp = codes.normBp((req.data || {}).bp);
  const m = (await doc(sid, `members/${bp}`).get()).data();
  if (!m) fail('Member not found.');
  if (op === 'undo') {
    notOwnBp(admin, bp, 'this');
    const block = undoBlock(m); if (block) fail(block);
    const was = m.pastMain.slice(-1)[0];
    return askFix(sid, admin, { kind: 'kinUndo', bp, key: bp, reason, summary: `${bp}: put back the takeover after ${was.mainRequestNo}`, data: { bp, requestNo: was.mainRequestNo, name: full(m), late: full(was) } });
  }
  const kin = nextOfKin(m), blocks = kinBlocks(m, { ...(await around(sid, bp)), ...(await facts(sid, m)) });
  if (op === 'see') {
    // The late member may have been an admin too: their admin sign-in is not this membership's, so somebody must end it.
    const wasAdmin = (await rowsOf(db().collection(`societies/${sid}/admins`).where('bp', '==', bp))).some((a) => a.active !== false);
    const waits = (await rowsOf(db().collection(`societies/${sid}/fixes`).where('bp', '==', bp))).find((f) => f.kind === 'kinTakeover' && ['to-check', 'running'].includes(f.status));
    return { blocks, kin: kin ? { id: kin.id, name: kin.name, relationship: kin.relationship || '', cell: kin.cell || '' } : null, wasAdmin, asked: waits ? waits.no : '' };
  }
  if (op !== 'ask') fail('Unknown request.');
  notOwnBp(admin, bp, 'this');
  if (blocks.length) fail(blocks[0]);
  if (personId !== kin.id) fail('The next of kin on the list changed. Open the member again.');
  if (agreed !== true) fail('Speak to them first, then tick that they agree and are 18 or older.');
  return askFix(sid, admin, { kind: 'kinTakeover', bp, key: bp, reason, summary: `${bp}: the next of kin becomes the main member, after ${m.mainRequestNo}`, data: { bp, personId: kin.id, name: kin.name, late: full(m) } });
});
