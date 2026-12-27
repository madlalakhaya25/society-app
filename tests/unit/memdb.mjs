// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: the small in-memory store of holdgap.test.mjs, shared by the 2.26.0 tests (payers, flags, extra time, This week).
// 2.107.0: every save is shown to the guard of a closed month first, as the real store does (store.js, closemonth.js).
import { encode } from '../../supabase/functions/api/lib/store.js';
import { closedGuard } from '../../supabase/functions/api/lib/closemonth.js';
/**
 * 2.105.0: a copy with every object's keys in the order the real database gives them back (jsonb: the shorter first, then by letter), not
 * the order they were written in. So a comparison that depends on that order fails here too, not only on the live app.
 */
const asStored = (v) => (Array.isArray(v) ? v.map(asStored) : v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((k) => [k, asStored(v[k])])) : structuredClone(v));
/** A tiny document store: get/set/update/create/delete, where ==/in, limit, getAll and transactions (writes at the end). The server's
 * time (FieldValue.serverTimestamp()) is saved as a date, as the real store does. */
export function memDb(docs) {
  const stamp = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'symbol' ? new Date() : v]));
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? asStored(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...stamp(d) } : stamp(d); };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...stamp(d) }; };
  const create = (path, d) => { if (path in docs) throw new Error(`Already exists: ${path}`); docs[path] = stamp(d); };
  // 2.107.0: [op, path, data] of a save, as the real store's guard is given them; it throws when a closed month would change.
  const guarded = async (list) => {
    const writes = list.map(([op, path, d]) => ({ op, path, ...(d ? { data: d } : {}) }));
    if (closedGuard.touches(writes)) await closedGuard.check(writes.map((w) => (w.data && closedGuard.touches([w]) ? { ...w, data: encode(w.data) } : w)), async (paths) => paths.map((p) => (p in docs ? encode(docs[p]) : null)));
  };
  // 2.30.0: also count(), orderBy(field) and > (ledger.readAll reads page by page), and page(n) (a limit for one page).
  // 2.64.0: dates compare as dates (the problems list is trimmed by date: errlog.js trimIssues), and < and >= too.
  const n = (x) => (x instanceof Date ? x.getTime() : x);
  const cmp = (a, v, f) => a != null && (a instanceof Date || v instanceof Date ? f(n(a), n(v)) : f(String(a), String(v)));
  const ops = { in: (a, v) => v.includes(a), '>': (a, v) => cmp(a, v, (x, y) => x > y), '<': (a, v) => cmp(a, v, (x, y) => x < y), '>=': (a, v) => cmp(a, v, (x, y) => x >= y), '==': (a, v) => a === v };
  // 2.92.6: a dotted field ("seenOnStatement.robot") is read inside the document, as the real store's doc_query does.
  const field = (d, f) => (f in d ? d[f] : String(f).split('.').reduce((x, k) => (x == null ? undefined : x[k]), d));
  const query = (path, filters = [], n = Infinity, order = null) => {
    const rows = () => {
      const out = Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
        .filter((p) => filters.every(([f, op, v]) => (ops[op] || ops['=='])(field(docs[p], f), v)));
      return order ? out.sort((a, b) => (docs[a][order] == null) - (docs[b][order] == null) || (String(docs[a][order]) < String(docs[b][order]) ? -1 : 1)) : out;
    };
    return {
      where: (f, op, v) => query(path, [...filters, [f, op, v]], n, order),
      limit: (k) => query(path, filters, k, order),
      page: (k) => query(path, filters, k, order),
      orderBy: (f) => query(path, filters, n, f || null),
      count: () => ({ get: async () => ({ data: () => ({ count: rows().length }) }) }),
      get: async () => ({ docs: rows().slice(0, n).map(snap) }),
    };
  };
  let auto = 0;
  const ref = (path) => ({ path, id: path.split('/').pop(), get: async () => snap(path), set: async (d, o) => { await guarded([[o && o.merge ? 'merge' : 'set', path, d]]); write(path, d, o && o.merge); }, update: async (d) => { await guarded([['update', path, d]]); update(path, d); }, create: async (d) => { await guarded([['create', path, d]]); create(path, d); }, delete: async () => { await guarded([['delete', path]]); delete docs[path]; } });
  return {
    doc: ref,
    // As the real store (store.js): collection(path).doc(id) is that document; with no id, a new one.
    collection: (path) => ({ ...query(path), add: async (d) => write(`${path}/a${++auto}`, d), doc: (id) => ref(`${path}/${id || `a${++auto}`}`) }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    // 2.103.0: the one database list the nightly check asks for; in these tests nothing is ever changed outside the app.
    rpc: async (fn) => { if (fn !== 'outside_writes_since') throw new Error(`no rpc ${fn} here`); return { on: true, count: 0, list: [] }; },
    runTransaction: async (fn) => {
      const writes = [], said = [], add = (op, r, d, go) => { said.push([op, r.path, d]); writes.push(go); };
      const out = await fn({ get: async (r) => snap(r.path), getAll: async (...rs) => rs.map((r) => snap(r.path)),
        set: (r, d, o) => add(o && o.merge ? 'merge' : 'set', r, d, () => write(r.path, d, o && o.merge)), update: (r, d) => add('update', r, d, () => update(r.path, d)),
        create: (r, d) => add('create', r, d, () => create(r.path, d)), delete: (r) => add('delete', r, null, () => { delete docs[r.path]; }) });
      await guarded(said);
      writes.forEach((w) => w());
      return out;
    },
  };
}

