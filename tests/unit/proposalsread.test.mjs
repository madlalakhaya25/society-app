// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.1: Claude's proposals has no Accept or Confirm: every yes, turn down and take back is in Approvals. 2.106.0 (WO-12c): it is no page any
// more, only a part of Society settings with the switch and the limits. The waiting ones are in Approvals (with Turn down), what was made
// is in Bank and app > What Claude did, with Put back (claudedid.test.mjs).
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
const S = {}, $ = (id) => (id === 'qp' ? globalThis.qpTest.box : null), superAdmin = () => true;
const view = () => {}, back = () => '', loading = () => '', run = async () => globalThis.qpTest.answer, toast = () => {}, twoStep = () => {};\n`;
  const page = await import(`data:text/javascript,${encodeURIComponent(stub + src('proposals.js').replace(/^import .*$/gm, ''))}#${Math.random()}`);
  page.claudeSettings();
  await new Promise((r) => { setTimeout(r, 0); });
  return box.innerHTML;
}

test('2.106.0: the part has the switch, each kind and the limits, and never a proposal, a yes, a no or a Put back', async () => {
  const html = await drawn({ ok: true, on: true, sw: { by: 'Thandi', kinds: {} }, kinds: [{ kind: 'setAmount', label: 'Amount', on: true }, { kind: 'setMethod', label: 'Method', on: false, changes: 'records' }],
    today: { made: 2, confirmed: 75, madeBy: { setMethod: 1 } }, caps: { made: 50, day: 2000, each: 500, waiting: 30, own: { setMethod: { made: 300, waiting: 300 } } },
    list: [{ no: 'Q-0001', kind: 'setAmount', statusNow: 'proposed', target: {}, change: {} }, { no: 'Q-0005', kind: 'setAmount', statusNow: 'confirmed', mayPutBack: 'yes', target: {}, change: {} }] });
  assert.match(html, /data-qpkind="setAmount" data-on="">Switch off/); assert.match(html, /data-qpkind="setMethod" data-on="1">Switch on/); assert.match(html, /Switch Claude's proposals off/);
  assert.match(html, /Today: 2 of 50 made, R75 of R2,000 confirmed\. At most R500 a proposal, 30 waiting\. Setting a method, counted on its own: 1 of 300 made today/);
  assert.match(html, /data-go="inbox">Open Approvals</); assert.match(html, /data-go="bankgap" data-tab="did">What Claude did</);
  assert.doesNotMatch(html, /Q-0001|Q-0005|data-qpreject|data-qpputback|undefined/);
  assert.doesNotMatch(src('proposals.js'), /adminProposalOpen|adminProposalDecide|adminProposalPutBack/);
  assert.match(src('proposals.js'), /superAdmin\(\) \? `<label for="qp-why">/, 'only a super admin has the switch');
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
