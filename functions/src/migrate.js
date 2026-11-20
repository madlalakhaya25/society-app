// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One-off (re-runnable) import from the old Google Sheets app. The old app's own script sends the data,
// signed with its owner's Google identity, so no passwords or keys are handled by anyone.
'use strict';
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const { getFirestore } = require('firebase-admin/firestore');
const { OAuth2Client } = require('google-auth-library');
const crypto = require('crypto');
const codes = require('./codes');
const roster = require('./roster');

const CODE_PEPPER = defineSecret('CODE_PEPPER');
// Google accounts allowed to create a society on the very first import (comma-separated).
const FIRST_MIGRATORS = defineString('FIRST_MIGRATORS', { default: 'madlalantosh@gmail.com' });
const db = () => getFirestore();
const google = new OAuth2Client();
const day = (s) => { const t = Date.parse(s); return isNaN(t) ? null : new Date(t); };
const PAY_STATUS = { confirmed: 'confirmed', 'to check': 'to-check', rejected: 'rejected' };
const REQ_STATUS = { 'pending approval': 'pending', pending: 'pending', approved: 'approved', paid: 'paid', rejected: 'rejected', disputed: 'disputed' };

/** Turn the old app's export into clean documents. Pure, so it can be tested on its own. */
function prepare(sid, data, pepper) {
  const members = [], hashes = {}, problems = [];
  const seen = new Set();
  (data.members || []).forEach((m) => {
    const bp = codes.normBp(m.bp);
    if (!bp || seen.has(bp)) { problems.push(`Skipped member row ${m.bp}: ${!bp ? 'bad BP number' : 'duplicate'}`); return; }
    seen.add(bp);
    const family = (m.family || []).map((p, i) => ({
      id: crypto.createHash('sha1').update(`${bp}|${i}|${p.name}|${p.surname}`).digest('hex').slice(0, 8),
      name: `${String(p.name || '').trim()} ${String(p.surname || '').trim()}`.trim(),
      role: /next of kin/i.test(p.role) ? 'next-of-kin' : 'dependent',
      relationship: String(p.relationship || '').trim(), cell: codes.normCell(p.cell) || '',
      addedAt: day(p.since), keyedBy: String(p.keyedBy || ''),
    })).filter((p) => p.name.length > 1).slice(0, 14);
    const doc = {
      bp, name: String(m.name || '').trim(), surname: String(m.surname || '').trim(), cell: codes.normCell(m.cell) || '',
      status: ['active', 'waiting', 'left'].includes(m.status) ? m.status : 'active', joinedAt: day(m.joined) || new Date(),
      regFee: { status: m.feePaid ? 'paid' : 'unpaid', paymentNo: m.feePayment || '' }, family, calls: m.calls || {},
      migratedAt: new Date(),
    };
    if (m.status === 'left') { doc.leftAt = day(m.leftOn); doc.leftReason = String(m.leftReason || ''); }
    if (m.popia) doc.popia = { version: String(m.popia), acceptedAt: day(m.popiaOn), where: 'Old app' };
    if (!doc.cell) problems.push(`${bp}: no valid cellphone number`);
    members.push(doc);
    const code = String((data.codes || {})[bp] || '').replace(/\D/g, '');
    if (/^\d{4}$/.test(code)) hashes[bp] = codes.hashCode(pepper, sid, bp, code);
    else if (doc.status !== 'left') problems.push(`${bp}: no secret code`);
  });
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

exports.migrateImport = onRequest({ secrets: [CODE_PEPPER], memory: '512MiB', timeoutSeconds: 300, cors: false }, async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).send('POST only');
    const token = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    let email = '';
    try {
      const t = (await google.verifyIdToken({ idToken: token })).getPayload();
      if (t.iss !== 'https://accounts.google.com' && t.iss !== 'accounts.google.com') throw new Error('issuer');
      if (!t.email_verified) throw new Error('email');
      email = String(t.email).toLowerCase();
    } catch (e) { return res.status(401).json({ error: 'Not signed in with Google.' }); }
    const { sid, mode, data } = req.body || {};
    if (!/^[a-z0-9-]{3,40}$/.test(String(sid || ''))) return res.status(400).json({ error: 'Unknown society.' });
    let s = await db().doc(`societies/${sid}`).get();
    const first = FIRST_MIGRATORS.value().split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!s.exists && first.includes(email) && mode === 'write') {
      // First import: create the society and its admins from the old app's settings.
      const soc = (data && data.society) || {};
      await db().doc(`societies/${sid}`).set({ ...soc, migrators: [email], createdAt: new Date() });
      for (const a of (data && data.admins) || []) {
        const e = String(a.email || '').toLowerCase();
        if (e) await db().doc(`societies/${sid}/admins/${e}`).set({ email: e, name: String(a.name || e), role: a.role === 'limited' ? 'limited' : 'full' });
      }
      s = await db().doc(`societies/${sid}`).get();
    }
    const allowed = (s.exists ? s.data().migrators || [] : first).map((x) => String(x).toLowerCase());
    if (!allowed.includes(email)) return res.status(403).json({ error: `${email} may not import into ${sid}.` });
    const p = prepare(sid, data || {}, CODE_PEPPER.value());
    const planned = { members: p.members.length, codes: Object.keys(p.hashes).length, payments: p.payments.length, requests: p.requests.length,
      familyPeople: p.members.reduce((t, m) => t + m.family.filter((x) => !x.deceasedAt).length, 0), counters: p.counters };
    if (mode !== 'write') return res.json({ mode: 'dry-run', planned, problems: p.problems.slice(0, 200) });
    await writeAll(sid, p);
    await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: 'System', email, action: 'Imported from old app', details: JSON.stringify(planned).slice(0, 480) });
    return res.json({ mode: 'write', planned, stored: await countBack(sid), problems: p.problems.slice(0, 200) });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e).slice(0, 300) });
  }
});

module.exports.prepare = prepare;
