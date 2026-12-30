// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: what the pages report when something goes wrong (issues.js, backend.js), and the admin site's activity-log filters and the
// words of Errors and slow calls (adminnav.js). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { phoneKind, limiter, netKind, isChunkError, newPid } from '../../web/member/issues.js';
import { LOG_KINDS, logKind, logMatches, bpOf, causeText, opLabel, secs, moved, NAV_GROUP } from '../../web/admin/adminnav.js';

const file = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');

test('issues.js is the same on both sites and both service workers keep it; Errors and slow calls is kept on the admin site', () => {
  assert.strictEqual(file('member/issues.js'), file('admin/issues.js'));
  for (const side of ['member', 'admin']) assert.ok(/const SHELL = \[[^\]]*'issues\.js'/.test(file(`${side}/sw.js`)), side);
  assert.ok(/const SHELL = \[[^\]]*'problems\.js'/.test(file('admin/sw.js')));
});

test('the phone kind is a few words, never a model number', () => {
  assert.strictEqual(phoneKind('Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.230 Mobile Safari/537.36'), 'Android 13 Chrome 120');
  assert.strictEqual(phoneKind('Mozilla/5.0 (Linux; Android 12; SAMSUNG SM-A125F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36'), 'Android 12 Samsung Internet 23');
  assert.strictEqual(phoneKind('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1'), 'iPhone iOS 17 Safari');
  assert.strictEqual(phoneKind('Mozilla/5.0 (Linux; Android 10; HUAWEI P30 lite) AppleWebKit/537.36 (KHTML, like Gecko) HuaweiBrowser/14.0.0.300 Mobile Safari/537.36'), 'Android 10 Huawei Browser 14');
  assert.ok(!/SM-A|HUAWEI P30/.test(phoneKind('Mozilla/5.0 (Linux; Android 13; SM-A145F) Chrome/120.0')));
  assert.strictEqual(phoneKind(''), 'Other');
  assert.match(newPid(), /^[a-z2-9]{8}$/);
});

test('the same problem is sent at most once a minute, and only a few a minute and a page load', () => {
  const l = limiter({ perMinute: 3, perLoad: 5 });
  assert.ok(l.ok('a', 0)); assert.ok(!l.ok('a', 30e3), 'the same within a minute: not again'); assert.ok(l.ok('a', 61e3), 'after a minute: again');
  assert.ok(l.ok('b', 61e3)); assert.ok(l.ok('c', 61e3)); assert.ok(!l.ok('d', 61e3), 'a fourth in one minute: no');
  assert.ok(l.ok('d', 125e3)); assert.ok(!l.ok('e', 190e3), 'five for this page load: no more');
});

test('what a failure was: offline, a timeout, a dropped connection, or a page file that did not load', () => {
  assert.strictEqual(netKind(false, 100), 'offline'); assert.strictEqual(netKind(true, 20e3), 'timeout'); assert.strictEqual(netKind(true, 300), 'network');
  assert.ok(isChunkError(new TypeError('Failed to fetch dynamically imported module: https://x/todo.js')));
  assert.ok(isChunkError('Importing a module script failed.'));
  assert.ok(!isChunkError(new TypeError("Cannot read properties of undefined (reading 'x')")));
});

