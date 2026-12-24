// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.65.0: the in-memory store (memdb.mjs) with a count of what the server asks of it, so a test can say how much work a call does:
// reads (round trips and documents), transactions, and the documents written. It also answers doc_stamp (the database function of
// migration 20261224120000_doc_stamp.sql) from the documents themselves, so the hold check's "nothing changed" skip can be tested.
import { memDb } from './memdb.mjs';

/** A fresh count. */
export const zero = () => ({ reads: 0, docsRead: 0, kbRead: 0, tx: 0, commits: 0, writes: 0, kbWritten: 0, written: {}, stamps: 0 });

/**
 * docs: { path: data } (changed in place, as memDb). Returns { db, n, reset() }: db for env.db, n the count so far.
 * n.written: how many times each document was written (path => times). kbRead, kbWritten: the size of what was read and written (JSON, KB).
 */
export function countDb(docs) {
  const base = memDb(docs);
  const n = zero();
  const kb = (d) => (d === undefined ? 0 : JSON.stringify(d).length / 1024);
  const wrote = (path) => { n.writes++; n.written[path] = (n.written[path] || 0) + 1; n.kbWritten += kb(docs[path]); };
  const read = (snaps) => { n.reads++; n.docsRead += snaps.length; n.kbRead += snaps.reduce((t, s) => t + kb(s.data()), 0); };
  const wrapQuery = (q) => ({
    where: (...a) => wrapQuery(q.where(...a)),
    limit: (k) => wrapQuery(q.limit(k)),
    page: (k) => wrapQuery(q.page(k)),
    orderBy: (f) => wrapQuery(q.orderBy(f)),
    count: () => ({ get: async () => { read([]); return q.count().get(); } }),
    get: async () => { const s = await q.get(); read(s.docs); return s; },
  });
  const wrapRef = (r) => ({
    ...r,
    get: async () => { const s = await r.get(); read([s]); return s; },
    set: async (d, o) => { await r.set(d, o); wrote(r.path); },
    update: async (d) => { await r.update(d); wrote(r.path); },
    create: async (d) => { await r.create(d); wrote(r.path); },
    delete: async () => { wrote(r.path); return r.delete(); },
  });
  return {
    n,
    reset() { Object.assign(n, zero()); },
    db: {
      doc: (path) => wrapRef(base.doc(path)),
      collection: (path) => {
        const c = base.collection(path);
        return { ...wrapQuery(c), add: async (d) => { const id = `a${Object.keys(docs).length}`; await c.doc(id).set(d); wrote(`${path}/${id}`); }, doc: (id) => wrapRef(c.doc(id)) };
      },
      getAll: async (...refs) => { const s = await base.getAll(...refs); read(s); return s; },
      runTransaction: async (fn) => {
        n.tx++;
        let w = [];
        const out = await base.runTransaction(async (tx) => {
          w = [];
          return fn({
            get: async (r) => { const s = await tx.get(r); read([s]); return s; },
            getAll: async (...rs) => { const s = await tx.getAll(...rs); read(s); return s; },
            set: (r, d, o) => { w.push(r.path); return tx.set(r, d, o); },
            update: (r, d) => { w.push(r.path); return tx.update(r, d); },
            create: (r, d) => { w.push(r.path); return tx.create(r, d); },
            delete: (r) => { w.push(r.path); return tx.delete(r); },
          });
        });
        if (w.length) n.commits++;
        w.forEach(wrote);
        return out;
      },
      // doc_stamp: what the database says about the documents under these parents and at these paths. Here a fingerprint of their
      // contents stands in for count, sum of versions and latest change: any change to any of them gives a different answer.
      rpc: async (fn, body) => {
        if (fn !== 'doc_stamp') throw new Error(`no rpc ${fn} here`);
        n.stamps++;
        const { parents = [], paths = [] } = body || {};
        const keys = Object.keys(docs).filter((p) => paths.includes(p) || parents.includes(p.split('/').slice(0, -1).join('/'))).sort();
        const text = JSON.stringify(keys.map((k) => [k, docs[k]]));
        let h = 0;
        for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
        return { n: keys.length, v: h, at: null };
      },
    },
  };
}
