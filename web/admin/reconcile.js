// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check: reads the rows of a bank statement and compares them with the app's payments.
// Pure functions only (no screen, no network), so they can be tested with made-up data.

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

/** The member number in a statement reference ("Bp 0002", "BP-0067", "0134", "(0075)"), or 0. */
export function bpIn(desc) {
  const t = String(desc).replace(/\d{6,}/g, ' ');
  let m = t.match(/bp[\s-]*(?:no\.?|number)?[\s-]*0*(\d{1,3})(?!\d)/i);
  if (m) return Number(m[1]);
  m = t.match(/(?<!\d)0(\d{3})(?!\d)/);
  return m ? Number(m[1]) : 0;
}

const words = (s) => String(s).toLowerCase().match(/[a-z]+/g) || [];
/** Members whose surname and (a first name or its first letter) are in a statement reference. */
function byName(desc, people) {
  const ref = new Set(words(String(desc).replace(/^(payshap payment received|payment received|atm cash deposit|cash deposit)\s*:/i, '')));
  const out = [];
  for (const p of people) {
    const sn = p.s.split(/[ /-]+/).filter((x) => x.length > 1);
    if (!sn.length || !sn.every((x) => ref.has(x))) continue;
    const fn = p.f.split(/[ -]+/).filter(Boolean);
    if (fn.some((x) => x.length > 1 && ref.has(x)) || [...ref].some((x) => x.length === 1 && fn.some((f) => f[0] === x)) || ref.size <= 3) out.push(p.n);
  }
  return out;
}

/**
 * Compare statement lines with the app.
 *   figures: what adminMoneyFigures returns (payments, creditEntries, calls, regFee, levy ...)
 *   roster:  [{ bp: 'BP-0001', n: 'Name', s: 'Surname' }]
 *   coverFrom: 'YYYY-MM-DD' (the day cover started)
 */
export function reconcile({ parsed, figures, roster, coverFrom }) {
  const levy = Number(figures.levy || 0), reg = Number(figures.regFee || 0);
  const people = (roster || []).map((e) => ({ n: Number(String(e.bp).replace(/\D/g, '')), f: String(e.n || '').toLowerCase(), s: String(e.s || '').toLowerCase(), bp: e.bp }));
  const nameOf = new Map(people.map((p) => [p.n, `${p.f} ${p.s}`.replace(/\b\w/g, (c) => c.toUpperCase())]));
  const from = parsed.from, to = parsed.to;
  const pays = (figures.payments || []).filter((p) => p.paidOn >= from && p.paidOn <= to).map((p, i) => ({ ...p, n: Number(String(p.bp).replace(/\D/g, '')), seenNow: null, i }));
  const byMember = new Map();
  pays.forEach((p) => { if (!byMember.has(p.n)) byMember.set(p.n, []); byMember.get(p.n).push(p); });
  const credits = parsed.lines.filter((l) => l.in > 0);

  const feeLike = (a) => reg > 0 && (Math.abs(a - reg) < 0.01 || Math.abs(a - reg - 5) < 0.01);
  const groups = { A: [], B: [], C: [], D: [], E: [] };
  const matched = [];
  const feeMembers = new Set();
  const take = (l, members) => {
    for (const n of members) {
      const ps = (byMember.get(n) || []).filter((p) => !p.seenNow && dayDiff(p.paidOn, l.d) <= 10)
        .sort((a, b) => (a.method === 'Cash to an admin') - (b.method === 'Cash to an admin') || dayDiff(a.paidOn, l.d) - dayDiff(b.paidOn, l.d));
      for (const extra of [0, 5, 1]) {
        const one = ps.find((p) => Math.abs(p.amount + extra - l.in) < 0.01);
        if (one) return { n, ps: [one], extra };
      }
      for (const extra of [0, 5]) for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
        if (Math.abs(ps[a].amount + ps[b].amount + extra - l.in) < 0.01) return { n, ps: [ps[a], ps[b]], extra };
      }
    }
    return null;
  };
  const rest = [];
  for (const l of credits) {
    const bp = bpIn(l.desc);
    const members = bp ? [bp] : byName(l.desc, people);
    const hit = members.length ? take(l, members) : null;
    if (hit) {
      hit.ps.forEach((p) => { p.seenNow = l; });
      matched.push({ line: l, n: hit.n, nos: hit.ps.map((p) => p.no), extra: hit.extra });
      if (feeLike(l.in)) feeMembers.add(hit.n);
    } else rest.push({ l, member: members.length === 1 ? members[0] : 0, any: members.length > 0 });
  }
  const label = (n) => (n ? `BP-${String(n).padStart(4, '0')}` : '');
  const have = (n) => (byMember.get(n) || []).map((p) => `R${p.amount} ${p.paidOn.slice(5)} ${p.method === 'Cash to an admin' ? 'sent through an admin' : p.method} ${p.k === 'R' ? 'registration fee' : p.k === 'A' ? 'paid ahead' : 'contribution'}`).join('; ');
  for (const { l, member, any } of rest) {
    const row = { date: l.d, line: l.desc, amount: l.in, bp: label(member), member: nameOf.get(member) || '', have: member ? have(member) : '' };
    if (!any) groups.C.push({ ...row, todo: 'Payer not identified: find the member (check the account or the reference)' });
    else if (feeLike(l.in) && feeMembers.has(member)) groups.B.push({ ...row, todo: `Second registration fee: refund it, or add R${reg} as credit` });
    else if (levy > 0 && (Math.abs(l.in % levy) < 0.01 || Math.abs((l.in - 5) % levy) < 0.01)) groups.A.push({ ...row, todo: 'Contribution paid in the bank but not recorded: record it from the statement' });
    else groups.D.push({ ...row, todo: 'Odd amount: check with the member (part payment or over payment)' });
  }
  for (const p of pays) if (!p.seenNow) groups.E.push({ date: p.paidOn, line: `App payment ${p.no}: ${p.method === 'Cash to an admin' ? 'sent through an admin' : p.method}, ${p.k === 'R' ? 'registration fee' : p.k === 'A' ? 'paid ahead' : 'contribution'}`, amount: p.amount, bp: label(p.n), member: nameOf.get(p.n) || '', have: '', todo: 'Check the proof and the bank: paid by someone else, under another name, or not received' });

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
    from, to, groups, matched, seen: [...new Set(matched.flatMap((m) => m.nos))],
    totals: {
      bankIn, appPaid, adminCredit, unrecorded: r2(bankIn - appPaid - adminCredit),
      bankFees, appFees, bankContrib: r2(bankIn - bankFees), appContrib: r2(appPaid - appFees + adminCredit),
      appCalls: sum(pays.filter((p) => p.k === 'L').map((p) => p.amount)), appAdvance: sum(pays.filter((p) => p.k === 'A').map((p) => p.amount)),
    },
    cover: {
      coverFrom, balanceAtCover: atCover, closing: parsed.closing, inBefore: sum(before.map((l) => l.in)), inAfter, feeAfter, contribAfter: r2(inAfter - feeAfter),
      outAfter: sum(after.map((l) => l.out)), feesAfter: sum(after.map((l) => l.fee)), outLines: after.filter((l) => l.out > 0).map((l) => ({ date: l.d, desc: l.desc, amount: l.out })),
    },
    counts: { lines: parsed.lines.length, credits: credits.length, matched: matched.length, unread: parsed.issues.length },
  };
}
