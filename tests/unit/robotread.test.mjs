// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Robot suggestions (2.8.0): only the allowed fields of what Claude read are kept, in their own place (robotRead, robotNote);
// nothing it sends changes a status, amount or anything an admin typed, and a note never decides a pair. Made-up data only
// (the ID numbers are invented and only have a valid check digit).
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { digestHex } from '../../supabase/functions/api/lib/codes.js';
import { cleanSuggest, cleanNote, cleanConfidence, pairOf, refFacts } from '../../supabase/functions/api/lib/robotread.js';
import { adminDoubleKeep } from '../../supabase/functions/api/lib/admindoubles.js';
import { decided } from '../../supabase/functions/api/lib/confirmgate.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { memberRequests } from '../../supabase/functions/api/lib/member.js';
import { robotPayLine, robotPayDiffs, robotReqFill, robotIdLine, robotReqDiffs, idHashFor, nameCheckLines, nameHoldView } from '../../web/admin/robotread.js';
import { fmtDay } from '../../web/admin/fmt.js';

const ID = '8001015000086', ID2 = '7506150123080';
const msg = (re) => ({ message: re });

test('payment fields: only amount, date, reference and payer are kept; anything else is left out and named', () => {
  const r = cleanSuggest('payment', { amount: 150, date: '2026-12-03', reference: ' BP-0042 ', payer: 'Made Up Payer', status: 'confirmed', items: ['L-0009'], bp: 'BP-0001' });
  assert.deepStrictEqual(r.fields, { amount: 150, date: '2026-12-03', reference: 'BP-0042', payer: 'Made Up Payer' });
  assert.deepStrictEqual(r.dropped.sort(), ['bp', 'items', 'status']);
  assert.strictEqual(r.id, '');
  assert.deepStrictEqual(cleanSuggest('payment', { amount: 75.555 }).fields, { amount: 75.56 });
});

test('payment fields are checked: the amount is a number, the date is a real past date, texts at most 60 characters', () => {
  assert.throws(() => cleanSuggest('payment', { amount: '150' }), msg(/amount must be a number/));
  assert.throws(() => cleanSuggest('payment', { amount: -5 }), msg(/amount must be a number/));
  assert.throws(() => cleanSuggest('payment', { amount: 100000 }), msg(/amount must be a number/));
  assert.throws(() => cleanSuggest('payment', { date: '03/12/2026' }), msg(/YYYY-MM-DD/));
  assert.throws(() => cleanSuggest('payment', { date: '2099-01-01' }), msg(/YYYY-MM-DD/));
  assert.throws(() => cleanSuggest('payment', { reference: 'x'.repeat(61) }), msg(/longer than 60/));
  assert.throws(() => cleanSuggest('payment', { payer: 'y'.repeat(61) }), msg(/longer than 60/));
  assert.throws(() => cleanSuggest('payment', { status: 'confirmed' }), msg(/Nothing was read/));
  assert.throws(() => cleanSuggest('member', { amount: 1 }), msg(/payment or a request/));
  assert.deepStrictEqual(cleanSuggest('payment', { reference: 'BP\n0042\u0007' }).fields, { reference: 'BP 0042' });
});

test('certificate fields: a valid ID number comes back apart (never in the fields kept); the certificate number in the approve form\'s shape', () => {
  const r = cleanSuggest('request', { idNumber: '800101 5000 086', names: 'Made Up', surname: 'Person', certNo: 'b 1234-567', dateOfDeath: '2026-11-30', bp: 'BP-0001' });
  assert.strictEqual(r.id, ID);
  assert.deepStrictEqual(r.fields, { names: 'Made Up', surname: 'Person', certNo: 'B1234567', dateOfDeath: '2026-11-30' });
  assert.ok(!JSON.stringify(r.fields).includes(ID));
  assert.deepStrictEqual(r.dropped, ['bp']);
  assert.throws(() => cleanSuggest('request', { idNumber: '8001015000087' }), msg(/valid 13-digit/));
  assert.throws(() => cleanSuggest('request', { idNumber: '12345' }), msg(/valid 13-digit/));
  assert.throws(() => cleanSuggest('request', { certNo: 'AB1' }), msg(/5 to 20/));
  assert.throws(() => cleanSuggest('request', { dateOfDeath: '2099-12-01' }), msg(/date of death/));
  assert.throws(() => cleanSuggest('request', { amount: 75 }), msg(/Nothing was read/));
});

