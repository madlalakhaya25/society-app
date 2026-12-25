// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.2 ("Approvals: fixes from the owner's first use", 25 Dec 2026). Several pages and every row of a bulk decide read whole
// collections that rarely change between two calls: the saved bank lines, the statement line records, the bank deposits, the live
// payments. One accept of Claude's "set the method" read about 2,000 of those records; 25 at a time read about 50,000, which took 3 to 13
// seconds, and while Claude's candidate runs read the same at the same time the database stopped a read (statement timeout, 57014).
// Now such a read is kept in this server's memory with the collection's stamp (doc_stamp, migration 20261224120000_doc_stamp.sql: how
// many records, the sum of their versions and the latest change; any save, new record or deletion changes it). The next call asks the
// database for the stamp only (about 8 ms) and uses the kept read when nothing in the collection changed; anything changed, it reads
// again. So the answer is always the same as a fresh read. The stamp is read before the records, so a change made while reading is seen
// as a change next time. Only reads outside a save are kept: every check inside a save still reads its records itself.
// Each record comes back as a fresh copy (the store's data() decodes again each time), so a caller can never change what is kept.
import { db } from './core.js';
import { same } from './same.js';

/** A kept read is used at most this long, even with the same stamp (a safety net, not needed for correctness). */
export const KEEP_MS = 10 * 60 * 1000;
/** At most this many reads are kept (the oldest is forgotten first). */
export const KEEP_MAX = 40;
/** The kept reads, for each store (env.db): id -> { stamp, docs, at }. */
const kept = new WeakMap();

/** Forget every kept read (the tests; a new store is a new map anyway). */
export function forgetKept() { const d = db(); if (d) kept.delete(d); }

/** The stamp of one collection (parent path), or null when the store cannot give one (then nothing is kept). */
async function stampOf(d, parent) {
  if (!d || typeof d.rpc !== 'function') return null;
  try {
    const r = await d.rpc('doc_stamp', { parents: [parent], paths: [] });
    return r && typeof r === 'object' ? r : null;
  } catch (e) {
    console.error('kept: no stamp', parent, e && e.message);
    return null;
  }
}

/**
 * read() (a full read of the collection at parent, or part of it), kept while the collection does not change. id: what is read (the
 * same id must always mean the same query and fields). Returns what read() returned: document snapshots, each data() a fresh copy.
 */
export async function keptRead(parent, id, read, now = Date.now()) {
  const d = db();
  const stamp = await stampOf(d, parent);
  if (!stamp) return read();
  const mine = kept.get(d) || new Map();
  kept.set(d, mine);
  const key = `${parent}|${id}`, k = mine.get(key);
  if (k && now - k.at < KEEP_MS && same(k.stamp, stamp)) return k.docs.slice(); // a new list each time (a caller may sort it)
  const docs = await read();
  mine.delete(key);
  mine.set(key, { stamp, docs, at: now });
  while (mine.size > KEEP_MAX) mine.delete(mine.keys().next().value);
  return docs.slice();
}
