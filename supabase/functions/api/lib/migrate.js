// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One-off (re-runnable) import from the old Google Sheets app. The old app's own script sends the data,
// signed with its owner's Google identity, so no passwords or keys are handled by anyone.
import * as codes from './codes.js';
import * as roster from './roster.js';
import { db, env } from './core.js';
import * as ledger from './ledger.js';
import { slipsToArchive, ARCHIVE_DAYS, slipKeepReason, deleteCheck, SCRIPT_V } from './slipstore.js';
import { fileSizes, busyFor, removeSlipFile, noteStorage } from './adminstorage.js';

const day = (s) => { const t = Date.parse(s); return isNaN(t) ? null : new Date(t); };
const PAY_STATUS = { confirmed: 'confirmed', 'to check': 'to-check', rejected: 'rejected' };
const REQ_STATUS = { 'pending approval': 'pending', pending: 'pending', approved: 'approved', paid: 'paid', rejected: 'rejected', disputed: 'disputed' };

/** Turn the old app's export into clean documents. No database access, so it can be tested on its own. */
async function prepare(sid, data, pepper) {
  const members = [], hashes = {}, problems = [];
  const seen = new Set();
  for (const m of (data.members || [])) {
    const bp = codes.normBp(m.bp);
    if (!bp || seen.has(bp)) { problems.push(`Skipped member row ${m.bp}: ${!bp ? 'bad BP number' : 'duplicate'}`); continue; }
    seen.add(bp);
    const ids = await Promise.all((m.family || []).map((p, i) => codes.digestHex('SHA-1', `${bp}|${i}|${p.name}|${p.surname}`)));
    const family = (m.family || []).map((p, i) => ({
      id: ids[i].slice(0, 8),
      name: `${String(p.name || '').trim()} ${String(p.surname || '').trim()}`.trim(),
      role: /next of kin/i.test(p.role) ? 'next-of-kin' : 'dependent',
      relationship: String(p.relationship || '').trim(), cell: codes.normCell(p.cell) || '',
      addedAt: day(p.since), keyedBy: String(p.keyedBy || ''),
    })).filter((p) => p.name.length > 1).slice(0, 14);
    const doc = {
      bp, name: String(m.name || '').trim(), surname: String(m.surname || '').trim(), cell: codes.normCell(m.cell) || '',
      status: ['active', 'waiting', 'left'].includes(m.status) ? m.status : 'active', joinedAt: day(m.joined) || new Date(),
      regFee: { status: m.feePaid ? 'paid' : 'unpaid', paymentNo: m.feePayment || '', ...(day(m.feeDue) && !m.feePaid ? { due: day(m.feeDue) } : {}) }, family, calls: m.calls || {},
      migratedAt: new Date(),
    };
    if (m.status === 'left') { doc.leftAt = day(m.leftOn); doc.leftReason = String(m.leftReason || ''); }
    if (m.invite) {
      const g = /^[A-D]$/.test(String(m.invite.group)) ? m.invite.group : undefined;
      doc.invite = { ...(g ? { group: g } : {}), ...(m.invite.sent ? { sentAt: day(m.invite.at) || new Date(), by: String(m.invite.by || '') } : {}) };
      if (m.invite.reminded) doc.familyRemindedAt = new Date();
    }
    if (day(m.familyOpenUntil) && day(m.familyOpenUntil) > new Date()) doc.familyOpenUntil = day(m.familyOpenUntil);
    if (m.popia) doc.popia = { version: String(m.popia), acceptedAt: day(m.popiaOn), where: 'Old app' };
    if (!doc.cell) problems.push(`${bp}: no valid cellphone number`);
    members.push(doc);
    const code = String((data.codes || {})[bp] || '').replace(/\D/g, '');
    if (/^\d{4}$/.test(code)) hashes[bp] = await codes.hashCode(pepper, sid, bp, code);
    else if (doc.status !== 'left') problems.push(`${bp}: no secret code`);
  }
  const payments = (data.payments || []).filter((p) => /^P-\d+$/.test(p.no)).map((p) => ({
    no: p.no, bp: codes.normBp(p.bp), member: p.member || '', items: String(p.items || '').split(/[,\s]+/).filter(Boolean),
    amount: Number(p.amount) || 0, paidOn: String(p.paidOn || '').slice(0, 10), method: p.method || '', from: p.from || '',
    file: '', driveUrl: p.file || '', checks: p.checks || '', status: PAY_STATUS[String(p.status || '').toLowerCase()] || 'to-check',
    decidedBy: p.confirmedBy || '', receivedAt: day(p.received) || new Date(), decidedAt: day(p.confirmedOn), migratedAt: new Date(),
  }));
  const requests = (data.requests || []).filter((r) => /^C-\d+$/.test(r.no)).map((r) => ({
    no: r.no, bp: codes.normBp(r.bp), member: r.member || '', person: r.person || '', role: r.role || '', relationship: r.relationship || '',
    dateOfDeath: String(r.dateOfDeath || '').slice(0, 10), claimant: r.claimant || '', claimantCell: codes.normCell(r.claimantCell) || '',
    loginCell: codes.normCell(r.loginCell) || '', file: '', driveUrl: r.file || '', checks: r.checks || '',
    status: REQ_STATUS[String(r.status || '').toLowerCase()] || 'pending', approvedBy: r.decidedBy || '', bankRef: r.paymentRef || '',
    phoned: /yes|true/i.test(String(r.phoned)), idLast4: String(r.idLast || ''), paidTo: r.paidTo || '',
    receivedAt: day(r.received) || new Date(), migratedAt: new Date(),
  }));
  const max = (list, re) => list.reduce((n, x) => Math.max(n, Number((String(x).match(re) || [])[1] || 0)), 0);
  const counters = {
    nextBp: max(members.map((m) => m.bp), /BP-(\d+)/), nextPay: max(payments.map((p) => p.no), /P-(\d+)/),
    nextRequest: max(requests.map((r) => r.no), /C-(\d+)/), nextCall: Number(data.lastCall || 0),
  };
  return { members, hashes, payments, requests, counters, problems };
}

