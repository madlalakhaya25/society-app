// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A name hold, clearer and earlier (2.18.0). The rules do not change: only the certificate counts; names match when the surname is
// exactly the same and at least one first name is the same; a hold is never approved; a rejection needs two full admins.
//   - names.js nameWords: each word of the two names marked by the server's own name check (shared with both sites).
//   - names.js listNameParts: the family-list name split as the name check splits it (the member's "Check the certificate").
//   - rules.phoneCallUpdate / disagreeHold: what a phone call and "I don't agree: keep it on hold" change on the request.
//   - adminNameHold 'call' and 'disagree' on a small in-memory store: who may, what is saved, what is logged.
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { nameWords, listNameParts, certNameCheck } from '../../supabase/functions/api/lib/names.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminNameHold } from '../../supabase/functions/api/lib/admincalls.js';
import { todoRows } from '../../web/admin/adminnav.js';

const cert = (surname, names) => ({ surname, names });
/** The words as "word:mark" (+ the same, - not the same, ? not compared), to read the tests at a glance. */
const marks = (ws) => ws.map((x) => `${x.w}:${x.ok === true ? '+' : x.ok === false ? '-' : '?'}`).join(' ');
const both = (l, c) => { const m = nameWords(l, c); return [marks(m.list), marks(m.cert)]; };

test('nameWords: the owner\'s examples, word by word', () => {
  // Florence and Florra are different names (a slip only in a name of more than 3 letters, and only one letter).
  assert.deepStrictEqual(both('Florence Simelane', cert('SIMELANE', 'ZILOILE FLORRA')), ['Florence:- Simelane:+', 'ZILOILE:- FLORRA:- SIMELANE:+']);
  // The design's example: a short form (Thandi, Thandiwe) is close, never the same.
  assert.deepStrictEqual(both('Thandiwe Khumalo', cert('KHUMALO', 'NOMVULA THANDI')), ['Thandiwe:- Khumalo:+', 'NOMVULA:- THANDI:- KHUMALO:+']);
  // One of two first names is enough, and the other is still shown as not the same.
  assert.deepStrictEqual(both('Thandi Grace Mokoena', cert('MOKOENA', 'GRACE NOMSA')), ['Thandi:- Grace:+ Mokoena:+', 'GRACE:+ NOMSA:- MOKOENA:+']);
  // The surname has no slip: Mokoena is not Mokoana, so every surname word is red even though the first name is the same.
  assert.deepStrictEqual(both('Grace Mokoena', cert('MOKOANA', 'GRACE')), ['Grace:+ Mokoena:-', 'GRACE:+ MOKOANA:-']);
});

