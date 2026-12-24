// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.75.0, cash deposit slips (the owner, 24 Dec 2026): Pay ticks no way of paying by itself, a photo of a paper slip sent as EFT is asked
// about once, deposit slips are read for their time, place and depositor, and cash deposits find their bank lines on their own rules
// (depositmatch.js, wired into tiematch's rules beside t0 and t1): automatic only with the BP number or the slip's typed reference and
// nothing else fitting; a name or the order of the slip times only "likely" (two admins); never a line that names another member; one
// rule decides each line. Only "Cash deposit" is a cash deposit ("Bank deposit" is what a payment recorded from a statement line is
// saved as). Every name, number and reference is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { factsFrom, slipKind, depositWhere, depositorOf } from '../../web/admin/slipfacts.js';
import { factsFrom as serverFacts } from '../../supabase/functions/api/lib/slipfacts.js';
import { tieMatch, whoOf, payRow, RULE_VERSION, RULES as TIE_RULES } from '../../supabase/functions/api/lib/tiematch.js';
import { depositMatch, lineOrder, isDepositMethod, RULES, depositRow } from '../../supabase/functions/api/lib/depositmatch.js';
import { cameraPhoto, depositAsk, PAY_HOWS } from '../../web/member/memberux.js';
import { methodLabel, isDeposit, depositChip } from '../../web/admin/format.js';
import { cleanSuggest } from '../../supabase/functions/api/lib/robotread.js';
import { askKind } from '../../supabase/functions/api/lib/adminpay.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

/* ---------------- Pay: no way of paying is ticked; a paper slip sent as EFT is asked about ---------------- */

test('Pay: nothing is ticked, the member chooses one of the three ways', () => {
  const html = read('../../web/member/index.html');
  const radios = [...html.matchAll(/<input type="radio" name="pay-how"[^>]*>/g)].map((m) => m[0]);
  assert.deepStrictEqual(radios.map((r) => /value="([^"]+)"/.exec(r)[1]), PAY_HOWS);
  assert.ok(radios.every((r) => !/checked/.test(r)), 'no radio is ticked in the page');
  assert.match(html, /<span>Cash deposit at the bank or ATM<\/span>/);
  const app = read('../../web/member/app.js');
  assert.ok(!/r\.checked = r\.value === 'EFT'/.test(app), 'EFT is no longer ticked when Pay opens');
  assert.match(app, /input\[name="pay-how"\]'\)\.forEach\(\(r\) => \{ r\.checked = false; \}\)/);
  // Choosing is required (step 2 and Send), in the member's language.
  assert.strictEqual((app.match(/t\('Please choose how you paid\.'\)/g) || []).length, 2);
  // The server keeps the same three (and anything else as "Other").
  assert.match(read('../../supabase/functions/api/lib/member.js'), /\['EFT', 'Cash deposit', 'Cash to an admin'\]\.includes\(d\.method\)/);
});

/** A JPEG start with an EXIF block whose first directory has these tags (little- or big-endian). */
function jpeg(tags, le = true) {
  const u16 = (v) => (le ? [v & 255, v >> 8] : [v >> 8, v & 255]), u32 = (v) => (le ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24] : [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
  const tiff = [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(tags.length), ...tags.flatMap((t) => [...u16(t), ...u16(2), ...u32(4), ...u32(0)]), ...u32(0)];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff], len = body.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...body, 0xff, 0xda, 0, 2]);
}

test('a camera photo is told from a screenshot by the camera maker tag only', () => {
  assert.strictEqual(cameraPhoto(jpeg([0x0110, 0x010f])), true); // Model, Make
  assert.strictEqual(cameraPhoto(jpeg([0x010f], false)), true);
  assert.strictEqual(cameraPhoto(jpeg([0x0131])), false); // only "Software": an app saved it
  assert.strictEqual(cameraPhoto(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2])), false); // no EXIF (WhatsApp takes it off)
  assert.strictEqual(cameraPhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])), false); // PNG: a screenshot
  assert.strictEqual(cameraPhoto(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 40])), false); // cut short: never an error
});