async function writeAll(sid, p) {
  const ops = [];
  p.members.forEach((m) => ops.push([`societies/${sid}/members/${m.bp}`, m]));
  Object.keys(p.hashes).forEach((bp) => ops.push([`societies/${sid}/private/codes/members/${bp}`, { hash: p.hashes[bp], setAt: new Date(), from: 'old app' }]));
  p.payments.forEach((x) => ops.push([`societies/${sid}/payments/${x.no}`, x]));
  p.requests.forEach((x) => ops.push([`societies/${sid}/requests/${x.no}`, x]));
  for (let i = 0; i < ops.length; i += 400) {
    const b = db().batch();
    ops.slice(i, i + 400).forEach(([path, data]) => b.set(db().doc(path), data));
    await b.commit();
  }
  await db().doc(`societies/${sid}/private/counters`).set(p.counters, { merge: true });
  await roster.rebuild(sid);
}

/** Counts read back from Firestore, to compare with the counts in the old Sheet. */
async function countBack(sid) {
  const c = async (path) => (await db().collection(path).count().get()).data().count;
  const [members, payments, requests, codesN] = await Promise.all([
    c(`societies/${sid}/members`), c(`societies/${sid}/payments`), c(`societies/${sid}/requests`), c(`societies/${sid}/private/codes/members`)]);
  const list = ((await db().doc(`societies/${sid}/stats/roster`).get()).data() || {}).list || [];
  return {
    members, payments, requests, codes: codesN,
    active: list.filter((e) => e.st === 'active').length, left: list.filter((e) => e.st === 'left').length,
    feePaid: list.filter((e) => e.st === 'active' && e.fee === 'paid').length, fullyActive: list.filter((e) => e.fa).length,
    familyPeople: list.reduce((t, e) => t + e.fam, 0),
  };
}

/**
 * Which Google client a token was made for (2.29.0). A Google ID token names the client it was made for (aud, and azp for the
 * client that asked). Without this check, a Google sign-in token made for any other website could be sent here. ok when aud is
 * one of the allowed client ids and azp, if there is one, is too. Pure, for tests.
 */
export function audienceOk(claims, allowed) {
  const list = (allowed || []).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length || !claims) return false;
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return auds.some((a) => list.includes(String(a))) && (claims.azp == null || list.includes(String(claims.azp)));
}

/** Check a Google ID token (from ScriptApp.getIdentityToken in the owner's script) and return its email and client (aud, azp). */
export async function googleIdentity(token, now = Date.now()) {
  const t = await googleClaims(token, now);
  return { email: String(t.email).toLowerCase(), aud: t.aud, azp: t.azp };
}
export async function googleEmail(token, now = Date.now()) { return (await googleIdentity(token, now)).email; }

