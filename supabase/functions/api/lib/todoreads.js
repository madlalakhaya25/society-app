// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.63.1: the reads the To do lists share, made once per request. On 23 Dec 2026 the first To do screen asked four calls at the
// same moment (adminDoubles, adminAlerts, adminDuplicates, adminTodoMore) and the database stopped them after 8 seconds: between
// them they read the whole member list four times and the payments waiting for a check twice. Each read here is made at most once
// per request, whoever asks for it first; a later ask gets the same answer (the same promise, so two parts asking at once still
// make one read). Filters that used to be sent to the database are applied to the one list here, the same way (status equal to the
// word), so every list keeps the same rows in the same order (by path, as the database returns them).
import { db } from './core.js';
import * as ledger from './ledger.js';

/** The shared reads of one request for society sid. Every list is the documents' data, in path order. */
export function todoReads(sid) {
  const memo = new Map();
  const once = (key, read) => { if (!memo.has(key)) memo.set(key, read()); return memo.get(key); };
  const all = (c, key) => ledger.rowsOf(ledger.wholeKept(sid, c, key)); // 2.122.1: kept while nothing in it changes
  const where = (c, f, v) => db().collection(`societies/${sid}/${c}`).where(f, '==', v).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data()));
  return {
    /** Every member (left ones too). */
    members: () => once('members', () => all('members', 'bp')),
    /** Members whose status is one of these words. */
    membersIn: async (...st) => (await once('members', () => all('members', 'bp'))).filter((m) => m && st.includes(m.status)),
    /** Every support request. */
    requests: () => once('requests', () => all('requests', 'no')),
    requestsIn: async (...st) => (await once('requests', () => all('requests', 'no'))).filter((r) => r && st.includes(r.status)),
    /** The payments waiting for an admin's check. */
    toCheck: () => once('toCheck', () => where('payments', 'status', 'to-check')),
    /** The contributions open now. */
    openCalls: () => once('openCalls', () => where('calls', 'open', true)),
  };
}
