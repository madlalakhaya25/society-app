// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.65.0: a member save writes only what changed. Before, every save rewrote the member, the whole roster and the society document.
// Now: nothing when nothing changed; the member alone when a field the roster does not show changed; the roster too when the
// member's roster entry changed; the society's counts only when the numbers change. After every kind of change the roster and the
// counts are exactly what rebuilding them from the members gives. Real actions on the in-memory store; made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { countDb } from './countdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { withMember, withTwoMembers, log } from '../../supabase/functions/api/lib/adminauth.js';
import { adminAddMember, adminMember, markLeft, maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { canon, same, copy } from '../../supabase/functions/api/lib/same.js';
import { Timestamp } from '../../supabase/functions/api/lib/store.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const R = `${S}/stats/roster`, M = (bp) => `${S}/members/${bp}`;
const as = (data, email = 'one@test.local') => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const admin = { name: 'Admin One', email: 'one@test.local' };
const mem = (i, more = {}) => ({ bp: `BP-000${i}`, name: 'Made', surname: `Up${i}`, cell: `071000000${i}`, status: 'active', joinedAt: ago(100), regFee: { status: 'paid' },
  calls: {}, credit: 0, creditLog: [], family: [{ id: 'p1', name: 'Kin', surname: `Up${i}`, role: 'next-of-kin', addedAt: ago(100) }], ...more });

let docs, c;
function world() {
  docs = { [S]: { name: 'Invented', levy: 75, regFee: 65, maxMembers: 5, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: { name: 'Admin One', email: 'one@test.local', role: 'full', popia: { version: '1' } } };
  for (let i = 1; i <= 4; i++) docs[M(`BP-000${i}`)] = mem(i);
  docs[M('BP-0004')].status = 'waiting';
  const list = [1, 2, 3, 4].map((i) => roster.entry(docs[M(`BP-000${i}`)])).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  docs[R] = { list, updatedAt: ago(1) };
  docs[S].counts = { ...roster.counts(list), at: ago(1) };
  c = countDb(docs); env.db = c.db; env.secret = async () => 'made-up-pepper';
}
/** The roster and the counts are exactly what rebuilding them from the member documents gives. */
function exact(what) {
  const fromMembers = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/members/`)).map(([, m]) => roster.entry(m)).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  assert.ok(same(docs[R].list, fromMembers), `${what}: the roster is the members' entries`);
  const { at, ...counts } = docs[S].counts;
  assert.deepStrictEqual(counts, roster.counts(fromMembers), `${what}: the counts`);
}
const wrote = () => Object.keys(c.n.written).sort();
const step = async (what, fn) => { c.reset(); await fn(); exact(what); return wrote(); };

test('same and copy: dates compare as saved, key order does not matter, a copy never changes the original', () => {
  assert.ok(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(same({ at: new Date(5000) }, { at: new Timestamp(5000) }), 'a Date and a Timestamp for the same moment');
  assert.ok(same({ a: 1, gone: undefined }, { a: 1 }), 'undefined is not saved');
  assert.ok(!same({ a: 1 }, { a: '1' }));
  assert.ok(!same([1, 2], [2, 1]), 'order in a list matters');
  assert.notStrictEqual(canon({ at: Symbol('serverTimestamp') }), canon({ at: new Date() }), 'the server time is always a change');
  const m = { a: { b: [1, 2] }, at: new Date(1000), t: new Timestamp(7) };
  const k = copy(m);
  k.a.b.push(3); k.at.setTime(2000);
  assert.deepStrictEqual(m.a.b, [1, 2]);
  assert.strictEqual(m.at.getTime(), 1000);
  assert.strictEqual(k.t.toMillis(), 7);
});

test('a save that changes nothing writes nothing; a log line alone writes only the log line', async () => {
  world();
  assert.deepStrictEqual(await step('nothing', () => withMember('demo', 'BP-0001', async () => false)), []);
  assert.strictEqual(c.n.commits, 0);
  // Read and put back exactly as it was (a Timestamp for a Date, keys in another order): still nothing.
  assert.deepStrictEqual(await step('same again', () => withMember('demo', 'BP-0001', async (m) => { const { name, ...rest } = m; Object.keys(m).forEach((k) => delete m[k]); Object.assign(m, rest, { name }); m.joinedAt = new Timestamp(rules.toMs(m.joinedAt)); })), []);
  const w = await step('log only', () => withMember('demo', 'BP-0001', async (m, tx) => { log('demo', admin, 'Looked', 'BP-0001', tx); }));
  assert.strictEqual(w.length, 1);
  assert.match(w[0], /\/log\//);
});

test('only what changed is written, and the roster and counts stay exact after every kind of change', async () => {
  world();
  const member = M('BP-0001'), soc = S;
  // A field the roster does not show: the member only.
  assert.deepStrictEqual(await step('a note', () => withMember('demo', 'BP-0001', async (m) => { m.note = 'Called on Monday'; })), [member]);
  // A roster field that leaves the counts as they are: the member and the roster, not the society.
  assert.deepStrictEqual(await step('cellphone', () => withMember('demo', 'BP-0001', async (m) => { m.cell = '0719999999'; })), [member, R]);
  assert.deepStrictEqual(await step('hold', () => withMember('demo', 'BP-0001', async (m) => { m.onHold = { since: ago(1), callId: 'L-0001' }; })), [member, R]);
  assert.deepStrictEqual(await step('hold ends', () => withMember('demo', 'BP-0001', async (m) => { rules.endHold(m, 'payment', ago(0)); })), [member, R]);
  assert.deepStrictEqual(await step('payment confirmed', () => withMember('demo', 'BP-0001', async (m) => { m.calls = { ...m.calls, 'L-0001': 'paid' }; })), [member, R]);
  // Credit: the member, its credit line document, and the roster (it shows credit).
  const credit = await step('credit', () => withMember('demo', 'BP-0001', async (m) => { m.credit = 10; rules.creditNote(m, { amount: 10, reason: 'Paid ahead', by: 'Admin One', at: new Date() }); }));
  assert.deepStrictEqual(credit.filter((p) => !p.includes('/credits/')), [member, R]);
  assert.ok(credit.some((p) => p.includes('/credits/')), 'the credit line is kept');
  // Changes that move the counts: the society document too.
  assert.deepStrictEqual(await step('joining fee not paid', () => withMember('demo', 'BP-0002', async (m) => { m.regFee = { status: 'unpaid' }; })), [soc, M('BP-0002'), R]);
  assert.deepStrictEqual(await step('joining fee paid', () => withMember('demo', 'BP-0002', async (m) => { m.regFee = { status: 'paid', paidAt: new Date() }; })), [soc, M('BP-0002'), R]);
  assert.deepStrictEqual(await step('family emptied', () => withMember('demo', 'BP-0003', async (m) => { m.family = []; })), [soc, M('BP-0003'), R]);
  assert.deepStrictEqual(await step('family added', () => withMember('demo', 'BP-0003', async (m) => { m.family = [{ id: 'p2', name: 'Baby', surname: 'Up3', role: 'child', addedAt: new Date() }]; })), [soc, M('BP-0003'), R]);
  assert.deepStrictEqual(await step('a second person', () => withMember('demo', 'BP-0003', async (m) => { m.family.push({ id: 'p3', name: 'Gogo', surname: 'Up3', role: 'parent', addedAt: new Date() }); })), [M('BP-0003'), R]);
  assert.deepStrictEqual(await step('a death in the family', () => withMember('demo', 'BP-0003', async (m) => { m.family[1].deceasedAt = new Date(); })), [M('BP-0003'), R]);
  // Real actions: moved off the waiting list, marked as left, a new member, the hold check.
  const t = await step('activated', () => adminMember(as({ bp: 'BP-0004', op: 'activate' })));
  assert.deepStrictEqual(t.filter((p) => !p.includes('/log/')), [soc, M('BP-0004'), R]);
  const left = await step('left', () => markLeft('demo', admin, 'BP-0002', 'Moved away'));
  assert.deepStrictEqual(left.filter((p) => !p.includes('/log/')), [soc, M('BP-0002'), R]);
  const added = await step('a new member', () => adminAddMember(as({ name: 'New', surname: 'Person', cell: '0715550000' })));
  assert.ok(added.includes(R) && added.includes(soc) && added.includes(M('BP-0005')), added.join());
  // Two members at once (a baby moved): both entries, one roster write.
  const two = await step('two members', () => withTwoMembers('demo', 'BP-0001', 'BP-0003', async (a, b) => { const [p] = b.family.splice(0, 1); a.family.push(p); }));
  assert.deepStrictEqual(two, [member, M('BP-0003'), R], 'both entries change (fam); the counts do not');
  assert.strictEqual(c.n.written[R], 1);
  // A removal (the record is deleted, as a repair may do): the roster is rebuilt and stays exact.
  delete docs[M('BP-0005')];
  await roster.rebuild('demo');
  exact('removed');
});

test('an out-of-date roster entry is put right by the next save, even one that changes nothing on the member', async () => {
  world();
  docs[M('BP-0001')].cell = '0712222222'; // changed outside withMember (as some older calls do)
  const w = await step('healed', () => withMember('demo', 'BP-0001', async () => {}));
  assert.deepStrictEqual(w, [R]);
  // A missing roster is made again from the members.
  delete docs[R];
  await withMember('demo', 'BP-0002', async () => {});
  exact('rebuilt');
});

test('the hold check puts a member on hold: member and roster written; with nothing due it writes no member', async () => {
  world();
  docs[`${S}/calls/L-0001`] = { id: 'L-0001', open: true, amount: 75, person: 'Late One', openedAt: ago(6), due: ago(1) };
  for (const bp of ['BP-0002', 'BP-0003']) docs[M(bp)].calls = { 'L-0001': 'paid' };
  await roster.rebuild('demo');
  const w = await step('hold check', () => maybeApplyHolds('demo', NOW, 0));
  assert.deepStrictEqual(w.filter((p) => !p.includes('/log/') && !p.includes('/private/')), [M('BP-0001'), R]);
  assert.ok(docs[M('BP-0001')].onHold);
  delete docs[`${S}/private/holdcheck`];
  const again = await step('again', () => maybeApplyHolds('demo', NOW + 60e3, 0));
  assert.deepStrictEqual(again, [`${S}/private/holdcheck`]);
  assert.strictEqual(c.n.tx, 0);
});
