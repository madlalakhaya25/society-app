// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-14), "Check first" on a member on hold: a bank line that names them and is not recorded, or a payment of theirs undone in the
// last 30 days that made them owe again. Shown on their member page and in To do > Talk to them today, so nobody is asked for money the
// society may already have. Full admins only; members never see it, and it lifts no hold. The server works it out for everyone on hold in
// one read (lib/holdclues.js), kept here 5 minutes; a page draws an empty place at once (clueSlot) and paintClues fills it.
import { S, full } from './state.js';
import { run } from './shell.js';
import { clueHtml } from './flags.js'; // the words, and the empty place (clueSlot)

const KEEP = 5 * 60 * 1000;
let KEPT = null, WAIT = null;
const mine = () => (KEPT && KEPT.who === S.me.email && KEPT.sid === S.sid ? KEPT : null);

/** Fills every place in root with what is known now. */
function fill(root) {
  const k = mine(); if (!k || !root) return;
  root.querySelectorAll('[data-clue]').forEach((x) => { const h = clueHtml(k.by.get(x.dataset.clue)); if (x.innerHTML !== h) x.innerHTML = h; });
  root.querySelectorAll('[data-cluemark]').forEach((x) => { x.innerHTML = k.by.has(x.dataset.cluemark) ? ' <span class="chip warn">Check first</span>' : ''; });
}
/** Fills the places in root, now with what is kept, and once more when it was read again. A read that fails leaves the page as it is. */
export async function paintClues(root) {
  if (!full() || !root || !root.querySelector('[data-clue]')) return;
  fill(root);
  const k = mine();
  if (k && Date.now() - k.at < KEEP) return;
  const who = S.me.email, sid = S.sid;
  WAIT = WAIT || run('adminHoldClues', {}, false).finally(() => { WAIT = null; });
  try { const r = await WAIT; KEPT = { who, sid, at: Date.now(), by: new Map((r.list || []).map((c) => [c.bp, c])) }; } catch { return; }
  fill(root);
}
