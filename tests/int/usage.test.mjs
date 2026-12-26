// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The owner's Insights numbers (2.91.2: the older "How the app is doing" page is gone): sign-ins that worked and failed are counted, and nothing personal is returned.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken } from './helpers.mjs';

const SID = newSid('usage');
const A = client(), M = client(), X = client();
const EMAIL = `a-${SID.slice(-6)}@test.local`;
const mem = (bp, name) => ({ bp, name, surname: 'Usagetest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Usage Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL] },
    [`societies/${SID}/admins/${EMAIL}`]: { email: EMAIL, name: 'Admin A', role: 'full', popia: { version: '2026-11' } },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', 'One'),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', 'Two'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
});

test('sign-ins are counted, and the report holds counts only', async () => {
  await X.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '9999' }).catch(() => {});
  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' });
  assert.ok(token);
  A.asAdmin(await adminToken(EMAIL)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  const r = await A.call('adminInsights', { sid: SID }); // 2.91.2: the older usage page (adminUsage) is gone; Insights counts the same
  assert.match(r.version, /^\d+\.\d+\.\d+$/);
  assert.deepStrictEqual([r.signIn.ok, r.signIn.fail, r.signIn.ratePct], [1, 1, 50]);
  assert.deepStrictEqual([r.used.active, r.used.everN, r.used.last7N], [2, 1, 1]);
  const text = JSON.stringify(r);
  assert.ok(!text.includes('0821230000') && !text.includes('Usagetest'), 'no cellphone numbers or names in the report');
});

test('each failed sign-in counts its reason (counts only), and the message the member sees never changes', async () => {
  const { readDoc } = await import('./helpers.mjs');
  const { errOf } = await import('./helpers.mjs');
  const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const before = (await readDoc(`societies/${SID}/usage/${day}`)) || {};
  const n = (k) => (before[k] || 0);
  const same = /We could not match those details/;
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0099', cell: '0821230000', code: '1234' })), same);   // no such member
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0829999999', code: '1234' })), same);   // cellphone does not match
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '0000' })), same);   // wrong code
  for (let i = 0; i < 5; i++) await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '1111' }));
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '1111' })), /Too many wrong tries/); // blocked
  const after = await readDoc(`societies/${SID}/usage/${day}`);
  assert.strictEqual((after.failNoMember || 0) - n('failNoMember'), 1);
  assert.strictEqual((after.failCell || 0) - n('failCell'), 1);
  assert.strictEqual((after.failCode || 0) - n('failCode'), 1 + 5 - 0, 'the wrong code on BP-0001 and the five on BP-0002 (no code on file)');
  assert.strictEqual((after.failBlocked || 0) - n('failBlocked'), 1);
  assert.ok(!JSON.stringify(after).includes('BP-0099'), 'no BP number is kept for failures');
});

test('the help number: public, digits only, and only full admins can set it', async () => {
  const pub = client();
  assert.deepStrictEqual(await pub.call('helpInfo', { sid: SID }), { helpCell: '' });
  await A.call('adminSetHelpCell', { sid: SID, cell: '+27 82 555 0101' });
  assert.deepStrictEqual(await pub.call('helpInfo', { sid: SID }), { helpCell: '0825550101' });
  const { errOf } = await import('./helpers.mjs');
  assert.match(await errOf(A.call('adminSetHelpCell', { sid: SID, cell: '123' })), /valid cellphone/);
  await A.call('adminSetHelpCell', { sid: SID, cell: '' });
  assert.deepStrictEqual(await pub.call('helpInfo', { sid: SID }), { helpCell: '' });
});

test('the join facts: public, and only the figures people need before joining', async () => {
  const pub = client();
  const j = await pub.call('joinInfo', { sid: SID });
  assert.deepStrictEqual(Object.keys(j).sort(), ['family', 'full', 'levy', 'max', 'open', 'payout', 'regFee'], 'no waiting count while there is room');
  assert.strictEqual(j.family, 14);
  assert.strictEqual(typeof j.levy, 'number');
});

test('screen views are counted anonymously: known screens only, counts only', async () => {
  const { readDoc } = await import('./helpers.mjs');
  const pub = client();
  const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const before = ((await readDoc(`societies/${SID}/usage/${day}`)) || {}).views || {};
  const n = (v, side, s) => ((v[side] || {})[s] || 0);
  await pub.call('trackView', { sid: SID, side: 'm', screens: ['home', 'home', 'pay', 'not-a-screen', 'BP-0001'] });
  await pub.call('trackView', { sid: SID, side: 'a', screens: ['todo'] });
  await pub.call('trackView', { sid: SID, side: 'a', screens: ['pay'] }); // "pay" is a member screen: ignored on the admin side
  await pub.call('trackView', { sid: 'nosuchsociety-xyz', side: 'm', screens: ['home'] }); // no such society: nothing is stored
  const after = (await readDoc(`societies/${SID}/usage/${day}`)).views;
  assert.strictEqual(n(after, 'm', 'home') - n(before, 'm', 'home'), 2);
  assert.strictEqual(n(after, 'm', 'pay') - n(before, 'm', 'pay'), 1);
  assert.strictEqual(n(after, 'a', 'todo') - n(before, 'a', 'todo'), 1);
  assert.strictEqual(n(after, 'a', 'pay'), n(before, 'a', 'pay'), 'a member screen is not counted on the admin side');
  assert.deepStrictEqual(Object.keys(after.m).filter((k) => !['home', 'signin', 'link', 'newcode', 'popia', 'privacy', 'family', 'pay', 'report', 'status', 'find', 'join'].includes(k)), [], 'an unknown screen name is ignored');
  const doc = await readDoc(`societies/${SID}/usage/${day}`);
  assert.ok(!Object.values(doc.views.m).some((v) => typeof v !== 'number'), 'only numbers are kept');
});

test('Insights: owner only, the reply has the expected shape, and no member names or cellphone numbers', async () => {
  const OTHER = `b-${SID.slice(-6)}@test.local`;
  await seed({ [`societies/${SID}/admins/${OTHER}`]: { email: OTHER, name: 'Admin B', role: 'full', popia: { version: '2026-11' } } });
  const B = client(); B.asAdmin(await adminToken(OTHER)); await B.call('adminActivate', {});
  const { errOf } = await import('./helpers.mjs');
  assert.match(await errOf(B.call('adminInsights', { sid: SID })), /Only the society owner/);
  const r = await A.call('adminInsights', { sid: SID });
  for (const k of ['used', 'signIn', 'selfService', 'funnels', 'screens', 'admins', 'busy', 'refusals']) assert.ok(k in r, `has ${k}`);
  assert.strictEqual(r.used.trend.length, 4);
  assert.strictEqual(r.busy.length, 24);
  assert.deepStrictEqual(Object.keys(r.signIn.reasons).sort(), ['blocked', 'cell', 'code', 'noMember']);
  assert.ok(r.signIn.reasons.noMember >= 1 && r.signIn.reasons.cell >= 1 && r.signIn.reasons.code >= 1, 'reasons come from the counters');
  assert.ok(r.screens.m.some((x) => x.screen === 'home'), 'screen counts come from trackView');
  const text = JSON.stringify(r);
  assert.ok(!text.includes('0821230000') && !text.includes('Usagetest'), 'no cellphone numbers or member names');
});
