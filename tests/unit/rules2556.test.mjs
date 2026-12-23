// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: what goes to the members' group never has a BP number with a name; closing a contribution never removes anyone on the page
// either; the words about the 72-hour gap say the day support is back.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const src = (f) => readFileSync(new URL('../../web/' + f, import.meta.url), 'utf8');

test('the message to the group about a new contribution and the death notice picture have no BP number', () => {
  const s = src('admin/shell.js'), msg = s.slice(s.indexOf('export function groupMsg'), s.indexOf('export function afterMsg'));
  assert.match(msg, /share that \$\{lostWords\(c, nameCase, /);
  assert.doesNotMatch(msg + src('admin/deathform.js'), /c\.bp/);
  const c = src('admin/cards.js'), notice = c.slice(c.indexOf('export async function deathNotice'), c.indexOf('export async function progressCard'));
  assert.ok(notice.length > 500);
  assert.doesNotMatch(notice, /d\.bp/);
  assert.match(notice, /\['MEMBER', d\.main \? d\.person : d\.member\]/);
});

test('closing a contribution: the page offers no Remove, and says members are kept owing', () => {
  const p = src('admin/pictures.js'), close = p.slice(p.indexOf('export function closeCallView'), p.indexOf('/** A thank-you picture'));
  assert.doesNotMatch(close, /Remove|decisions|'remove'/);
  assert.match(close, /They are kept owing/);
});