test('nameWords: case, accents, a one-letter slip, initials, van der, double surnames and the order of the list', () => {
  assert.deepStrictEqual(both('Nomvula Testfour', cert('testfour', 'nomvusa')), ['Nomvula:+ Testfour:+', 'nomvusa:+ testfour:+'], 'one letter in a name of more than 3 letters');
  assert.deepStrictEqual(both('Andrée Dube', cert('DUBE', 'ANDREE')), ['Andrée:+ Dube:+', 'ANDREE:+ DUBE:+'], 'accents and capitals do not count');
  assert.deepStrictEqual(both('Ben Dube', cert('DUBE', 'BEN')), ['Ben:+ Dube:+', 'BEN:+ DUBE:+']);
  assert.deepStrictEqual(both('Ben Dube', cert('DUBE', 'BON')), ['Ben:- Dube:+', 'BON:- DUBE:+'], 'no slip in a name of 3 letters');
  assert.deepStrictEqual(both('T. Grace Mokoena', cert('MOKOENA', 'GRACE')), ['T.:? Grace:+ Mokoena:+', 'GRACE:+ MOKOENA:+'], 'an initial is never compared');
  assert.deepStrictEqual(both('Pieter van der Merwe', cert('VAN DER MERWE', 'PIETER')), ['Pieter:+ van:+ der:+ Merwe:+', 'PIETER:+ VAN:+ DER:+ MERWE:+']);
  assert.deepStrictEqual(both('Pieter van der Merwe', cert('MERWE', 'PIETER')), ['Pieter:+ van:- der:- Merwe:-', 'PIETER:+ MERWE:-'], '"van der Merwe" is not "Merwe"');
  assert.deepStrictEqual(both('Sipho Dlamini-Zulu', cert('ZULU', 'SIPHO')), ['Sipho:+ Dlamini-Zulu:-', 'SIPHO:+ ZULU:-'], 'one part of a double surname is not the surname');
  assert.deepStrictEqual(both('Sipho Dlamini Zulu', cert('DLAMINI ZULU', 'SIPHO')), ['Sipho:+ Dlamini:+ Zulu:+', 'SIPHO:+ DLAMINI:+ ZULU:+']);
  assert.deepStrictEqual(both('Khumalo Thandiwe', cert('KHUMALO', 'THANDIWE')), ['Khumalo:- Thandiwe:-', 'THANDIWE:- KHUMALO:-'], 'the list in another order does not match (close: the admins look again)');
  assert.deepStrictEqual(both('Thandiwe Khumalo', cert('', '')), ['Thandiwe:- Khumalo:-', ''], 'nothing read: no certificate words');
});

test('nameWords never disagrees with the name check itself', () => {
  const pairs = [['Florence Simelane', cert('SIMELANE', 'ZILOILE FLORRA')], ['Thandi Grace Mokoena', cert('MOKOENA', 'GRACE NOMSA')], ['Grace Mokoena', cert('MOKOANA', 'GRACE')],
    ['Nomvula Testfour', cert('TESTFOUR', 'NOMVUSA')], ['Pieter van der Merwe', cert('MERWE', 'PIETER')], ['Pieter van der Merwe', cert('VAN DER MERWE', 'PIETER JOHANNES')],
    ['Sipho Dlamini-Zulu', cert('ZULU', 'SIPHO')], ['Khumalo Thandiwe', cert('KHUMALO', 'THANDIWE')], ['Lerato Testeight', cert('TESTEIGHT', 'LERATOH')], ['Ayanda Testsix', cert('TESTSIX', 'BONGIWE')]];
  for (const [l, c] of pairs) {
    const k = certNameCheck(l, c), m = nameWords(l, c), sur = m.list.filter((x) => x.part === 'surname');
    assert.ok(sur.every((x) => x.ok === k.surname), `${l}: the surname words are marked as the check found the surname`);
    assert.strictEqual(m.list.some((x) => x.part === 'first' && x.ok), k.first > 0, `${l}: a first name is green only when the check counts one`);
    if (k.fits) assert.ok(m.cert.some((x) => x.part === 'first' && x.ok) && m.cert.filter((x) => x.part === 'surname').every((x) => x.ok), `${l}: names that match show green on both sides`);
  }
});

test('listNameParts: the surname as the name check takes it, for "Check the certificate before you upload"', () => {
  assert.deepStrictEqual(listNameParts('Thandiwe Khumalo'), { first: 'Thandiwe', surname: 'Khumalo' });
  assert.deepStrictEqual(listNameParts('  Thandi   Grace Mokoena '), { first: 'Thandi Grace', surname: 'Mokoena' });
  assert.deepStrictEqual(listNameParts('Pieter van der Merwe'), { first: 'Pieter', surname: 'van der Merwe' });
  assert.deepStrictEqual(listNameParts('Sipho Dlamini-Zulu'), { first: 'Sipho', surname: 'Dlamini-Zulu' });
  assert.deepStrictEqual(listNameParts('Mokoena'), { first: '', surname: 'Mokoena' });
  assert.deepStrictEqual(listNameParts(''), { first: '', surname: '' });
});

const A = { name: 'Admin A', email: 'a@example.com' }, B = { name: 'Admin B', email: 'b@example.com' };
const at = new Date('2026-12-10T08:12:00Z');

