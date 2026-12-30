// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Document store over Postgres (see supabase/migrations/*_documents.sql).
// A small, Firestore-shaped interface (doc / collection / where / transaction) so the society's
// rules read the same as before. Talks to the database through its REST API with the service key;
// no browser ever reaches the table directly. Runs unchanged on Deno (Edge Functions) and Node (tests).

/** A point in time stored in a document. JSON form: { "$date": "2026-11-20T10:00:00.000Z" }. */
export class Timestamp {
  constructor(ms) { this.ms = Number(ms); }
  static fromDate(d) { return new Timestamp(d.getTime()); }
  static now() { return new Timestamp(Date.now()); }
  toDate() { return new Date(this.ms); }
  toMillis() { return this.ms; }
  get seconds() { return Math.floor(this.ms / 1000); }
  toJSON() { return { $date: new Date(this.ms).toISOString() }; }
}

const SERVER_TS = Symbol('serverTimestamp');
class ArrayUnion { constructor(values) { this.values = values; } }
export const FieldValue = {
  serverTimestamp: () => SERVER_TS,
  arrayUnion: (...values) => new ArrayUnion(values),
};

/** Turn values into JSON for storage (dates become { $date }). */
export function encode(v, now = Date.now()) {
  if (v === SERVER_TS) return { $date: new Date(now).toISOString() };
  if (v instanceof Date) return { $date: v.toISOString() };
  if (v instanceof Timestamp) return v.toJSON();
  if (v instanceof ArrayUnion) throw new Error('arrayUnion is only supported at the top level of update()');
  if (Array.isArray(v)) return v.map((x) => encode(x, now));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = encode(x, now);
    return o;
  }
  return v === undefined ? null : v;
}

/** Turn stored JSON back into values (dates become Timestamps). */
export function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (typeof v.$date === 'string' && Object.keys(v).length === 1) return new Timestamp(Date.parse(v.$date));
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = decode(x);
    return o;
  }
  return v;
}

export class StoreError extends Error {}
/** The Postgres error code in a database reply ("code":"57014"), or ''. */
export const pgCodeOf = (text) => (String(text || '').match(/"code"\s*:\s*"([0-9A-Z]{5})"/) || [])[1] || '';

/**
 * 2.122.1: the database functions that only read. One of these stopped at the database's time limit (57014: the server was busy, 29 Dec
 * 2026) is asked once more after a short random wait, so that calls stopped together do not all come back together. Nothing else is ever
 * asked twice: a save (doc_commit) never is, whatever happened to it.
 */
const PLAIN_READS = new Set(['doc_query', 'doc_get', 'doc_stamp']);
export const AGAIN_MIN_MS = 150, AGAIN_MAX_MS = 600;
/**
 * Only when there is time left: the platform ends a request after 150 s. The store does not know when the request began, so each read is
 * held to its own share: a first try that took longer than this (the database stops at 8 s) is not repeated, so one read never takes more
 * than about 21 s.
 */
export const AGAIN_WITHIN_MS = 12000;
/** At most this many second tries at the same moment on one server: they never pile up on a database that is already too busy. */
export const AGAIN_MOST = 4;

/** The most rows the database returns for one read (doc_query caps max_rows at 5000). */
export const READ_CAP = 5000;
/**
 * 2.68.0: a read of "every row" (a limit of READ_CAP or more, in path order) goes on page by page past READ_CAP, up to this many rows.
 * Past it, it fails loudly as before.
 */
export const ALL_MAX = 200000;
/**
 * 2.68.0: the database's "function not found" (PostgREST PGRST202). doc_query's new arguments (fields, after_path, migration
 * 20261224160000) are refused like this while the database is older than this server: the server then reads the old way.
 */
export const isOldDb = (e) => !!e && e.status === 404 && e.pgrst === 'PGRST202';
/** How long a server that met an older database reads the old way before trying the new arguments again. */
const OLD_DB_RETRY_MS = 60000;
/** The fields asked for that a document has, with their values as stored: what doc_query's fields gives (2.68.0). */
export const pickFields = (data, fields) => {
  if (!data || typeof data !== 'object') return data;
  const o = {};
  for (const k of fields) if (Object.prototype.hasOwnProperty.call(data, k)) o[k] = data[k];
  return o;
};