test('"Is this a cash deposit slip?" only for EFT with a photo of a paper slip, once', () => {
  assert.strictEqual(depositAsk({ method: 'EFT', isPdf: false, via: 'cam' }), true);
  assert.strictEqual(depositAsk({ method: 'EFT', isPdf: false, via: 'file', camera: true }), true);
  assert.strictEqual(depositAsk({ method: 'EFT', isPdf: false, via: 'file', camera: false }), false, 'a screenshot');
  assert.strictEqual(depositAsk({ method: 'EFT', isPdf: true, via: 'file', camera: false }), false, "the bank app's PDF");
  assert.strictEqual(depositAsk({ method: 'EFT', isPdf: false, via: 'share', camera: true }), false, 'shared from the banking app');
  assert.strictEqual(depositAsk({ method: 'Cash deposit', isPdf: false, via: 'cam' }), false);
  assert.strictEqual(depositAsk({ method: 'Cash to an admin', isPdf: false, via: 'cam' }), false);
  assert.strictEqual(depositAsk({ method: 'EFT', isPdf: false, via: 'cam', asked: true }), false);
  const app = read('../../web/member/app.js');
  for (const s of ['Is this a cash deposit slip?', 'You chose EFT / app, but this looks like a photo of a paper slip.', 'Yes, cash deposit', 'No, EFT']) assert.ok(app.includes(`t('${s}')`), s);
  assert.match(app, /if \(await payKindAsked\(how\.value\)\) return;/);
});

test('the Pay question is never stale and sends once (hands-on test, 24 Dec 2026)', () => {
  const app = read('../../web/member/app.js');
  const body = app.slice(app.indexOf('async function payKindAsked('), app.indexOf("$('pay-next1').onclick"));
  // "No, EFT" ticks EFT and "Yes" ticks Cash deposit, whatever was ticked when the question was shown.
  assert.match(body, /r\.checked = r\.value === \(cash \? 'Cash deposit' : 'EFT'\)/);
  // Two taps in the same instant: one send (the buttons are disabled at the first; a changed file sends nothing).
  assert.match(body, /if \(answered \|\| PICK\.pay !== f\) return;\s*answered = true; box\.querySelectorAll\('button'\)\.forEach\(\(b\) => \{ b\.disabled = true; \}\);/);
  assert.strictEqual((body.match(/\$\('b-pay'\)\.click\(\)/g) || []).length, 1);
  // The question goes (and is asked afresh) when the way of paying, the file or the step changes.
  assert.match(app, /function kindReset\(\) \{ KIND_ASKED = null; const b = \$\('pay-kindask'\); if \(b\) \{ b\.classList\.add\('hide'\); b\.innerHTML = ''; \} \}/);
  assert.match(app, /input\[name="pay-how"\]'\)\.forEach\(\(r\) => r\.addEventListener\('change', kindReset\)\)/);
  assert.match(app, /if \(pre === 'pay'\) \{ SHARED = null; kindReset\(\); \}/, 'a new photo or file');
  assert.match(app, /if \(pre === 'pay'\) kindReset\(\); \}/, 'the file taken away');
  assert.match(app, /if \(n !== 3\) kindReset\(\);/, 'Back to step 2');
});

/* ---------------- reading a deposit slip ---------------- */

const ATM = 'CAPITEC BANK\nCASH DEPOSIT\nATM ID: S1234\nDate: 2026-12-03  Time: 2:32 PM\nAmount R75.00\nReference: BP0042\nDepositor: N Madeup\n';
const BRANCH = 'Branch: Maponya Mall\nTeller 3\n03/12/2026 14h32\nDeposit R150.00\nDeposited by T Invented  Ref Invented Tee';
const EFT = 'Payment notification\nBeneficiary: Society\nBranch code 470010\nAmount R75.00\n2026-12-03 09:12\nReference BP0042';

test('a deposit slip: date, time (14:32 and 2:32 PM), amount, reference, depositor and where', () => {
  const a = factsFrom(ATM);
  assert.deepStrictEqual([a.kind, a.time, a.dates, a.amounts, a.ref, a.where, a.depositor], ['deposit', '14:32', ['2026-12-03'], [75], 'BP0042', 'ATM S1234', 'N Madeup']);
  const b = factsFrom(BRANCH);
  assert.deepStrictEqual([b.kind, b.time, b.dates, b.amounts, b.ref, b.where, b.depositor], ['deposit', '14:32', ['2026-12-03'], [150], 'Invented Tee', 'Branch Maponya Mall', 'T Invented']);
  const e = factsFrom(EFT);
  assert.deepStrictEqual([e.kind, e.time, e.where, e.depositor], ['', '09:12', undefined, undefined], 'an EFT proof: the branch code is not a branch');
  assert.deepStrictEqual(serverFacts(ATM), a, 'the server reads the same');
});