test('a phone call about a hold: every call is kept; an answer ends the phone item, "No answer" keeps it', () => {
  assert.deepStrictEqual(Object.keys(rules.CALL_ANSWERS), ['new-cert', 'differ', 'no-answer', 'whatsapp']);
  const r = { phoneOpen: true, phoneFamily: { kind: 'hold', at } };
  const none = rules.phoneCallUpdate(r, A, 'no-answer', at);
  assert.deepStrictEqual(none, { phoneOpen: true, phoneFamily: { kind: 'hold', at, calls: [{ by: 'Admin A', byEmail: 'a@example.com', at, answer: 'no-answer' }] } });
  const later = new Date('2026-12-10T15:00:00Z');
  const done = rules.phoneCallUpdate({ ...r, ...none }, B, 'differ', later);
  assert.deepStrictEqual([done.phoneOpen, done.phoneFamily.kind, done.phoneFamily.calls.map((c) => c.answer), done.phoneFamily.done], [false, 'hold', ['no-answer', 'differ'], { by: 'Admin B', byEmail: 'b@example.com', at: later, answer: 'differ' }]);
  assert.strictEqual(rules.phoneCallUpdate({}, A, 'new-cert', at).phoneOpen, false);
  // At most MAX_CALLS are kept on the request; the log keeps every one.
  let x = r; for (let n = 0; n < rules.MAX_CALLS + 5; n++) x = { ...x, ...rules.phoneCallUpdate(x, A, 'no-answer', at) };
  assert.strictEqual(x.phoneFamily.calls.length, rules.MAX_CALLS);
});

test('2.19.1: a WhatsApp message to the family is kept like a call, and keeps the item open (the family still has to answer)', () => {
  assert.strictEqual(rules.CALL_ANSWERS.whatsapp, 'Sent a WhatsApp message');
  assert.deepStrictEqual(rules.KEEPS_OPEN, ['no-answer', 'whatsapp']);
  const r = { phoneOpen: true, phoneFamily: { kind: 'hold', at } };
  const sent = rules.phoneCallUpdate(r, A, 'whatsapp', at);
  assert.deepStrictEqual(sent, { phoneOpen: true, phoneFamily: { kind: 'hold', at, calls: [{ by: 'Admin A', byEmail: 'a@example.com', at, answer: 'whatsapp' }] } });
  assert.strictEqual('done' in sent.phoneFamily, false, 'not done: nobody has answered');
  // After a WhatsApp, an answer still ends it, with both kept.
  const later = new Date('2026-12-10T15:00:00Z');
  const done = rules.phoneCallUpdate({ ...r, ...sent }, B, 'new-cert', later);
  assert.deepStrictEqual([done.phoneOpen, done.phoneFamily.calls.map((c) => c.answer), done.phoneFamily.done.answer], [false, ['whatsapp', 'new-cert'], 'new-cert']);
  // On a request not accepted for the names, too: the item stays until "Done: we spoke to the family".
  const rej = rules.phoneCallUpdate({ phoneOpen: true, phoneFamily: { kind: 'rejected', at } }, A, 'whatsapp', at);
  assert.deepStrictEqual([rej.phoneOpen, rej.phoneFamily.kind, rej.phoneFamily.calls.length], [true, 'rejected', 1]);
});

