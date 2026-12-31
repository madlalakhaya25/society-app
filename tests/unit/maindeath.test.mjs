// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// When the main member dies: the message to the group, who reported it, the quiet days, the reminders, and no marking as left while a
// support request is open. With the small in-memory store. All data is made up.
import { personSays } from '../../web/member/familymap.js';
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { mourning } from '../../supabase/functions/api/lib/pledge.js';
import { approveOnce } from '../../supabase/functions/api/lib/admincalls.js';
import { openNext } from '../../supabase/functions/api/lib/callline.js';
import { adminMember, markLeft } from '../../supabase/functions/api/lib/adminmembers.js';
import { fileDeathRequest } from '../../supabase/functions/api/lib/member.js';
import { remindToday } from '../../supabase/functions/api/lib/week.js';
import { pledgeRows } from '../../supabase/functions/api/lib/pledge.js';
import { linkMessage } from '../../supabase/functions/api/lib/adminmembers.js';
import { oldNumberNotice } from '../../supabase/functions/api/lib/admincells.js';
import { kinRows } from '../../supabase/functions/api/lib/kin.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';
import { lostWords, reporterBox } from '../../web/admin/deathform.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const src = (f) => readFileSync(new URL('../../web/' + f, import.meta.url), 'utf8');
const admin = (n) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popia: { version: '1', acceptedAt: ago(30) } });
const as = (n, data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
let docs;
test.beforeEach(() => {
  docs = {
    [S]: { levy: 75, payout: 15000 }, [`${S}/admins/one@test.local`]: admin('one'),
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Sipho', surname: 'Madeup', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, popia: { version: '1', acceptedAt: ago(100) }, calls: {}, credit: 0,
      family: [{ id: 'k1', name: 'Nomsa Madeup', role: 'next-of-kin', relationship: 'Spouse', cell: '0720000003', addedAt: ago(150) }] },
  };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {}, remove: async () => {} };
});
const mem = () => docs[`${S}/members/BP-0001`];
const file = () => ({ name: 'c.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.4 a').toString('base64') });
const report = (more = {}) => fileDeathRequest('demo', 'BP-0001', { personId: 'main', dateOfDeath: day(1), claimant: 'Nomsa Madeup', claimantCell: '0720000003', consent: true, file: file(), ...more }, 'Member').then((r) => docs[`${S}/requests/${r.requestNo}`]);

