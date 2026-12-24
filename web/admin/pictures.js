// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Pictures to share on WhatsApp (death notice, contribution progress, Help to finish progress, thanks; drawn on this phone with cards.js),
// closing a call, the help number and the look. 2.41.0: Tools (Repair tools) is Fix the money now (fixmoney.js).
import { db, doc, getDoc, collection, getDocs } from './backend.js';
import { SOCIETY_NAME } from './config.js';
import { setSocietyLook, chooseLook, hasOwnLook, lookPicker, bigWriting, loaderPicker, setSocietyLoader, DEFAULT_LOADER } from './ui.js';
import { esc, fmtWhen, R, nameCase } from './format.js';
import { deathNotice, progressCard, boostProgressCard, boostShown, thanksCard, thanksAmount, sharePicture, familiesLine, familyPaidDay } from './cards.js';
import { S, $, sp, full, superAdmin } from './state.js';
import { toast, view, back, backMore, backMoney, twoStep, run, collectedNow } from './shell.js';
import { callsView, plural } from './calls.js';
import { thanksReady } from './parts.js';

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
  const data = () => ({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), person: $('dn-p').value.trim(), born: $('dn-b').value, died: $('dn-d').value, member: $('dn-m').value.trim(), main: isMain(), families: $('dn-f').value.trim() });
  const box = pictureBox(() => 'Death notice ' + $('dn-p').value.trim(), () => deathNotice(data()));
  const main0 = x.role === 'Main member';
  view(`<section>${S.tab === 'topay' ? back('topay', 'Families to pay') : back('todo', 'Support requests', 'requests')}<h1>Death notice picture</h1><p class="muted">Check the details, then share the picture with the members' group. Nothing here is saved.</p>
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
  if (!c || c.stopped) return;
  const site = String(S.soc.memberUrl || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const box = pictureBox(() => `${id} progress`, () => progressCard({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id, person: nameCase(c.person), collected, limit: Number(S.soc.payout || 15000), due: c.open && c.due ? (c.due.toDate ? c.due.toDate() : new Date(c.due)) : null, each: c.amount, site }));
  view(`<section>${backMoney()}<h1>Progress picture</h1><p class="muted">${esc(id)} · for the late ${esc(nameCase(c.person))}. Collected so far: ${R(collected)}.${collected > Number(S.soc.payout || 15000) ? ` That is ${R(collected - Number(S.soc.payout || 15000))} over the ${R(S.soc.payout || 15000)} limit: only admins see this. The picture shows ${R(S.soc.payout || 15000)}.` : ''} Share it to thank members and remind those who have not paid.</p>${box.html}</section>`);
  box.draw();
}
/**
 * 2.61.0: the Help to finish progress picture for one family (no: the request), from the figures the request card shows (S.boost, the
 * server's adminBoost 'see'). The admin sees how many members helped; the picture never does. Nothing here is saved.
 */
export function boostProgressView(no) {
  const b = ((S.boost || {}).list || []).find((y) => y.no === no);
  if (!b) { toast('Open the request again: Help to finish was not loaded.', 'err'); return; }
  if (b.callStopped) { toast(`${b.callId} was stopped, so there is no picture for it.`, 'err'); return; } // 2.76.0
  const limit = Number(b.limit || S.soc.payout || 15000), collected = b.collected != null ? b.collected : collectedNow(b.callId).amount;
  const sh = boostShown(collected, b.given, limit), person = nameCase(b.person || ((S.callList || []).find((c) => c.id === b.callId) || {}).person || '');
  const box = pictureBox(() => `${b.callId} help to finish`, () => boostProgressCard({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id: b.callId, person, collected, given: b.given, limit, each: b.each, closesAt: b.closesAt, open: b.state === 'open' }));
  view(`<section>${S.tab === 'topay' ? back('topay', 'Families to pay') : back('todo', 'Support requests', 'requests')}<h1>Help to finish picture</h1>
    <p class="muted">${esc(b.callId)} · for the late ${esc(person)}. The family has ${R(sh.has)} of ${R(limit)} so far: ${R(sh.collected)} contributed and ${R(sh.given)} given by ${esc(plural(b.givers || 0, 'member'))}. Only admins see how many helped: the picture shows amounts only.${b.state === 'open' ? ` Share it to thank those who helped and remind members they can still give ${R(b.each)}, their own choice.` : ' Help to finish is closed for this family, so the picture only thanks everyone who helped.'}</p>${box.html}</section>`);
  box.draw();
}
/**
 * Closing a contribution: everyone who still owes it is kept owing (it stays on their account, with their hold, until they pay it).
 * 2.55.6: closing never removes anyone (the server refuses it too). Credit pays it first for anyone who has enough.
 */
export function closeCallView(id) {
  const c = (S.callList || []).find((x) => x.id === id); if (!c) return callsView();
  const owe = S.oweOf ? S.oweOf(c) : [];
  const due = c.due && c.due.toMillis ? c.due.toMillis() : 0, days = due ? Math.floor((Date.now() - due) / 864e5) : 0;
  view(`<section>${backMoney()}<h1>Close ${esc(c.id)}</h1>
    <p class="muted">For the late ${esc(nameCase(c.person))}. ${owe.length ? `<b>${plural(owe.length, 'member')} still ${owe.length === 1 ? 'owes' : 'owe'} it</b>${due ? ` (it was due ${esc(fmtWhen(c.due))}, ${days >= 0 ? plural(days, 'day') + ' ago' : 'not yet'})` : ''}. Members with enough credit are paid from it first.` : 'Everyone who owes it has paid.'}</p>
    ${owe.length ? `<div class="card"><p><b>They are kept owing:</b> it stays on their account, with their hold, until they pay it. Closing does not remove anyone.</p></div>
      <div class="card" id="cl-list">${owe.map((e) => `<div class="urow cl-row"><span><b>${esc(e.bp)}</b> · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span></div>`).join('')}</div>` : ''}
    <button class="btn bad" type="button" id="cl-go">Close ${esc(c.id)}</button></section>`);
  $('cl-go').onclick = (ev) => {
    twoStep(ev.target, () => run('adminCloseCall', { callId: c.id, others: 'keep' }, 'Closing…').then((r) => {
      toast(`${c.id} closed.${r.kept.length ? ` ${plural(r.kept.length, 'member')} kept owing.` : ''}`); callsView();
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
    first = !!c && !all.some((x) => x.id !== id && !x.stopped && ms(x.openedAt) < ms(c.openedAt));
  } catch (e) { toast(e.message, 'err'); }
  if (!c) return;
  // 2.20.0: only once the family has received everything (the final part, or the one payment). Before, an empty amount showed the limit.
  if (!thanksReady(c)) { toast('The thank-you picture can be made once the family has received the money (after the final part).', 'err'); return callsView(); }
  const limit = Number(S.soc.payout || 15000), amount0 = thanksAmount(c.paidAmount, limit);
  // 2.80.0: the request's parts give the day (familyPaidDay); without them a payment in parts is shown with no day.
  let req = null;
  try { req = (await getDoc(doc(db, sp() + '/requests/' + c.requestNo))).data() || null; } catch { /* no day then */ }
  const paid = familyPaidDay(c, req);
  const data = () => ({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id, ...paid, person: $('th-p').value.trim(), amount: Math.min(Number($('th-a').value) || amount0, limit || Infinity), first: $('th-1').checked, from: $('th-f').value.trim() });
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
    ${superAdmin() ? `<div class="card"><h2>Loading picture</h2><p>What members and admins see while a page loads, on both sites. Only a super admin can change it.</p><div id="ld-pick"></div><p class="msg err" id="ld-e" role="alert"></p></div>` : ''}
    <div class="card"><h2>Writing size</h2><p>Bigger words on this phone only.</p><label class="check"><input type="checkbox" id="lk-big"${bigWriting() ? ' checked' : ''}><span>Bigger writing</span></label></div></section>`);
  $('lk-big').onchange = () => bigWriting($('lk-big').checked);
  lookPicker($('lk-mine'), (l) => { chooseLook(l); $('lk-reset').classList.remove('hide'); });
  $('lk-reset').onclick = () => { chooseLook(''); lookView(); };
  if (full()) lookPicker($('lk-pick'), (l) => run('adminSetLook', { look: l }, 'Saving…').then((r) => { S.soc.look = r.look; setSocietyLook(r.look); toast('Saved'); if (!hasOwnLook()) lookView(); }, (e) => { $('lk-e').textContent = e.message; }), S.soc.look || 'shweshwe');
  if (superAdmin()) paintLoaderPicker();
}
/** 2.60.0: the society's loader (super admins only; the server checks too). Phones remember it, so the next loader already uses it. */
function paintLoaderPicker() {
  loaderPicker($('ld-pick'), (l) => { $('ld-e').textContent = ''; run('adminSetLoader', { loader: l }, 'Saving…').then((r) => { S.soc.loader = r.loader; setSocietyLoader(r.loader); toast('Saved'); }, (e) => { $('ld-e').textContent = e.message; paintLoaderPicker(); }); }, S.soc.loader || DEFAULT_LOADER);
}