test('confidence, the note on a pair, and the pair itself', () => {
  assert.strictEqual(cleanConfidence(), 'low');
  assert.strictEqual(cleanConfidence('HIGH'), 'high');
  assert.throws(() => cleanConfidence('certain'), msg(/high, medium or low/));
  assert.deepStrictEqual(cleanNote({ text: ' Same time  and reference ', verdict: 'same-money' }), { text: 'Same time and reference', verdict: 'same-money' });
  assert.throws(() => cleanNote({ text: 'x'.repeat(401), verdict: 'unsure' }), msg(/longer than 400/));
  assert.throws(() => cleanNote({ text: 'ok', verdict: 'unsure' }), msg(/at least 3/));
  assert.throws(() => cleanNote({ text: 'fine text', verdict: 'confirm' }), msg(/verdict/));
  assert.deepStrictEqual(pairOf('P-0102+P-0101'), ['P-0101', 'P-0102']);
  assert.deepStrictEqual(pairOf(['P-0003', 'P-0001']), ['P-0001', 'P-0003']);
  for (const bad of ['P-0101', 'P-0101+P-0101', 'P-0101+C-0001', ['P-0001'], '']) assert.strictEqual(pairOf(bad), null);
});

test('the queue gives the robot only the BP numbers in a reference, never the names', () => {
  assert.deepStrictEqual(refFacts('Payment Received: Bp0042 MADE UP NAME'), { bps: ['BP-0042'], other: true });
  assert.deepStrictEqual(refFacts('BP-0042'), { bps: ['BP-0042'], other: false });
  assert.deepStrictEqual(refFacts(''), { bps: [], other: false });
});

test('the payment card: one line of what Claude read (2.32.0: was "Robot read"), and red lines where the amount or BP reference differs', () => {
  const rr = { amount: 150, date: '2026-12-03', reference: 'BP123', confidence: 'high' };
  assert.strictEqual(robotPayLine(rr), `Claude read: R150 · ${fmtDay('2026-12-03')} · ref BP123 (high)`);
  assert.strictEqual(robotPayLine({ confidence: 'low' }), 'Claude read: no amount (low)');
  assert.deepStrictEqual(robotPayDiffs({ amount: 100, reference: 'bp 42' }, { amount: 150, bp: 'BP-0042' }), ['Claude read R100, captured R150 — check']);
  assert.deepStrictEqual(robotPayDiffs({ amount: 150, reference: 'BP0043' }, { amount: 150, bp: 'BP-0042' }), ['Claude read ref BP0043, the payment is for BP-0042 — check']);
  assert.deepStrictEqual(robotPayDiffs({ amount: 150.004, reference: 'Made Up Name' }, { amount: 150, bp: 'BP-0042' }), [], 'a reference with no BP number is not called different');
  assert.deepStrictEqual(robotPayDiffs(null, { amount: 1 }), []);
});

