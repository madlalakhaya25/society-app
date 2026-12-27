// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The admin site's shared state: which society is open, who is signed in and the To do lists,
// and small rules with no screen (nothing here imports the other admin files, so it loads first).
import { SOCIETY_ID } from './config.js';
import { mayAlone } from './alone.js'; // 2.89.0: pure rules, no other admin file
import { confirmByBlock } from './confirmby.js'; // 2.103.0: the same

export const $ = (id) => document.getElementById(id);

const startSid = () => { try { const q = new URLSearchParams(location.search).get('s'); if (q && /^[a-z0-9-]{3,40}$/.test(q)) sessionStorage.setItem('sid', q); const k = sessionStorage.getItem('sid'); return k && /^[a-z0-9-]{3,40}$/.test(k) ? k : SOCIETY_ID; } catch (e) { return SOCIETY_ID; } };
export const S = { sid: startSid(), societies: [], soc: null, me: null, brief: {}, callFig: {}, todo: { payments: [], approvals: [], requests: [], phone: [], codes: [], credits: [], copies: [] }, tab: 'payments', payLinks: {} }; // payLinks (2.81.0): pay links made on this visit, { bp: { url, until } }, never saved
export const full = () => S.me && S.me.role === 'full';
/** A super admin (the owner, set by data on their admin record, or a deputy the owner made: calls.js): view as a member and fix records (super.js). The server checks it again. */
export const superAdmin = () => full() && S.me.super === true;
/** 2.89.0: this admin is a super admin and "Super admin confirms alone" is on (alone.js, the server's own rule; the server decides). */
export const aloneNow = () => mayAlone(S.soc, S.me);
/** 2.103.0: why this admin confirms no payment now ("Who confirms payments", confirmby.js; the server decides), or ''. */
export const confirmOff = () => confirmByBlock(S.soc, S.me);
export const sp = (sid) => `societies/${sid || S.sid}`;

/** Paused: active, joining fee unpaid after the pay-by date (the same rule the server uses). */
export const PZ = (e) => e.st === 'active' && e.fee !== 'paid' && e.fd > 0 && e.fd < Date.now();
