// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.4, one statement, one list (the owner's order of 26 Dec 2026, release 4): the "Totals and Excel" fold at the bottom of This
// statement (bankgap.js). It is all that is left of the old line by line check (moneycheck.js renderMoney): its duplicate groups, Record,
// Tick all, "Dealt with…" and "Save this check" are gone, because This statement has every line already, with its own buttons.
//   Totals: joining fees and contributions, bank against the app; the money since the society went live; contributions and money paid
//   ahead. Worked out on the server (adminRoster 'reconcile', with the member list), for the saved statement shown (id), or for a file
//   that could not be kept (parsed: read on this phone, compared, never saved).
//   Excel: This statement's lines in its 6 action groups (a saved statement), or the file's lines in the same names (a file not kept).
// Read only: nothing here saves anything.
import { esc, fmtDate, R } from './format.js';
import { ROW_TITLE, HINTS, sectionName } from './bankplaces.js';

/** The columns of the work list (Excel). */
export const WORK_HEAD = Object.freeze(['Group', 'What is wrong', 'Date', 'Bank line or app record', 'Amount (R)', 'BP number', 'Number', 'Why', 'What to do']);

/** Cents as rand for a spreadsheet cell ("75.00", "-400.00"). */
const cell = (c) => (Math.round(Number(c) || 0) / 100).toFixed(2);
/**
 * This statement as a work list (pure): one row for every line of every group, in the order of the page (the 6 action groups, then
 * Explained), with the hint of the old check ("Paid twice?", "Odd amount") on its row. todo: the words a group says (todoWords).
 */
export function gapWorklist(g, todo = (t) => t) {
  const order = ['waiting', 'unrecorded', 'unknown', 'joinFees', 'parked', 'certain', 'likely', 'differs', 'dateFar', 'notSeen', 'undone', 'notSaved', 'outBank', 'outApp', 'app', 'timing', 'spare', 'short', 'fees', 'joinDone', 'paired', 'noted'];
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  const groups = [...((g && g.groups) || [])].sort((a, b) => rank(a.id) - rank(b.id));
  return groups.flatMap((x) => x.rows.map((r) => [sectionName(x.id), [ROW_TITLE[x.id] || x.title, r.hint && HINTS[r.hint] ? HINTS[r.hint][0] : ''].filter(Boolean).join(' · '),
    r.d || '', r.desc || '', cell(r.amount), r.bp || ((r.join || {}).bps || []).join(' '), (r.refs || []).join(' '), r.why || '', todo(r.todo || x.todo || '')]));
}
/** The old check's groups (reconcile.js) under This statement's names, for a file that could not be kept: [group, what is wrong]. */
export const FILE_GROUPS = Object.freeze([
  ['W', 'Confirm', ROW_TITLE.waiting], ['A', 'Say who paid', ROW_TITLE.unrecorded], ['B', 'Say who paid', `${ROW_TITLE.unrecorded} · ${HINTS.twice[0]}`],
  ['C', 'Say who paid', ROW_TITLE.unknown], ['D', 'Say who paid', `${ROW_TITLE.unrecorded} · ${HINTS.odd[0]}`], ['E', 'Put right', ROW_TITLE.notSeen], ['S', 'Explained', ROW_TITLE.noted],
]);
/** A file that could not be kept, as a work list (pure): the same columns, from the server's comparison (reconcile.js groups). */
export function fileWorklist(res) {
  const g = (res && res.groups) || {};
  return FILE_GROUPS.flatMap(([k, group, what]) => (g[k] || []).map((x) => [group, what, x.date || '', x.line || '', (Math.round(Number(x.amount || 0) * 100) / 100).toFixed(2), x.bp || '', (x.nos || []).join(' '), x.have ? `The app has: ${x.have}` : '', x.todo || '']));
}

const nw = (t) => `<span class="nw">${esc(t)}</span>`;
const row = (label, val, extra = '') => `<div class="urow"><span>${label}</span><span><b>${val}</b>${extra}</span></div>`;
/** "Matches", or which side has more (a chip). */
const diff = (bank, app) => { const d = Math.round((bank - app) * 100) / 100; return d === 0 ? ' <span class="chip ok">Matches</span>' : ` <span class="chip ${d > 0 ? 'warn' : 'bad'}">${d > 0 ? `Bank has ${R(d)} more` : `App has ${R(-d)} more`}</span>`; };

/**
 * The totals (pure HTML), in the society's words (never cover, claim, advance or calls): res is reconcile.js's answer (totals, cover,
 * counts), fig the money figures it used (regFee, the last contributions, money paid ahead).
 */