test('the contribution keeps that the main member died, opened at once or from the line, and the group message says so', async () => {
  const req = (n, personId) => ({ no: `C-000${n}`, bp: 'BP-0001', member: 'Sipho Madeup', personId, person: 'x', certName: 'x', status: 'pending', dateOfDeath: day(2) });
  Object.assign(docs, { [`${S}/requests/C-0001`]: req(1, 'main'), [`${S}/requests/C-0002`]: req(2, 'main'), [`${S}/requests/C-0003`]: req(3, 'k1') });
  const ok = (n) => approveOnce('demo', `C-000${n}`, { ...docs[`${S}/requests/C-000${n}`] }, { status: 'approved', certName: 'Sipho Madeup' }, docs[S], { name: 'Admin one' });
  await ok(1); await ok(2); await ok(3);
  await openNext('demo', Date.now() + 5 * DAY + 1000); await openNext('demo', Date.now() + 10 * DAY + 5000);
  const c = [1, 2, 3].map((n) => docs[`${S}/calls/L-000${n}`]);
  assert.deepStrictEqual(c.map((x) => x.main), [true, true, false]);
  assert.strictEqual(lostWords(c[0], (x) => x, '1 Jan 2027'), 'our member Sipho Madeup passed away on 1 Jan 2027');
  assert.strictEqual(lostWords({ ...c[2], person: 'Nomsa Madeup' }, (x) => x, '1 Jan 2027'), 'our member Sipho Madeup has lost Nomsa Madeup, who passed away on 1 Jan 2027');
  // A contribution from before this change has no mark: the same name twice is the main member.
  assert.strictEqual(lostWords({ member: 'SIPHO MADEUP', person: 'Sipho  Madeup' }, (x) => x, '1 Jan 2027'), 'our member SIPHO MADEUP passed away on 1 Jan 2027');
  assert.match(src('admin/shell.js'), /share that \$\{lostWords\(c, nameCase, /);
});

test('the quiet days after a death count the main member too, for 30 days', () => {
  const m = { status: 'active', family: [] };
  assert.strictEqual(mourning({ ...m, mainDeceasedAt: day(3) }, []), true);
  assert.strictEqual(mourning({ ...m, mainDeceasedAt: day(31) }, []), false);
  assert.strictEqual(mourning({ ...m, pastMain: [{ mainDeceasedAt: day(3) }] }, []), true, 'also after the next of kin took over');
  assert.strictEqual(mourning({ ...m, pastMain: [{ mainDeceasedAt: day(90) }] }, []), false);
  assert.strictEqual(mourning(m, []), false);
});

test('a report of the main member\'s death in their own name or with their own number is a warning, and needs a number', async () => {
  assert.doesNotMatch((await report()).checks, /own name|own number/);
  delete mem().mainRequestNo;
  const r = await report({ claimant: 'sipho  MADEUP', claimantCell: '071 000 0001' });
  assert.match(r.checks, /The name of the person reporting is the late main member's own name/);
  assert.match(r.checks, /The number to phone is the late main member's own number/);
  delete mem().mainRequestNo;
  await assert.rejects(report({ claimantCell: '' }), /Please enter your cellphone number/, 'never filled in with the number of the person who died');
  // The two pages empty the boxes, and fill them in again for anyone else on the list. What the family typed stays.
  assert.deepStrictEqual([reporterBox('A', 'A', true), reporterBox('B', 'A', true), reporterBox('', 'A', false), reporterBox('B', 'A', false)], ['', 'B', 'A', 'B']);
  assert.match(src('member/app.js'), /repReporter\(w\.value === 'main'\)/);
  assert.match(src('admin/members.js'), /rd-p'\)\.onchange/);
});

test('a family with an open support request is never marked as left; the request is named', async () => {
  const left = () => adminMember(as('one', { bp: 'BP-0001', op: 'left', data: { reason: 'Main member passed away' } }));
  const { no } = await report();
  for (const status of ['pending', 'disputed', 'approved']) {
    docs[`${S}/requests/${no}`].status = status;
    await assert.rejects(left(), new RegExp(`This family has a support request that is not finished \\(${no}\\)`));
  }
  assert.strictEqual(mem().status, 'active');
  // Through the family list, and after the next of kin took over, the same.
  Object.assign(mem(), { mainRequestNo: undefined, pastMain: [{ mainRequestNo: no }] });
  await assert.rejects(markLeft('demo', admin('one'), 'BP-0001', 'x'), new RegExp(no));
  mem().pastMain = []; mem().family[0].requestNo = no;
  await assert.rejects(left(), new RegExp(no));
  docs[`${S}/requests/${no}`].status = 'paid';
  await left();
  assert.strictEqual(mem().status, 'left');
});

test('until someone takes over, no reminder and no greeting carries the late main member\'s name', async () => {
  const m = structuredClone(mem()), late = { ...m, mainDeceasedAt: day(40), mainRequestNo: 'C-0001' }, soc = docs[S];
  const calls = [{ id: 'L-0001', amount: 75, open: true, openedAt: ago(3), due: ago(-2) }];
  assert.deepStrictEqual([remindToday([m], calls, Date.now(), soc).length, remindToday([late], calls, Date.now(), soc).length], [1, 0]);
  const onHold = { onHold: { since: ago(20), callId: 'L-0001' } }, old = [{ ...calls[0], openedAt: ago(30), due: ago(25) }];
  assert.deepStrictEqual([(await pledgeRows('demo', soc, [{ ...m, ...onHold }], old)).length, (await pledgeRows('demo', soc, [{ ...late, ...onHold }], old)).length], [1, 0]);
  Object.assign(mem(), { mainDeceasedAt: day(40) }); // 2.91.8: the invite work list (adminSendList) that was checked here is gone
  const words = (x) => [rules.thanksLink('Demo', x, { no: 'P-0001', amount: 75, items: ['L-0001'] }).wa, linkMessage({}, x, 'https://x.test'), oldNumberNotice({}, x, { who: 'main', bp: 'BP-0001', to: '0720000009' })].map((w) => decodeURIComponent(w));
  for (const w of words(m)) assert.match(w, /Sawubona Sipho\./);
  for (const w of words(late)) { assert.match(w, /Sawubona\. /); assert.doesNotMatch(w, /Sipho/); }
  // The admin lists show who it is, with no Remind next to the name; an ordinary member's roster row does not change.
  const row = roster.entry;
  assert.ok(row(late).dm === true && !('dm' in row(m)));
  assert.match(src('admin/calls.js'), /!e\.sent && !e\.dm && wa\(/); assert.match(src('admin/members.js'), /!e\.sent && !e\.dm && wa\(/);
  // The member page: no late name in the greeting, marked on the list, and who to speak to.
  const page = src('member/app.js');
  assert.match(page, /if \(first && ME\.mainDeceasedAt\) \{ \$\('home-h'\)\.textContent = t\('Sawubona'\); return; \}/);
  // 2.125.0: on My Family the circle of the main member who died says Passed away, also while the family's support is on hold or everybody waits, and no heading says "You".
  assert.match(page, /\{ id: 'main', .*deceasedAt: ME\.mainDeceasedAt \|\| null/);
  assert.match(page, /died: \['died', '', t\('Passed away'\), ''\]/);
  for (const house of [{ off: false, from: '' }, { off: true, from: '' }, { off: false, from: '2027-02-01' }]) for (const from of ['', '2027-03-01'])
    assert.deepStrictEqual(personSays({ id: 'main', deceasedAt: day(40), requestNo: 'C-0001' }, house, from), { say: 'died', from: '' });
  assert.match(page, /if \(group === 'you'\) return ME\.mainDeceasedAt \? \(withSpouse\(people\) \? t\('Main Member, Husband or Wife'\) : t\('Main Member'\)\)/);
});

test('To do names each membership nobody took over yet, and a new main member who has not signed in', () => {
  const m = mem();
  assert.deepStrictEqual(kinRows([m, { ...m, status: 'left', mainDeceasedAt: day(9) }, { ...m, pastMain: [{}] }]), []);
  assert.deepStrictEqual(kinRows([{ ...m, mainDeceasedAt: day(9), mainRequestNo: 'C-0001' }]), [{ bp: 'BP-0001', name: 'Sipho Madeup', died: day(9), no: 'C-0001' }]);
  assert.deepStrictEqual(kinRows([{ ...m, pastMain: [{}], popia: undefined }]), [{ bp: 'BP-0001', name: 'Sipho Madeup', signIn: true }]);
});