test('times: 24-hour, AM/PM and "h", never an amount', () => {
  const t = (s) => factsFrom(s).times;
  assert.deepStrictEqual(t('at 14:32'), ['14:32']);
  assert.deepStrictEqual(t('at 14:32:05'), ['14:32']);
  assert.deepStrictEqual(t('at 2:32 PM'), ['14:32']);
  assert.deepStrictEqual(t('at 2:32pm'), ['14:32']);
  assert.deepStrictEqual(t('at 2.32 p.m.'), ['14:32']);
  assert.deepStrictEqual(t('at 12:05 AM'), ['00:05']);
  assert.deepStrictEqual(t('at 12:05 PM'), ['12:05']);
  assert.deepStrictEqual(t('at 9:07 am'), ['09:07']);
  assert.deepStrictEqual(t('at 14h32'), ['14:32']);
  assert.deepStrictEqual(t('Amount R2.32 paid'), [], 'R2.32 is an amount');
  assert.deepStrictEqual(t('15:30 PM'), [], 'not a time');
});

test('kind, where and depositor on their own', () => {
  assert.strictEqual(slipKind('ATM CASH DEPOSIT'), 'deposit');
  assert.strictEqual(slipKind('Deposit R75 at branch'), 'deposit');
  assert.strictEqual(slipKind('Immediate payment R75 Branch code 470010'), '');
  assert.strictEqual(slipKind('Deposit made, beneficiary Society'), '', 'an EFT proof that says "deposit"');
  assert.strictEqual(depositWhere('ATM no. 51234 Date'), 'ATM 51234');
  assert.strictEqual(depositWhere('Branch code 470010'), '');
  assert.strictEqual(depositorOf("Depositor's name: Z Pretend\nAmount"), 'Z Pretend');
});

test('money sent to a cellphone (Send Cash, Cash Send, an eWallet) is never a deposit slip', () => {
  for (const s of ['Send Cash (eWallet)\nAmount R75.00\nTo 082 000 0000', 'Cash sent R75.00 to 0820000000', 'eWallet payment R75 Cash',
    'CASH SEND R75.00 ATM withdrawal code 1234', 'e-Wallet: R75 sent. Cash can be drawn at any ATM', 'Instant Money R75 cash voucher']) {
    assert.strictEqual(slipKind(s), '', s);
    assert.strictEqual(factsFrom(s).kind, '', s);
  }
  assert.strictEqual(slipKind('ATM CASH DEPOSIT R75 Depositor N Madeup'), 'deposit', 'a real deposit slip still is');
});

test('the server keeps only HH:MM, deposit or eft and a short place from Claude; asks about EFT once', () => {
  assert.deepStrictEqual(cleanSuggest('payment', { amount: 75, time: '14:32', kind: 'deposit', where: 'ATM S-1234!' }).fields, { amount: 75, time: '14:32', kind: 'deposit', where: 'ATM S 1234' });
  assert.throws(() => cleanSuggest('payment', { time: '2:32 PM' }), /HH:MM/);
  assert.throws(() => cleanSuggest('payment', { kind: 'cash' }), /deposit/);
  assert.strictEqual(askKind({ method: 'EFT' }, { kind: 'deposit' }), true);
  assert.strictEqual(askKind({ method: 'EFT', methodChecked: { by: 'A' } }, { kind: 'deposit' }), false, 'answered already');
  assert.strictEqual(askKind({ method: 'Cash deposit' }, { kind: 'deposit' }), false);
  assert.strictEqual(askKind({ method: 'EFT' }, { kind: '' }), false);
});

