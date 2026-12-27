// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The owner's backup script (Google Apps Script, signed with their Google identity, so no passwords or keys are handled by
// anyone): the nightly backup (/api/backup) and the slip archive (/api/archive).
// 2.91.8: the import from the old Google Sheets app (/api/migrate, migrateImport; off since 2.29.0, the switch-over is long done)
// is gone. The society's "migrators" (the old app's editors) may still run the backup, as before.
import { db, env } from './core.js';
import * as ledger from './ledger.js';
import { slipsToArchive, ARCHIVE_DAYS, slipKeepReason, deleteCheck, SCRIPT_V, slipMonth } from './slipstore.js';
import { recentFor } from './recentcopy.js';
import { fileSizes, busyFor, removeSlipFile, noteStorage } from './adminstorage.js';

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
  if (!(allowed || []).length) return { status: 403, body: { error: `The ${what} is not switched on yet: set the Supabase secret BACKUP_CLIENT_IDS to ${id} (this script's Google client id), then run it again.` } };
  return { status: 403, body: { error: `This Google sign-in was not made by the society's ${what} script (client ${id}).` } };
}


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
 *   recent, recentLinks, recentDone  (2.105.0) a second copy of the slips and certificates of the last 90 days (recentcopy.js)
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
  if (/^recent/.test(String(body.op))) return recentFor(sid, email, body, now);
  const allPays = () => ledger.allData(db().collection(col), 'no', 'payments');
  if (body.op === 'list') {
    const all = await allPays();
    const pick = slipsToArchive(all, now);
    const sizes = await fileSizes(sid, pick.map((p) => p.file));
    const items = [];
    for (const p of pick) {
      try { items.push({ no: p.no, name: String(p.file).split('/').pop(), month: slipMonth(p), size: sizes[p.file] || null, url: await env.files.signedUrl(p.file, 900) }); } catch { /* file already gone */ }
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
