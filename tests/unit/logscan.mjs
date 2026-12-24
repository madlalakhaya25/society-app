// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: reads the server's code (supabase/functions/api/lib) and says whether a function writes an activity-log line, itself or
// through a function it calls (followed through imports, `export * from` and `import * as`). Used by activitylog.test.mjs.
// It reads the code as text: a function "logs" when its body, or a body it calls, has log(…), logLine(…) or adds to the log
// collection directly. It cannot tell which branch logs; the test is a net for actions that never log at all.
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../../supabase/functions/api/lib/', import.meta.url);
const DIRECT = /(?<![\w.])log\(|logLine\(|\/log`\)/;

function load() {
  const mods = {};
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.js'))) {
    const s = readFileSync(new URL(f, DIR), 'utf8');
    const defs = {}, imports = {}, ns = {};
    const named = (list, from) => { for (const part of list.split(',')) { const [a, b] = part.trim().split(/\s+as\s+/); if (a) imports[(b || a).trim()] = [from, a.trim()]; } };
    for (const m of s.matchAll(/import\s+\{([^}]*)\}\s+from\s+'\.\/(\w+\.js)'/g)) named(m[1], m[2]);
    for (const m of s.matchAll(/export\s+\{([^}]*)\}\s+from\s+'\.\/(\w+\.js)'/g)) named(m[1], m[2]);
    for (const m of s.matchAll(/import\s+\*\s+as\s+(\w+)\s+from\s+'\.\/(\w+\.js)'/g)) ns[m[1]] = m[2];
    const reexp = [...s.matchAll(/export \* from '\.\/(\w+\.js)'/g)].map((m) => m[1]);
    // A top-level function or const runs until the next line that starts at the left edge (closing brackets aside).
    let cur = null;
    for (const line of s.split('\n')) {
      const m = line.match(/^(?:export )?(?:async function\*? (\w+)|function\*? (\w+)|(?:const|let) (\w+) = )/);
      if (m) { cur = m[1] || m[2] || m[3]; defs[cur] = (defs[cur] || '') + line + '\n'; continue; }
      if (/^\S/.test(line) && !/^[}\])]/.test(line)) { cur = null; continue; }
      if (cur) defs[cur] += line + '\n';
    }
    mods[f] = { defs, imports, ns, reexp };
  }
  return mods;
}
const MODS = load();

/** Where a name seen from file f is defined: [file, name], or null. */
export function resolve(f, name, depth = 0) {
  const m = MODS[f];
  if (!m || depth > 6) return null;
  if (name in m.defs) return [f, name];
  if (m.imports[name]) return resolve(m.imports[name][0], m.imports[name][1], depth + 1);
  for (const r of m.reexp) { const x = resolve(r, name, depth + 1); if (x) return x; }
  return null;
}

const memo = new Map();
/** Does this function write an activity-log line, itself or through what it calls? */
export function logs(f, name, stack = new Set()) {
  const key = `${f}:${name}`;
  if (memo.has(key)) return memo.get(key);
  if (stack.has(key)) return false;
  stack.add(key);
  const body = MODS[f].defs[name] || '';
  let out = DIRECT.test(body);
  if (!out) {
    for (const [, q, n] of body.matchAll(/(?<![\w$])(?:(\w+)\.)?(\w+)\(/g)) {
      const r = q ? (MODS[f].ns[q] ? resolve(MODS[f].ns[q], n) : null) : resolve(f, n);
      if (r && !(r[0] === f && r[1] === name) && logs(r[0], r[1], stack)) { out = true; break; }
    }
  }
  memo.set(key, out);
  return out;
}

/** Each action of the api (app.js ACTIONS): [name, file, function] as the code names it. */
export function actions() {
  const app = readFileSync(new URL('app.js', DIR), 'utf8');
  const start = app.indexOf('const ACTIONS = {');
  const block = app.slice(start + 17, app.indexOf('\n};', start));
  const out = [];
  for (const m of block.replace(/\/\/[^\n]*/g, '').matchAll(/(\w+)(?:\s*:\s*(?:(\w+)\.)?(\w+))?\s*(?=[,}\n]|$)/g)) {
    if (!m[1]) continue;
    const [q, n] = [m[2], m[3] || m[1]];
    const r = q ? resolve(MODS['app.js'].ns[q] || '', n) : resolve('app.js', n);
    out.push([m[1], r && r[0], r && r[1]]);
  }
  return out;
}
