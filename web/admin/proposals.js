// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0: Claude proposes a fix; a full admin accepts it (A), a different full admin opens the proof and confirms it (B). The rules are the
// server's (lib/adminproposals.js). 2.93.1: every yes, turn down and take back is in Approvals (approvals.js).
// 2.106.0 (WO-12c): Claude's proposals is no page of its own any more, only this part of More > Society settings: the switch, each kind's
// switch, today's counts and the limits. Full admins read them; only a super admin switches (the server checks). What Claude did, with Put
// back, is on Bank and app (claudedid.js). Old links to the page open this part (adminnav.js moved).
// 2.87.1: super admins can switch on the clean-up limits (higher limits for at most 30 days; they end by themselves), and a kind may have
// its own limits. 2.91.7: the switch lists only the kinds Claude may still propose (the server sends them).
import { esc, fmtWhen, fmtDate, R } from './format.js';
import { $, superAdmin } from './state.js';
import { loading, run, toast, twoStep, readFailed } from './shell.js';

/** Reads the switch and the limits into the fold's box ($('qp')), drawn again after a save. */
export async function claudeSettings() {
  const box = $('qp'); if (!box) return;
  if (!box.innerHTML) box.innerHTML = loading();
  let o;
  try { o = await run('adminProposals', {}, false); } catch (e) { readFailed(box, e, claudeSettings); return; }
  if ($('qp')) paint(o || {});
}

function paint(o) {
  const caps = o.caps || {}, today = o.today || {};
  $('qp').innerHTML = `<p class="muted">Claude only proposes; admins say yes or no in Approvals. Only "Undo money that should not count" takes money off a member; they see the payment as undone, and why.</p>
    ${switchHtml(o)}
    <p class="muted">Today: ${Number(today.made || 0)} of ${Number(caps.made || 100)} made, ${esc(R(today.confirmed || 0))} of ${esc(R(caps.day || 2000))} confirmed. At most ${esc(R(caps.each || 500))} a proposal, ${Number(caps.waiting || 100)} waiting.${ownCapsText(o)}</p>
    <div class="mlinks"><button class="link inl" type="button" data-go="inbox">Open Approvals</button><button class="link inl" type="button" data-go="bankgap" data-tab="did">What Claude did</button></div>`;
  wire();
}

/** 2.87.1: the kinds with their own limits (setting a method), counted apart from the others. */
function ownCapsText(o) {
  const own = (o.caps || {}).own || {}, by = (o.today || {}).madeBy || {}, label = (k) => (k === 'setMethod' ? 'Setting a method' : ((o.kinds || []).find((x) => x.kind === k) || {}).label || k);
  return Object.entries(own).map(([k, c]) => ` ${esc(label(k))}, counted on its own: ${Number(by[k] || 0)} of ${Number(c.made || 0)} made today, at most ${Number(c.waiting || 0)} waiting.`).join('');
}

/** 2.87.1: the clean-up limits, next to the switch (super admins switch them; they end by themselves). */
function cleanupHtml(o) {
  const c = o.cleanup || {};
  const state = c.on ? `<p><span class="chip info">Clean-up limits on until ${esc(fmtDate(c.until))}</span>${c.by ? ` <small class="muted">by ${esc(c.by)}${c.at ? `, ${esc(fmtWhen(c.at))}` : ''}</small>` : ''}</p>`
    : '<p class="muted">Clean-up limits: off (the normal limits).</p>';
  const help = '<p class="muted">For the clean-up and balancing: 300 waiting and 300 made a day (500 and 500 for setting a method). R500 a proposal and R2,000 a day stay. They go back to normal by themselves at the end.</p>';
  if (!superAdmin()) return state;
  return `${state}${help}${c.on ? '<button class="btn alt" type="button" id="qp-cleanup" data-on="">Back to the normal limits now</button>'
    : `<label for="qp-cdays">For how many days (1 to ${Number(c.days || 30)})</label><input id="qp-cdays" type="number" min="1" max="${Number(c.days || 30)}" value="${Number(c.days || 30)}" inputmode="numeric"><button class="btn alt" type="button" id="qp-cleanup" data-on="1">Switch the clean-up limits on</button>`}`;
}

