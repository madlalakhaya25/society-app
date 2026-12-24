// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0: an invented statement shaped like the live one of 24 Dec 2026 (the auto-linking review: aggregates only), to measure the
// certain rules. Every name, number and amount here is made up. The shape:
//   references: a BP number 60%, a name only 30%, a cash deposit with no BP number 7%, the society's name 2%, other 1%;
//   1% of BP lines name another member (paying for someone else); dates: the same day 84%, 1 day 7%, 2–3 days 4%, 4–7 days 4%, 8+ 1%;
//   some members pay the same amount twice in a few days (two contributions); a few payments still wait for a check; a few lines
//   are money the app does not have.
const SURNAMES = ['Inventa', 'Madeup', 'Pretendi', 'Fictiva', 'Testoni', 'Sampla', 'Notreal', 'Imagino', 'Dummisa', 'Placeholda'];
const FIRST = ['Ayo', 'Bongi', 'Cebo', 'Dudu', 'Enhle', 'Fezi', 'Gugu', 'Hlubi', 'Iviwe', 'Jabu', 'Khanya', 'Lulu'];

/** A small seeded random number generator (the same statement for the same seed). */
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const DAY = 864e5;
const plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

export function invented(seed = 1, { members = 220, weeks = 7 } = {}) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  const people = Array.from({ length: members }, (_, i) => ({ habit: r(), bp: `BP-${String(i + 1).padStart(4, '0')}`, n: `${FIRST[i % FIRST.length]}`, s: `${SURNAMES[i % SURNAMES.length]}${String.fromCharCode(97 + Math.floor(i / 10) % 26)}${String.fromCharCode(97 + i % 26)}` }));
  const start = '2026-11-03';
  const pays = [], lines = [], truth = new Map(); // line key => the payment it really is (or '')
  let no = 1, k = 0;
  const lineKey = () => `L${(++k).toString(16).padStart(16, '0')}`;
  const offset = () => { const x = r(); return x < 0.84 ? 0 : x < 0.91 ? 1 : x < 0.95 ? 2 + Math.floor(r() * 2) : x < 0.99 ? 4 + Math.floor(r() * 4) : 8 + Math.floor(r() * 4); };
  for (let w = 0; w < weeks; w++) {
    for (const p of people) {
      if (r() > 0.3) continue; // about 2 or 3 payments a member in 7 weeks, as on the live data
      const times = r() < 0.12 ? 2 : 1; // two contributions in a few days: the same amount twice
      const amount = pick([75, 75, 75, 75, 75, 65, 150, 140]);
      for (let t = 0; t < times; t++) {
        const paidOn = plus(start, w * 7 + Math.floor(r() * 5) + t * (r() < 0.5 ? 0 : 1));
        const pay = { no: `P-${String(no++).padStart(4, '0')}`, bp: p.bp, amount, paidOn, status: r() < 0.03 ? 'to-check' : 'confirmed', method: 'EFT' };
        pays.push(pay);
        const kind = r() < 0.85 ? p.habit : r(); // most members pay the same way each time
        const d = plus(paidOn, offset());
        const key = lineKey();
        let desc, inn = amount;
        if (kind < 0.60) {
          const who = r() < 0.01 ? pick(people) : p; // 1%: the reference names another member
          desc = `PAYMENT RECEIVED BP${who.bp.slice(3)} ${pick(['', 'FAMILY', 'CONTRIB'])}`.trim();
        } else if (kind < 0.90) desc = `PAYMENT RECEIVED ${p.n[0]} ${p.s.toUpperCase()}`;
        else if (kind < 0.97) { desc = `ATM CASH DEPOSIT ${pick(['TOWNA', 'TOWNB', 'TOWNC'])}`; if (r() < 0.5) inn = amount + 5; }
        else if (kind < 0.99) desc = 'PAYMENT RECEIVED BURIAL SOCIETY';
        else desc = `PAYMENT RECEIVED REF ${Math.floor(r() * 90000 + 10000)}`;
        lines.push({ key, d, desc, in: inn });
        truth.set(key, pay.no);
      }
    }
    // Money the app does not have (about 2% of lines).
    for (let j = 0; j < 4; j++) { const key = lineKey(); lines.push({ key, d: plus(start, w * 7 + j), desc: `PAYMENT RECEIVED BP${pick(people).bp.slice(3)}`, in: pick([100, 90, 20]) }); truth.set(key, ''); }
  }
  return { people, pays, lines, truth };
}