export function totalsHtml(res, fig = {}) {
  const t = res.totals, c = res.cover, contrib = (fig.calls || []).slice(-3), a = fig.advance;
  const notIn = Math.round((t.bankContrib - t.appCalls - t.appAdvance - t.adminCredit) * 100) / 100;
  return `<div class="card">${row('Period', `${nw(fmtDate(res.from))} to ${nw(fmtDate(res.to))}`)}${row(`Balance when the society went live (${esc(fmtDate(c.coverFrom))})`, R(c.balanceAtCover))}${row('Balance now', R(c.closing))}${row('Lines read', res.counts.lines)}
      ${res.counts.unread ? `<p class="msg err">${res.counts.unread} line(s) could not be read exactly. Check the totals against the statement.</p>` : ''}</div>
    <details class="card fold"><summary><h2>Money in: bank against the app</h2></summary>
      ${row('Joining fees', `Bank ${R(t.bankFees)} · App ${R(t.appFees)}`, diff(t.bankFees, t.appFees))}
      ${row('Contributions (with paid ahead)', `Bank ${R(t.bankContrib)} · App ${R(t.appContrib)}`, diff(t.bankContrib, t.appContrib))}
      ${row('Everything received', `Bank ${R(t.bankIn)} · App ${R(t.appPaid + t.adminCredit)}`, diff(t.bankIn, t.appPaid + t.adminCredit))}
      <p class="muted">The app side is its confirmed payments plus ${R(t.adminCredit)} that admins added as money paid ahead. A bank line that is the joining fee (${R(fig.regFee || 0)}, or ${R((fig.regFee || 0) + 5)} for a cash deposit) counts as a joining fee; everything else counts as contributions. ${t.unrecorded >= 0 ? `In the bank but not in the app: <b>${R(t.unrecorded)}</b>.` : `The app has <b>${R(-t.unrecorded)}</b> more than the bank.`}</p></details>
    <details class="card fold"><summary><h2>Since going live <small class="muted nw">${esc(fmtDate(c.coverFrom))}</small></h2></summary>
      ${row('Balance when the society went live', R(c.balanceAtCover), ' <span class="muted">money from before then</span>')}
      ${row('Joining fees in', R(c.feeAfter))}${row('Contributions in', R(c.contribAfter))}
      ${row('Money out', R(c.outAfter))}${row('Bank charges', R(c.feesAfter))}${row('Balance now', R(c.closing))}
      ${c.outLines.length ? `<details><summary>Money out (${c.outLines.length})</summary>${c.outLines.map((x) => `<p class="muted mcout">${esc(fmtDate(x.date))} · ${esc(x.desc)} · <b>${R(x.amount)}</b></p>`).join('')}</details>` : ''}</details>
    <details class="card fold"><summary><h2>Contributions and money paid ahead</h2></summary>
      ${contrib.length ? contrib.map((x) => row(`${esc(x.id)}${x.open ? ' (open)' : ''}`, `${x.paid + x.fromCredit} member${x.paid + x.fromCredit === 1 ? '' : 's'} · ${R(x.amount * (x.paid + x.fromCredit))}`, ` <span class="muted">${x.paid} paid, ${x.fromCredit} from money paid ahead</span>`)).join('') : '<p class="muted">No contributions yet.</p>'}
      ${row('Contribution money in the bank', R(t.bankContrib))}
      ${row('= Paid straight to contributions', R(t.appCalls))}${row('+ Money paid ahead (by members, and added by admins)', R(t.appAdvance + t.adminCredit))}
      ${row('+ Not in the app', R(notIn))}
      ${a ? `${row('Money paid ahead, all time', R(a.receivedMember + a.receivedAdmin + (a.helpBack || 0) - a.removed - (a.helped || 0)))}${a.early ? row('− Kept for Help to finish (early help)', R(a.early)) : ''}${row('− Used on contributions', R(a.used))}${row('= Still held for members', R(a.left + a.leftReturn), a.balanced ? '' : ' <span class="chip bad">Money paid ahead records differ</span>')}` : ''}</details>`;
}

/**
 * What to do when a statement cannot be kept (pure HTML): why (the server's words, never the line's words), the steps, and that the
 * totals and the work list below come from this file only. Shown at the top of This statement.
 */
export const notKeptHtml = (why, warn) => `<div class="card warnbox" role="alert"><h2 class="hic">${warn}The statement was not kept</h2><p>${esc(why)}</p>
  <p><b>What to do</b></p><ol class="steps"><li>Download the statement from Capitec again. The CSV file is best: it is read exactly.</li><li>Check that no page or day is missing, and that it starts where the last statement ended.</li><li>Upload it here again.</li></ol>
  <p class="muted">Nothing was saved. Until it is kept, the list above is the last statement that was kept. This file's totals and its work list (Excel) are under Totals and Excel.</p></div>`;
