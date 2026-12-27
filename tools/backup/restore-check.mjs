/* Copyright (c) 2026 Khaya Madlala. All rights reserved. */
/*
 * Is this backup file good? (2.105.0; the steps for a person are in docs/restore.md.) Reads one file that backup.gs saved, counts what
 * is in it, and runs the app's own nightly money check on it, as it stood the moment the backup was made.
 *
 *   node tools/backup/restore-check.mjs <file.json>            in memory only: nothing is written anywhere
 *   node tools/backup/restore-check.mjs <file.json> --local    loads it into the local Supabase stack first (supabase start), reads every
 *                                                              record back, then runs the check from that database
 *
 * --local only ever talks to this computer (127.0.0.1): any other address is refused, and so is a local stack that already holds this
 * society. There is no way to point it at the live database. It prints counts and the names of checks, never a member's details.
 * The file holds every member's details: keep it off shared computers and delete it when you are done.
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { env } from '../../supabase/functions/api/lib/core.js';
import { createStore } from '../../supabase/functions/api/lib/store.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { memDb } from '../../tests/unit/memdb.mjs'; // the small store the unit tests run on

/** Without these the file is not a backup of the society, whatever else is in it. */
const NEEDED = ['members', 'payments', 'ledger', 'log'];
const BATCH = 200;
/** The check of nightcheck.js that reads the database's own list, which is not in the file. */
const OUTSIDE = 'outside';

/** The file as backup.gs writes it: { sid, at, count, docs: [{ path, data }] }. Throws with what is wrong. Gives back counts too. */
export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('The file is not complete JSON: it was cut off, or it is another file.'); }
  if (!b || !/^[a-z0-9-]{3,40}$/.test(String(b.sid)) || !Array.isArray(b.docs) || !Date.parse(b.at)) throw new Error('This is not a file made by backup.gs.');
  if (b.count !== b.docs.length) throw new Error(`The file says ${b.count} records and holds ${b.docs.length}.`);
  const root = `societies/${b.sid}`, seen = new Set(), kinds = {};
  for (const d of b.docs) {
    const path = String((d && d.path) || ''), parts = path.split('/');
    if (path !== root && !path.startsWith(`${root}/`)) throw new Error('The file holds a record of another society.');
    if (parts.length % 2 || parts.includes('') || !d.data || typeof d.data !== 'object') throw new Error('A record in the file has no place or no data.');
    if (seen.has(path)) throw new Error('The same record is in the file twice.');
    seen.add(path);
    if (parts.length > 2) kinds[parts[2]] = (kinds[parts[2]] || 0) + 1;
  }
  const none = [...(seen.has(root) ? [] : ['the society itself']), ...NEEDED.filter((k) => !kinds[k])];
  if (none.length) throw new Error(`Missing from the file: ${none.join(', ')}.`);
  return { sid: b.sid, at: Date.parse(b.at), docs: b.docs, kinds };
}

/** Stored JSON to values, with plain dates (the unit tests' store copies its records, and a copy keeps only plain values). */
const values = (v) => (Array.isArray(v) ? v.map(values) : v && typeof v === 'object'
  ? (typeof v.$date === 'string' && Object.keys(v).length === 1 ? new Date(v.$date) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, values(x)]))) : v);

/**
 * The money check on the file, in memory, as at the moment of the backup. "Changed outside the app" is kept by the database itself, not
 * in the file, so here that one cannot be checked.
 */
export async function checkInMemory(b) {
  env.db = memDb(Object.fromEntries(b.docs.map((d) => [d.path, values(d.data)])));
  const r = await runMoneyCheck(b.sid, b.at);
  const checks = r.checks.map((c) => (c.id === OUTSIDE ? { ...c, status: 'unchecked', count: 0 } : c));
  return { ...r, checks, passed: checks.filter((c) => c.status === 'ok').length };
}

/** Only this computer's own Supabase stack. */
export const isLocal = (url) => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(url || ''));

/** Load the file into the local stack, through the app's own save (doc_commit), then read every record back and compare. */
export async function loadLocal(b, { url, key }) {
  if (!isLocal(url)) throw new Error('Only the local Supabase stack on this computer. Nothing was written.');
  const db = createStore({ url, key });
  const root = `societies/${b.sid}`;
  if ((await db.rpc('doc_get', { paths: [root] })).some((r) => r.data)) throw new Error('The local stack already holds this society. Run "supabase db reset" first. Nothing was written.');
  const parts = [];
  for (let i = 0; i < b.docs.length; i += BATCH) parts.push(b.docs.slice(i, i + BATCH));
  for (const part of parts) {
    const r = await db.rpc('doc_commit', { reads: [], writes: part.map((d) => ({ op: 'create', path: d.path, data: d.data })) });
    if (!r || !r.ok) throw new Error('The local database refused a record.');
  }
  let same = 0;
  for (const part of parts) {
    const got = Object.fromEntries((await db.rpc('doc_get', { paths: part.map((d) => d.path) })).map((r) => [r.path, r.data]));
    same += part.filter((d) => isDeepStrictEqual(got[d.path], d.data)).length;
  }
  if (same !== b.docs.length) throw new Error(`${b.docs.length - same} records came back different.`);
  env.db = db;
  return same;
}

/** What the app's own last check, kept in the file, said of each check: id -> status. */
const lastInApp = (b) => Object.fromEntries((((b.docs.find((d) => d.path === `societies/${b.sid}/stats/moneyCheck`) || {}).data || {}).checks || []).map((c) => [c.id, c.status]));

/** The report, one line each. A check that fails here and was green in the app is the one to look at: the copy may not be whole. */
export function report(b, check, loaded = null) {
  const was = lastInApp(b);
  const mark = (c) => (c.status === 'ok' ? 'ok         ' : c.status === 'fail' ? (was[c.id] === 'ok' ? 'LOOK       ' : was[c.id] === 'fail' ? 'as in app  ' : 'not right  ') : 'not checked');
  return [`Backup of ${new Date(b.at).toISOString()}: ${b.docs.length} records.`,
    `  ${Object.entries(b.kinds).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`,
    ...(loaded == null ? [] : [`Loaded into the local database: ${loaded} records written and read back the same.`]),
    `Money check: ${check.passed} of ${check.checks.length} passed.`,
    ...check.checks.map((c) => `  ${mark(c)} ${c.title}${c.count ? ` (${c.count})` : ''}`),
    'LOOK: green in the app that night, not right here. As in app: the app said so too that night, so the copy is the same.'];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, flag] = process.argv.slice(2);
  try {
    if (!file || (flag && flag !== '--local')) throw new Error('usage: node tools/backup/restore-check.mjs <file.json> [--local]');
    const b = readBackup(readFileSync(file, 'utf8'));
    let loaded = null;
    if (flag) {
      const st = JSON.parse(execSync('supabase status -o json', { cwd: fileURLToPath(new URL('../..', import.meta.url)), stdio: ['ignore', 'pipe', 'ignore'] }).toString());
      loaded = await loadLocal(b, { url: st.API_URL, key: st.SERVICE_ROLE_KEY });
    }
    console.log(report(b, flag ? await runMoneyCheck(b.sid, b.at) : await checkInMemory(b), loaded).join('\n'));
  } catch (e) { console.error(e.message); process.exit(1); }
}
