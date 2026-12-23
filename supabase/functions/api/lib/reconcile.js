// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check: reads the rows of a bank statement and compares them with the app's payments.
// Pure functions only (no screen, no network), so they can be tested with made-up data. The same file is in
// supabase/functions/api/lib/reconcile.js: the phone reads the statement (parseStatement) and the server compares it
// (reconcile), so the member list stays on the server (a unit test keeps the two copies the same).
import { rand, fmtDay } from './fmt.js';

const AMT = /-?\d{1,3}(?: \d{3})+\.\d\d|-?\d+\.\d\d/g;
const r2 = (n) => Math.round(n * 100) / 100;
const money = (s) => Number(String(s).replace(/ /g, ''));
const DAY = 864e5;
const dayDiff = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** "03/11/2026" or "2026-11-03" -> "2026-11-03" (or '' when it is not a date). */
export function isoDate(s) {
  let m = String(s).match(/^\s*(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = String(s).match(/^\s*(20\d\d)-(\d{2})-(\d{2})\b/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

/**
 * The rows of a statement (one string per row, columns separated by two or more spaces) -> lines.
 * Whether a line is money in or money out comes from how the running balance moved, so the columns do not matter.
 * Each line: { d (date), desc, in, out, fee, bal }.
 */
export function parseStatement(rows) {
  let opening = null, closing = null;
  const lines = [], issues = [];
  for (const raw of rows) {
    const row = String(raw);
    let h = row.match(/Opening Balance:?\s*R?\s*(-?[\d ]+\.\d\d)/i); if (h && opening === null) opening = money(h[1]);
    h = row.match(/Closing Balance:?\s*R?\s*(-?[\d ]+\.\d\d)/i); if (h && closing === null) closing = money(h[1]);
    const d = isoDate(row);
    if (!d || /Balance:|From Date|To Date|Print Date/i.test(row)) continue;
    const body = row.replace(/^\s*(\d{1,2}\/\d{1,2}\/20\d\d|20\d\d-\d{2}-\d{2})\s*/, '');
    const found = [...body.matchAll(AMT)];
    if (found.length < 2) { issues.push(row.slice(0, 80)); continue; }
    const tail = found.slice(-3).map((m) => ({ v: money(m[0]), at: m.index }));
    const bal = tail[tail.length - 1].v;
    const fee = tail.length === 3 ? Math.abs(tail[1].v) : 0;
    const desc = body.slice(0, tail[0].at).split(/\s{2,}/)[0].trim();
    lines.push({ d, desc, first: tail[0].v, fee, bal });
  }
  let prev = opening;
  for (const l of lines) {
    if (prev === null) prev = r2(l.bal - l.first + l.fee); // no opening balance on the page: work it back from the first line
    const net = r2(l.bal - prev);
    l.in = net > 0 ? r2(net + l.fee) : 0;
    l.out = net < 0 ? r2(-net - l.fee) : 0;
    if (Math.abs((l.in || l.out) - Math.abs(l.first)) > 0.01) issues.push(`${l.d} ${l.desc}`.slice(0, 80));
    prev = l.bal;
    delete l.first;
  }
  if (opening === null && lines.length) opening = r2(lines[0].bal - lines[0].in + lines[0].out + lines[0].fee);
  if (closing === null && lines.length) closing = lines[lines.length - 1].bal;
  return { opening, closing, lines, issues, from: lines.length ? lines[0].d : '', to: lines.length ? lines[lines.length - 1].d : '' };
}

/**
 * The member number in a statement reference ("Bp 0002", "BP-0067", "BP Number 0104", "0134", "(0075)"), or 0. 2.36.0: also a
 * reference that is only a number ("Payment Received: 294", "Bp 181" was already read). 2.56.0: "Bpoo42" too.
 */
export function bpIn(desc) {
  const t = String(desc).replace(/\d{6,}/g, ' ');
  // 2.56.0: "Bpoo42", "Bp o42" (the letter o for a zero, as members type it) is BP-0042, as payers.js reads it.
  let m = t.match(/bp[\s-]*(?:no\.?|number)?[\s-]*[0oO]*(\d{1,3})(?!\d)/i);
  if (m) return Number(m[1]);
  m = t.match(/(?<!\d)0(\d{3})(?!\d)/);
  if (m) return Number(m[1]);
  m = t.replace(/^\s*(?:payshap payment received|immediate payment received|payment received|received)\s*:?/i, '').match(/^\s*0*(\d{1,3})\s*$/);
  return m ? Number(m[1]) : 0;
}

const words = (s) => String(s).toLowerCase().match(/[a-z]+/g) || [];
/** Letters-and-digits words, for comparing a reference with a statement line ("X Zikizela", "BP0252"). */
const refWords = (s) => (String(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 1 || /[a-z]/.test(w));
/** Does the statement line contain every word of this reference (a name typed by the admin, or read from the proof)? */
const refIn = (ref, desc) => { const r = refWords(ref), d = new Set(refWords(desc)); return r.length > 0 && r.some((w) => w.length > 2) && r.every((w) => d.has(w)); };
const isCash = (desc) => /cash/i.test(desc);
/**
 * A stable key for a statement line: its date, money in, money out, fee and the running balance after it. The text is left
 * out on purpose: each export can cut a long description at a different place ("Tongaat Main 2nd" one day, "Tongaat Main"
 * the next), while the running balance makes the line unique.
 */
export function lineKey(l) {
  const s = `${l.d}|${Number(l.in || 0).toFixed(2)}|${Number(l.out || 0).toFixed(2)}|${Number(l.fee || 0).toFixed(2)}|${Number(l.bal || 0).toFixed(2)}`;
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; b = Math.imul(b ^ s.charCodeAt(s.length - 1 - i), 2246822519) >>> 0; }
  return 'L' + a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** Members whose surname and (a first name or its first letter) are in a statement reference. */
function byName(desc, people) {
  const ref = new Set(words(String(desc).replace(/^(payshap payment received|payment received|atm cash deposit|cash deposit)\s*:/i, '')));
  const strong = [], weak = [];
  for (const p of people) {
    const sn = p.s.split(/[ /-]+/).filter((x) => x.length > 1);
    if (!sn.length || !sn.every((x) => ref.has(x))) continue;
    const fn = p.f.split(/[ -]+/).filter(Boolean);
    // A first name, or its first letter ("Z Ndlela" is Zamandlela, not Mabusi), is a strong match; the surname alone is weak.
    if (fn.some((x) => x.length > 1 && ref.has(x)) || [...ref].some((x) => x.length === 1 && fn.some((f) => f[0] === x))) strong.push(p.n);
    else if (ref.size <= 3) weak.push(p.n);
  }
  return strong.length ? strong : weak;
}

/** Up to this many rand either way still counts as the same payment (as the money rules: R5 either way counts as paid). */
const NEAR = 5;

/**
 * Compare statement lines with the app.
 *   figures: what adminMoneyFigures returns (payments, waiting, settled, creditEntries, calls, regFee, levy ...)
 *   roster:  [{ bp: 'BP-0001', n: 'Name', s: 'Surname' }]
 *   coverFrom: 'YYYY-MM-DD' (the day cover started)
 * Groups: A in the bank, member known, not in the app · B a second registration fee · C payer not identified · D odd amounts ·
 * E in the app, not found in the bank · W matched to a payment still waiting for a check · S dealt with before (saved, or seen on
 * an earlier statement). Lines and payments that were saved as dealt with are not shown as problems again.
 */
export function reconcile({ parsed, figures, roster, coverFrom }) {
  const levy = Number(figures.levy || 0), reg = Number(figures.regFee || 0);
  const people = (roster || []).map((e) => ({ n: Number(String(e.bp).replace(/\D/g, '')), f: String(e.n || '').toLowerCase(), s: String(e.s || '').toLowerCase(), bp: e.bp }));
  const nameOf = new Map(people.map((p) => [p.n, `${p.f} ${p.s}`.replace(/\b\w/g, (c) => c.toUpperCase())]));
  const from = parsed.from, to = parsed.to;
  const settled = figures.settled || {};
  const settledPays = new Set(Object.values(settled).flatMap((x) => x.payNos || []));
  const pays = (figures.payments || []).filter((p) => p.paidOn >= from && p.paidOn <= to).map((p, i) => ({ ...p, n: Number(String(p.bp).replace(/\D/g, '')), seenNow: null, i }));
  const waiting = (figures.waiting || []).map((p) => ({ ...p, n: Number(String(p.bp).replace(/\D/g, '')), seenNow: null }));
  const index = (list) => { const m = new Map(); list.forEach((p) => { if (!m.has(p.n)) m.set(p.n, []); m.get(p.n).push(p); }); return m; };
  const byMember = index(pays), waitingBy = index(waiting);
  const credits = parsed.lines.filter((l) => l.in > 0);
  credits.forEach((l) => { l.key = lineKey(l); });

  const feeLike = (a) => reg > 0 && (Math.abs(a - reg) < 0.01 || Math.abs(a - reg - 5) < 0.01);
  const groups = { A: [], B: [], C: [], D: [], E: [], W: [], S: [] };
  const matched = [];
  const feeMembers = new Set();
  const label = (n) => (n ? `BP-${String(n).padStart(4, '0')}` : '');
  /** The payments of these members that fit this line: one, two or three of them, within R5 (closest first). */
  const take = (l, members, pool) => {
    for (const n of members) {
      const ps = (pool.get(n) || []).filter((p) => !p.seenNow && dayDiff(p.paidOn, l.d) <= 10)
        .sort((a, b) => (a.method === 'Cash to an admin') - (b.method === 'Cash to an admin') || dayDiff(a.paidOn, l.d) - dayDiff(b.paidOn, l.d));
      const fit = (sum) => Math.abs(l.in - sum) <= NEAR + 0.001;
      // Closest amount first; then the closest date; then bank more than the app (a deposit fee) before bank less.
      const score = (list) => { const d = l.in - list.reduce((t, p) => t + p.amount, 0); return Math.abs(d) * 100 + Math.max(...list.map((p) => dayDiff(p.paidOn, l.d))) * 2 + (d < 0 ? 1 : 0); };
      const best = ps.filter((p) => fit(p.amount)).sort((a, b) => score([a]) - score([b]))[0];
      if (best) return { n, ps: [best], extra: r2(l.in - best.amount) };
      // Two to four payments of the same member in one bank line (for example R300 for the fee, a contribution and paid ahead).
      const few = ps.slice(0, 12);
      let combo = null;
      const walk = (start, picked, sum) => {
        if (picked.length >= 2 && fit(sum) && (!combo || score(picked) < score(combo))) combo = picked.slice();
        if (picked.length === 4) return;
        for (let k = start; k < few.length; k++) { picked.push(few[k]); walk(k + 1, picked, sum + few[k].amount); picked.pop(); }
      };
      walk(0, [], 0);
      if (combo) return { n, ps: combo, extra: r2(l.in - combo.reduce((t, p) => t + p.amount, 0)) };
    }
    return null;
  };
  const rest = [];
  for (const l of credits) {
    // Saved as dealt with on an earlier check: not a problem again, and its payments are accounted for.
    const done = settled[l.key];
    if (done) {
      (done.payNos || []).forEach((no) => { const p = pays.find((x) => x.no === no) || waiting.find((x) => x.no === no); if (p) p.seenNow = l; });
      groups.S.push({ date: l.d, line: l.desc, amount: l.in, bp: done.bp || '', member: nameOf.get(Number(String(done.bp || '').replace(/\D/g, ''))) || '', have: (done.payNos || []).join(', '), todo: done.note || 'Matched on an earlier check', key: l.key, saved: true });
      continue;
    }
    // The name on the bank statement that the admin typed, or the reference read from the proof: links a line in someone else's name.
    // 2.36.0: a BP number in the reference wins. One payer who pays for two members has the same name on both members' lines, so
    // the name ties a line only to the member its reference names, and to anyone only when the reference names no BP number.
    const bp = bpIn(l.desc);
    const byRef = pays.filter((p) => !p.seenNow && (!bp || p.n === bp) && (refIn(p.bankRef, l.desc) || refIn(p.proofRef, l.desc)) && Math.abs(p.amount - l.in) <= NEAR + 0.001 && dayDiff(p.paidOn, l.d) <= 3)
      .sort((a, b) => Math.abs(a.amount - l.in) - Math.abs(b.amount - l.in) || dayDiff(a.paidOn, l.d) - dayDiff(b.paidOn, l.d))[0];
    if (byRef) { byRef.seenNow = l; matched.push({ line: l, key: l.key, n: byRef.n, nos: [byRef.no], extra: r2(l.in - byRef.amount), byRef: true }); continue; }
    const members = bp ? [bp] : byName(l.desc, people);
    const hit = members.length ? take(l, members, byMember) : null;
    if (hit) {
      hit.ps.forEach((p) => { p.seenNow = l; });
      matched.push({ line: l, key: l.key, n: hit.n, nos: hit.ps.map((p) => p.no), extra: hit.extra });
      if (feeLike(l.in)) feeMembers.add(hit.n);
    } else rest.push({ l, members, member: members.length === 1 ? members[0] : 0, any: members.length > 0 });
  }
  // Split payments: two bank lines of one member (for example R65 and R10) for one app payment of R75.
  for (const [n, ps] of byMember) {
    for (const p of ps.filter((x) => !x.seenNow)) {
      const mine = rest.filter((r) => !r.used && r.member === n && dayDiff(p.paidOn, r.l.d) <= 10);
      let pair = null;
      for (let a = 0; a < mine.length && !pair; a++) for (let b = a + 1; b < mine.length && !pair; b++) if (Math.abs(mine[a].l.in + mine[b].l.in - p.amount) <= NEAR + 0.001) pair = [mine[a], mine[b]];
      if (!pair) continue;
      p.seenNow = pair[0].l;
      pair.forEach((r) => { r.used = true; matched.push({ line: r.l, key: r.l.key, n, nos: [p.no], extra: 0, split: true }); });
    }
  }
  const have = (n) => (byMember.get(n) || []).map((p) => `${rand(p.amount)} ${fmtDay(p.paidOn)} ${p.method === 'Cash to an admin' ? 'sent through an admin' : p.method} ${p.k === 'R' ? 'registration fee' : p.k === 'A' ? 'paid ahead' : 'contribution'}`).join('; ');
  for (const r of rest.filter((x) => !x.used)) {
    const { l, member, any } = r;
    const row = { date: l.d, line: l.desc, amount: l.in, bp: label(member), member: nameOf.get(member) || '', have: member ? have(member) : '', key: l.key };
    // A payment still waiting for a check: the bank has it, so it can be confirmed.
    const w = any ? take(l, r.members, waitingBy) : null;
    if (w) { w.ps.forEach((p) => { p.seenNow = l; }); groups.W.push({ ...row, bp: label(w.n), member: nameOf.get(w.n) || '', nos: w.ps.map((p) => p.no), have: w.ps.map((p) => `${p.no} ${rand(p.amount)}`).join(', '), todo: `In the bank: ${w.ps.map((p) => p.no).join(' and ')} can be confirmed` }); continue; }
    if (!any) groups.C.push({ ...row, todo: 'Payer not identified: find the member (check the account or the reference)' });
    else if (!member) groups.C.push({ ...row, todo: `More than one member has this name (${r.members.map(label).join(', ')}): check the proof or ask` });
    else if (feeLike(l.in) && feeMembers.has(member)) groups.B.push({ ...row, todo: `Second registration fee: refund it, or add ${rand(reg)} as credit` });
    else if (levy > 0 && (Math.abs(l.in % levy) < 0.01 || Math.abs((l.in - 5) % levy) < 0.01)) groups.A.push({ ...row, todo: 'Contribution paid in the bank but not recorded: record it from the statement' });
    else groups.D.push({ ...row, todo: 'Odd amount: check with the member (part payment or over payment)' });
  }
  for (const p of pays) {
    if (p.seenNow) continue;
    const row = { date: p.paidOn, line: `App payment ${p.no}: ${p.method === 'Cash to an admin' ? 'sent through an admin' : p.method}, ${p.k === 'R' ? 'registration fee' : p.k === 'A' ? 'paid ahead' : 'contribution'}`, amount: p.amount, bp: label(p.n), member: nameOf.get(p.n) || '', have: '', key: 'pay-' + p.no };
    // Seen on an earlier statement, or explained before: dealt with.
    if (p.seen || settledPays.has(p.no) || settled['pay-' + p.no]) groups.S.push({ ...row, todo: (settled['pay-' + p.no] || {}).note || (settledPays.has(p.no) ? 'Matched on an earlier check' : 'Seen on an earlier statement'), saved: !!settled['pay-' + p.no] });
    else groups.E.push({ ...row, todo: 'Check the proof and the bank: paid by someone else, under another name, not received yet (an EFT from another bank can take a day), or not received' });
  }

  // Suggested pairs: a line with no name, the wrong name or no fitting payment, against app payments that have no bank line, of a
  // similar amount on the same day or a day apart. Best first: exact amount, same day, the right kind (cash deposit or a transfer),
  // and, within a day, the same order on the statement as the times on the proofs (the statement has no times).
  const open = pays.filter((p) => !p.seenNow && !p.seen && !settledPays.has(p.no) && !settled['pay-' + p.no]);
  const leftLines = [...groups.A, ...groups.C, ...groups.D];
  const rankIn = (list, x) => list.indexOf(x);
  for (const x of leftLines) {
    if (bpIn(x.line)) continue; // the reference names the member: an odd amount, not someone else's payment
    const cands = open.filter((p) => Math.abs(p.amount - x.amount) <= NEAR + 0.001 && dayDiff(p.paidOn, x.date) <= 1);
    if (!cands.length) continue;
    const sameLines = leftLines.filter((y) => y.date === x.date && Math.abs(y.amount - x.amount) < 0.01);
    const timed = cands.filter((p) => p.paidOn === x.date && Math.abs(p.amount - x.amount) < 0.01 && (p.proofTimes || []).length).sort((a, b) => a.proofTimes[0].localeCompare(b.proofTimes[0]));
    const score = (p) => (Math.abs(p.amount - x.amount) < 0.01 ? 8 : 0) + (p.paidOn === x.date ? 4 : 0)
      + ((isCash(x.line) === /cash/i.test(p.method || '') || p.method === 'Cash to an admin') ? 2 : 0)
      + (timed.length > 1 && rankIn(timed, p) === rankIn(sameLines, x) ? 1 : 0) + ((p.proofDates || []).includes(x.date) ? 1 : 0);
    x.could = cands.sort((a, b) => score(b) - score(a)).slice(0, 5).map((p) => ({ no: p.no, bp: label(p.n), member: nameOf.get(p.n) || '', amount: p.amount, date: p.paidOn, method: p.method,
      time: (p.proofTimes || [])[0] || '', ref: p.bankRef || p.proofRef || '' }));
  }

  // Totals: what the bank received against what the app records.
  const sum = (a) => r2(a.reduce((t, x) => t + x, 0));
  const entries = (figures.creditEntries || []).filter((e) => !e.auto && !e.used && e.at >= from && e.at <= to);
  const adminCredit = sum(entries.map((e) => e.amount));
  const bankIn = sum(credits.map((l) => l.in));
  const appPaid = sum(pays.map((p) => p.amount));
  const bankFees = sum(credits.filter((l) => feeLike(l.in)).map((l) => l.in));
  const appFees = sum(pays.filter((p) => p.k === 'R').map((p) => p.amount));
  const after = parsed.lines.filter((l) => l.d >= coverFrom);
  const before = parsed.lines.filter((l) => l.d < coverFrom);
  const atCover = before.length ? before[before.length - 1].bal : (parsed.opening ?? 0);
  const inAfter = sum(after.map((l) => l.in)), feeAfter = sum(after.filter((l) => l.in > 0 && feeLike(l.in)).map((l) => l.in));
  return {
    from, to, groups, matched, seen: [...new Set(matched.flatMap((m) => m.nos))].filter((no) => pays.some((p) => p.no === no)),
    // Payments still waiting for a check that the statement shows arrived: marked on To do, so an admin can confirm them.
    waitSeen: [...new Set(groups.W.flatMap((x) => x.nos || []))],
    totals: {
      bankIn, appPaid, adminCredit, unrecorded: r2(bankIn - appPaid - adminCredit),
      bankFees, appFees, bankContrib: r2(bankIn - bankFees), appContrib: r2(appPaid - appFees + adminCredit),
      appCalls: sum(pays.filter((p) => p.k === 'L').map((p) => p.amount)), appAdvance: sum(pays.filter((p) => p.k === 'A').map((p) => p.amount)),
    },
    cover: {
      coverFrom, balanceAtCover: atCover, closing: parsed.closing, inBefore: sum(before.map((l) => l.in)), inAfter, feeAfter, contribAfter: r2(inAfter - feeAfter),
      outAfter: sum(after.map((l) => l.out)), feesAfter: sum(after.map((l) => l.fee)), outLines: after.filter((l) => l.out > 0).map((l) => ({ date: l.d, desc: l.desc, amount: l.out })),
    },
    counts: { lines: parsed.lines.length, credits: credits.length, matched: matched.length, settled: groups.S.length, waiting: groups.W.length, unread: parsed.issues.length },
  };
}