test('"I don\'t agree: keep it on hold": the ask is taken off, the hold and the names stay, who and why are kept', () => {
  const ask = { by: 'Admin A', byEmail: 'a@example.com', at, certSurname: 'SAMPLE', certNames: 'ZODWA', reason: 'Family says it is right' };
  const h = { list: 'Florence Sample', certSurname: 'SAMPLE', certNames: 'ZODWA FLORRA', result: 'mismatch', diff: 'first', by: rules.NAME_CHECK_BY, rejectAsk: ask };
  const kept = rules.disagreeHold(h, B, 'The robot misread the first name', at);
  assert.strictEqual('rejectAsk' in kept, false);
  assert.deepStrictEqual([kept.list, kept.certNames, kept.result, kept.by], [h.list, h.certNames, 'mismatch', rules.NAME_CHECK_BY]);
  assert.deepStrictEqual(kept.disagreements, [{ by: 'Admin B', byEmail: 'b@example.com', at, reason: 'The robot misread the first name', ask }]);
  const twice = rules.disagreeHold({ ...kept, rejectAsk: ask }, { name: 'Admin C', email: 'c@example.com' }, 'Not sure yet', at);
  assert.deepStrictEqual(twice.disagreements.map((d) => d.by), ['Admin B', 'Admin C']);
});

test('To do: the Support requests row counts the requests on a name hold, for its red label', () => {
  const rows = todoRows({ requests: [{ no: 'C-0001', nameHold: { by: 'x' } }, { no: 'C-0002' }, { no: 'C-0003', nameHold: { by: 'y' } }] }, {}, true);
  const req = rows.find((r) => r.key === 'requests');
  assert.deepStrictEqual([req.n, req.hold], [3, 2]);
  assert.strictEqual('hold' in todoRows({ requests: [{ no: 'C-0002' }] }, {}, false).find((r) => r.key === 'requests'), false);
});

/* adminNameHold 'call' and 'disagree' on a small in-memory store (asAdmin reads the admin and the society; a transaction reads and
   updates the request and adds a log line). */
const SID = 'unit-hold', P = `societies/${SID}`;
function memDb(docs) {
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  let logs = 0;
  // The server's timestamp marker is kept as a date, as the store does.
  const plain = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'symbol' ? new Date() : v]));
  const update = (path, d) => { if (!(path in docs)) throw new Error('no document ' + path); docs[path] = { ...docs[path], ...plain(d) }; };
  const ref = (path) => ({ path, get: async () => snap(path), update: async (d) => update(path, d), set: async (d) => { docs[path] = plain(d); } });
  return {
    doc: ref,
    collection: (path) => ({ doc: () => ref(`${path}/l${++logs}`) }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    runTransaction: async (fn) => fn({ get: async (r) => snap(r.path), update: (r, d) => update(r.path, d), set: (r, d) => { docs[r.path] = plain(d); } }),
  };
}
const admin = (email, name, role = 'full') => ({ email, name, role, popia: { version: '1' } });
function world(extra = {}) {
  return {
    [P]: { name: 'Unit' },
    [`${P}/admins/a@example.com`]: admin('a@example.com', 'Admin A'),
    [`${P}/admins/b@example.com`]: admin('b@example.com', 'Admin B'),
    [`${P}/admins/l@example.com`]: admin('l@example.com', 'Admin L', 'limited'),
    [`${P}/requests/C-0009`]: { no: 'C-0009', bp: 'BP-0104', person: 'Florence Sample', status: 'pending', phoneOpen: true, phoneFamily: { kind: 'hold', at },
      nameHold: { list: 'Florence Sample', certSurname: 'SAMPLE', certNames: 'ZODWA FLORRA', result: 'mismatch', diff: 'first', by: rules.NAME_CHECK_BY, at }, ...extra },
  };
}
const as = (email, data) => adminNameHold({ auth: { token: { email, email_verified: true } }, data: { sid: SID, no: 'C-0009', ...data } });
const errOf = (p) => p.then(() => 'no error', (e) => e.message);
const logs = (docs) => Object.entries(docs).filter(([p]) => p.startsWith(`${P}/log/`)).map(([, d]) => `${d.action}: ${d.details}`);