test('the approve form: names and certificate number to fill; the ID compared by hash, the same hash the server keeps', async () => {
  assert.deepStrictEqual(robotReqFill({ names: 'Made Up', surname: 'Person', certNo: 'B1234567' }), { cs: 'Person', cn: 'Made Up', cno: 'B1234567' });
  assert.deepStrictEqual(robotReqFill(null), { cs: '', cn: '', cno: '' });
  const h = await idHashFor('demo', ID);
  assert.strictEqual(h, await digestHex('SHA-256', `demo|${ID}`));
  assert.strictEqual(await idHashFor('demo', '123'), '');
  const rr = { idLast4: '0086', idHash: h };
  assert.deepStrictEqual(robotIdLine(rr), { text: 'Claude read ID ending 0086', bad: false });
  assert.deepStrictEqual(robotIdLine(rr, { typedHash: h }), { text: 'Claude read ID ending 0086 — matches the ID typed here', bad: false });
  assert.strictEqual(robotIdLine(rr, { typedHash: await idHashFor('demo', ID2) }).bad, true);
  // 2.29.0: what the robot reads now is kept with the server's secret (idPep): the request's own is compared as it is, an ID typed
  // on the page by its last 4 digits.
  const rp = { idLast4: '0086', idPep: 'pep-a' };
  assert.strictEqual(robotIdLine(rp, { onRequest: { idPep: 'pep-a', idLast4: '0086' } }).bad, false);
  assert.strictEqual(robotIdLine(rp, { onRequest: { idPep: 'pep-b', idLast4: '3080' } }).bad, true);
  assert.match(robotIdLine(rp, { typedLast4: '0086' }).text, /last 4 digits match the ID typed here/);
  assert.strictEqual(robotIdLine(rp, { typedLast4: '1111' }).bad, true);
  assert.match(robotIdLine(rr, { onRequest: { idHash: 'other', idLast4: '3080' } }).text, /does not match the ID on the request \(ending 3080\)/);
  assert.strictEqual(robotIdLine({ ...rr, idOnMember: 'different' }).bad, true);
  assert.strictEqual(robotIdLine({ names: 'X' }), null);
  assert.deepStrictEqual(robotReqDiffs({ dateOfDeath: '2026-11-29', certNo: 'B1' }, { dateOfDeath: '2026-11-30', firstApproval: { certNo: 'B2' } }),
    [`Claude read date of death ${fmtDay('2026-11-29')}; the report says ${fmtDay('2026-11-30')} — check`, 'Claude read certificate no. B1; the first approval typed B2 — check']);
});

/* ---------- the actions, with a small in-memory store ---------- */

const KEY = 'unit-test-robot-key-robotread-0123456789-made-up';
const SID = 'demo';
const OWNER = 'o@test.local', B = 'b@test.local';

/** A tiny document store: get/set/update/merge, where ==/in, limit, getAll and transactions. Enough for these actions. */
function memDb(docs) {
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...d } : { ...d }; };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...d }; };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(docs[p][f]) : docs[p][f] === v))).slice(0, n).map(snap) }),
  });
  let auto = 0;
  return {
    doc: (path) => ({ path, get: async () => snap(path), set: async (d, o) => write(path, d, o && o.merge), update: async (d) => update(path, d) }),
    collection: (path) => ({ ...query(path), add: async (d) => write(`${path}/a${++auto}`, d), doc: () => { const p = `${path}/a${++auto}`; return { path: p, set: async (d) => write(p, d) }; } }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: async (r) => snap(r.path), set: (r, d, o) => writes.push(() => write(r.path, d, o && o.merge)), update: (r, d) => writes.push(() => update(r.path, d)), create: (r, d) => writes.push(() => write(r.path, d)) });
      writes.forEach((w) => w());
      return out;
    },
  };
}

const at = (h) => new Date(Date.parse('2026-12-03T08:00:00Z') + h * 36e5);
function world() {
  return {
    [`societies/${SID}`]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`societies/${SID}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`societies/${SID}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`societies/${SID}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', calls: {}, idHash: 'set-below' },
    [`societies/${SID}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0042', amount: 150, items: ['L-0001', 'L-0002'], paidOn: '2026-12-03', status: 'to-check', file: `societies/${SID}/payments/P-0101/P-0101 BP-0042.jpg`, receivedAt: at(0) },
    [`societies/${SID}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0042', amount: 150, items: ['L-0001', 'L-0002'], paidOn: '2026-12-03', status: 'to-check', file: `societies/${SID}/payments/P-0102/P-0102 BP-0042.jpg`, receivedAt: at(5) },
    [`societies/${SID}/payments/P-0090`]: { no: 'P-0090', bp: 'BP-0042', amount: 75, items: ['REG'], paidOn: '2026-11-01', status: 'confirmed', file: 'x', receivedAt: at(-700) },
    [`societies/${SID}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0042', personId: 'main', person: 'Made Up', dateOfDeath: '2026-11-30', status: 'pending', file: `societies/${SID}/requests/C-0003/C-0003 BP-0042.pdf`, receivedAt: at(1) },
  };
}

let docs;
async function call(fn, data, headers = { 'x-robot-key': KEY }) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}

