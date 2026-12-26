// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.1: Claude's proposals page is the switch, the limits and the history only. A waiting one shows where it stands, with a way to
// Approvals and no Accept or Confirm button; "Not right" stays (2.93.2: restored) so an admin can turn one down without going to Approvals.
// Put back stays on the decided ones. What only its cards had (a super admin's take back, Turn down for an admin with no step) is in Approvals.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { cardActs } from '../../web/admin/aprows.js';

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const url = (f) => new URL(`../../web/admin/${f}`, import.meta.url).href;

/** The page itself, drawn with this answer from the server (only the page parts of shell.js and state.js are stood in for). */
async function drawn(answer) {
  const box = { innerHTML: '', querySelectorAll: () => [] };
  globalThis.qpTest = { box, answer };
  const stub = `import { esc, fmtWhen, fmtDate, R } from '${url('format.js')}';
import { mayOpen, cantConfirmText } from '${url('propwait.js')}';
const S = {}, $ = (id) => (id === 'qp' ? globalThis.qpTest.box : null), superAdmin = () => true;
const view = () => {}, back = () => '', loading = () => '', run = async () => globalThis.qpTest.answer, toast = () => {}, twoStep = () => {};\n`;
  const page = await import(`data:text/javascript,${encodeURIComponent(stub + src('proposals.js').replace(/^import .*$/gm, ''))}#${Math.random()}`);
  page.proposalsView();
  await new Promise((r) => { setTimeout(r, 0); });
  return box.innerHTML;
}
const base = { kind: 'setAmount', label: 'Set a confirmed payment to its real amount', target: { payNo: 'P-0101', bp: 'BP-0101' }, change: { from: 100, to: 75 }, evidence: {}, reason: 'bank line R75' };
const q = (no, statusNow, more = {}) => ({ ...base, no, statusNow, ...more });

test('2.93.2: waiting proposals show where they stand, with Not right but no Accept or Confirm', async () => {
  const html = await drawn({ ok: true, on: true, kinds: [{ kind: 'setAmount', label: 'Amount', on: true }], list: [q('Q-0001', 'proposed', { mayAccept: 'yes' }),
    q('Q-0002', 'accepted', { mayConfirm: 'yes', needSlip: true, mayUnaccept: 'super', accepted: { by: 'Sipho' } }),
    q('Q-0003', 'accepted', { mayConfirm: 'yes', mayOverride: true, accepted: { by: 'Sipho' } }),
    q('Q-0004', 'accepted', { mayConfirm: 'You accepted Q-0004.', mayUnaccept: 'own', accepted: { by: 'Thandi' } }),
    q('Q-0005', 'confirmed', { mayPutBack: 'yes', confirmed: { by: 'Sipho' } }), q('Q-0006', 'rejected', { rejected: { by: 'Sipho', chip: 'unsure' } })] });
  for (const no of ['Q-0001', 'Q-0002', 'Q-0003', 'Q-0004', 'Q-0005', 'Q-0006']) assert.ok(html.includes(no), no);
  assert.match(html, /Waiting for a first admin/); assert.match(html, /Waiting for a second admin/); assert.match(html, /Accepted by Sipho/);
  assert.match(html, /Waiting ones are in Approvals\. <button[^>]*data-go="inbox">Open Approvals<\/button>/);
  // Not right chips appear on each waiting proposal (Q-0001 to Q-0004); no Accept, Confirm or Open slip/line buttons.
  assert.doesNotMatch(html, /data-qpaccept|data-qpconfirm|data-qpopen|data-qptick|data-qpover/);
  assert.match(html, /data-qpreject/); // Not right fold is present
  assert.doesNotMatch(html, /undefined/);
});

test('2.93.2: nothing waiting: no pointer; Accept and Confirm are never sent; Not right (reject) may be', async () => {
  const html = await drawn({ ok: true, on: true, list: [] });
  assert.match(html, /Nothing waiting\./); assert.doesNotMatch(html, /Open Approvals/);
  assert.doesNotMatch(src('proposals.js'), /adminProposalOpen/);
  assert.doesNotMatch(src('proposals.js'), /step: 'accept'|step: 'confirm'/);
  assert.match(src('proposals.js'), /step: 'reject'/);
});

test('2.93.1: Approvals has what only the cards had, and no way back to a card that cannot decide', () => {
  const p = { group: 'prop', key: 'prop:Q-0001', state: 'waiting', tick: '' };
  assert.deepStrictEqual(cardActs({ ...p, mayUnaccept: 'super' }), { takeBack: true, down: true });
  assert.deepStrictEqual(cardActs({ ...p, state: 'yours' }), { takeBack: false, down: true }, 'their own put-back');
  assert.deepStrictEqual(cardActs({ ...p, state: 'yours', tick: 'unaccept', mayUnaccept: 'own' }), { takeBack: false, down: false }, 'their accept: taken back first');
  assert.deepStrictEqual(cardActs({ ...p, state: 'confirm', tick: 'confirm', mayUnaccept: 'super' }), { takeBack: true, down: false }, 'its row has Turn down already');
  assert.deepStrictEqual(cardActs({ ...p, state: 'blocked', dismiss: true }), { takeBack: false, down: false }, 'its row has Dismiss already');
  assert.deepStrictEqual(cardActs({ group: 'fix', tick: '', mayUnaccept: 'super' }), { takeBack: false, down: false });
  const page = src('approvals.js');
  assert.doesNotMatch(page, /on its card<\/button>|prop: \['proposals'/);
  assert.match(page, /const bad = unacceptProblem\(why\); if \(bad\) return toast\(bad, 'hint'\);[\s\S]{0,120}step: 'unaccept'/);
});