test('adminNameHold call: a full admin saves what the family said; "No answer" keeps it in To do', async () => {
  const docs = world(); env.db = memDb(docs);
  assert.match(await errOf(as('l@example.com', { action: 'call', answer: 'no-answer' })), /Only full admins/, 'a limited admin has no number to phone (2.55.6)');
  assert.deepStrictEqual(await as('b@example.com', { action: 'call', answer: 'no-answer' }), { ok: true, answer: 'no-answer', open: true });
  let r = docs[`${P}/requests/C-0009`];
  assert.deepStrictEqual([r.phoneOpen, r.phoneFamily.calls.map((c) => [c.by, c.answer]), r.nameHold.by], [true, [['Admin B', 'no-answer']], rules.NAME_CHECK_BY]);
  assert.deepStrictEqual(await as('a@example.com', { action: 'call', answer: 'differ' }), { ok: true, answer: 'differ', open: false });
  r = docs[`${P}/requests/C-0009`];
  assert.deepStrictEqual([r.phoneOpen, r.phoneFamily.done.by, r.phoneFamily.done.answer, r.status, !!r.nameHold], [false, 'Admin A', 'differ', 'pending', true], 'the answer decides nothing: still held');
  assert.deepStrictEqual(logs(docs), ['Phoned the family: C-0009 BP-0104 (name hold): No answer: try again later', 'Phoned the family: C-0009 BP-0104 (name hold): The certificate is right: the names differ']);
  assert.match(await errOf(as('a@example.com', { action: 'call', answer: 'no-answer' })), /is not waiting for a phone call/);
});

test('adminNameHold call whatsapp (2.19.1): saved and logged; the item stays, on a hold and after a rejection', async () => {
  let docs = world(); env.db = memDb(docs);
  assert.match(await errOf(as('l@example.com', { action: 'call', answer: 'whatsapp' })), /Only full admins/);
  assert.deepStrictEqual(await as('a@example.com', { action: 'call', answer: 'whatsapp' }), { ok: true, answer: 'whatsapp', open: true });
  let r = docs[`${P}/requests/C-0009`];
  assert.deepStrictEqual([r.phoneOpen, r.phoneFamily.calls.map((c) => [c.by, c.answer]), r.phoneFamily.done, !!r.nameHold], [true, [['Admin A', 'whatsapp']], undefined, true]);
  assert.deepStrictEqual(logs(docs), ['WhatsApp to the family: C-0009 BP-0104 (name hold): Sent a WhatsApp message']);
  // Rejected for the names: the WhatsApp is kept and the item stays; "Done" ends it; then nothing more can be added.
  docs = world({ status: 'rejected', nameHold: null, phoneFamily: { kind: 'rejected', at } }); env.db = memDb(docs);
  assert.deepStrictEqual(await as('b@example.com', { action: 'call', answer: 'whatsapp' }), { ok: true, answer: 'whatsapp', open: true });
  r = docs[`${P}/requests/C-0009`];
  assert.deepStrictEqual([r.status, r.phoneOpen, r.phoneFamily.kind, r.phoneFamily.calls.map((c) => [c.by, c.answer])], ['rejected', true, 'rejected', [['Admin B', 'whatsapp']]]);
  assert.match(await errOf(as('b@example.com', { action: 'call', answer: 'differ' })), /is not on a name hold/, 'only the WhatsApp is allowed after a rejection');
  assert.deepStrictEqual(await as('a@example.com', { action: 'phoned' }), { ok: true });
  assert.deepStrictEqual(logs(docs), ['WhatsApp to the family: C-0009 BP-0104 (names did not match): Sent a WhatsApp message', 'Phoned the family: C-0009 BP-0104 (names did not match)']);
  assert.match(await errOf(as('b@example.com', { action: 'call', answer: 'whatsapp' })), /is not waiting for a phone call/);
  assert.match(await errOf(adminNameHold({ auth: { token: { robot: true } }, data: { sid: SID, no: 'C-0009', action: 'call', answer: 'whatsapp' } })), /Claude \(the robot\) cannot do this/);
});