test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  env.files = { signedUrl: async (p) => `https://files.test.local/${encodeURIComponent(p)}?token=short` };
  docs = world();
  docs[`societies/${SID}/members/BP-0042`].idHash = await digestHex('SHA-256', `unit-test-pepper|id|${ID}`);
  env.db = memDb(docs);
});

test('the queue: waiting proofs and open certificates with short links, open pairs with facts and no names', async () => {
  const r = await call('adminRobotQueue', {});
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const q = r.body.result;
  assert.deepStrictEqual(q.payments.map((p) => p.no), ['P-0101', 'P-0102'], 'only payments waiting for a check, oldest first');
  assert.deepStrictEqual([q.payments[0].amount, q.payments[0].items, q.payments[0].proofs[0].ext], [150, ['L-0001', 'L-0002'], '.jpg']);
  assert.match(q.payments[0].proofs[0].url, /^https:\/\/files\.test\.local\//);
  assert.deepStrictEqual(q.requests.map((x) => [x.no, x.dateOfDeath, x.certificate.ext]), [['C-0003', '2026-11-30', '.pdf']]);
  assert.strictEqual(q.pairs.length, 1);
  assert.strictEqual(q.pairs[0].pair, 'P-0101+P-0102');
  const text = JSON.stringify(q);
  for (const word of ['Made', 'Owner Person', 'member":"']) assert.ok(!text.includes(word), `no "${word}" in the queue`);
  assert.ok(Object.values(docs).some((d) => d.action === 'Robot queue'), 'logged');
});

test('a suggestion on a payment: robotRead saved, status, amount and items unchanged; then it leaves the queue', async () => {
  const before = structuredClone(docs[`societies/${SID}/payments/P-0101`]);
  const r = await call('adminRobotSuggest', { kind: 'payment', no: 'P-0101', fields: { amount: 100, date: '2026-12-03', reference: 'BP0042', status: 'confirmed' }, confidence: 'high', notes: 'clear picture' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(r.body.result.dropped, ['status']);
  const p = docs[`societies/${SID}/payments/P-0101`];
  assert.deepStrictEqual([p.status, p.amount, p.items], [before.status, before.amount, before.items], 'the robot cannot change the payment');
  assert.deepStrictEqual([p.robotRead.amount, p.robotRead.reference, p.robotRead.confidence, p.robotRead.robot, p.robotRead.by], [100, 'BP0042', 'high', true, 'Claude for Owner']);
  const { robotRead, ...rest } = p;
  assert.deepStrictEqual(rest, before, 'nothing else on the payment changed');
  assert.deepStrictEqual((await call('adminRobotQueue', {})).body.result.payments.map((x) => x.no), ['P-0102']);
  // Never on a payment already decided, and never a field in the wrong shape.
  // 2.40.0: a confirmed payment only while it is on the nightly bank list (there is no statement saved here, so it is not).
  docs[`societies/${SID}/payments/P-0102`].status = 'confirmed';
  assert.match((await call('adminRobotSuggest', { kind: 'payment', no: 'P-0102', fields: { amount: 150 } })).body.error.message, /confirmed and not on the "Confirmed payments seen in the bank" list/);
  docs[`societies/${SID}/payments/P-0102`].status = 'rejected';
  assert.match((await call('adminRobotSuggest', { kind: 'payment', no: 'P-0102', fields: { amount: 150 } })).body.error.message, /no longer waiting/);
  assert.match((await call('adminRobotSuggest', { kind: 'payment', no: 'P-0101', fields: { amount: '150' } })).body.error.message, /must be a number/);
});

test('a suggestion on a death certificate: names and certificate number kept, the ID only as its last 4 digits and the request hash', async () => {
  const r = await call('adminRobotSuggest', { kind: 'request', no: 'C-0003', fields: { idNumber: ID, names: 'Made', surname: 'Up', certNo: 'B1234567', dateOfDeath: '2026-11-30' }, confidence: 'medium' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const x = docs[`societies/${SID}/requests/C-0003`];
  assert.deepStrictEqual([x.status, x.robotRead.idLast4, x.robotRead.idOnMember, x.robotRead.certNo], ['pending', '0086', 'same', 'B1234567']);
  // 2.29.0: kept with the server's secret (as a member's own ID and the request's), never the easy `${sid}|id` hash.
  assert.strictEqual(x.robotRead.idPep, await digestHex('SHA-256', `unit-test-pepper|id|${ID}`), 'the same hash the approve form keeps');
  assert.ok(!('idHash' in x.robotRead), 'no hash without the secret');
  assert.ok(!JSON.stringify(docs).includes(ID), 'the full ID number is kept nowhere');
  assert.ok(!('idPep' in r.body.result.robotRead), 'the hash is not sent back');
  assert.ok(!x.idHash && !x.certNo, 'nothing the approve form fills was set on the request');
  // A different ID from the main member's own: said so.
  await call('adminRobotSuggest', { kind: 'request', no: 'C-0003', fields: { idNumber: ID2 } });
  assert.strictEqual(docs[`societies/${SID}/requests/C-0003`].robotRead.idOnMember, 'different');
  docs[`societies/${SID}/requests/C-0003`].status = 'approved';
  assert.match((await call('adminRobotSuggest', { kind: 'request', no: 'C-0003', fields: { names: 'X Y' } })).body.error.message, /no longer open/);
});

test('a note on a pair: kept as advice; the pair stays open, nothing is freed, and deciding the pair keeps the note', async () => {
  const r = await call('adminRobotDoubleNote', { pair: 'P-0102+P-0101', text: 'Same slip time and reference on both pictures.', verdict: 'same-money' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const c = docs[`societies/${SID}/doubleChecks/P-0101+P-0102`];
  assert.deepStrictEqual([c.decision, c.robotNote.verdict, c.robotNote.robot], [undefined, 'same-money', true]);
  // Still open on the Doubles page, with the note; the later payment is still held.
  const d = (await call('adminRobotQueue', {})).body.result;
  assert.strictEqual(d.pairs.length, 0, 'noted pairs leave the robot queue');
  assert.strictEqual((await decided(SID, 'P-0102', ['P-0101'])).size, 0, 'a note never frees a payment');
  const req = { auth: { token: { email: B, email_verified: true } }, data: { sid: SID } };
  const { adminDoubles } = await import('../../supabase/functions/api/lib/admindoubles.js');
  const open = (await adminDoubles(req)).open;
  assert.deepStrictEqual(open.map((x) => [x.key, x.robotNote && x.robotNote.verdict]), [['P-0101+P-0102', 'same-money']]);
  // Wrong shapes, unknown pairs and too long notes are refused.
  assert.match((await call('adminRobotDoubleNote', { pair: 'P-0101+P-0090', text: 'not a pair at all', verdict: 'unsure' })).body.error.message, /not an open pair/);
  assert.match((await call('adminRobotDoubleNote', { pair: 'P-0101+P-0102', text: 'x'.repeat(401), verdict: 'unsure' })).body.error.message, /longer than 400/);
  // An admin decides: the note stays with the decision, the pair leaves the list, and the robot cannot note it again.
  await adminDoubleKeep({ ...req, data: { sid: SID, a: 'P-0101', b: 'P-0102', note: 'two slips on the statement' } });
  const kept = docs[`societies/${SID}/doubleChecks/P-0101+P-0102`];
  assert.deepStrictEqual([kept.decision, kept.robotNote.verdict], ['both-real', 'same-money']);
  assert.strictEqual((await adminDoubles(req)).open.length, 0);
  assert.match((await call('adminRobotDoubleNote', { pair: 'P-0101+P-0102', text: 'again please', verdict: 'unsure' })).body.error.message, /not an open pair/);
});

test('members never see what the robot read on their own payment or request; admins do', async () => {
  docs[`societies/${SID}/payments/P-0101`].robotRead = { amount: 100, confidence: 'high' };
  docs[`societies/${SID}/requests/C-0003`].robotRead = { idLast4: '0086', names: 'Made' };
  const memberTok = { role: 'member', sid: SID, bp: 'BP-0042' };
  for (const path of [`societies/${SID}/payments/P-0101`]) {
    const m = await read(memberTok, { path });
    assert.ok(m.exists && !('robotRead' in m.data), `${path}: hidden from the member`);
    assert.ok((await read({ email: B, email_verified: true }, { path })).data.robotRead, `${path}: shown to a full admin`);
  }
  // Since 2.11.0 a member reads their requests only through memberRequests, which leaves out everything but the safe fields.
  await assert.rejects(read(memberTok, { path: `societies/${SID}/requests/C-0003` }), /permissions/);
  const own = await memberRequests({ auth: { token: memberTok }, data: {} });
  assert.deepStrictEqual(own.requests.map((x) => x.no), ['C-0003']);
  assert.ok(!JSON.stringify(own).includes('robotRead') && !JSON.stringify(own).includes('0086'));
  assert.ok((await read({ email: B, email_verified: true }, { path: `societies/${SID}/requests/C-0003` })).data.robotRead, 'shown to a full admin');
  const list = await read(memberTok, { parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0042']] });
  assert.ok(list.docs.length && list.docs.every((d) => !('robotRead' in d.data)));
});

test('the name check on the request card: Names match in green, otherwise the flag and the reason in red', () => {
  assert.strictEqual(nameCheckLines(null), null);
  assert.deepStrictEqual(nameCheckLines({ result: 'match', text: 'Names match' }), { ok: true, lines: ['Names match'] });
  const t = 'Name does not match. List: Made Up Person. Certificate: PERSON, OTHER. The surname matches; no first name matches.';
  assert.deepStrictEqual(nameCheckLines({ result: 'mismatch', text: t }), { ok: false, lines: [t] });
  assert.deepStrictEqual(nameCheckLines({ result: 'mismatch', text: t, flag: 'Name may not match — check the certificate' }), { ok: false, lines: ['Name may not match — check the certificate', t] });
});

test('a name hold shows the names once: the list against the certificate, and what is the same (2.17.1)', () => {
  assert.strictEqual(nameHoldView(null), null);
  const hold = { list: 'Florence Example', certSurname: 'EXAMPLE', certNames: 'ZODWA FLORRA', result: 'mismatch', diff: 'first', by: 'System (name check)' };
  const v = nameHoldView(hold, { confidence: 'high' });
  assert.deepStrictEqual(v, { list: 'Florence Example', cert: 'ZODWA FLORRA EXAMPLE', close: false, robot: 'high',
    parts: [{ ok: true, text: 'Surname: same' }, { ok: false, text: 'First names: none the same' }] });
  assert.deepStrictEqual(nameHoldView({ ...hold, diff: 'surname', by: 'Admin A' }, null).parts.map((p) => p.ok), [false, true]);
  assert.strictEqual(nameHoldView({ ...hold, by: 'Admin A' }, { confidence: 'high' }).robot, '', 'typed by an admin: not the robot');
  assert.deepStrictEqual(nameHoldView({ ...hold, diff: 'both' }, null).parts.map((p) => p.text), ['Surname: not the same', 'First names: none the same']);
  // Close names: still held, and the panel never says it may be the same person (only the certificate counts).
  const close = nameHoldView({ ...hold, result: 'soft', certNames: 'FLORENCEA' }, null);
  assert.deepStrictEqual([close.close, close.parts[1].text], [true, 'First names: close, not the same']);
  assert.ok(!/same person/i.test(JSON.stringify(close)));
  assert.deepStrictEqual(nameHoldView({ ...hold, result: 'incomplete', certNames: '' }, null).parts, [{ ok: false, text: 'The certificate names were not read in full' }]);
});
