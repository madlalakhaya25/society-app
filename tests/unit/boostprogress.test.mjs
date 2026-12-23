// 2.61.0: Help to finish progress on the request card and its picture (web/admin/cards.js boostShown, boostPictureText,
// boostProgressCard). The figures: what the family has from contributions and help, never above the limit, still missing never
// below 0. The picture: amounts and the late person's name only, never how many members helped or were asked. Invented figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { boostShown, boostPictureText, boostProgressCard } from '../../web/admin/cards.js';

test('the figures: help given, still missing, capped at the limit, never negative', () => {
  assert.deepStrictEqual(boostShown(11850, 1240, 15000), { collected: 11850, given: 1240, has: 13090, missing: 1910, reached: false });
  // Late contributions came in after the help: the family has the limit, nothing is missing, never a negative amount.
  assert.deepStrictEqual(boostShown(14200, 1240, 15000), { collected: 14200, given: 1240, has: 15000, missing: 0, reached: true });
  assert.deepStrictEqual(boostShown(16275, 300, 15000), { collected: 15000, given: 300, has: 15000, missing: 0, reached: true });
  assert.deepStrictEqual(boostShown(12000, 3000, 15000), { collected: 12000, given: 3000, has: 15000, missing: 0, reached: true });
  // Nothing given yet, and nonsense in: never negative, never NaN.
  assert.deepStrictEqual(boostShown(9000, 0, 15000), { collected: 9000, given: 0, has: 9000, missing: 6000, reached: false });
  assert.deepStrictEqual(boostShown(-5, -20, 15000), { collected: 0, given: 0, has: 0, missing: 15000, reached: false });
  assert.deepStrictEqual(boostShown(undefined, null, 15000), { collected: 0, given: 0, has: 0, missing: 15000, reached: false });
  assert.deepStrictEqual(boostShown(500, 20, 0), { collected: 500, given: 20, has: 520, missing: 0, reached: false });
});

const D = { society: 'Busizwe Phuthuma', motto: 'Izandla Ziyagezana', id: 'L-0004', person: 'Nomsa Sample', collected: 11850, given: 1240, limit: 15000,
  each: 20, closesAt: '2026-12-30T18:51:00Z', open: true, givers: 87, asked: 162 };
// The amounts are written as on the contribution picture ("R15 000"); the phone's en-ZA numbers use a no-break space, read as a space.
const words = (t) => JSON.stringify(t).replace(/[\u00a0\u202f]/g, ' ');
const textOf = (d) => JSON.parse(words(boostPictureText(d)));

test('the picture asks in plain words: your choice, Give R20 on Home, open until, and thanks', () => {
  const t = textOf(D);
  assert.strictEqual(t.chip, 'Help to finish · L-0004');
  assert.strictEqual(t.title, 'Help the family reach R15 000');
  assert.strictEqual(t.sub, 'For the family of the late Nomsa Sample');
  assert.deepStrictEqual(t.tiles, [['HELP GIVEN SO FAR', 'R1 240'], ['STILL MISSING', 'about R1 910']]);
  assert.strictEqual(t.big, 'R13 090');
  assert.match(t.until, /^Wednesday 30 December, \d\d:51$/);
  assert.strictEqual(t.cta.map((p) => p[0]).join(''), 'Your choice: tap Give R20 on Home. Still owe a contribution? Pay that first.');
  assert.strictEqual(t.thanks, 'Thank you to everyone who helped.');
  // Closed: no asking, no date; reached: nothing missing, the full amount as on the contribution picture.
  const closed = textOf({ ...D, open: false });
  assert.deepStrictEqual([closed.asking, closed.until, closed.title], [false, '', 'Thank you to everyone who helped']);
  assert.doesNotMatch(words(closed), /Give R/);
  const full = textOf({ ...D, collected: 14000, given: 1240 });
  assert.deepStrictEqual([full.asking, full.big, full.tiles[1][1], full.title], [false, 'R15 000', 'Nothing', 'Together we reached the full amount']);
});

test('the picture never shows a member count, a promise or words members must not read', () => {
  for (const d of [D, { ...D, open: false }, { ...D, collected: 14000 }]) {
    const w = words(boostPictureText(d));
    assert.doesNotMatch(w, /\b87\b|\b162\b/, 'how many helped or were asked');
    assert.doesNotMatch(w, /member/i);
    assert.doesNotMatch(w, /guarantee|will get|will receive|you will|payout|claim|cover|insurance|premium/i);
  }
});

test('the drawn picture has only those words: no member count (drawn with a stand-in canvas)', async () => {
  const drawn = [];
  const ctx = new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 16 });
      if (k === 'fillText') return (s) => drawn.push(String(s));
      if (typeof k === 'string' && k.startsWith('create')) return () => ({ addColorStop() {} });
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  const was = { document: globalThis.document, Image: globalThis.Image };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  globalThis.Image = class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } };
  try { await boostProgressCard(D); } finally { Object.assign(globalThis, was); }
  const all = drawn.join(' ').replace(/\s+/g, ' '); // word by word, with the spaces between them
  for (const s of ['Help to finish · L-0004', 'R13 090', 'R1 240', 'Open until', 'Give R20', 'Izandla Ziyagezana. Thank you.']) assert.ok(all.includes(s), s);
  assert.doesNotMatch(all, /\b87\b|\b162\b/);
  assert.doesNotMatch(all, /member/i);
});

test('the admin view never passes how many members helped or were asked to the picture', () => {
  const src = fs.readFileSync(new URL('../../web/admin/pictures.js', import.meta.url), 'utf8');
  const call = src.slice(src.indexOf('boostProgressCard({'), src.indexOf('}))', src.indexOf('boostProgressCard({')));
  assert.ok(call.length > 20);
  assert.doesNotMatch(call, /givers|asked/);
  // The request card has the bar, the line and the button (payouts.js), routed in app.js.
  const card = fs.readFileSync(new URL('../../web/admin/payouts.js', import.meta.url), 'utf8');
  assert.match(card, /Help given \$\{R\(sh\.given\)\} · still missing \$\{R\(sh\.missing\)\}/);
  assert.match(card, /data-bprog=/);
  assert.match(fs.readFileSync(new URL('../../web/admin/app.js', import.meta.url), 'utf8'), /if \(d\.bprog\) \{ pushNav\(\{ v: 'picture' \}\); return boostProgressView\(d\.bprog\); \}/);
});
