// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: the small in-memory store of holdgap.test.mjs, shared by the 2.26.0 tests (payers, flags, extra time, This week).
/** A tiny document store: get/set/update/create/delete, where ==/in, limit, getAll and transactions (writes at the end). The server's
 * time (FieldValue.serverTimestamp()) is saved as a date, as the real store does. */
export function memDb(docs) {
  const stamp = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'symbol' ? new Date() : v]));
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...stamp(d) } : stamp(d); };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...stamp(d) }; };
  const create = (path, d) => { if (path in docs) throw new Error(`Already exists: ${path}`); docs[path] = stamp(d); };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(docs[p][f]) : docs[p][f] === v))).slice(0, n).map(snap) }),
  });
  let auto = 0;
  const ref = (path) => ({ path, get: async () => snap(path), set: async (d, o) => write(path, d, o && o.merge), update: async (d) => update(path, d), create: async (d) => create(path, d), delete: async () => { delete docs[path]; } });
  return {
    doc: ref,
    // As the real store (store.js): collection(path).doc(id) is that document; with no id, a new one.
    collection: (path) => ({ ...query(path), add: async (d) => write(`${path}/a${++auto}`, d), doc: (id) => ref(`${path}/${id || `a${++auto}`}`) }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: async (r) => snap(r.path), set: (r, d, o) => writes.push(() => write(r.path, d, o && o.merge)), update: (r, d) => writes.push(() => update(r.path, d)), create: (r, d) => writes.push(() => create(r.path, d)), delete: (r) => writes.push(() => { delete docs[r.path]; }) });
      writes.forEach((w) => w());
      return out;
    },
  };
}

