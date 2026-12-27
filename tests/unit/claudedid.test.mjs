// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12c): Bank and app > What Claude did (lib/claudedid.js, web/admin/claudedid.js): each confirmed proposal and each change
// written straight into the database, with what, why, when and Put back where there is one; the ledger shows an undo with the entry it
// takes back; and where the old pages went. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { adminClaudeDid, DB_VIA, didLists } from '../../supabase/functions/api/lib/claudedid.js';
import { ROBOT_ACTIONS } from '../../supabase/functions/api/lib/robot.js';
import { moved, pairedEntries, otherMoney, NAV_GROUP } from '../../web/admin/adminnav.js';
import { SECTIONS } from '../../web/admin/aprows.js';

// The page's file reads the browser when it loads (shell.js): a stand-in that answers anything.
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : any()), apply: () => any(), construct: () => any(), set: () => true });
const none = { getItem: () => null, setItem() {}, removeItem() {} }, IN = { localStorage: none, sessionStorage: none, location: { hash: '', search: '', pathname: '/', hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost' } };
for (const k of ['location', 'localStorage', 'sessionStorage', 'document', 'window', 'history', 'navigator', 'addEventListener', 'matchMedia', 'getComputedStyle', 'MutationObserver']) Object.defineProperty(globalThis, k, { value: IN[k] || any(), configurable: true, writable: true });
for (const k of ['setInterval', 'setTimeout']) { const t = globalThis[k]; globalThis[k] = (...a) => { const x = t(...a); if (x.unref) x.unref(); return x; }; }
await import('../../web/admin/app.js');
const { didHtml, didRowHtml, didWords, didFold } = await import('../../web/admin/claudedid.js');

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo' } });
const by = (n, d) => ({ by: `Admin ${n}`, byEmail: `${n}@test.local`, at: ago(d) });
const prop = (no, kind, days, more = {}) => ({ no, kind, label: `Label ${kind}`, status: 'confirmed', target: { payNo: 'P-9001', bp: 'BP-9001' }, change: { from: 150, to: 75, lineKey: 'L00000000000000a1' }, evidence: { lineKey: 'L00000000000000a1', line: { d: '2026-12-01', in: 75, bal: 1 } },
  reason: 'bank line R75', forEmail: 'boss@test.local', by: 'Claude for Boss', createdAt: ago(days + 1), accepted: by('one', days), confirmed: by('two', days), opened: ['two@test.local'], ...more });
const world = (props, lines = {}) => {
  env.db = memDb({ [S]: { name: 'Invented Society', popiaVersion: '1' }, [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    ...Object.fromEntries(props.map((p) => [`${S}/proposals/${p.no}`, p])), ...Object.fromEntries(Object.entries(lines).map(([k, v]) => [`${S}/log/${k}`, v])) });
  env.secret = () => 'x';
};

test('the confirmed ones and the database lines, newest first; put back as the server allows it; never an email', async () => {
  world([prop('Q-0001', 'setAmount', 40), prop('Q-0002', 'setAmount', 3), prop('Q-0003', 'setAmount', 2, { putBack: 'Q-0004', alone: { by: 'boss@test.local' } }), prop('Q-0004', 'putBack', 1, { of: 'Q-0003', ofKind: 'setAmount' }),
    prop('Q-0005', 'setAmount', 1, { status: 'proposed', accepted: null, confirmed: null }), prop('Q-0006', 'setAmount', 1, { status: 'rejected', confirmed: null, rejected: { ...by('two', 1), chip: 'wrong', note: 'Not theirs' }, unaccepted: [{ byEmail: 'one@test.local' }] }),
    prop('Q-0007', 'setAmount', 20, { status: 'proposed', accepted: null, confirmed: null })],
  { a: { at: ago(2.5), admin: 'Admin boss', email: 'boss@test.local', via: DB_VIA, action: 'Bank line tied', details: 'P-9002 to its line: the reference names BP-9002' }, b: { at: ago(1), admin: 'Admin one', email: 'one@test.local', action: 'Payment confirmed', details: 'P-9003' } });
  const r = await adminClaudeDid(as('one'));
  assert.deepStrictEqual(r.did.map((x) => x.no || x.action), ['Q-0003', 'Bank line tied', 'Q-0002', 'Q-0001'], 'a waiting one, a put-back and a person\'s own log line are not here');
  const [q3, line, q2, q1] = r.did;
  assert.deepStrictEqual([q3.mayPutBack, q3.putBack, q3.alone], ['', 'Q-0004', true]); assert.match(q3.noBack, /already put back/);
  assert.deepStrictEqual([q2.mayPutBack, q1.mayPutBack], ['yes', '']); assert.match(q1.noBack, /more than 30 days ago/);
  assert.deepStrictEqual(Object.keys(line).sort(), ['action', 'at', 'details', 'key', 'src']);
  assert.deepStrictEqual(r.notDone.map((x) => [x.no, x.statusNow]), [['Q-0006', 'rejected'], ['Q-0007', 'expired']]);
  assert.doesNotMatch(JSON.stringify(r), /@test\.local/);
  await assert.rejects(adminClaudeDid(as('look')), { code: 'permission-denied' });
  assert.ok(!ROBOT_ACTIONS.has('adminClaudeDid'), 'never Claude itself');
});

test('each row says what, why and when; Put back only where the server allows it; a database line says it has none', () => {
  const { did, notDone } = didLists([prop('Q-0002', 'setAmount', 3), prop('Q-0001', 'setAmount', 40), prop('Q-0006', 'setAmount', 1, { status: 'rejected', confirmed: null, rejected: { ...by('two', 1), chip: 'wrong', note: '<b>x</b>' } })],
    [{ id: 'k1', at: ago(5), action: 'Bank line tied', details: 'the reference names <i>BP-9002</i>' }]);
  const [q2, line, q1] = did.map(didRowHtml);
  assert.match(q2, /Amount put right[\s\S]*BP-9001[\s\S]*R150 to R75\.[\s\S]*<b>Why:<\/b> bank line R75[\s\S]*Confirmed by Admin two[\s\S]*data-qpputback="Q-0002">Put back<\/button>[\s\S]*A different full admin confirms it/);
  assert.doesNotMatch(q1, /data-qpputback/); assert.match(q1, /No Put back: Q-0001 was confirmed more than 30 days ago/);
  assert.match(line, /the reference names &lt;i&gt;BP-9002[\s\S]*There is no Put back for this one: it was written straight into the database/); assert.doesNotMatch(line, /data-qpputback/);
  const html = didHtml({ did, notDone }); assert.match(html, /Not done<small>1 turned down/); assert.match(html, /Turned down by Admin two: Wrong record\. &lt;b&gt;x/); assert.match(html, /data-go="society" data-tab="claude"/);
  assert.match(didFold(4), /What Claude did \(4\)<small class="muted">What, why, and Put back<\/small>/); assert.match(didHtml({ did: [] }), /Nothing yet\./);
  const many = Array.from({ length: 25 }, (x, i) => ({ src: 'db', key: `k${i}`, action: 'A', details: '', at: NOW }));
  assert.match(didHtml({ did: many }), /Show all 25/); assert.doesNotMatch(didHtml({ did: many }, true), /Show all/);
});

test('every kind that can be confirmed has its words, also with the fields left out', () => {
  const retired = ['topUp', 'undoInsideCopy', 'untieSecondLine'];
  for (const kind of [...P.kinds().filter((k) => k !== 'putBack'), ...retired]) {
    const full = didWords({ kind, label: 'L', target: { bps: ['BP-9002'] }, change: { from: 1, to: 2, amount: 75, d: '2026-12-01', day: '2026-12-01', fromD: '2026-12-01', toD: '2026-12-02', was: '2026-12-01', date: '2026-12-02', copyOf: 'P-9002', code: 'bank', window: { from: '2026-12-01', to: '2026-12-05' }, no: 'M-9001', payNos: ['P-9001'], steps: ['One.'], method: 'EFT' } });
    assert.ok(full[0] && full[0] !== 'L', `${kind} has words of its own`);
    for (const w of [...full, ...didWords({ kind })]) assert.doesNotMatch(w, /undefined|NaN|null|Invalid/, kind);
    assert.doesNotMatch(didRowHtml({ src: 'prop', no: 'Q-0001', kind, statusNow: 'confirmed', at: NOW, label: 'L' }), /undefined|NaN|<b>null/);
  }
});

test('the ledger: an undo is shown with the entry it takes back, and every entry exactly once', () => {
  const o = { no: 'M-9001', dir: 'out', amount: 7.5, day: '2026-12-02' }, orig = ledger.otherEntry(o, { by: 'x', at: ago(3) }), undo = ledger.otherUndoEntry(o, orig, { reason: 'twice', by: 'x', at: ago(1) });
  assert.strictEqual(ledger.takesBack(undo), orig.id); assert.strictEqual(ledger.takesBack(orig), '');
  const p = { no: 'P-9001', bp: 'BP-9001', amount: 75 }, again = { ...p, round: 2 };
  assert.strictEqual(ledger.takesBack(ledger.undoEntry(p, { amount: 75 }, { reason: 'r', at: ago(1) })), ledger.payEntryId('P-9001', 1));
  assert.strictEqual(ledger.undoEntryId(again.no, 2).replace(/-undo$/, ''), ledger.payEntryId(again.no, 2), 'a re-opened payment: its own round');
  const list = [{ id: 'c', of: 'b' }, { id: 'x' }, { id: 'b', of: 'a' }, { id: 'a' }, { id: 'lost', of: 'gone' }], out = pairedEntries(list);
  assert.deepStrictEqual(out.map(({ e, back }) => [e.id, back && back.id]), [['c', 'b'], ['x', null], ['a', null], ['lost', null]], 'a put-back that was itself put back: one pair, and the first entry by itself');
  assert.deepStrictEqual(out.flatMap(({ e, back }) => [e.id, ...(back ? [back.id] : [])]).sort(), list.map((e) => e.id).sort());
  assert.deepStrictEqual([pairedEntries(null), otherMoney([{ id: 'a', kind: 'other' }]).length], [[], 1]);
  assert.match(src('more.js'), /rows\.slice\(0, shown\)\.map\(pair\)/); assert.match(src('more.js'), /r\.entries\.map\(\(e\) => \[e\.day, e\.id/, 'the Excel file has every entry, as before');
});

test('where the old pages went: Claude\'s proposals to Society settings, Confirm with one tap to Approvals', () => {
  const FULL = { full: true }, LIMITED = {}, SUPER = { full: true, super: true };
  for (const w of [FULL, SUPER]) assert.deepStrictEqual(moved('proposals', w), { v: 'society', at: 'claude' });
  assert.deepStrictEqual(moved('proposals', LIMITED), { v: 'more' }, 'a limited admin never sees it');
  assert.deepStrictEqual(moved('othertasks', FULL), { v: 'todo', tab: 'confirm' }); assert.strictEqual(NAV_GROUP.othertasks, 'todo');
  assert.deepStrictEqual(SECTIONS.at(-1), ['one', 'Confirm with one tap']);
  assert.match(src('approvals.js'), /data-go="bankgap" data-tab="did">What Claude did/); assert.match(src('approvals.js'), /data-go="society" data-tab="claude">Claude's switch and limits/);
  assert.match(src('formembers.js'), /full\(\) \? `<details class="card fold" id="fm-claude">/); assert.match(src('super.js'), /\$\{claudeFold\(\)\}/);
});

test('2.108.0: a correction paired with money added by hand says whose it is, how much and the day', () => {
  const c = { no: 'M-9001', amount: 230, payNos: ['P-9104'], entries: ['crd-BP-9111-1795420800000'], hands: [{ id: 'crd-BP-9111-1795420800000', bp: 'BP-9111', amount: 150, day: '2026-11-23' }] };
  assert.match(didWords({ kind: 'pairCorrection', change: c })[0], /^M-9001, R230 money out, only corrects P-9104 and money added by hand for BP-9111 \(R150, .*23.*\), counted too high\.$/);
  assert.match(didWords({ kind: 'pairCorrection', change: { ...c, payNos: [] } })[0], /only corrects money added by hand for BP-9111/);
  assert.match(didWords({ kind: 'pairCorrection', change: { no: 'M-9001', amount: 75, payNos: ['P-9101'] } })[0], /only corrects P-9101, counted too high/);
});
