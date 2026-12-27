// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Entry point for the api Edge Function. Wires the services, then hands every request to lib/app.js.
import { env } from './lib/core.js';
import { createStore } from './lib/store.js';
import { closedGuard } from './lib/closemonth.js';
import { createFiles } from './lib/files.js';
import { handle } from './lib/app.js';
import { keyHash, LOCAL_TEST_KEY } from './lib/robot.js';

const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// The local test stack (supabase start) reaches itself as http://kong:8000; production is https://<ref>.supabase.co.
const local = /^http:\/\/(kong|127\.0\.0\.1|localhost)(:\d+)?$/.test(url);

env.url = url;
// 2.64.0: the local test stack only (lib/app.js: a test may lower the slow-call limit for one call).
env.local = local;
env.key = key;
env.publicKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
env.db = createStore({ url, key, guard: closedGuard }); // 2.107.0: nothing in a closed month is changed (closemonth.js)
env.files = createFiles({ url, publicUrl: local ? 'http://127.0.0.1:54321' : url, key });
// Admin sign-in methods that count. Production: Google only. The local test stack also allows email,
// because Google sign-in is not available offline.
env.adminProviders = local ? ['google', 'email'] : ['google'];
// The nightly backup and slip archive accept only the owner's backup script (BACKUP_CLIENT_IDS: its Google client id,
// comma-separated if there are several). Not set: refused, and the reply names the id. 2.91.8: the import from the old app
// (/migrate, with FIRST_MIGRATORS, MIGRATE_ON and MIGRATE_CLIENT_IDS) is gone; those secrets are not read any more.
const ids = (v: string | undefined) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
env.backupClientIds = ids(Deno.env.get('BACKUP_CLIENT_IDS'));

// Claude (the robot, lib/robot.js): the SHA-256 hash of its key, set with `supabase secrets set ROBOT_KEY_SHA256=<hash>`.
// Not set: robot access is off. The local test stack only, with no hash set, accepts the public test key (never the live server).
env.robotKeyHash = (Deno.env.get('ROBOT_KEY_SHA256') || '').trim().toLowerCase() || (local ? await keyHash(LOCAL_TEST_KEY) : '');

// 2.78.0: work done after the answer (core.js afterAnswer): the platform keeps the function running until it is finished.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
if (typeof EdgeRuntime !== 'undefined') env.waitUntil = (p: Promise<unknown>) => EdgeRuntime.waitUntil(p);

const secrets = new Map<string, string>();
env.secret = async (name: string) => {
  if (!secrets.has(name)) secrets.set(name, await env.db.rpc('server_secret', { secret_name: name }));
  return secrets.get(name);
};

Deno.serve(handle);
