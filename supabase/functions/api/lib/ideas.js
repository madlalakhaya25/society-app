// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A little suggestion box for admins: ideas for the app and things that are not working. No member data is stored.
import { onCall, db, fail } from './core.js';
import { asAdmin, log } from './adminauth.js';

const KINDS = ['idea', 'bug'];
const STATUSES = ['new', 'planned', 'doing', 'done', 'not now'];
const pub = (d) => ({ id: d.id, kind: d.kind, title: d.title, details: d.details || '', by: d.by, at: d.at, status: d.status || 'new', note: d.note || '' });

export const adminIdeaAdd = onCall(async (req) => {
  const { sid, kind, title, details } = req.data || {};
  const { admin } = await asAdmin(req, sid, { popia: false });
  const k = KINDS.includes(kind) ? kind : 'idea';
  const t = String(title || '').trim().slice(0, 100);
  if (t.length < 4) fail('Give it a short title, at least a few words.');
  const id = 'I-' + Date.now().toString(36);
  await db().doc(`societies/${sid}/ideas/${id}`).set({ kind: k, title: t, details: String(details || '').trim().slice(0, 600), by: admin.name || 'Admin', at: new Date(), status: 'new' });
  await log(sid, admin, k === 'bug' ? 'Reported a problem' : 'Suggested an idea', t);
  return { ok: true, id };
});

export const adminIdeas = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { popia: false });
  const docs = (await db().collection(`societies/${sid}/ideas`).get()).docs.map((d) => pub({ id: d.id, ...d.data() }));
  const t = (x) => (x.at && x.at.getTime ? x.at.getTime() : Date.parse(x.at) || 0);
  return { items: docs.sort((a, b) => t(b) - t(a)).slice(0, 100) };
});

export const adminIdeaSet = onCall(async (req) => {
  const { sid, id, status, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!STATUSES.includes(status)) fail('Choose a status from the list.');
  const ref = db().doc(`societies/${sid}/ideas/${String(id || '').replace(/[^A-Za-z0-9-]/g, '')}`);
  const cur = await ref.get();
  if (!cur.exists) fail('That idea was not found.');
  await ref.set({ ...cur.data(), status, note: String(note || '').trim().slice(0, 200) });
  await log(sid, admin, 'Updated an idea', `${cur.data().title}: ${status}`);
  return { ok: true };
});