/** The switch: super admins only (off needs a reason, and waiting ones are frozen). */
function switchHtml(o) {
  const sw = o.sw || {};
  const state = o.on ? '<span class="chip ok">On</span>' : '<span class="chip warn">Off</span>';
  const kinds = (o.kinds || []).map((k) => `<p>${esc(k.label)}${k.changes === 'records' ? ' <small class="muted">(no money moves)</small>' : ''} ${k.on ? '<span class="chip ok">On</span>' : '<span class="chip warn">Off</span>'}${(sw.kinds || {})[k.kind] && sw.kinds[k.kind].auto ? ` <small class="muted">switched off by itself: ${esc(sw.kinds[k.kind].why || '')}</small>` : ''}${superAdmin() ? ` <button class="btn alt sm" type="button" data-qpkind="${esc(k.kind)}" data-on="${k.on ? '' : '1'}">${k.on ? 'Switch off' : 'Switch on'}</button>` : ''}</p>`).join('');
  return `<p><b>Claude's proposals</b> ${state}</p>
    ${sw.by ? `<p class="muted">${o.on ? 'Switched on' : 'Switched off'} by ${esc(sw.by)}${sw.at ? `, ${esc(fmtWhen(sw.at))}` : ''}${sw.why ? `. Why: ${esc(sw.why)}` : ''}</p>` : ''}
    ${kinds}
    ${cleanupHtml(o)}
    ${superAdmin() ? `<label for="qp-why">Why (to switch off)</label><input id="qp-why" maxlength="160" autocomplete="off"><button class="btn alt" type="button" id="qp-onoff" data-on="${o.on ? '' : '1'}">${o.on ? "Switch Claude's proposals off" : "Switch Claude's proposals on"}</button>` : '<p class="muted">A super admin switches this on or off.</p>'}`;
}

const again = () => claudeSettings();
const failed = (e) => toast(e);

function wire() {
  const box = $('qp');
  const onoff = $('qp-onoff');
  if (onoff) onoff.onclick = () => {
    const on = !!onoff.dataset.on, why = ($('qp-why').value || '').trim();
    if (!on && why.length < 3) { $('qp-why').focus(); return toast('Say why (it is kept in the log).', 'hint'); }
    twoStep(onoff, () => run('adminProposalSwitch', { on, reason: why }, 'Saving…').then(() => { toast(on ? 'Switched on' : 'Switched off. Waiting ones are frozen.', 'done'); again(); }, failed));
  };
  const cleanup = $('qp-cleanup');
  if (cleanup) cleanup.onclick = () => {
    const on = !!cleanup.dataset.on, days = on ? Number(($('qp-cdays') || {}).value || 30) : undefined;
    if (on && !(Number.isInteger(days) && days >= 1 && days <= 30)) return toast('Choose 1 to 30 days.', 'hint');
    twoStep(cleanup, () => run('adminProposalSwitch', { cleanup: on, ...(on ? { days } : {}) }, 'Saving…').then(() => { toast(on ? 'Clean-up limits on. They end by themselves.' : 'Back to the normal limits.', 'done'); again(); }, failed));
  };
  box.querySelectorAll('[data-qpkind]').forEach((b) => {
    b.onclick = () => {
      const on = !!b.dataset.on, why = (($('qp-why') || {}).value || '').trim();
      if (!on && why.length < 3) { if ($('qp-why')) $('qp-why').focus(); return toast('Say why (it is kept in the log).', 'hint'); }
      twoStep(b, () => run('adminProposalSwitch', { on, kind: b.dataset.qpkind, reason: why }, 'Saving…').then(() => { toast(on ? 'Switched on' : 'Switched off', 'done'); again(); }, failed));
    };
  });
}
