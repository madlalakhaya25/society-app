// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.63.1: To do's one call for what else it shows (adminTodoExtras), through the api and the database: the same answers as
// adminAlerts, adminDuplicates and adminTodoMore, for full and limited admins, never for Claude. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('todoextras');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), Lim = client(), R = client();
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const person = (id, name, more = {}) => ({ id, name, relationship: 'Child', role: 'dependent', addedAt: ago(90), ...more });
const member = (bp, name, surname, more = {}) => ({ bp, name, surname, cell: `08212300${bp.slice(-2)}`, status: 'active', joinedAt: ago(200),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], credit: 0, ...more });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Extras Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a], certMonths: 6 },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', super: true },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Limited L', role: 'limited' },
    // The same ID twice, a next of kin listed again as a child, one person on two lists, a member who left (never counted).
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'Thandi', 'Extratest', { idHash: `id-${tag}`, family: [person('n1', 'Sipho Madeup', { role: 'next-of-kin', relationship: 'Brother' }), person('d1', 'Sipho Madeup'), person('d2', 'Zola Shared')] }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Bongi', 'Inventa', { idHash: `id-${tag}`, family: [person('d1', 'Zola Shared')] }),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 'Nomsa', 'Sampla', { status: 'left', idHash: `id-${tag}` }),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', person: 'Gogo Madeup', amount: 75, open: true, openedAt: ago(3), due: new Date(Date.now() + 2 * DAY) },
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, paidOn: '2026-12-20', status: 'to-check', items: ['L-0001'], method: 'EFT', receivedAt: ago(1) },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0002', status: 'paid', paidVia: { name: 'Admin B' }, paidAt: ago(20), paidAmount: 15000 },
    [`societies/${SID}/extraTime/L-0001_BP-0002`]: { callId: 'L-0001', bp: 'BP-0002', days: 2, reason: 'Made up reason', status: 'asked', askedBy: 'Admin A', askedByEmail: E.a },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(Lim, E.l);
  R.asRobot(LOCAL_TEST_KEY);
});

test('a full admin: one call with the same answers as the three calls', async () => {
  const one = await A.call('adminTodoExtras', { sid: SID });
  const [alerts, dups, more] = [await A.call('adminAlerts', { sid: SID }), await A.call('adminDuplicates', { sid: SID }), await A.call('adminTodoMore', { sid: SID })];
  assert.deepStrictEqual(one, { dups, alerts, more });
  assert.deepStrictEqual(one.alerts.same.map((x) => [x.a, x.b]), [['BP-0001', 'BP-0002']]);
  assert.deepStrictEqual(one.alerts.onward.map((x) => x.no), ['C-0001']);
  assert.deepStrictEqual(one.dups.twice.map((x) => x.bp), ['BP-0001']);
  assert.deepStrictEqual(one.dups.pairs.map((x) => [x.a.bp, x.b.bp]), [['BP-0001', 'BP-0002']]);
  assert.deepStrictEqual(one.more.extra.map((x) => x.id), ['L-0001_BP-0002']);
});

test('a limited admin gets only the people listed twice; Claude is refused', async () => {
  const r = await Lim.call('adminTodoExtras', { sid: SID });
  assert.deepStrictEqual(r, { dups: await Lim.call('adminDuplicates', { sid: SID }), alerts: null, more: null });
  const e = await R.call('adminTodoExtras', { sid: SID }).catch((x) => x);
  assert.strictEqual(e.code, 'permission-denied');
});
