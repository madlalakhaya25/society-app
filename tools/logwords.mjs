// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: writes supabase/functions/api/lib/logwords.js, the words the problems list keeps when it takes names out of a refusal
// (errlog.js scrub). They are the capitalised words the server's own code uses (comments left out), so a word of ours stays and a
// person's name ("Thandi is already on your family list") becomes "…". Run it again when new messages are added (a unit test says
// when the list is out of date); a word missing from the list only shows as "…", which is the safe side.
//   node tools/logwords.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('../supabase/functions/api/lib/', import.meta.url);
/** Every capitalised word of 3 or more letters in the server's code, comments left out. */
export function serverWords() {
  const words = new Set();
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.js') && x !== 'logwords.js')) {
    const src = readFileSync(new URL(f, DIR), 'utf8').split('\n').map((l) => l.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/\s.*$/, '')).join('\n');
    for (const m of src.matchAll(/\b[A-Z][a-z]{2,}\b/g)) words.add(m[0]);
  }
  return [...words].sort();
}
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const list = serverWords();
  const lines = [];
  for (let i = 0, line = ''; i <= list.length; i++) {
    if (i === list.length || line.length + list[i].length > 120) { lines.push(`  '${line.trim()}',`); line = ''; if (i === list.length) break; }
    line += list[i] + ' ';
  }
  writeFileSync(new URL('logwords.js', DIR), `// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: written by tools/logwords.mjs (do not edit by hand). The capitalised words of the server's own messages: the problems list
// keeps these and takes out any other capitalised word, which may be a person's name (errlog.js scrub).
export const WORDS = new Set([
${lines.join('\n')}
].join(' ').split(' '));
`);
  console.log(`${list.length} words`);
}