test('labels: only "Cash deposit" is a cash deposit; "Bank deposit" keeps its own word', () => {
  assert.strictEqual(methodLabel('Bank deposit'), 'Bank deposit');
  assert.strictEqual(methodLabel('Cash deposit'), 'Cash deposit');
  assert.strictEqual(methodLabel('Cash to an admin'), 'Sent through an admin');
  assert.ok(isDeposit('Cash deposit') && isDepositMethod('Cash deposit'));
  assert.match(depositChip('Cash deposit'), /Cash deposit/);
  for (const m of ['Bank deposit', 'EFT', 'Cash to an admin', 'Seen on bank statement', '']) { assert.ok(!isDeposit(m) && !isDepositMethod(m), m); assert.strictEqual(depositChip(m), ''); }
  // Payments recorded from a statement line are saved as "Bank deposit" (mostly EFTs with a BP number): they stay out of these rules.
  for (const f of ['adminpay.js', 'adminbankfix.js']) assert.match(read(`../../supabase/functions/api/lib/${f}`), /method: 'Bank deposit'/);
});

/* ---------------- matching a cash deposit to its bank line ---------------- */

let n = 0, bal = 100000;
/** A money-in line with a running balance (in cents, as the statement adds up). */
const L = (d, amount, desc) => { bal += Math.round(amount * 100); return { key: `L${String(++n).padStart(16, '0')}`, d, in: amount, out: 0, fee: 0, bal: bal / 100, desc }; };
const OUT = (d, amount) => { bal -= Math.round(amount * 100); return { key: `L${String(++n).padStart(16, '0')}`, d, in: 0, out: amount, fee: 0, bal: bal / 100, desc: 'TRANSFER OUT' }; };
const D = (no, bp, amount, paidOn, read = {}, method = 'Cash deposit') => payRow({ no, bp, amount, paidOn, method, status: 'confirmed', proofRead: { amounts: [amount], dates: [paidOn], ...read } });
const people = [{ bp: 'BP-0042', n: 'Nomsa', s: 'Madeup' }, { bp: 'BP-0043', n: 'Thabo', s: 'Invented' }, { bp: 'BP-0044', n: 'Zola', s: 'Pretend' }];
const match = (lines, pays, waiting = []) => tieMatch({ lines, pays, waiting, people, allLines: lines });

test('automatic (cd-ref): the BP number in the line, exact amount, the slip day or one either side, and nothing else fits', () => {
  const l = L('2026-12-04', 75, 'ATM CASH DEPOSIT BP0042'), p = D('P-0101', 'BP-0042', 75, '2026-12-03', { time: '14:32' });
  const r = match([l], [p]);
  assert.deepStrictEqual(r.certain.map((t) => [t.keys[0], t.payNos[0], t.rule, t.ruleV, t.cash]), [[l.key, 'P-0101', RULES.ref, RULE_VERSION, true]]);
  assert.strictEqual(RULE_VERSION, 3);
  assert.match(TIE_RULES[RULES.ref], /^Cash deposit: BP number or the slip reference/);
  assert.match(r.certain[0].why, /^Cash deposit: same amount, 1 day from the slip, the BP number in the reference, and nothing else fits$/);
  assert.deepStrictEqual(r.certain[0].facts, { bank: 7500, app: 7500, deposit: true, days: 1, ev: 'bp', bpInRef: true, ref: false, name: false, slipDate: true });
  // Facts are numbers and yes/no only: never the line's words or a name.
  assert.ok(!/MADEUP|ATM CASH|Nomsa/i.test(JSON.stringify(r.certain[0].facts)));
  // Three days from the slip: not by these rules (the general rules decide: t0 ties it by the BP number).
  const far = match([L('2026-12-06', 75, 'ATM CASH DEPOSIT BP0042')], [D('P-0102', 'BP-0042', 75, '2026-12-03')]);
  assert.deepStrictEqual([...far.certain, ...far.likely].map((t) => t.rule), ['t0']);
  // R5 more (the bank's fee) is not this rule: exactly the slip's amount.
  const fee = match([L('2026-12-03', 80, 'ATM CASH DEPOSIT BP0042')], [D('P-0103', 'BP-0042', 75, '2026-12-03')]);
  assert.ok(![...fee.certain, ...fee.likely].some((t) => t.rule === RULES.ref));
});

