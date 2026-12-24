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
 */
export const env = { db: null, files: null, secret: null, firstMigrators: [], migrateOn: false, migrateClientIds: [], backupClientIds: [], local: false };
export const db = () => env.db;

/** Define a callable action. The handler receives { auth: { token }, data }. */
export const onCall = (optsOrFn, maybeFn) => (typeof optsOrFn === 'function' ? optsOrFn : maybeFn);
