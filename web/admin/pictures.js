// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Pictures to share on WhatsApp (death notice, contribution progress, thanks; drawn on this phone with cards.js),
// closing a call, the help number, the look, and Tools.
import { db, doc, getDoc, collection, getDocs } from './backend.js';
import { SOCIETY_NAME } from './config.js';
import { setSocietyLook, chooseLook, hasOwnLook, lookPicker, bigWriting } from './ui.js';
import { esc, fmtWhen, R, nameCase } from './format.js';
import { deathNotice, progressCard, thanksCard, thanksAmount, sharePicture, familiesLine } from './cards.js';
import { S, $, sp, full, superAdmin } from './state.js';
import { toast, view, back, backMore, backMoney, twoStep, run, samsungNet, chromeLink, sentToSecond } from './shell.js';
import { callsView, plural } from './calls.js';
import { thanksReady } from './parts.js';
import { recountText } from './robotread.js';
import { rebuildText } from './holds.js';
import { toolsMoreHtml, toolsMoreWire } from './payers.js';

/* ---------- Pictures to share on WhatsApp: death notice and contribution progress (drawn on this phone, cards.js) ---------- */
const MOTTO = () => (S.soc.motto != null ? S.soc.motto : 'Izandla Ziyagezana');
function pictureBox(name, make) {
  return { html: `<div class="card picbox"><img id="pic-img" alt="Picture preview"><button class="btn wa" type="button" id="pic-share">Share on WhatsApp</button><p class="muted">On a computer the picture is downloaded instead.</p></div>`,
    async draw() { const c = await make(); $('pic-img').src = c.toDataURL('image/png'); $('pic-share').onclick = async () => { const r = await sharePicture(await make(), name()); if (r === 'downloaded') toast('Picture saved to Downloads'); }; } };
}
export function deathNoticeView(x) {
  // 2.20.2: names with capitals per word on the pictures, however they were typed (the boxes can still be changed).
  const memberName = nameCase(x.member), person = nameCase(x.certName || x.person);
  const isMain = () => $('dn-w2').checked; // who passed away: a dependant on the member's family list (most often), or the member
  const data = () => ({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), person: $('dn-p').value.trim(), born: $('dn-b').value, died: $('dn-d').value, member: $('dn-m').value.trim(), bp: x.bp, main: isMain(), families: $('dn-f').value.trim() });
  const box = pictureBox(() => 'Death notice ' + $('dn-p').value.trim(), () => deathNotice(data()));
  const main0 = x.role === 'Main member';
  view(`<section>${back('todo', 'Support requests', 'requests')}<h1>Death notice picture</h1><p class="muted">Check the details, then share the picture with the members' group. Nothing here is saved.</p>
    <div class="card"><fieldset class="plain"><legend>Who passed away?</legend>
      <label class="check"><input type="radio" name="dn-w" id="dn-w1" ${main0 ? '' : 'checked'}><span>Someone on the member's family list</span></label>
      <label class="check"><input type="radio" name="dn-w" id="dn-w2" ${main0 ? 'checked' : ''}><span>The member</span></label></fieldset>
    <label for="dn-p">Name of the person who passed away</label><input id="dn-p" value="${esc(person)}">
    <label for="dn-b">Date of birth (optional)</label><input id="dn-b" type="date">
    <label for="dn-d">Date of death</label><input id="dn-d" type="date" value="${esc(String(x.dateOfDeath || '').slice(0, 10))}">
    <div id="dn-mbox"><label for="dn-m">Member</label><input id="dn-m" value="${esc(memberName)}"></div>
    <label for="dn-f">Our thoughts are with …</label><input id="dn-f" value="${esc(familiesLine(main0 ? person : memberName, person))}"></div>
    ${box.html}</section>`);
  let t = 0; const redraw = () => { clearTimeout(t); t = setTimeout(() => box.draw(), 250); };
  const who = () => { $('dn-mbox').classList.toggle('hide', isMain()); $('dn-f').value = familiesLine(isMain() ? $('dn-p').value : $('dn-m').value, $('dn-p').value); redraw(); };
  $('app').querySelectorAll('input').forEach((el) => { el.oninput = redraw; });
  $('dn-w1').onchange = who; $('dn-w2').onchange = who;
  $('dn-mbox').classList.toggle('hide', main0);
  box.draw();
}
export async function progressView(id, collected) {
  let c = null;
  try { c = (await getDoc(doc(db, sp() + '/calls/' + id))).data(); } catch (e) { toast(e.message, 'err'); }
  if (!c) return;
  const site = String(S.soc.memberUrl || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const box = pictureBox(() => `${id} progress`, () => progressCard({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id, person: nameCase(c.person), collected, limit: Number(S.soc.payout || 15000), due: c.open && c.due ? (c.due.toDate ? c.due.toDate() : new Date(c.due)) : null, each: c.amount, site }));
  view(`<section>${backMoney()}<h1>Progress picture</h1><p class="muted">${esc(id)} · for the late ${esc(nameCase(c.person))}. Collected so far: ${R(collected)}.${collected > Number(S.soc.payout || 15000) ? ` That is ${R(collected - Number(S.soc.payout || 15000))} over the ${R(S.soc.payout || 15000)} limit: only admins see this. The picture shows ${R(S.soc.payout || 15000)}.` : ''} Share it to thank members and remind those who have not paid.</p>${box.html}</section>`);
  box.draw();
}
/**
 * Closing a contribution: everyone who still owes it gets a choice, "keep owing" (the default: it stays on their account, with
 * their hold, until they pay it) or "remove" (marked as left, rule 7.2). The server checks again and refuses to close until
 * every member who owes it has a choice; credit pays it for anyone who has enough before that.
 */
export function closeCallView(id) {
  const c = (S.callList || []).find((x) => x.id === id); if (!c) return callsView();
  const owe = S.oweOf ? S.oweOf(c) : [];
  const due = c.due && c.due.toMillis ? c.due.toMillis() : 0, days = due ? Math.floor((Date.now() - due) / 864e5) : 0;
  view(`<section>${backMoney()}<h1>Close ${esc(c.id)}</h1>
    <p class="muted">For the late ${esc(nameCase(c.person))}. ${owe.length ? `<b>${plural(owe.length, 'member')} still ${owe.length === 1 ? 'owes' : 'owe'} it</b>${due ? ` (it was due ${esc(fmtWhen(c.due))}, ${days >= 0 ? plural(days, 'day') + ' ago' : 'not yet'})` : ''}. Choose for each one before closing. Members with enough credit are paid from it first.` : 'Everyone who owes it has paid.'}</p>
    ${owe.length ? `<div class="card"><p><b>Keep owing</b> (the default): it stays on their account, with their hold, until they pay it.<br><b>Remove (rule 7.2)</b>: marked as left; their family is no longer supported.</p>
      <div class="row tools"><button class="btn alt" type="button" data-clall="keep">Keep all owing</button><button class="btn alt" type="button" data-clall="remove">Remove all</button></div>
      <label for="cl-r">Reason for removing (kept on record)</label><input id="cl-r" value="Did not pay within 7 days (rule 7.2)"></div>
      <div class="card" id="cl-list">${owe.map((e) => `<div class="urow cl-row"><span><b>${esc(e.bp)}</b> · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span><select data-cl="${esc(e.bp)}" aria-label="${esc(e.bp)}"><option value="keep">Keep owing</option><option value="remove">Remove (rule 7.2)</option></select></div>`).join('')}</div>
      <p id="cl-sum" class="muted"></p>` : ''}
    ${owe.length ? '<p class="muted">Removing members needs a second admin: a different full admin approves the close in To do, Second admin. Nothing changes until they do.</p>' : ''}
    <button class="btn bad" type="button" id="cl-go">Close ${esc(c.id)}</button></section>`);
  const sum = () => {
    if (!$('cl-sum')) return;
    const v = [...document.querySelectorAll('[data-cl]')].map((x) => x.value), k = v.filter((x) => x === 'keep').length, rm = v.length - k;
    $('cl-sum').textContent = `Keep owing: ${k} · Remove: ${rm}`;
    const b = $('cl-go'); delete b.dataset.armed; b.textContent = rm ? `Close ${c.id} and remove ${plural(rm, 'member')}` : `Close ${c.id}`;
  };
  document.querySelectorAll('[data-clall]').forEach((b) => { b.onclick = () => { document.querySelectorAll('[data-cl]').forEach((x) => { x.value = b.dataset.clall; }); sum(); }; });
  if ($('cl-list')) $('cl-list').onchange = sum; sum();
  $('cl-go').onclick = (ev) => {
    const decisions = Object.fromEntries([...document.querySelectorAll('[data-cl]')].map((x) => [x.dataset.cl, x.value]));
    twoStep(ev.target, () => run('adminCloseCall', { callId: c.id, decisions, others: 'keep', reason: $('cl-r') ? $('cl-r').value : '' }, 'Closing…').then((r) => {
      if (sentToSecond(r)) return callsView();
      toast(`${c.id} closed.${r.kept.length ? ` ${plural(r.kept.length, 'member')} kept owing.` : ''}${r.removed.length ? ` ${plural(r.removed.length, 'member')} removed.` : ''}`); callsView();
    }, (e) => toast(e.message, 'err')));
  };
}
/** A thank-you picture for the members after a support payment. Shows what the family received, never more than the payout limit. */
export async function thanksView(id) {
  let c = null, first = true;
  try {
    const all = (await getDocs(collection(db, sp() + '/calls'))).docs.map((x) => x.data());
    c = all.find((x) => x.id === id);
    const ms = (v) => (v && v.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
    first = !!c && !all.some((x) => x.id !== id && ms(x.openedAt) < ms(c.openedAt));
  } catch (e) { toast(e.message, 'err'); }
  if (!c) return;
  // 2.20.0: only once the family has received everything (the final part, or the one payment). Before, an empty amount showed the limit.
  if (!thanksReady(c)) { toast('The thank-you picture can be made once the family has received the money (after the final part).', 'err'); return callsView(); }
  const limit = Number(S.soc.payout || 15000), amount0 = thanksAmount(c.paidAmount, limit);
  const data = () => ({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id, person: $('th-p').value.trim(), amount: Math.min(Number($('th-a').value) || amount0, limit || Infinity), first: $('th-1').checked, from: $('th-f').value.trim() });
  const box = pictureBox(() => `${id} thank you`, () => thanksCard(data()));
  view(`<section>${backMoney()}<h1>Thank-you picture</h1><p class="muted">To thank the members after a support payment. Share it once the family has received the money. Nothing here is saved.</p>
    <div class="card"><label for="th-p">Name of the person who passed away</label><input id="th-p" value="${esc(nameCase(c.person))}">
    <label for="th-a">Amount the family received (R)</label><input id="th-a" inputmode="numeric" value="${esc(amount0)}"><p class="muted">At most the ${R(limit)} payout limit: anything collected over it is not shown to members.</p>
    <label class="check"><input type="checkbox" id="th-1" ${first ? 'checked' : ''}><span>Our first official support payment</span></label>
    <label for="th-f">From</label><input id="th-f" value="${esc(`the ${S.soc.name || SOCIETY_NAME} admins`)}"></div>${box.html}</section>`);
  let t = 0; $('app').querySelectorAll('.card input').forEach((el) => { el.oninput = el.onchange = () => { clearTimeout(t); t = setTimeout(() => box.draw(), 250); }; });
  box.draw();
}
export function helpCellView() {
  const cur = S.soc.helpCell || '';
  view(`<section>${backMore()}<h1>Help number</h1><div class="card"><p>Members who cannot sign in see a "WhatsApp an admin" button that opens this number. Leave it empty to hide the button.</p>
    <label for="hc-c">WhatsApp number</label><input id="hc-c" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 082 123 4567" value="${esc(cur)}">
    <p class="msg err" id="hc-e" role="alert"></p><button class="btn" type="button" id="hc-go">Save</button></div></section>`);
  $('hc-go').onclick = () => run('adminSetHelpCell', { cell: $('hc-c').value }, 'Saving…').then((r) => { S.soc.helpCell = r.helpCell || null; toast(r.helpCell ? 'Saved' : 'Removed'); helpCellView(); }, (e) => { $('hc-e').textContent = e.message; });
}
export function lookView() {
  view(`<section>${backMore()}<h1>Colours and writing</h1><div class="card"><h2>My colours</h2><p>The look on this phone only. Other admins and members are not changed.</p><div id="lk-mine"></div><button class="mini alt${hasOwnLook() ? '' : ' hide'}" type="button" id="lk-reset" style="margin-top:12px">Use the group's colours</button></div>
    ${full() ? `<div class="card"><h2>The group's colours</h2><p>The colours members and admins see until they choose their own. Every look uses the colours of the logo.</p><div id="lk-pick"></div><p class="msg err" id="lk-e" role="alert"></p></div>` : ''}
    <div class="card"><h2>Writing size</h2><p>Bigger words on this phone only.</p><label class="check"><input type="checkbox" id="lk-big"${bigWriting() ? ' checked' : ''}><span>Bigger writing</span></label></div></section>`);
  $('lk-big').onchange = () => bigWriting($('lk-big').checked);
  lookPicker($('lk-mine'), (l) => { chooseLook(l); $('lk-reset').classList.remove('hide'); });
  $('lk-reset').onclick = () => { chooseLook(''); lookView(); };
  if (full()) lookPicker($('lk-pick'), (l) => run('adminSetLook', { look: l }, 'Saving…').then((r) => { S.soc.look = r.look; setSocietyLook(r.look); toast('Saved'); if (!hasOwnLook()) lookView(); }, (e) => { $('lk-e').textContent = e.message; }), S.soc.look || 'shweshwe');
}
export function toolsView() {
  view(`<section>${backMore()}<h1>Repair tools</h1><div class="card"><p>Rebuild the member list used by the admin screens from the member records.</p><button class="btn alt" type="button" id="t-ro">Rebuild member list</button>
    <p style="margin-top:16px">Check unpaid contributions now (members have 5 days to pay) instead of waiting for the next automatic check.</p><button class="btn alt" type="button" id="t-hold">Check unpaid now</button>
    <h2 style="margin-top:24px">Part payments</h2><p>Count a member's part payments again from their confirmed payments, for example after an undo lost money an earlier payment put towards a contribution. Only part payments change; you see what changes first.</p>
    <label for="t-bp">Member number</label><input id="t-bp" placeholder="BP-0101" autocomplete="off"><button class="btn alt" type="button" id="t-pc">Check part payments</button>
    <div id="t-pr"></div>
    ${superAdmin() ? `<h2 style="margin-top:24px">Past holds</h2><p>Once, after 2.23.0: put the support holds that ended before it back in each member's record, from the activity log, so a death while on hold or less than 72 hours after is stopped. Check first (nothing is saved), then save. It can be run again: nothing is added twice. Super admins only.</p>
    <button class="btn alt" type="button" id="t-hc">Check past holds</button><div id="t-hr"></div>
    <h2 style="margin-top:24px">Credit history</h2><p>Once, after 2.30.0: keep every member's full credit history (money paid ahead, and what it paid). Members used to keep only their last 20 lines. This copies the lines they still have, and puts back older ones from confirmed payments, contributions paid from credit and credit changes. Nobody's credit changes. Check first (nothing is saved), then save. It can be run again: nothing is added twice. Super admins only.</p>
    <button class="btn alt" type="button" id="t-cc">Check credit history</button><div id="t-cr"></div>` : ''}
    ${toolsMoreHtml()}
    ${samsungNet() ? `<p style="margin-top:16px">Open Admin in Chrome instead of the Samsung browser, for example to add it to the home screen from Chrome.</p><a class="btn alt" href="${esc(chromeLink())}">Open Admin in Chrome</a>` : ''}</div></section>`);
  toolsMoreWire(); // 2.26.0: payer register backfill and extra-time settings (super admins, payers.js)
  $('t-ro').onclick = () => run('adminRebuildRoster', {}, 'Rebuilding…').then((r) => toast(`Done: ${r.members} members.`), (e) => toast(e.message, 'err'));
  $('t-hold').onclick = () => run('adminRunHoldCheck', {}, 'Checking…').then((r) => toast(`${r.onHold} member(s) put on hold.`), (e) => toast(e.message, 'err'));
  // 2.23.0: rebuild the past holds (adminRebuildHolds): check (counts only), then save.
  const holdLines = (r) => rebuildText(r).map((l) => `<p>${esc(l)}</p>`).join('');
  if ($('t-hc')) $('t-hc').onclick = () => run('adminRebuildHolds', { dryRun: true }, 'Checking…').then((r) => {
    $('t-hr').innerHTML = `<div class="card">${holdLines(r)}${r.added || r.flagged || r.cleared ? '<button class="btn" type="button" id="t-hs">Save past holds</button>' : ''}</div>`;
    if ($('t-hs')) $('t-hs').onclick = (ev) => twoStep(ev.target, () => run('adminRebuildHolds', {}, 'Saving…')
      .then((x) => { $('t-hr').innerHTML = `<div class="card">${holdLines(x)}</div>`; toast('Saved'); }, (e) => toast(e.message, 'err')));
  }, (e) => toast(e.message, 'err'));
  // 2.30.0: keep the full credit history (adminCreditHistory): check (counts only, no names), then save.
  const creditLines = (r) => [`${r.dryRun ? 'To keep' : 'Kept'}: ${r.copied} lines copied from ${r.members} members' records${r.rebuilt ? `, and ${r.rebuilt} older lines put back for ${r.rebuiltMembers} members` : ''}.`,
    r.members ? 'Nobody\'s credit changes.' : 'Nothing to do: every member\'s credit history is already kept.'].map((l) => `<p>${esc(l)}</p>`).join('');
  if ($('t-cc')) $('t-cc').onclick = () => run('adminCreditHistory', { dryRun: true }, 'Checking…').then((r) => {
    $('t-cr').innerHTML = `<div class="card">${creditLines(r)}${r.members ? '<button class="btn" type="button" id="t-cs">Save credit history</button>' : ''}</div>`;
    if ($('t-cs')) $('t-cs').onclick = (ev) => twoStep(ev.target, () => run('adminCreditHistory', {}, 'Saving…')
      .then((x) => { $('t-cr').innerHTML = `<div class="card">${creditLines(x)}</div>`; toast('Saved'); }, (e) => toast(e.message, 'err')));
  }, (e) => toast(e.message, 'err'));
  // 2.22.4: count part payments again (adminRecountParts): check first, then save what was shown.
  const lines = (r, saved) => recountText(r, saved).map((l) => `<p>${esc(l)}</p>`).join('');
  $('t-pc').onclick = () => run('adminRecountParts', { bp: $('t-bp').value, dryRun: true }, 'Checking…').then((r) => {
    $('t-pr').innerHTML = `<div class="card">${lines(r)}${(r.changes || []).length ? '<button class="btn" type="button" id="t-ps">Save these part payments</button>' : ''}</div>`;
    if ($('t-ps')) $('t-ps').onclick = (ev) => twoStep(ev.target, () => run('adminRecountParts', { bp: r.bp, seen: r.seen }, 'Saving…')
      .then((s) => { $('t-pr').innerHTML = `<div class="card">${lines(s, true)}</div>`; toast('Saved'); }, (e) => toast(e.message, 'err')));
  }, (e) => toast(e.message, 'err'));
}