test('automatic (cd-ref): every word of the reference typed on the slip, at least 2 real words', () => {
  const l = L('2026-12-03', 150, 'CASH DEPOSIT INVENTED TEE'), p = D('P-0111', 'BP-0043', 150, '2026-12-03', { ref: 'Invented Tee' });
  assert.deepStrictEqual(match([l], [p]).certain.map((t) => [t.payNos[0], t.rule, t.facts.ref]), [['P-0111', RULES.ref, true]]);
  // One word is not enough.
  const one = match([L('2026-12-03', 150, 'CASH DEPOSIT TEE')], [D('P-0112', 'BP-0043', 150, '2026-12-03', { ref: 'Tee' })]);
  assert.ok(![...one.certain, ...one.likely].some((t) => t.rule));
  // Words on the slips of two members (the society's name typed as the reference) never count.
  const soc = [L('2026-12-03', 75, 'CASH DEPOSIT BUSI PHUTHA'), L('2026-12-03', 60, 'CASH DEPOSIT BUSI PHUTHA')];
  const r = match(soc, [D('P-0113', 'BP-0042', 75, '2026-12-03', { ref: 'Busi Phutha' }), D('P-0114', 'BP-0044', 60, '2026-12-03', { ref: 'Busi Phutha' })]);
  assert.ok(![...r.certain, ...r.likely].some((t) => t.rule === RULES.ref));
});

test('not automatic when another payment could be the line, or when two lines fit', () => {
  const l = L('2026-12-03', 75, 'ATM CASH DEPOSIT BP0042');
  // The same member also sent an EFT of R75 that day: a person decides.
  const r = match([l], [D('P-0121', 'BP-0042', 75, '2026-12-03'), payRow({ no: 'P-0122', bp: 'BP-0042', amount: 75, paidOn: '2026-12-03', method: 'EFT' })]);
  assert.ok(!r.certain.some((t) => t.rule));
  // Or one waiting for a check.
  const w = match([l], [D('P-0123', 'BP-0042', 75, '2026-12-03')], [payRow({ no: 'P-0124', bp: 'BP-0042', amount: 75, paidOn: '2026-12-03', method: 'EFT' })]);
  assert.ok(!w.certain.some((t) => t.rule));
  // Two lines with the BP number: not automatic.
  const two = match([L('2026-12-03', 75, 'ATM CASH DEPOSIT BP0042'), L('2026-12-03', 75, 'CASH DEPOSIT BP0042')], [D('P-0125', 'BP-0042', 75, '2026-12-03')]);
  assert.ok(!two.certain.some((t) => t.rule === RULES.ref));
  // R5 apart counts too (t0 lets a cash deposit line be R5 more): the member's R70 EFT could be this R75 line.
  const near = match([L('2026-12-03', 75, 'ATM CASH DEPOSIT BP0042')], [D('P-0126', 'BP-0042', 75, '2026-12-03'), payRow({ no: 'P-0127', bp: 'BP-0042', amount: 70, paidOn: '2026-12-03', method: 'EFT' })]);
  assert.ok(!near.certain.length, 'nothing automatic');
});

test('one rule decides each line: cd-ref before t0 and t1; a cd-ref t0 would not accept is only likely, not ticked', () => {
  // cd-ref and t0 would both tie this pair: one tie, by cd-ref.
  const l = L('2026-12-05', 75, 'CASH DEPOSIT BP0042');
  const r = match([l], [D('P-0191', 'BP-0042', 75, '2026-12-05')]);
  assert.deepStrictEqual([...r.certain, ...r.likely].map((t) => [t.keys[0], t.rule]), [[l.key, RULES.ref]]);
  // The member also paid an EFT of R75 six days later: tiematch's grid sees it could be this line too (t0 would not tie it either), so
  // the cash deposit tie is only likely, not ticked, and nothing is automatic.
  const l2 = L('2026-12-05', 75, 'CASH DEPOSIT BP0042');
  const r2 = match([l2], [D('P-0192', 'BP-0042', 75, '2026-12-05'), payRow({ no: 'P-0193', bp: 'BP-0042', amount: 75, paidOn: '2026-12-11', method: 'EFT', status: 'confirmed' })]);
  assert.strictEqual(r2.certain.length, 0);
  const t = r2.likely.find((x) => x.keys[0] === l2.key);
  assert.deepStrictEqual([t.rule, t.payNos[0], t.strong], [RULES.ref, 'P-0192', false]);
  assert.match(t.why, /another payment or line could fit too$/);
  assert.strictEqual(r2.likely.filter((x) => x.keys.includes(l2.key)).length, 1, 'the line is in one tie only');
  // t0 ties by a payer the admins linked; the same line is also a cd-name candidate: t0 decides, the cd-name tie is dropped.
  const payers = [{ id: 'PY-0001', names: ['Z PRETEND'], pays: ['BP-0044'] }];
  const l3 = L('2026-12-06', 75, 'CASH DEPOSIT Z PRETEND');
  const r3 = tieMatch({ lines: [l3], pays: [D('P-0194', 'BP-0044', 75, '2026-12-06', { depositor: 'Z Pretend' })], payers, people, allLines: [l3] });
  assert.deepStrictEqual([...r3.certain, ...r3.likely].map((x) => [x.keys[0], x.payNos[0], x.rule]), [[l3.key, 'P-0194', 't0']]);
  // A payer the admins linked to another member makes the line someone else's: no cash deposit tie.
  const l4 = L('2026-12-07', 75, 'CASH DEPOSIT Z PRETEND');
  const r4 = tieMatch({ lines: [l4], pays: [D('P-0195', 'BP-0042', 75, '2026-12-07', { depositor: 'Z Pretend' })], payers, people, allLines: [l4] });
  assert.ok(![...r4.certain, ...r4.likely].some((x) => String(x.rule || '').startsWith('cd-')));
});