/**
 * Create a store bound to one project. url: project URL; key: service key (server only).
 * 2.107.0: guard ({ touches(writes), check(writes, read) }, closemonth.js): asked about every save before it is sent, inside the same
 * transaction, so no way of writing goes past it: a transaction, one document on its own, or a batch. It throws to refuse.
 */
export function createStore({ url, key, fetchImpl = fetch, guard = null, wait = (ms) => new Promise((r) => setTimeout(r, ms)), clock = Date.now }) {
  const ask = async (fn, body) => {
    const res = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      // 2.64.0: keep the database's own error code (57014 is a statement timeout), for the problems list (errlog.js).
      const e = new StoreError(`Database error (${res.status}): ${text.slice(0, 300)}`);
      e.status = res.status; e.pg = pgCodeOf(text);
      e.pgrst = (String(text).match(/"code"\s*:\s*"(PGRST\d+)"/) || [])[1] || ''; // 2.68.0: PostgREST's own code (isOldDb)
      throw e;
    }
    return text ? JSON.parse(text) : null;
  };
  let again = 0; // second tries under way (AGAIN_MOST)
  const rpc = async (fn, body) => {
    const t0 = clock();
    try { return await ask(fn, body); }
    catch (e) {
      if (!PLAIN_READS.has(fn) || e.pg !== '57014' || clock() - t0 > AGAIN_WITHIN_MS || again >= AGAIN_MOST) throw e;
    }
    again += 1;
    try {
      await wait(AGAIN_MIN_MS + Math.random() * (AGAIN_MAX_MS - AGAIN_MIN_MS));
      console.error(`store: ${fn} was stopped at the database's time limit; asked once more`);
      return await ask(fn, body);
    } finally { again -= 1; }
  };

  const autoId = () => {
    const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const b = crypto.getRandomValues(new Uint8Array(20));
    return Array.from(b, (x) => a[x % a.length]).join('');
  };

  class DocSnapshot {
    constructor(ref, data, version) { this.ref = ref; this.id = ref.id; this._d = data; this.version = version; this.exists = data != null; }
    data() { return this._d == null ? undefined : decode(this._d); }
    get(field) { const d = this.data(); return d ? d[field] : undefined; }
  }

  class QuerySnapshot {
    constructor(docs) { this.docs = docs; this.size = docs.length; this.empty = !docs.length; }
    forEach(fn) { this.docs.forEach(fn); }
  }

  /** Split update() data into plain fields and arrayUnion fields. */
  const splitUpdate = (data, now) => {
    const plain = {}, union = {};
    for (const [k, v] of Object.entries(data)) {
      if (k.includes('.')) throw new StoreError('Dotted field paths are not supported in update()');
      if (v instanceof ArrayUnion) union[k] = encode(v.values, now); else if (v !== undefined) plain[k] = encode(v, now);
    }
    return { plain, union };
  };

  const toWrite = (op, ref, data, opts) => {
    const now = Date.now();
    if (op === 'delete') return { op, path: ref.path };
    if (op === 'update') { const { plain, union } = splitUpdate(data, now); return { op, path: ref.path, data: plain, union }; }
    if (op === 'set') return { op: opts && opts.merge ? 'merge' : 'set', path: ref.path, data: encode(data, now) };
    return { op, path: ref.path, data: encode(data, now) };
  };

  const commit = async (reads, writes) => {
    if (!writes.length) return;
    const r = await rpc('doc_commit', { reads, writes });
    if (r && r.ok) return;
    if (r && r.missing) throw new StoreError(`No document to update: ${r.missing}`);
    if (r && r.exists) throw new StoreError(`Document already exists: ${r.exists}`);
    const e = new StoreError('Conflict'); e.conflict = true; throw e;
  };

  const snapshot = (rows) => new QuerySnapshot((rows || []).map((x) => new DocSnapshot(new DocRef(x.path), x.data, x.version)));
  /**
   * 2.68.0: one doc_query read. fields and after (a path) use the new arguments, sent only when needed, so an ordinary read is the
   * same call as before. While the database is older than this server (released first: "function not found"), fields are picked here
   * from whole documents (the same answer), and a page after the first cannot be read: null, and the caller fails as before.
   */
  let oldDbUntil = 0;
  const page = async (args, fields, after) => {
    if ((fields || after != null) && Date.now() >= oldDbUntil) {
      try {
        return (await rpc('doc_query', { ...args, ...(fields ? { fields } : {}), ...(after != null ? { after_path: after } : {}) })) || [];
      } catch (e) {
        if (!isOldDb(e)) throw e;
        oldDbUntil = Date.now() + OLD_DB_RETRY_MS;
        console.error('store: the database does not know doc_query fields/after_path yet; reading the old way');
      }
    }
    if (after != null) return null;
    const rows = (await rpc('doc_query', args)) || [];
    return fields ? rows.map((x) => ({ ...x, data: pickFields(x.data, fields) })) : rows;
  };

  class Query {
    constructor(path, opts = {}) { this.path = path; this.o = { filters: [], order: null, desc: false, limit: 1000, group: false, ...opts }; }
    where(f, op, v) { return new Query(this.path, { ...this.o, filters: this.o.filters.concat([{ f, op, v: encode(v) }]) }); }
    orderBy(f, dir = 'asc') { return new Query(this.path, { ...this.o, order: f, desc: dir === 'desc' }); }
    limit(n) { return new Query(this.path, { ...this.o, limit: n, paged: false }); }
    /** 2.30.0: one page of a read that goes on to the next page itself (ledger.readAll): a full page is expected, not a warning. */
    page(n) { return new Query(this.path, { ...this.o, limit: n, paged: true }); }
    /**
     * 2.68.0: only these top-level fields of each document (Firestore's select). A document without a field comes back without it,
     * as before; nothing else changes (the same rows, in the same order). Keeps the reads small: a slip sent read 1.05 MB of payments
     * to compare 16-letter picture fingerprints.
     */
    select(...fields) {
      const list = [...new Set(fields.flat().map(String))];
      if (!list.length || list.some((f) => !f || f.includes('.'))) throw new StoreError('select() takes top-level field names');
      return new Query(this.path, { ...this.o, fields: list });
    }
    async get() {
      const args = (max) => ({ parent_path: this.path, filters: this.o.filters, order_field: this.o.order,
        order_desc: this.o.desc, max_rows: max, grp: this.o.group, count_only: false });
      // 2.68.0: "every row" (a limit of READ_CAP or more, in path order): page after page, each starting after the last path read.
      // A row is never read twice (paths are unique and only go up), and a row that matches all along is never missed.
      const every = !this.o.paged && this.o.limit >= READ_CAP && !this.o.order;
      let rows = await page(args(this.o.limit), this.o.fields, null);
      if (every && rows.length >= READ_CAP) {
        rows = rows.slice();
        for (;;) {
          if (rows.length >= ALL_MAX) throw new StoreError(`Too many rows in ${this.path.split('/').pop()} to read (${rows.length}): nothing was shown, so no total is wrong. Ask a developer.`);
          const more = await page(args(READ_CAP), this.o.fields, rows[rows.length - 1].path);
          if (more == null) break; // the database is older than this server: it cannot go on, so the read fails below, as before
          rows.push(...more);
          if (more.length < READ_CAP) return snapshot(rows);
        }
      }
      const n = rows.length;
      // 2.30.0: the database never returns more than READ_CAP rows. A read that asked for that many and came back full has left
      // rows out, so it fails loudly instead of giving a part as if it were all (money totals above all). Since 2.68.0 only a read
      // in another order, or one while the database is older than the server, can still end here.
      if (!this.o.paged && this.o.limit >= READ_CAP && n >= READ_CAP) throw new StoreError(`Too many rows in ${this.path.split('/').pop()} to read in one go (${n}): nothing was shown, so no total is wrong. Ask a developer.`);
      // A read that comes back full may have left rows out: say so loudly (the function logs), never quietly.
      if (!this.o.paged && n >= this.o.limit && this.o.limit >= 1000) console.error(`store: ${this.path} read stopped at ${this.o.limit} rows; later rows were left out`);
      return snapshot(rows);
    }
    count() {
      return { get: async () => {
        const n = await rpc('doc_query', { parent_path: this.path, filters: this.o.filters, order_field: null,
          order_desc: false, max_rows: 1, grp: this.o.group, count_only: true });
        return { data: () => ({ count: Number(n) || 0 }) };
      } };
    }
  }

  class CollectionRef extends Query {
    constructor(path) { super(path); this.id = path.split('/').pop(); }
    get parent() { const p = this.path.split('/'); return p.length > 1 ? new DocRef(p.slice(0, -1).join('/')) : null; }
    doc(id) { return new DocRef(`${this.path}/${id || autoId()}`); }
    async add(data) { const ref = this.doc(); await ref.set(data); return ref; }
  }

  class DocRef {
    constructor(path) {
      const parts = String(path).split('/');
      if (parts.length % 2 !== 0 || parts.some((x) => !x)) throw new StoreError(`Bad document path: ${path}`);
      this.path = path; this.id = parts[parts.length - 1];
    }
    get parent() { return new CollectionRef(this.path.split('/').slice(0, -1).join('/')); }
    collection(name) { return new CollectionRef(`${this.path}/${name}`); }
    async get() { return (await getAll(this))[0]; }
    set(data, opts) { return save([toWrite('set', this, data, opts)]); }
    update(data) { return save([toWrite('update', this, data)]); }
    create(data) { return save([toWrite('create', this, data)]); }
    delete() { return save([toWrite('delete', this)]); }
  }

  async function getAll(...refs) {
    if (!refs.length) return [];
    const rows = await rpc('doc_get', { paths: refs.map((r) => r.path) });
    return rows.map((x, i) => new DocSnapshot(refs[i], x.data, Number(x.version)));
  }

  class Transaction {
    constructor() { this.reads = new Map(); this.writes = []; this.seen = new Map(); }
    /** 2.107.0: what was read, remembered with its version (a change to any of them before the commit retries it). */
    keep(snaps) { snaps.forEach((s) => { if (!this.reads.has(s.ref.path)) { this.reads.set(s.ref.path, s.version || 0); this.seen.set(s.ref.path, s._d); } }); return snaps; }
    /** 2.107.0: records as they are stored (null: none), for the guard: also after the writes, and part of this save as any other read. */
    async look(paths) {
      const need = [...new Set(paths)].filter((p) => !this.seen.has(p));
      if (need.length) this.keep(await getAll(...need.map((p) => new DocRef(p))));
      return paths.map((p) => this.seen.get(p) ?? null);
    }
    async get(ref) {
      if (!(ref instanceof DocRef)) throw new StoreError('Transactions read documents only');
      if (this.writes.length) throw new StoreError('Read before writing in a transaction');
      const [s] = this.keep(await getAll(ref));
      return s;
    }
    /** 2.30.0: many documents in one read, each remembered like get() (a change to any of them before the commit retries it). */
    async getAll(...refs) {
      if (this.writes.length) throw new StoreError('Read before writing in a transaction');
      if (refs.some((r) => !(r instanceof DocRef))) throw new StoreError('Transactions read documents only');
      return this.keep(await getAll(...refs));
    }
    set(ref, data, opts) { this.writes.push(toWrite('set', ref, data, opts)); return this; }
    update(ref, data) { this.writes.push(toWrite('update', ref, data)); return this; }
    create(ref, data) { this.writes.push(toWrite('create', ref, data)); return this; }
    delete(ref) { this.writes.push(toWrite('delete', ref)); return this; }
  }

  /** Optimistic transaction: reads remember versions; commit fails and retries if any changed. */
  async function runTransaction(fn, { attempts = 6 } = {}) {
    for (let i = 0; ; i++) {
      const tx = new Transaction();
      const out = await fn(tx);
      if (guard && guard.touches(tx.writes)) await guard.check(tx.writes, (paths) => tx.look(paths));
      try {
        await commit([...tx.reads].map(([path, version]) => ({ path, version })), tx.writes);
        return out;
      } catch (e) {
        if (!e.conflict || i >= attempts - 1) throw e.conflict ? new StoreError('The system is busy. Please try again.') : e;
        await new Promise((r) => setTimeout(r, 20 + Math.random() * 60 * (i + 1)));
      }
    }
  }

  /** 2.107.0: writes with no reads of their own: at once as before, or, when the guard must look at them, in a transaction. */
  const save = (writes) => (guard && guard.touches(writes) ? runTransaction(async (tx) => { tx.writes.push(...writes); }) : commit([], writes));

  function batch() {
    const writes = [];
    return {
      set(ref, data, opts) { writes.push(toWrite('set', ref, data, opts)); return this; },
      update(ref, data) { writes.push(toWrite('update', ref, data)); return this; },
      create(ref, data) { writes.push(toWrite('create', ref, data)); return this; },
      delete(ref) { writes.push(toWrite('delete', ref)); return this; },
      commit: () => save(writes),
    };
  }

  return {
    doc: (path) => new DocRef(path),
    collection: (path) => new CollectionRef(path),
    collectionGroup: (name) => new Query(name, { group: true }),
    getAll, runTransaction, batch, rpc,
  };
}