test('adminNameHold call: only a known answer, only on a hold, never by the robot', async () => {
  env.db = memDb(world());
  assert.match(await errOf(as('a@example.com', { action: 'call', answer: 'maybe' })), /Choose what the family said/);
  assert.match(await errOf(as('a@example.com', { action: 'call' })), /Choose what the family said/);
  env.db = memDb(world({ status: 'rejected', nameHold: null, phoneFamily: { kind: 'rejected', at } }));
  assert.match(await errOf(as('a@example.com', { action: 'call', answer: 'new-cert' })), /is not on a name hold\. Use "Done: we spoke to the family"/);
  assert.deepStrictEqual(await as('a@example.com', { action: 'phoned' }), { ok: true }, 'the old "Done" still works');
  assert.match(await errOf(adminNameHold({ auth: { token: { robot: true } }, data: { sid: SID, no: 'C-0009', action: 'call', answer: 'differ' } })), /Claude \(the robot\) cannot do this/);
});

test('adminNameHold disagree: a different full admin, with a reason; the ask goes, the hold stays, and it is logged', async () => {
  const ask = { by: 'Admin A', byEmail: 'a@example.com', at, certSurname: 'SAMPLE', certNames: 'ZODWA', why: 'Name does not match.', diff: 'first', reason: 'Family says it is the right certificate' };
  const docs = world();
  docs[`${P}/requests/C-0009`].nameHold.rejectAsk = ask;
  env.db = memDb(docs);
  assert.match(await errOf(as('a@example.com', { action: 'disagree', reason: 'Changed my mind' })), /You asked to reject it, so you cannot disagree with your own ask/);
  assert.match(await errOf(as('l@example.com', { action: 'disagree', reason: 'The robot misread it' })), /Only full admins/);
  assert.match(await errOf(as('b@example.com', { action: 'disagree', reason: ' no ' })), /Say why you do not agree/);
  assert.deepStrictEqual(await as('b@example.com', { action: 'disagree', reason: 'The robot misread the first name' }), { ok: true, kept: true });
  const r = docs[`${P}/requests/C-0009`];
  assert.deepStrictEqual([r.status, r.nameHold.rejectAsk, r.nameHold.certNames, r.nameHold.disagreements.map((d) => [d.by, d.reason, d.ask.by])],
    ['pending', undefined, 'ZODWA FLORRA', [['Admin B', 'The robot misread the first name', 'Admin A']]]);
  assert.deepStrictEqual(logs(docs), ["Name hold: did not agree to reject: C-0009 BP-0104: Admin B did not agree with Admin A's ask to reject. Why: The robot misread the first name. The hold stays."]);
  // With the ask gone, nothing can be confirmed; a new ask starts again, and still needs a different full admin.
  assert.match(await errOf(as('a@example.com', { action: 'confirm' })), /Nobody has asked to reject it yet/);
  assert.match(await errOf(as('b@example.com', { action: 'disagree', reason: 'Again, no' })), /Nobody has asked to reject it/);
});

test('adminNameHold reject: the reason for the second admin is kept with the ask and in the log', async () => {
  const docs = world(); env.db = memDb(docs);
  assert.deepStrictEqual(await as('a@example.com', { action: 'reject', certSurname: 'SAMPLE', certNames: 'ZODWA FLORRA', reason: '  Family says it is the   right certificate ' }), { ok: true, asked: true });
  const ask = docs[`${P}/requests/C-0009`].nameHold.rejectAsk;
  assert.deepStrictEqual([ask.by, ask.reason, ask.diff], ['Admin A', 'Family says it is the right certificate', 'first']);
  assert.match(logs(docs)[0], /Why: Family says it is the right certificate\. A different full admin must confirm\.$/);
  // Without a reason (a page from before 2.18.0) the ask is kept as before.
  const old = world(); env.db = memDb(old);
  await as('a@example.com', { action: 'reject', certSurname: 'SAMPLE', certNames: 'ZODWA FLORRA' });
  assert.strictEqual('reason' in old[`${P}/requests/C-0009`].nameHold.rejectAsk, false);
});