test('likely (cd-name): the depositor or the member named in the line, nothing else fits, for two admins', () => {
  const l = L('2026-12-03', 75, 'CASH DEPOSIT Z PRETEND KHUMALO'), p = D('P-0131', 'BP-0044', 75, '2026-12-03', { depositor: 'Pretend Khumalo' });
  const r = match([l], [p]);
  assert.strictEqual(r.certain.length, 0, 'a name is never automatic');
  assert.deepStrictEqual(r.likely.map((t) => [t.payNos[0], t.rule, t.strong, t.facts.name]), [['P-0131', RULES.name, true, true]]);
  // The member's own name (first name and surname) in the line.
  const own = match([L('2026-12-03', 75, 'CASH DEPOSIT NOMSA MADEUP')], [D('P-0132', 'BP-0042', 75, '2026-12-03')]);
  assert.deepStrictEqual(own.likely.map((t) => [t.payNos[0], t.rule]), [['P-0132', RULES.name]]);
});

test('never across members: a line naming someone else is never a cash deposit tie', () => {
  // The line names BP-0043; the slip's words fit it, but the deposit is BP-0042's.
  const l = L('2026-12-03', 75, 'ATM CASH DEPOSIT BP0043 INVENTED TEE');
  const r = match([l], [D('P-0141', 'BP-0042', 75, '2026-12-03', { ref: 'Invented Tee' })]);
  assert.ok(![...r.certain, ...r.likely].some((t) => t.rule), 'no cash deposit tie');
  // Another member's name in the line.
  const nm = match([L('2026-12-03', 75, 'CASH DEPOSIT THABO INVENTED')], [D('P-0142', 'BP-0042', 75, '2026-12-03', { depositor: 'Thabo Invented' })]);
  assert.ok(![...nm.certain, ...nm.likely].some((t) => t.rule));
});

test('the day order: the running balance chains a day\'s lines; a clash gives no order', () => {
  bal = 500000;
  const a = L('2026-12-10', 75, 'CASH DEPOSIT'), o = OUT('2026-12-10', 40), b = L('2026-12-10', 75, 'ATM CASH DEPOSIT'), c = L('2026-12-11', 10, 'X');
  const pos = lineOrder([b, c, o, a]);
  assert.deepStrictEqual([pos.get(a.key), pos.get(o.key), pos.get(b.key), pos.get(c.key)], [0, 1, 2, 0]);
  // A line missing in the middle: no order for that day.
  assert.strictEqual(lineOrder([a, b]).has(a.key), false);
});