let certs = null;
async function googleClaims(token, now = Date.now()) {
  const [h, p, sig] = String(token || '').split('.');
  if (!sig) throw new Error('token');
  const dec = (x) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  const head = dec(h), t = dec(p);
  if (head.alg !== 'RS256') throw new Error('alg');
  if (!certs || certs.at < now - 36e5) certs = { at: now, keys: (await (await fetch('https://www.googleapis.com/oauth2/v3/certs')).json()).keys };
  const jwk = certs.keys.find((k) => k.kid === head.kid);
  if (!jwk) throw new Error('kid');
  const key = await globalThis.crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const raw = Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  if (!(await globalThis.crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, raw, new TextEncoder().encode(`${h}.${p}`)))) throw new Error('signature');
  if (t.iss !== 'https://accounts.google.com' && t.iss !== 'accounts.google.com') throw new Error('issuer');
  if (!(t.exp * 1000 > now)) throw new Error('expired');
  if (!t.email_verified) throw new Error('email');
  return t;
}

/**
 * The owner's script (backup.gs) checked for the right Google client (2.29.0). The allowed client ids are set on the server
 * (BACKUP_CLIENT_IDS, a Supabase secret; index.ts). Until it is set, nothing is sent: the reply tells a signed-in owner the client
 * id their script uses, so they can set it (client ids are not secret). Returns null when it may go on, or { status, body }.
 */
/** 2.66.1: the Google client id of a refused backup/archive call by an owner, kept on stats/storage so the super admins' Storage and
 * backups page names it (it is not secret: it is what BACKUP_CLIENT_IDS must hold). Only reached after the owner's email matched. */
const clientIdOf = (who) => String((who && (who.azp || (Array.isArray(who.aud) ? who.aud[0] : who.aud))) || '');
export async function noteRefusedClient(sid, who, now = Date.now()) {
  const id = clientIdOf(who);
  if (/^[A-Za-z0-9._-]{5,200}$/.test(id)) await noteStorage(sid, { refusedClient: id, refusedAt: new Date(now) });
}

function clientRefused(who, allowed, what) {
  if (audienceOk(who, allowed)) return null;
  const id = String(who.azp || (Array.isArray(who.aud) ? who.aud[0] : who.aud) || '');
  if (!(allowed || []).length) return { status: 403, body: { error: `The ${what} is not switched on yet: set the Supabase secret ${what === 'import' ? 'MIGRATE_CLIENT_IDS' : 'BACKUP_CLIENT_IDS'} to ${id} (this script's Google client id), then run it again.` } };
  return { status: 403, body: { error: `This Google sign-in was not made by the society's ${what} script (client ${id}).` } };
}

/**
 * The old app's script posts its data here. Returns { status, body }. 2.29.0: switched off unless the server is told to allow it
 * (the Supabase secret MIGRATE_ON=yes, index.ts), and then only from the old app's script (MIGRATE_CLIENT_IDS). The switch-over is
 * done, so it stays off.
 */
