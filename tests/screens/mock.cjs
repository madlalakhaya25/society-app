// Fake server for the screens check: answers the page's calls from fixture.js. Reads follow the same rules as lib/reads.js (path, or parent + where/orderBy/limit).
const { docs, actions } = require('./fixture.cjs');
const get = (o, f) => f.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const val = (v) => (v && v.$date ? Date.parse(v.$date) : v);
function read(q) {
  if (q.path) return { exists: !!docs[q.path], data: docs[q.path] || null };
  let rows = Object.entries(docs).filter(([p]) => p.startsWith(q.parent + '/') && p.split('/').length === q.parent.split('/').length + 1).map(([p, d]) => ({ id: p.split('/').pop(), data: d }));
  for (const [f, op, v] of q.where || []) rows = rows.filter((r) => { const x = val(get(r.data, f)); return op === '==' ? x === v : op === 'in' ? v.includes(x) : op === 'array-contains' ? (x || []).includes(v) : op === '>=' ? x >= val(v) : op === '<=' ? x <= val(v) : true; });
  if (q.orderBy) { const [f, dir] = q.orderBy; rows.sort((a, b) => ((val(get(a.data, f)) > val(get(b.data, f)) ? 1 : -1) * (dir === 'desc' ? -1 : 1))); }
  return { docs: rows.slice(0, q.limit || 1000) };
}
const memberActions = { memberSignIn: { token: 'x' }, requestStatus: { no: 'C-0007', status: 'pending', person: 'Sipho Zulu' } };
// 2.22.5: a kept sign-in the server no longer accepts (a new secret code was given since): every read is refused as lib/reads.js
// refuses it, a little late so a tile can be tapped on the way. BP-0990 is made up and is not in the fixture.
const STALE = 'BP-0990';
const tokenBp = (route) => { try { return JSON.parse(Buffer.from(String(route.request().headers()['x-member-token'] || '').split('.')[1], 'base64url').toString()).bp || ''; } catch (e) { return ''; } };
/** What the fake server answers for one action (undefined when the fixture does not know it). */
async function answer(fn, data) {
  if (fn in actions) return typeof actions[fn] === 'function' ? actions[fn](data || {}) : actions[fn];
  if (fn in memberActions) return memberActions[fn];
  return undefined;
}
/**
 * 2.63.1: To do asks adminTodoExtras, one call with what adminAlerts, adminDuplicates and adminTodoMore answer (lib/todoextras.js).
 * one(fn): the answer for one of the three, so a page sees the same as when it asked them one by one.
 */
async function extras(one) {
  const [alerts, dups, more] = [await one('adminAlerts'), await one('adminDuplicates'), await one('adminTodoMore')];
  return { alerts, dups, more };
}
module.exports = async function handle(route, log) {
  const body = JSON.parse(route.request().postData() || '{}');
  const { fn, data } = body;
  let result;
  if (fn === 'read' && tokenBp(route) === STALE) {
    await new Promise((ok) => setTimeout(ok, 800));
    return route.fulfill({ status: 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ error: { code: 'permission-denied', message: 'Missing or insufficient permissions.' } }) });
  }
  if (fn === 'read') result = read(data);
  else if (fn === 'adminTodoExtras' && !(fn in actions)) result = await extras(async (f) => { const r = await answer(f, data); if (r !== undefined) return r; log.push(f); return { ok: true }; });
  else if (fn in actions) result = typeof actions[fn] === 'function' ? await actions[fn](data || {}) : actions[fn];
  else if (fn in memberActions) result = memberActions[fn];
  else { log.push(fn === 'clientIssue' ? 'clientIssue: ' + data.detail : fn); result = { ok: true }; }
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ result }) });
};
module.exports.answer = answer;
module.exports.extras = extras;
