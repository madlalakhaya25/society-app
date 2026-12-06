// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Claude (the robot) talks to the app's api with its own key, instead of an admin login or SQL. It can only do what the server
// lets the robot do (supabase/functions/api/lib/robot.js): look up what a member owes, record a payment from the bank statement
// (shown as "Claude for <owner>"; it counts as recorded by that owner, so a different admin confirms it in the app), and add a
// proof to a payment that has none, while it waits for a check or after it was confirmed. It never replaces a proof, never touches
// a rejected or undone payment, and can never confirm, reject, pay out or change members or admins.
//
// The key is read from the environment variable BP_ROBOT_KEY and is never printed or written anywhere. Set it in the shell or
// in the session's environment settings, never in a file in the repository.
//
// Usage:
//   node tools/money/robot.mjs owed BP-0042
//   node tools/money/robot.mjs record entries.json [--dry-run] [--allow-dup]
//       entries.json: [{ "bp": "BP-0042", "amount": 75, "date": "2026-12-01", "line": "Payment Received: Bp-0042", "bal": 1234.50 }]
//       (the same file as record.mjs: line exactly as statement_check prints it, bal the balance after the line)
//   node tools/money/robot.mjs proof P-0101 picture.png
//       adds the proof to a payment that has none: waiting for a check, or already confirmed (only the picture is added; the
//       payment, holds and credit stay as they are). Refused when it has a proof, was rejected or undone, or the same picture
//       is already the proof of another payment.
//
// Other settings (optional): BP_API (default the live api), BP_SID (default busizwe-phuthuma).
import fs from 'fs';
import path from 'path';

const API = process.env.BP_API || 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api';
const SID = process.env.BP_SID || 'busizwe-phuthuma';
const KEY = process.env.BP_ROBOT_KEY || '';
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const MAX_BYTES = 3 * 1024 * 1024; // the server's limit for a payment proof

const stop = (msg) => { console.error(msg); process.exit(1); };
const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const [cmd, a1, a2] = args.filter((x) => !x.startsWith('--'));

/** One api call as the robot. Errors come back as the server's own words (never with the key). */
async function call(fn, data) {
  let r;
  try {
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) });
  } catch (e) { throw new Error(`Could not reach the api (${e.code || e.message}).`); }
  const b = await r.json().catch(() => ({}));
  if (b.error) throw new Error(`${b.error.message} (${b.error.code})`);
  if (!r.ok) throw new Error(`The api answered ${r.status}.`);
  return b.result;
}

/** What a member owes, by BP number only (names stay in the app). */
const owedLine = (o) => `${o.bp} owes ${o.owed.map((x) => `${x.no} R${x.amount}`).join(', ') || 'nothing'}; credit R${o.credit}` +
  (o.waiting.length ? `; WAITING for a check: ${o.waiting.map((w) => `${w.no} R${w.amount}`).join(', ')}` : '');

async function owed(bp) {
  if (!/^BP-?\d{1,6}$/i.test(String(bp || ''))) stop('usage: node tools/money/robot.mjs owed BP-0042');
  console.log(owedLine(await call('adminOwed', { bp })));
}

async function record(file) {
  if (!file) stop('usage: node tools/money/robot.mjs record entries.json [--dry-run] [--allow-dup]');
  const entries = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(entries) || !entries.length) stop('entries.json must be a list of { bp, amount, date, line, bal }.');
  let problems = 0;
  for (const e of entries) {
    const o = await call('adminOwed', { bp: e.bp }).catch((err) => ({ error: err.message }));
    if (o.error) { console.log(`${e.bp}: ${o.error}`); problems++; continue; }
    console.log(owedLine(o));
    if (o.waiting.length && !flag('allow-dup')) { console.log(`  skipped: ${e.bp} has a payment waiting for a check (look first; --allow-dup records anyway)`); problems++; continue; }
    if (flag('dry-run')) { console.log(`  would record R${e.amount} ${e.date} "${e.line}"`); continue; }
    const amounts = Number.isFinite(Number(e.bal)) ? [Number(e.amount), Number(e.bal)] : [];
    try {
      const r = await call('adminRecordFromStatement', { bp: e.bp, amount: Number(e.amount), date: e.date, line: e.line, amounts, ...(flag('allow-dup') ? { allowDup: true } : {}) });
      console.log(`  recorded ${r.payNo}: pays ${r.items.join(', ')}${r.plan && r.plan.credit ? `, R${r.plan.credit} kept as credit` : ''}. A different admin (not the owner) confirms it in the app.`);
    } catch (err) { console.log(`  not recorded: ${err.message}`); problems++; }
  }
  console.log(problems ? `${problems} to look at.` : 'done.');
  if (problems) process.exitCode = 2;
}

async function proof(no, file) {
  if (!/^P-\d{4,6}$/.test(String(no || '')) || !file) stop('usage: node tools/money/robot.mjs proof P-0101 picture.png');
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) stop('Use a .png, .jpg, .webp or .pdf file.');
  const buf = fs.readFileSync(file);
  if (buf.length > MAX_BYTES) stop('The file is larger than 3 MB. Make the picture smaller first.');
  try {
    const r = await call('adminPaymentProof', { no, file: { type, data: buf.toString('base64') } });
    console.log(`${no}: proof added (${path.basename(r.file)}).` + (r.status === 'confirmed' ? ' It was already confirmed: nothing else changed.' : ' A different admin (not the owner) opens the payment and confirms it.'));
  } catch (e) {
    if (/^Possible duplicate/.test(e.message)) stop(`${no}: NOT added. This picture is already the proof of another payment. ${e.message}`);
    throw e;
  }
}

if (!KEY) stop('Set BP_ROBOT_KEY first (the robot key; never put it in a file in the repository).');
const run = { owed: () => owed(a1), record: () => record(a1), proof: () => proof(a1, a2) }[cmd];
if (!run) stop('usage: node tools/money/robot.mjs owed BP-0042 | record entries.json [--dry-run] [--allow-dup] | proof P-0101 picture.png');
run().catch((e) => stop(e.message));