test('backend.js sends the screen, page load and version with every call, and catches script errors, files that did not load and offline sends', () => {
  for (const side of ['member', 'admin']) {
    const b = file(`${side}/backend.js`);
    assert.match(b, /JSON\.stringify\(\{ fn, data, ctx: \{ s: screen, p: PID, v: VERSION \} \}\)/, side);
    assert.match(b, /const screen = screenNow\(\), go = \(\) => send\(fn, data, screen\);/, 'the screen it was asked on, also when it waited its turn (2.122.1)');
    assert.match(b, /addEventListener\('error', /, 'window.onerror');
    assert.match(b, /type: isChunkError\(r\) \? 'chunk' : 'promise'/);
    assert.match(b, /netKind\(/, 'offline at send and timeouts');
    assert.match(b, /addEventListener\('online', \(\) => \{ sync\(\); sendWaiting\(\); \}\)/, 'reports kept offline are sent when back online');
    assert.ok(!/\bdata: \{[^}]*\bdata\b/.test(b.slice(b.indexOf('function reportIssue'), b.indexOf('function sendWaiting'))), 'the call\'s data (what was typed) is never sent');
    assert.match(file(`${side}/index.html`), /<script type="module" src="app\.js" onerror="try\{localStorage\.setItem\('loadFail'/);
  }
});

test('the activity log filters: by who, by kind and by BP number as a whole word', () => {
  const rows = [
    { admin: 'Ayanda', action: 'Payment confirmed', details: 'P-0101 BP-0012 R75' },
    { admin: 'Member BP-0012', action: 'Member sent a payment', details: 'P-0102 BP-0012: R75' },
    { admin: 'System', action: 'Support on hold', details: 'BP-0123: owes R75' },
    { admin: 'Ayanda', action: 'Switched help to finish on', details: 'Members voted yes' },
    { admin: 'Sipho', action: 'Set the loading picture', details: 'motto' },
    { admin: 'Claude for Ayanda', via: 'robot:claude', action: 'Robot read a proof', details: 'P-0103' },
  ];
  assert.deepStrictEqual(rows.map(logKind), ['pay', 'members', 'system', 'help', 'settings', 'system']);
  assert.deepStrictEqual(LOG_KINDS.map(([k]) => k).sort(), ['bank', 'death', 'family', 'help', 'hold', 'members', 'other', 'pay', 'settings', 'system']);
  assert.strictEqual(bpOf('12'), 'BP-0012'); assert.strictEqual(bpOf('bp-12'), 'BP-0012'); assert.strictEqual(bpOf('BP-0012'), 'BP-0012'); assert.strictEqual(bpOf('Thandi'), '');
  const pick = (f) => rows.filter((r) => logMatches(r, f)).map((r) => r.details.split(' ')[0]);
  assert.deepStrictEqual(pick({ bp: '12' }), ['P-0101', 'P-0102'], 'BP-0012 does not find BP-0123');
  assert.deepStrictEqual(pick({ admin: 'Ayanda' }), ['P-0101', 'Members']);
  assert.deepStrictEqual(pick({ kind: 'system' }), ['BP-0123:', 'P-0103']);
  assert.deepStrictEqual(pick({ kind: 'pay', bp: '12' }), ['P-0101']);
  assert.deepStrictEqual(pick({ q: 'loading' }), ['motto']);
  assert.deepStrictEqual(pick({ bp: 'not a number' }), [], 'a BP box with no BP number finds nothing');
  assert.strictEqual(pick({}).length, rows.length);
});

test('Errors and slow calls: plain words, and only super admins and the owner open it', () => {
  assert.strictEqual(causeText('timeout', '57014'), 'The database took too long (timeout) (code 57014)');
  assert.strictEqual(causeText('code', ''), 'An error in the app');
  assert.strictEqual(opLabel('read'), 'Reading records'); assert.strictEqual(opLabel('night:holds'), 'Nightly job: holds');
  assert.strictEqual(opLabel('moneyCheck:payments'), 'Money check: reading payments'); assert.strictEqual(opLabel('adminTodoMore'), 'adminTodoMore');
  assert.strictEqual(secs(4210), '4.2 s'); assert.strictEqual(secs(null), '');
  // 2.91.2: a part of App health (health.js), which super admins and the owner open; the old name opens that part.
  assert.deepStrictEqual(moved('problems', { full: true, super: true }), { v: 'health', at: 'problems' });
  assert.deepStrictEqual(moved('problems', { full: true, owner: true }), { v: 'health', at: 'problems' });
  assert.deepStrictEqual(moved('problems', { full: true }), { v: 'more' });
  assert.strictEqual(NAV_GROUP.health, 'more');
  const app = file('admin/app.js');
  assert.match(app, /\['health', 'App health', 'superOrOwner'\]/);
  assert.match(file('admin/health.js'), /\['problems', 'Errors and slow calls', 'What went wrong in the last 7 days', problemsInto\]/);
});