export async function migrateImport(authHeader, body) {
  const res = { status: (code) => ({ json: (b) => ({ status: code, body: b }) }), json: (b) => ({ status: 200, body: b }) };
  if (env.migrateOn !== true) return res.status(403).json({ error: 'The import from the old app is switched off.' });
  try {
    const token = String(authHeader || '').replace(/^Bearer\s+/i, '');
    let who = null;
    try { who = await googleIdentity(token); } catch (e) { return res.status(401).json({ error: 'Not signed in with Google.' }); }
    const email = who.email;
    const wrongClient = clientRefused(who, env.migrateClientIds, 'import');
    if (wrongClient) return wrongClient;
    const { sid, mode, data } = body || {};
    if (!/^[a-z0-9-]{3,40}$/.test(String(sid || ''))) return res.status(400).json({ error: 'Unknown society.' });
    let s = await db().doc(`societies/${sid}`).get();
    const first = env.firstMigrators.map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!s.exists && first.includes(email) && mode === 'write') {
      // First import: create the society and its admins from the old app's settings.
      const soc = (data && data.society) || {};
      await db().doc(`societies/${sid}`).set({ ...soc, migrators: first, createdAt: new Date() });
      for (const a of (data && data.admins) || []) {
        const e = String(a.email || '').toLowerCase();
        const h = /^[0-9a-f]{64}$/.test(String(a.legacyPinHash || '')) ? String(a.legacyPinHash) : null;
        if (e) await db().doc(`societies/${sid}/admins/${e}`).set({ email: e, name: String(a.name || e), role: a.role === 'limited' ? 'limited' : 'full', legacyPinHash: h });
      }
      s = await db().doc(`societies/${sid}`).get();
    }
    const allowed = (s.exists ? s.data().migrators || [] : first).map((x) => String(x).toLowerCase());
    if (!allowed.includes(email)) return res.status(403).json({ error: `${email} may not import into ${sid}.` });
    // Admin PINs from the old app (hashes only): kept until each admin's first PIN sign-in here.
    if (mode === 'write' && s.exists) {
      // Registration fee settings follow the old app until switch-over.
      const soc = (data && data.society) || {};
      const keep = {};
      if (typeof soc.regFeeLive === 'boolean') keep.regFeeLive = soc.regFeeLive;
      if (Number(soc.regDays) > 0) keep.regDays = Number(soc.regDays);
      if (Object.keys(keep).length) await db().doc(`societies/${sid}`).set(keep, { merge: true });
      for (const a of (data && data.admins) || []) {
        const e = String(a.email || '').toLowerCase(), h = String(a.legacyPinHash || '');
        if (!e || !/^[0-9a-f]{64}$/.test(h)) continue;
        const ref = db().doc(`societies/${sid}/admins/${e}`), cur = (await ref.get()).data();
        if (cur && !cur.pinHash) await ref.set({ ...cur, legacyPinHash: h });
      }
    }
    const p = await prepare(sid, data || {}, await env.secret('code_pepper'));
    const planned = { members: p.members.length, codes: Object.keys(p.hashes).length, payments: p.payments.length, requests: p.requests.length,
      familyPeople: p.members.reduce((t, m) => t + m.family.filter((x) => !x.deceasedAt).length, 0), counters: p.counters };
    if (mode !== 'write') return res.json({ mode: 'dry-run', planned, problems: p.problems.slice(0, 200) });
    await writeAll(sid, p);
    await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: 'System', email, action: 'Imported from old app', details: JSON.stringify(planned).slice(0, 480) });
    return res.json({ mode: 'write', planned, stored: await countBack(sid), problems: p.problems.slice(0, 200) });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e).slice(0, 300) });
  }
}

export { prepare, writeAll, countBack };

/**
 * Nightly backup: the owner's backup script (Google Apps Script, signed with their Google identity) fetches
 * everything stored for the society, including code hashes, and keeps it in their Google Drive.
 * Only the society's owners and migrators may do this.
 */
export async function backupExport(authHeader, body) {
  let who = null;
  try { who = await googleIdentity(String(authHeader || '').replace(/^Bearer\s+/i, '')); } catch { return { status: 401, body: { error: 'Not signed in with Google.' } }; }
  const email = who.email;
  const sid = String((body && body.sid) || '');
  if (!/^[a-z0-9-]{3,40}$/.test(sid)) return { status: 400, body: { error: 'Unknown society.' } };
  const s = (await db().doc(`societies/${sid}`).get()).data();
  const allowed = s ? [...(s.owners || []), ...(s.migrators || [])].map((x) => String(x).toLowerCase()) : [];
  if (!allowed.includes(email)) return { status: 403, body: { error: `${email} may not back up ${sid}.` } };
  const wrongClient = clientRefused(who, env.backupClientIds, 'backup');
  if (wrongClient) { await noteRefusedClient(sid, who); return wrongClient; }
  const docs = await db().rpc('doc_export', { sid });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: 'System', email, action: 'Nightly backup', details: `${docs.length} records` });
  await noteStorage(sid, { backupAt: new Date(), refusedClient: null, refusedAt: null }); // 2.66.0: for the storage panel and To do (adminstorage.js backupHealth)
  return { status: 200, body: { sid, at: new Date().toISOString(), count: docs.length, docs } };
}


/**
 * Slip archive: payment slips of settled payments (confirmed or rejected more than ARCHIVE_DAYS ago) are copied from the app's
 * file storage to the owner's Google Drive by the owner's backup script (tools/backup/backup.gs), signed with their Google identity
 * (the same check as the backup). The script asks:
 *   list        a batch to copy: short-lived download links, with each file's size (2.66.0)
 *   done        the Drive file ids (and, 2.66.0, each Drive file's size): the payment keeps a link to the Drive copy (archived)
 *   deleteList  (2.66.0) the slips whose app copy may be deleted now (slipstore.js: a payment slip, settled more than 4 months ago,
 *               copied to Drive, nothing open on the payment), with the Drive id and the size the app holds
 *   delete      (2.66.0) the script checked each Drive copy (there, not in the bin, the same size): the app's copy is deleted. Every
 *               field of that check is required, so an older script (which sends none) never causes a delete.
 * 2.29.0 waited for a second owner's script before deleting; the owner decided on 24 December 2026 that one owner is enough, with
 * the Drive copy checked on the night of the delete. Death certificates and every other file are never deleted here.
 */
