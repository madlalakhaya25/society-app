// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.68.0: a stand-in for the database's REST answers to doc_query and doc_get (supabase/migrations/*_documents.sql and
// 20261224160000_doc_query_fields.sql), so the real store (store.js) can be tested without a database. old: the database before
// 20261224160000 (the new arguments are refused with PostgREST's "function not found", as the real one does). Counts the calls and
// the bytes each answer carries. Made-up data only.

const at = (data, path) => path.split('.').reduce((v, k) => (v && typeof v === 'object' && k in v ? v[k] : undefined), data);
const text = (v) => (v === undefined || v === null ? null : typeof v === 'string' ? v : JSON.stringify(v)); // data #>> path
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b); // the test data has one key order per object

/** docs: { path: stored JSON data }. Returns { fetchImpl, calls, bytes, old, reset }. */
export function pgFake(docs, { old = false } = {}) {
  const st = { old, calls: [], bytes: 0 };
  const match = (data, { f, op, v }) => {
    const x = at(data, f);
    if (op === '==') return x !== undefined && same(x, v);
    if (op === '!=') return !(x !== undefined && same(x, v));
    if (op === 'in') return x !== undefined && v.some((y) => same(x, y));
    let l, r;
    if (typeof v === 'number') { l = text(x) == null ? null : Number(text(x)); r = v; }
    else if (v && typeof v === 'object' && v.$date) { l = text(at(data, `${f}.$date`)); r = v.$date; }
    else { l = text(x); r = String(v); }
    if (l == null) return false;
    return { '<': l < r, '<=': l <= r, '>': l > r, '>=': l >= r }[op];
  };
  const docQuery = (b) => {
    if (st.old && ('fields' in b || 'after_path' in b)) return { status: 404, body: { code: 'PGRST202', details: 'Searched for the function public.doc_query with parameter after_path or fields', hint: null, message: 'Could not find the function public.doc_query in the schema cache' } };
    let rows = Object.keys(docs).filter((p) => (b.grp ? p.split('/').slice(-2, -1)[0] === b.parent_path : p.slice(0, p.lastIndexOf('/')) === b.parent_path))
      .filter((p) => (b.filters || []).every((x) => match(docs[p], x)));
    if (b.after_path != null) {
      if (b.order_field) return { status: 400, body: { code: 'P0001', message: 'after_path reads in path order only' } };
      rows = rows.filter((p) => p > b.after_path);
    }
    if (b.count_only) return { status: 200, body: rows.length };
    if (b.order_field) {
      const k = (p) => text(at(docs[p], b.order_field)) ?? '';
      rows.sort((x, y) => (k(x) < k(y) ? -1 : k(x) > k(y) ? 1 : 0) * (b.order_desc ? -1 : 1));
    } else rows.sort();
    rows = rows.slice(0, Math.max(1, Math.min(b.max_rows ?? 1000, 5000)));
    const pick = (d) => Object.fromEntries(b.fields.filter((k) => Object.prototype.hasOwnProperty.call(d, k)).map((k) => [k, d[k]]));
    return { status: 200, body: rows.map((p) => ({ path: p, data: b.fields ? pick(docs[p]) : docs[p], version: 1 })) };
  };
  const fetchImpl = async (url, opts) => {
    const fn = url.split('/').pop(), b = JSON.parse(opts.body);
    st.calls.push({ fn, keys: Object.keys(b).sort(), body: b });
    let r;
    if (fn === 'doc_query') r = docQuery(b);
    else if (fn === 'doc_commit') { // updates only (the tests' writes): the fields replace those stored
      const miss = b.writes.find((w) => w.op !== 'update' || !(w.path in docs));
      if (miss) r = { status: 200, body: { ok: false, missing: miss.path } };
      else { b.writes.forEach((w) => { docs[w.path] = { ...docs[w.path], ...w.data }; }); r = { status: 200, body: { ok: true } }; }
    } else if (fn === 'doc_get') r = { status: 200, body: b.paths.map((p) => ({ path: p, data: docs[p] ?? null, version: p in docs ? 1 : 0 })) };
    else r = { status: 404, body: { code: 'PGRST202', message: `no ${fn} here` } };
    const t = JSON.stringify(r.body);
    if (r.status === 200) st.bytes += t.length;
    return { ok: r.status === 200, status: r.status, text: async () => t };
  };
  return Object.assign(st, { fetchImpl, reset() { st.calls = []; st.bytes = 0; } });
}

/** The store as it was before 2.68.0 for these tests: select() is not there, so every read is of whole documents. */
export function withoutSelect(store) {
  const wrap = (q) => new Proxy(q, {
    get(t, k) {
      if (k === 'select') return undefined;
      const v = t[k];
      if (typeof v !== 'function') return v;
      return (...a) => { const r = v.apply(t, a); return r && typeof r === 'object' && typeof r.get === 'function' && r.o ? wrap(r) : r; };
    },
  });
  return { ...store, collection: (p) => wrap(store.collection(p)) };
}
