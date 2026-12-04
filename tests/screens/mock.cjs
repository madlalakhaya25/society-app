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
module.exports = async function handle(route, log) {
  const body = JSON.parse(route.request().postData() || '{}');
  const { fn, data } = body;
  let result;
  if (fn === 'read') result = read(data);
  else if (fn in actions) result = typeof actions[fn] === 'function' ? await actions[fn](data || {}) : actions[fn];
  else if (fn in memberActions) result = memberActions[fn];
  else { log.push(fn === 'clientIssue' ? 'clientIssue: ' + data.detail : fn); result = { ok: true }; }
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ result }) });
};
