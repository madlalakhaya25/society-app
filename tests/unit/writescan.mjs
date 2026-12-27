// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13): reads the server's code (supabase/functions/api/lib) as text and lists every function that saves one of the records a closed
// month depends on (closemonth.js WATCHED), as "file.js function". Used by closewrites.test.mjs, which keeps the list. A save is
// <x>.set / update / create / delete(what); "what" is followed to the path it stands for: a path written there, a name given one in the same
// function, or a helper of the file (const payRef = (sid, no) => …). What cannot be followed is listed under "?", so it is never overlooked.
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../../supabase/functions/api/lib/', import.meta.url);
const TOP = /^(?:export )?(?:async function\*? (\w+)|function\*? (\w+)|(?:const|let) (\w+) = |registerFix\((\w+|'\w+')|registerKind\((\w+|'\w+'))/;
const SAVE = /([\w.]+|\))\.(set|update|create|delete|add)\(\s*([^\s,)]*(?:\([^)]*\))?[^\s,)]*)/g;

/** The collection of a path written in a piece of code ("…/payments/${no}" is payments), or ''. */
const collIn = (code) => {
  const m = [...String(code).matchAll(/[`/](?:societies\/\$\{\w+(?:\.\w+)?\}|\$\{S\(\w+\)\}|\$\{\w+\})\/(\w+)/g)].pop();
  if (m) return m[1] === 'stats' ? (/stats\/(\w+)/.exec(code) || ['', 'stats'])[1] : m[1];
  if (/ledgerRef\(/.test(code)) return 'ledger';
  return '';
};

/** { 'file.js function': [collections] } of every function with a save that is watched, or that could not be followed ('?'). */
export function writers(watched) {
  const out = {};
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.js') && x !== 'store.js')) {
    const text = readFileSync(new URL(f, DIR), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''), defs = {};
    let cur = '';
    for (const line of text.split('\n')) {
      const m = TOP.exec(line);
      if (m) cur = m.slice(1).find(Boolean).replace(/'/g, '');
      else if (/^\S/.test(line) && !/^[}\])]/.test(line)) cur = '';
      if (cur) defs[cur] = `${defs[cur] || ''}${line}\n`;
    }
    const refs = {}; // the file's helpers: name => collection
    for (const [n, body] of Object.entries(defs)) for (const m of body.matchAll(/(?:const |, )(\w+) = \([^)]*\) => ((?:db\(\)\.doc|ledger\.ledgerRef)\([^;]*?\))(?=[,;])/g)) refs[m[1] === n ? n : m[1]] = collIn(m[2]);
    for (const [n, body] of Object.entries(defs)) {
      const colls = new Set();
      const follow = (arg, depth = 0) => {
        const own = collIn(arg); if (own) return own;
        const name = (/^\(?(?:await )?([\w$]+)/.exec(arg) || [])[1]; if (!name || depth > 4) return '?';
        if (refs[name]) return refs[name];
        const d = new RegExp(`(?:const |let |, |\\[)${name} = ([^;]*?)(?:;|, \\w+ = |$)`, 'm').exec(body);
        return d ? follow(d[1], depth + 1) : '?';
      };
      for (const m of body.matchAll(SAVE)) {
        const [, on, op, arg] = m;
        // On a transaction or a batch the record is the first word in the brackets; else it is what comes before the dot.
        const inTx = /^(?:tx|t|b|batch|w)$/.test(on), before = on === ')' ? body.slice(Math.max(0, m.index - 200), m.index + 1) : '';
        const place = before ? before.slice(Math.max(before.lastIndexOf('.doc('), before.lastIndexOf('.collection('), before.search(/\w*Ref\([^()]*\)$/))) : on;
        const c = follow(inTx ? arg : before ? (/^\.(?:doc|collection)\(/.test(place) ? place : place.replace(/\($/, '')) : on);
        if (op === 'add' ? watched.includes(c) : watched.includes(c) || (c === '?' && (inTx || /ref/i.test(place) || /^\.doc\(/.test(place)))) colls.add(c);
      }
      if (colls.size) out[`${f} ${n}`] = [...colls].sort();
    }
  }
  return out;
}
