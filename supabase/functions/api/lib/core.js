// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Shared plumbing for the api function: errors, and the services each request uses.

/** An error the caller is meant to see. code follows the old callable-function codes. */
export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export const HttpsError = ApiError;
export const fail = (msg) => { throw new ApiError('failed-precondition', msg); };

export const STATUS = {
  'invalid-argument': 400, 'failed-precondition': 400, unauthenticated: 401, 'permission-denied': 403,
  'not-found': 404, 'already-exists': 409, 'resource-exhausted': 429, internal: 500,
};

/**
 * Services, set once at start-up (index.ts) or by tests:
 *   db      document store (store.js)
 *   files   { upload(path, bytes, type), signedUrl(path, seconds) }
 *   secret  async (name) => server secret kept in the database vault
 *   migrateOn, migrateClientIds, backupClientIds (2.29.0)  who may use /migrate, /backup and /archive (migrate.js)
 *   local (2.64.0)  true only on the local test stack (index.ts)
 *   waitUntil (2.77.0)  keeps the function running for a promise after the answer was sent (index.ts); null in the unit tests
 */
export const env = { db: null, files: null, secret: null, firstMigrators: [], migrateOn: false, migrateClientIds: [], backupClientIds: [], local: false, waitUntil: null };
export const db = () => env.db;

/**
 * 2.77.0: work the person need not wait for. With env.waitUntil the answer goes out while it runs; without it (the unit tests, or a
 * server that cannot) the caller waits, as before 2.77.0. Only for work that may fail or never finish without harm: nothing that
 * moves money, a hold or the ledger. work keeps its own failures (it must not throw).
 */
export async function afterAnswer(work) {
  const p = Promise.resolve().then(work).catch((e) => console.error('after the answer:', e && e.message));
  if (!env.waitUntil) return p;
  try { env.waitUntil(p); } catch { await p; }
}

/** Define a callable action. The handler receives { auth: { token }, data }. */
export const onCall = (optsOrFn, maybeFn) => (typeof optsOrFn === 'function' ? optsOrFn : maybeFn);
