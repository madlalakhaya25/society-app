// 2.119.0: the panel "Pay the family" (web/admin/payouts.js) drawn as it is on Families to pay, with help to finish open, closed and
// not started. Only the parts of the page around it are stand-ins (the shell, To do and the app itself). Invented figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ADMIN = path.resolve(import.meta.dirname, '../../web/admin');
const STAND_IN = {
  './shell.js': `import { S } from ${JSON.stringify(pathToFileURL(ADMIN + '/state.js').href)}; import { esc } from ${JSON.stringify(pathToFileURL(ADMIN + '/format.js').href)};
    export const run = () => {}, toast = () => {}, twoStep = () => {}, sentToSecond = () => {}, pageCheck = () => {};
    export const kv = (rows) => rows.map(([k, v]) => '<p>' + esc(k) + ': ' + esc(v) + '</p>').join('');
    export const collectedNow = (id) => { const n = ((S.callFig || {})[id] || {}).collected || 0; return { n, amount: n * S.soc.levy }; };`,
  './todo.js': 'export const reopenRequests = () => {};', './app.js': 'export const doneTo = () => {};', './todoitems.js': 'export const fileForUpload = () => {}, sameRequest = () => true;',
  './earlymore.js': 'export const earlyMoreAsk = () => {};', './movehelp.js': 'export const canMoveTo = () => false, moveHelpAsk = () => {};', './finalearly.js': 'export const finalEarlyAsk = () => {};',
};
globalThis.document = globalThis.document || { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }; // payouts.js listens for taps
const { S } = await import(pathToFileURL(ADMIN + '/state.js').href);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nohold-'));
const js = (code) => { const f = path.join(dir, `m${fs.readdirSync(dir).length}.mjs`); fs.writeFileSync(f, code); return pathToFileURL(f).href; };
const src = fs.readFileSync(ADMIN + '/payouts.js', 'utf8').replace(/from '(\.\/[\w]+\.js)'/g, (all, f) => `from ${JSON.stringify(STAND_IN[f] ? js(STAND_IN[f]) : pathToFileURL(path.join(ADMIN, f)).href)}`);
const { payoutPanel, canFillNow } = await import(js(src));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const DAY = 864e5, two = [{ name: 'Admin A', email: 'a@example.com' }, { name: 'Admin B', email: 'b@example.com' }];
const words = (h) => h.replace(/<[^>]*>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
/** The page as it is for one approved request: R14,250 from contributions, collection over. */
function page(boost, payout = null, extra = {}) {
  Object.assign(S, { me: { email: 'a@example.com', name: 'Admin A', role: 'full' }, soc: { payout: 15000, levy: 75, payoutApprovers: two }, held: {}, pot: {}, boostCheck: {},
    callFig: { 'L-0001': { collected: 190, open: false, openedMs: Date.now() - 9 * DAY } }, boost: { list: boost ? [boost] : [], can: {}, why: {} } });
  return { no: 'C-0001', bp: 'BP-0001', person: 'Late Sample', callId: 'L-0001', status: 'approved', payout, ...(boost ? { boost: { given: boost.given } } : {}), ...extra };
}
const help = (state) => ({ no: 'C-0001', callId: 'L-0001', state, each: 5, asked: 150, short: 750, given: 300, givers: 60, back: 0, room: 450, limit: 15000, collected: 14250, by: 'Admin A', at: new Date(),
  opensAt: new Date(Date.now() - DAY), closesAt: new Date(Date.now() + DAY), backUntil: new Date(Date.now() + 30 * DAY) });
const paying = (amount) => ({ version: 1, part: 1, final: true, amount, paidTo: 'Next Sample', account: 'Sample Bank 62000001234', preparedBy: 'Admin B', preparedByEmail: 'b@example.com', preparedAt: new Date(),
  approvals: two.map((a) => ({ ...a, at: new Date(), version: 1 })) });

test('help to finish is open: the final part waits, and the page says so', () => {
  const x = page(help('open')), t = words(payoutPanel(x, 0));
  assert.strictEqual(canFillNow(x), false);
  assert.match(t, /The final part waits until it closes/);
  assert.doesNotMatch(payoutPanel(x, 0), /data-pp=/, 'nothing to fill in yet');
  // One already filled in and approved waits too: no box for the bank reference.
  const y = page(help('open'), paying(14550));
  assert.match(words(payoutPanel(y, 0)), /The final part waits until it closes/);
  assert.doesNotMatch(payoutPanel(y, 0), /data-ppd=/);
});

test('help to finish is closed: the final part is everything, and nothing is held back', () => {
  const x = page(help('days')), h = payoutPanel(x, 0), t = words(h);
  assert.strictEqual(canFillNow(x), true);
  assert.match(h, /data-pp=/);
  assert.match(t, /Final part · no minimum, nothing is held back/);
  assert.match(t, /R14,550/);
  assert.doesNotMatch(t, /R500|is held back in case/);
});

test('without help to finish the panel is drawn too; more came in since it was filled in: said before it is paid', () => {
  assert.match(words(payoutPanel(page(null), 0)), /nothing is held back/);
  const t = words(payoutPanel(page(null, paying(13750)), 0));
  assert.match(t, /R500 more can be paid to the family than this payment\. Paid as it is, the request stays open/);
  assert.doesNotMatch(words(payoutPanel(page(null, paying(14250)), 0)), /more can be paid to the family/);
});

test('2.120.0: "This was the family\'s final payment" is there for a super admin once a part was paid, and nothing is filled in', () => {
  const part = { parts: [{ n: 1, amount: 9000, paidAt: new Date(Date.now() - 10 * DAY), proof: { file: 'p1.pdf' } }], paidSoFar: 9000 };
  const draw = (boost, payout, extra, isSuper = true) => { const x = page(boost, payout, extra); S.me.super = isSuper; return payoutPanel(x, 3); };
  for (const boost of [null, help('open'), help('days')]) {
    const h = draw(boost, null, part);
    assert.match(h, /data-pfinal="3"/); assert.match(words(h), /closed at R9,000, and nothing more can be paid to this family/);
  }
  assert.match(draw(null, null, { ...part, partsStop: { stopped: true, by: 'Admin B', at: new Date(), reason: 'Test' } }), /data-pfinal/, 'also when further payments are stopped');
  assert.doesNotMatch(draw(null, null, part, false), /data-pfinal/, 'super admins only');
  assert.doesNotMatch(draw(null, null, {}), /data-pfinal/, 'nothing was paid yet');
  assert.doesNotMatch(draw(null, { ...paying(5250), part: 2 }, part), /data-pfinal/, 'a payment is filled in');
});