test('likely (cd-time): same amount on the same day, the earliest slip time with the earliest line; never one line by itself', () => {
  bal = 700000;
  const first = L('2026-12-12', 75, 'ATM CASH DEPOSIT'), mid = OUT('2026-12-12', 20), second = L('2026-12-12', 75, 'CASH DEPOSIT');
  const all = [first, mid, second];
  const pm = D('P-0151', 'BP-0043', 75, '2026-12-12', { time: '14:32' }), am = D('P-0152', 'BP-0044', 75, '2026-12-12', { time: '09:12' });
  const r = tieMatch({ lines: [first, second], pays: [pm, am], people, allLines: all });
  assert.strictEqual(r.certain.length, 0, 'a time is never automatic');
  const ties = r.likely.filter((t) => t.rule === RULES.time).map((t) => [t.payNos[0], t.keys[0]]).sort();
  assert.deepStrictEqual(ties, [['P-0151', second.key], ['P-0152', first.key]]);
  assert.deepStrictEqual(r.likely.find((t) => t.payNos[0] === 'P-0152').facts, { bank: 7500, app: 7500, deposit: true, days: 0, ev: 'time', time: true, pairs: 2, place: 1, members: 2 });
  // The times the other way round: the pairs turn round.
  const r2 = tieMatch({ lines: [first, second], pays: [{ ...pm, slipTime: '08:00' }, am], people, allLines: all });
  assert.deepStrictEqual(r2.likely.filter((t) => t.rule === RULES.time).map((t) => [t.payNos[0], t.keys[0]]).sort(), [['P-0151', first.key], ['P-0152', second.key]]);
  // A slip with no time, or the same time twice: no order.
  assert.ok(!tieMatch({ lines: [first, second], pays: [{ ...pm, slipTime: '' }, am], people, allLines: all }).likely.some((t) => t.rule === RULES.time));
  assert.ok(!tieMatch({ lines: [first, second], pays: [{ ...pm, slipTime: '09:12' }, am], people, allLines: all }).likely.some((t) => t.rule === RULES.time));
  // More lines than slips (or fewer): no order.
  assert.ok(!tieMatch({ lines: [first, second], pays: [am], people, allLines: all }).likely.some((t) => t.rule === RULES.time));
  // Without the line in the middle the order is not known: nothing.
  assert.ok(!tieMatch({ lines: [first, second], pays: [pm, am], people, allLines: [first, second] }).likely.some((t) => t.rule === RULES.time));
});

test('cd-time never overrules a BP number, and stops when a line names someone outside the group', () => {
  bal = 900000;
  const first = L('2026-12-13', 75, 'ATM CASH DEPOSIT BP0043'), second = L('2026-12-13', 75, 'CASH DEPOSIT');
  // The first line names BP-0043, but BP-0043's slip is the later one: the times disagree with the BP number, so no time pairs.
  const r = tieMatch({ lines: [first, second], pays: [D('P-0161', 'BP-0043', 75, '2026-12-13', { time: '15:00' }), D('P-0162', 'BP-0044', 75, '2026-12-13', { time: '08:00' })], people, allLines: [first, second] });
  assert.ok(!r.likely.some((t) => t.rule === RULES.time));
  const third = L('2026-12-14', 75, 'CASH DEPOSIT BP0042'), fourth = L('2026-12-14', 75, 'CASH DEPOSIT');
  const r2 = tieMatch({ lines: [third, fourth], pays: [D('P-0163', 'BP-0043', 75, '2026-12-14', { time: '08:00' }), D('P-0164', 'BP-0044', 75, '2026-12-14', { time: '09:00' })], people, allLines: [third, fourth] });
  assert.ok(![...r2.certain, ...r2.likely].some((t) => t.rule === RULES.time), "a line names BP-0042, who is not in the group");
  // One member's two deposits of one day, both lines with the BP number: t1 (same member, same amount, in date order) decides them; the
  // slip times are not used and no cash deposit tie is made for those lines.
  const a = L('2026-12-15', 75, 'CASH DEPOSIT BP0042'), b = L('2026-12-15', 75, 'ATM CASH DEPOSIT BP0042');
  const r3 = tieMatch({ lines: [a, b], pays: [D('P-0165', 'BP-0042', 75, '2026-12-15', { time: '13:00' }), D('P-0166', 'BP-0042', 75, '2026-12-15', { time: '10:00' })], people, allLines: [a, b] });
  assert.deepStrictEqual([...r3.certain, ...r3.likely].map((t) => t.rule), ['t1', 't1']);
});

