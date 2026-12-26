// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: Errors and slow calls (2.91.2: a part of More > App health, health.js): what went wrong in the app in the last 7 days, faults first. The server groups
// the records (errlog.js adminProblems), so the phone downloads a small summary. Faults are grouped by call and, inside a call, by
// request (the server's record and the page's report of the same reply are one row); refusals (a normal "no" shown to a person) are
// hidden until asked. No names, numbers or anything typed are ever kept here.
import { esc, fmtWhen } from './format.js';
import { $ } from './state.js';
import { run, loading } from './shell.js';
import { causeText, opLabel, secs, callerText } from './adminnav.js';

const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
const chip = (c, cls) => `<span class="chip ${cls}">${esc(c)}</span>`;
const counts = (c) => `${c.d1} today · ${c.d7} in 7 days`;

/** One fault group: the call, how often, why, and each request folded underneath. */
function faultHtml(g) {
  const why = g.causes.length ? `${g.causes.map((c) => causeText(c, '')).join('; ')}${g.pg.length ? ` (code ${g.pg.join(', ')})` : ''}` : 'Seen on the page';
  const req = (q) => `<div class="urow"><span><b>${esc(fmtWhen(q.at))}</b>${q.rid ? ` · request ${esc(q.rid)}` : ''}${q.screen ? ` · screen ${esc(q.screen)}` : ''}
    <br><span class="muted">${esc([callerText(q.caller), q.from.join(' and '), secs(q.ms), q.version ? `version ${q.version}` : '', q.n > 1 ? `${q.n} records` : ''].filter(Boolean).join(' · '))}</span>
    ${q.messages.map((m) => `<br><span class="muted">${esc(m)}</span>`).join('')}</span></div>`;
  return `<details class="card fold prob"><summary><span class="psum"><b class="ph">${esc(opLabel(g.op))}</b> ${chip(`${g.n1} today · ${g.n7} in 7 days`, g.n1 ? 'bad' : 'info')}
    <span class="psub muted">${esc(why)} · last ${esc(fmtWhen(g.last))}${g.screens.length ? ` · screens ${esc(g.screens.join(', '))}` : ''}${g.loads > 1 ? ` · ${g.loads} page loads` : ''}</span></span></summary>
    ${g.requests.map(req).join('')}${g.n7 > g.requests.length ? `<p class="muted">And ${g.n7 - g.requests.length} more.</p>` : ''}</details>`;
}

/** The part's HTML from the server's summary (r: adminProblems). showRefusals: the refusals list is open. */
export function problemsHtml(r, showRefusals = false) {
  const c = r.counts;
  const row = (label, note, v, warn, cls = 'warn') => `<div class="urow"><span><b>${esc(label)}</b><br><span class="muted">${esc(note)}</span></span>${chip(v, warn ? cls : 'ok')}</div>`;
  const slow = r.slow.length ? `<div class="card tbl"><table class="t tight"><thead><tr><th align="left">Call</th><th align="right">Times</th><th align="right">Slowest</th><th align="right">Typical</th></tr></thead><tbody>
    ${r.slow.map((s) => `<tr><td>${esc(opLabel(s.op))}${s.screens.length ? `<br><span class="muted">${esc(s.screens.join(', '))}</span>` : ''}</td><td align="right">${s.n7}</td><td align="right">${esc(secs(s.worst))}</td><td align="right">${esc(secs(s.median))}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">No slow calls in 7 days.</p>';
  const NET = { offline: 'phone offline', timeout: 'network gave up after 15 seconds or more', network: 'connection dropped' };
  return `<p class="muted">What went wrong in the app in the last 7 days, faults first. Names, cellphone and ID numbers and what people typed are never kept here.</p>
    <div class="card">
      ${row('Faults', 'The app broke: an error, a database problem or a timeout. Tell the developer if one keeps coming back.', counts(c.fault), c.fault.d1 > 0, 'bad')}
      ${row(`Slow calls (over ${r.slowMs / 1000} seconds)`, 'It worked, but slowly. Many slow calls warn of timeouts to come.', counts(c.slow), c.slow.d1 > 5)}
      ${row('Network trouble', 'The phone was offline or the network gave up. Usually not the app.', counts(c.network), false)}
      ${row('Refusals', 'A normal "no" shown to the person, such as a wrong code or a slip sent twice.', counts(c.refusal), false)}</div>
    <h2 class="sec">Faults</h2>
    ${r.faults.length ? r.faults.map(faultHtml).join('') : '<div class="card"><p class="msg ok">No faults in 7 days.</p></div>'}
    ${r.loads.length ? `<h2 class="sec">Page loads with more than one fault</h2><div class="card">${r.loads.map((l) => `<div class="urow"><span><b>${esc(fmtWhen(l.at))}</b>${l.screen ? ` · screen ${esc(l.screen)}` : ''}<br><span class="muted">${esc(n(l.n, 'fault', 'faults'))}: ${esc(l.ops.map(opLabel).join(', '))}</span></span></div>`).join('')}</div>` : ''}
    <h2 class="sec">Slow calls</h2>${slow}
    ${r.network.length ? `<h2 class="sec">Network trouble</h2><div class="card">${r.network.map((x) => `<div class="urow"><span>${esc(opLabel(x.op))}<br><span class="muted">${esc(x.kinds.map((k) => NET[k] || k).join(', '))}${x.screens.length ? ` · ${esc(x.screens.join(', '))}` : ''} · last ${esc(fmtWhen(x.last))}</span></span><b>${x.n7}</b></div>`).join('')}</div>` : ''}
    <div class="card"><label class="check"><input type="checkbox" id="pr-ref"${showRefusals ? ' checked' : ''}><span>Show refusals (${c.refusal.d7} in 7 days)</span></label>
    ${showRefusals ? (r.refusals.length ? r.refusals.map((x) => `<div class="urow"><span>${esc(opLabel(x.op))}<br><span class="muted">${esc(x.message)}</span></span><b>${x.n7}</b></div>`).join('') : '<p class="muted">No refusals in 7 days.</p>') : ''}</div>
    <p class="muted">Kept: refusals, slow calls and network trouble for ${r.keep.refusal} days, faults for ${r.keep.fault} days (tidied each night).${r.full ? ' Only the latest 3,000 records of the 7 days are counted.' : ''} Version ${esc(r.version)}.</p>`;
}

/** App health (health.js): loads the summary into box and draws it; Show refusals draws it again. A failed read says so. */
export async function problemsInto(box) {
  box.innerHTML = loading();
  let r;
  try { r = await run('adminProblems', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">${esc(e.message || 'Could not load.')}</p>`; return; }
  let open = false;
  const paint = () => { if (!box.isConnected) return; box.innerHTML = problemsHtml(r, open); $('pr-ref').onchange = () => { open = $('pr-ref').checked; paint(); }; };
  paint();
}