export { ARCHIVE_DAYS, slipsToArchive } from './slipstore.js';
const ARCHIVE_BATCH = 40;

export async function archiveSlips(authHeader, body) {
  let who = null;
  try { who = await googleIdentity(String(authHeader || '').replace(/^Bearer\s+/i, '')); } catch { return { status: 401, body: { error: 'Not signed in with Google.' } }; }
  return archiveFor(who, body);
}

/** The archive steps for a checked Google identity (who: { email, aud, azp }); split out so the tests can give one. */
export async function archiveFor(who, body, now = Date.now()) {
  const email = who.email;
  const sid = String((body && body.sid) || '');
  if (!/^[a-z0-9-]{3,40}$/.test(sid)) return { status: 400, body: { error: 'Unknown society.' } };
  const s = (await db().doc(`societies/${sid}`).get()).data();
  if (!s || !(s.owners || []).map((x) => String(x).toLowerCase()).includes(email)) return { status: 403, body: { error: `${email} may not archive files for ${sid}.` } };
  const wrongClient = clientRefused(who, env.backupClientIds, 'backup');
  if (wrongClient) { await noteRefusedClient(sid, who, now); return wrongClient; }
  const col = `societies/${sid}/payments`;
  const v = Number(body.v) || 1; // the script's version: 2.66.0's script sends 2
  await noteStorage(sid, { archiveAt: new Date(now), scriptV: v });
  const allPays = () => ledger.allData(db().collection(col), 'no', 'payments');
  if (body.op === 'list') {
    const all = await allPays();
    const pick = slipsToArchive(all, now);
    const sizes = await fileSizes(sid, pick.map((p) => p.file));
    const items = [];
    for (const p of pick) {
      try { items.push({ no: p.no, name: String(p.file).split('/').pop(), month: String(p.paidOn || '').slice(0, 7) || 'unknown', size: sizes[p.file] || null, url: await env.files.signedUrl(p.file, 900) }); } catch { /* file already gone */ }
    }
    return { status: 200, body: { items, waiting: slipsToArchive(all, now, ARCHIVE_DAYS, 1e6).length } };
  }
  if (body.op === 'done') {
    const done = Array.isArray(body.items) ? body.items.slice(0, ARCHIVE_BATCH) : [];
    let n = 0, wrong = 0;
    for (const it of done) {
      const no = String((it && it.no) || ''), id = String((it && it.driveId) || ''), size = Number(it && it.size);
      if (!/^P-\d{4,}$/.test(no) || !/^[A-Za-z0-9_-]{10,100}$/.test(id)) continue;
      const ref = db().doc(`${col}/${no}`);
      const p = (await ref.get()).data();
      if (!p || !p.file || !slipsToArchive([p], now).length) continue;
      const appSize = (await fileSizes(sid, [p.file]))[p.file] || 0;
      // 2.66.0: a Drive copy of a different size is not a copy (the script tries again another night).
      if (Number.isInteger(size) && size > 0 && appSize > 0 && size !== appSize) { wrong++; continue; }
      const saved = await db().runTransaction(async (tx) => {
        const d = (await tx.get(ref)).data();
        if (!d || d.file !== p.file || !slipsToArchive([d], now).length) return false;
        // The app's copy stays for now (slipstore.js DELETE_DAYS); the payment links to the Drive copy from now on.
        tx.update(ref, { driveUrl: `https://drive.google.com/file/d/${id}/view`, archived: { at: new Date(now), from: p.file, by: email, driveId: id,
          ...(appSize > 0 ? { size: appSize } : {}), ...(Number.isInteger(size) && size > 0 ? { driveSize: size } : {}) } });
        return true;
      });
      if (saved) n++;
    }
    if (n || wrong) {
      await db().collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'System', email, action: 'Copied slips to Google Drive',
        details: `${n} slips${wrong ? `; ${wrong} not saved (the Drive copy was not the same size)` : ''}. The app's copy is deleted 4 months after the payment was settled, once the backup script has checked the Drive copy` });
    }
    return { status: 200, body: { archived: n, wrong } };
  }
  if (body.op === 'deleteList') {
    const all = await allPays();
    const cands = all.filter((p) => !slipKeepReason(sid, p, now)); // the payment's own facts first: usually none, and nothing more is read
    const busy = await busyFor(sid, cands);
    const free = cands.filter((p) => !busy.has(p.no)).slice(0, ARCHIVE_BATCH);
    const sizes = await fileSizes(sid, free.map((p) => p.file));
    const items = free.filter((p) => sizes[p.file] > 0 && (p.archived.size == null || Number(p.archived.size) === sizes[p.file]))
      .map((p) => ({ no: p.no, driveId: p.archived.driveId, size: sizes[p.file] }));
    const kept = {}; // why the others stay for now (counts only), for the script's log
    for (const why of busy.values()) kept[why] = (kept[why] || 0) + 1;
    return { status: 200, body: { items, kept } };
  }
  if (body.op === 'delete') {
    // 2.66.0: only from a script that checked each Drive copy (v 2, items with checked, driveId and size). An older script asks
    // "delete" with nothing: it is told why, and nothing is deleted.
    if (v < SCRIPT_V || !Array.isArray(body.items)) {
      await noteStorage(sid, { oldScriptAt: new Date(now) });
      return { status: 200, body: { deleted: 0, refused: 'This backup script does not check the Google Drive copy, so no slip was deleted. Paste the new backup script (tools/backup/backup.gs) into the Apps Script project.' } };
    }
    const items = body.items.filter((it) => it && /^P-\d{4,6}$/.test(String(it.no || ''))).slice(0, ARCHIVE_BATCH);
    const pays = (items.length ? await db().getAll(...items.map((it) => db().doc(`${col}/${it.no}`))) : []).map((d) => d.data()).filter(Boolean);
    const byNo = Object.fromEntries(pays.map((p) => [p.no, p]));
    const busy = await busyFor(sid, pays.filter((p) => !slipKeepReason(sid, p, now)));
    const sizes = await fileSizes(sid, pays.map((p) => p.file).filter(Boolean));
    const gone = [], kept = {};
    const keep = (why) => { kept[why] = (kept[why] || 0) + 1; };
    for (const it of items) {
      const p = byNo[it.no];
      const why = !p ? 'payment not found' : slipKeepReason(sid, p, now, busy.get(p.no)) || deleteCheck(p, it, sizes[p.file] || 0);
      if (why) { keep(why); continue; }
      const ref = db().doc(`${col}/${p.no}`);
      // The record first (the payment keeps its Drive link), then the file: a file left behind is tried again (leftInStorage).
      const ok = await db().runTransaction(async (tx) => {
        const d = (await tx.get(ref)).data();
        if (!d || d.file !== p.file || d.status !== p.status || slipKeepReason(sid, d, now)) return false;
        tx.update(ref, { file: '', archived: { ...d.archived, deletedAt: new Date(now), deletedBy: email, checkedSize: Number(it.size) } });
        return true;
      });
      if (!ok) { keep('changed while deleting'); continue; }
      try { await removeSlipFile(sid, p.no, p.file); } catch (e) {
        console.error('slip delete', p.no, e && e.message);
        await ref.update({ archived: { ...p.archived, deletedAt: new Date(now), deletedBy: email, checkedSize: Number(it.size), leftInStorage: true } });
      }
      gone.push(p.no);
    }
    await retryLeft(sid, col);
    const keptText = Object.entries(kept).map(([w, k]) => `${k} ${w}`).join(', ');
    if (gone.length) {
      await noteStorage(sid, { deletedAt: new Date(now) });
      await db().collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'System', email, action: 'Deleted slips kept in Google Drive',
        details: `${gone.length} slips (${gone.join(', ')}): settled more than 4 months ago; the backup script checked each Google Drive copy${keptText ? `. Kept: ${keptText}` : ''}`.slice(0, 480) });
    }
    return { status: 200, body: { deleted: gone.length, kept } };
  }
  return { status: 400, body: { error: 'Unknown step.' } };
}

/** Slips whose record says deleted but whose file could not be removed then (leftInStorage): try again, a few at a time. */
async function retryLeft(sid, col) {
  const left = (await db().collection(col).where('archived.leftInStorage', '==', true).limit(ARCHIVE_BATCH).get().catch(() => ({ docs: [] }))).docs.map((d) => d.data());
  for (const p of left) {
    try {
      await removeSlipFile(sid, p.no, p.archived.from);
      const { leftInStorage, ...rest } = p.archived;
      await db().doc(`${col}/${p.no}`).update({ archived: rest });
    } catch (e) { console.error('slip delete again', p.no, e && e.message); }
  }
}
