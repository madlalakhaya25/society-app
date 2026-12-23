// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.59.4 (the owner, 23 Dec 2026): right after a member gives to help finish, Home said "Given back so far: R0", which members read as
// a mistake. Nothing given back yet now says "Thank you."; once something comes back the given-back line shows. Made-up names only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { boostMineLine } from '../../web/member/memberux.js';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
const LANGS = ['zu', 'xh', 'st', 'tn'];
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (c) => [c, (await import(`../../web/member/lang/${c}.js`)).default])));
const THANKS = 'You gave R{gave} to help finish for the late {name}. Thank you.';
const SOME = 'You gave R{gave} to help finish for the late {name}. Given back so far: R{back}.';

test('help to finish on Home: nothing given back yet says thank you, not "Given back so far: R0"', () => {
  assert.strictEqual(boostMineLine({ state: 'open', back: 0 }), 'thanks');
  assert.strictEqual(boostMineLine({ state: 'open' }), 'thanks', 'no amount back yet');
  assert.strictEqual(boostMineLine({ back: 0 }), 'thanks', 'any open state');
  assert.strictEqual(boostMineLine({ state: 'open', back: 5 }), 'some');
  assert.strictEqual(boostMineLine({ state: 'open', back: '10' }), 'some');
  // Closed and given-back lines are unchanged, whatever came back.
  assert.strictEqual(boostMineLine({ state: 'off', back: 0 }), 'off');
  assert.strictEqual(boostMineLine({ state: 'off', back: 5 }), 'off');
  assert.strictEqual(boostMineLine({ state: 'back', back: 20 }), 'back');
  assert.strictEqual(boostMineLine({ state: 'back', back: 0 }), 'back');
});

test('paintBoost uses the rule and says each line in the member\'s language', () => {
  const i = app.indexOf('async function paintBoost('), body = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(body, /line = boostMineLine\(m\)/);
  assert.ok(body.includes(`t('${THANKS}', v)`));
  assert.ok(body.includes(`if (line === 'some') return t('${SOME}', v);`));
  assert.ok(body.includes('name: lateEnd(m.person)'), 'the name ends the sentence without a second full stop');
  for (const c of LANGS) {
    const s = dicts[c][THANKS];
    assert.ok(s, `${c} has the thank-you line`);
    for (const p of ['{gave}', '{name}']) assert.ok(s.includes(p), `${c} keeps ${p}`);
    assert.ok(!s.includes('{back}'), `${c} says no amount given back`);
    // Built from the given-back line: the same words up to the name.
    const head = dicts[c][SOME].slice(0, dicts[c][SOME].indexOf('{name}') + '{name}.'.length);
    assert.ok(s.startsWith(head), `${c} keeps the words for help finish`);
  }
});