test('"Bank deposit" (recorded from a statement line) and EFT keep the general rules; never a cash deposit tie', () => {
  const l = L('2026-12-16', 75, 'CASH DEPOSIT BP0042');
  const r = match([l], [D('P-0171', 'BP-0042', 75, '2026-12-16', {}, 'Bank deposit')]);
  assert.deepStrictEqual(r.certain.map((t) => t.rule), ['t0']);
  // Nor the time order: two "Bank deposit" payments of one day are never paired by slip times.
  bal = 300000;
  const a = L('2026-12-18', 75, 'CASH DEPOSIT'), b = L('2026-12-18', 75, 'CASH DEPOSIT');
  const tm = tieMatch({ lines: [a, b], pays: [D('P-0173', 'BP-0043', 75, '2026-12-18', { time: '09:00' }, 'Bank deposit'), D('P-0174', 'BP-0044', 75, '2026-12-18', { time: '10:00' }, 'Bank deposit')], people, allLines: [a, b] });
  assert.ok(![...tm.certain, ...tm.likely].some((t) => String(t.rule || '').startsWith('cd-')));
  const eft = match([L('2026-12-16', 75, 'PAYMENT BP0042')], [D('P-0172', 'BP-0042', 75, '2026-12-16', {}, 'EFT')]);
  assert.deepStrictEqual(eft.certain.map((t) => t.rule), ['t0'], 'an EFT keeps the general rules');
});

test('payRow carries the slip time and depositor; Claude\'s time only when it is not unsure', () => {
  assert.deepStrictEqual(depositRow({ proofRead: { times: ['09:00'], time: '14:32', depositor: 'N Madeup' } }), { slipTime: '14:32', slipName: 'N Madeup' });
  assert.deepStrictEqual(depositRow({ robotRead: { time: '10:10', confidence: 'high' } }), { slipTime: '10:10', slipName: '' });
  assert.deepStrictEqual(depositRow({ robotRead: { time: '10:10', confidence: 'low' } }), { slipTime: '', slipName: '' });
  assert.strictEqual(payRow({ no: 'P-1', proofRead: { time: '11:11' } }).slipTime, '11:11');
});

test('depositMatch alone: a line is tied once, and its pays are left out of the rest', () => {
  const l = L('2026-12-17', 75, 'CASH DEPOSIT BP0042');
  const p = D('P-0181', 'BP-0042', 75, '2026-12-17');
  const r = depositMatch({ lines: [l], pays: [p], who: new Map([[l.key, whoOf(l.desc, { people })]]) });
  assert.deepStrictEqual([r.auto.length, [...r.used.keys], [...r.used.nos]], [1, [l.key], ['P-0181']]);
});

test('admin To do asks "cash deposit slip?" when any reading of an EFT slip says deposit, until it is answered', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../web/admin/todoitems.js', import.meta.url), 'utf8');
  const body = src.match(/export const kindAsk = \(x\) => ([^\n]+);/)[1];
  const kindAsk = new Function('x', 'return ' + body);
  assert.equal(kindAsk({ method: 'EFT', proofRead: { kind: 'deposit' } }), true);
  assert.equal(kindAsk({ method: 'EFT', read: { kind: '' }, proofRead: { kind: 'deposit' } }), true, 'a later read of the same slip does not hide it');
  assert.equal(kindAsk({ method: 'EFT', robotRead: { kind: 'deposit' } }), true);
  assert.equal(kindAsk({ method: 'EFT', read: { error: 'x', kind: 'deposit' } }), false);
  assert.equal(kindAsk({ method: 'EFT', proofRead: { kind: 'deposit' }, methodChecked: { by: 'A' } }), false, 'answered once');
  assert.equal(kindAsk({ method: 'Cash deposit', proofRead: { kind: 'deposit' } }), false);
  assert.equal(kindAsk({ method: 'EFT', proofRead: { kind: 'eft' } }), false);
});

test('"N tied by the app" names the cash deposit rule in plain words', async () => {
  const { ruleWords } = await import('../../web/admin/autoties.js').catch(() => ({}));
  const src = read('../../web/admin/autoties.js');
  assert.match(src, /r === 'cd-ref' \? 'cash deposit: BP number or the slip reference, the only pair'/);
  if (ruleWords) assert.strictEqual(ruleWords('cd-ref'), 'cash deposit: BP number or the slip reference, the only pair');
});
