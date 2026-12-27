// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0: a second copy of the newest files. The nightly backup holds every record but no file, and the slip archive only copies a
// slip 90 days after its payment was settled. So a slip or a death certificate that came in yesterday was in one place only. The
// owner's backup script (tools/backup/backup.gs) now also copies the files of the last 90 days to Google Drive every night:
//   recent       what should be there: the record's number, the file's name, size and month folder. No links: the script first looks
//                at what Drive has already, so a night that ran out of time simply goes on the next night.
//   recentLinks  short-lived links for up to 40 of them
//   recentDone   how many were copied, for the activity log (a certificate leaving the app is always in the log) and Storage and backups
// Only for the society's owner, with the script's own Google client: migrate.js archiveFor checks both before it comes here. Nothing
// is ever deleted or changed in the app by these steps, and no payment or request record is written.
import { db, env } from './core.js';
import * as ledger from './ledger.js';
import { recentFiles } from './slipstore.js';
import { fileSizes, noteStorage } from './adminstorage.js';

const LINKS = 40;
/** The storage counts only files with a size: one whose size cannot be read is counted as missing, never offered. */
const SIZES = 500;

const reply = (body, status = 200) => ({ status, body });
const count = (v) => Math.min(1e5, Math.max(0, Math.floor(Number(v) || 0)));

async function sizesOf(sid, files) {
  const out = {};
  for (let i = 0; i < files.length; i += SIZES) Object.assign(out, await fileSizes(sid, files.slice(i, i + SIZES)));
  return out;
}

export async function recentFor(sid, email, body, now = Date.now()) {
  const col = (c) => `societies/${sid}/${c}`;
  if (body.op === 'recent') {
    const [pays, reqs] = await Promise.all([ledger.allData(db().collection(col('payments')), 'no', 'payments'), ledger.allData(db().collection(col('requests')), 'no', 'requests')]);
    const all = recentFiles(pays, reqs, now);
    const sizes = await sizesOf(sid, all.map((f) => f.file));
    const items = all.filter((f) => sizes[f.file] > 0).map((f) => ({ no: f.no, kind: f.kind, name: f.name, month: f.month, size: sizes[f.file] }));
    return reply({ items, missing: all.length - items.length });
  }
  if (body.op === 'recentLinks') {
    const nos = [...new Set((Array.isArray(body.nos) ? body.nos : []).map(String).filter((n) => /^[PC]-\d{4,6}$/.test(n)))].slice(0, LINKS);
    const got = nos.length ? await db().getAll(...nos.map((n) => db().doc(`${col(n[0] === 'P' ? 'payments' : 'requests')}/${n}`))) : [];
    const docs = got.map((d) => d.data()).filter(Boolean);
    // Looked at again here: the script names records, never files, and gets a link only for a file it may copy now.
    const files = recentFiles(docs.filter((d) => d.no[0] === 'P'), docs.filter((d) => d.no[0] === 'C'), now);
    const items = [];
    for (const f of files) {
      try { items.push({ no: f.no, name: f.name, url: await env.files.signedUrl(f.file, 900) }); } catch { /* the file is gone meanwhile */ }
    }
    return reply({ items });
  }
  if (body.op === 'recentDone') {
    const n = { slips: count(body.slips), certificates: count(body.certificates), left: count(body.left), failed: count(body.failed) };
    await noteStorage(sid, { recentAt: new Date(now), recentLeft: n.left, recentFailed: n.failed });
    if (n.slips || n.certificates || n.failed) {
      await db().collection(col('log')).add({ at: new Date(now), admin: 'System', email, action: 'Copied new files to Google Drive',
        details: `${n.slips} slips and ${n.certificates} certificates from the last 90 days${n.left ? `; ${n.left} left for the next night` : ''}${n.failed ? `; ${n.failed} could not be copied` : ''}. The app keeps its own copy` });
    }
    return reply({ ok: true });
  }
  return reply({ error: 'Unknown step.' }, 400);
}
