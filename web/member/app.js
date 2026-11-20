// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member site. Everything goes through the society's server, which only ever returns this
// member's own data.
import { call, member, db, doc, getDoc, collection, query, where, getDocs } from './backend.js';
import { SOCIETY_ID } from './config.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SID = SOCIETY_ID;
let SOC = null, ME = null, NEXT = 'home';

/* ---------- small helpers ---------- */
let ldN = 0;
function busy(on, text) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = text || 'Loading…'; $('loader').classList.toggle('hide', !ldN); }
async function run(name, data, text) {
  busy(true, text);
  try { return await call(name, data); }
  finally { busy(false); }
}
function show(v) {
  document.querySelectorAll('section.card').forEach((s) => s.classList.toggle('hide', s.id !== 'v-' + v));
  const h = document.querySelector('#v-' + v + ' h1'); if (h) h.focus();
  window.scrollTo(0, 0);
}
function fail(boxId, e) { $(boxId).textContent = e.message || String(e); }
function today() { return new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10); }
function rid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function mask(name) { // "Sipho Mokoena" -> "Sipho M." so a shoulder-glance shows less
  const p = String(name || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] || '';
}
function readFile(input) {
  return new Promise((ok, bad) => {
    const f = input.files && input.files[0];
    if (!f) return bad(new Error('Please add a photo or PDF.'));
    if (!/^image\/|^application\/pdf$/.test(f.type)) return bad(new Error('Please use a photo or a PDF file.'));
    const shrink = /^image\/(jpeg|png|webp)$/.test(f.type) && f.size > 900e3;
    const r = new FileReader();
    r.onload = () => {
      if (!shrink) return ok({ type: f.type, data: String(r.result).split(',')[1] });
      const img = new Image(); // large phone photos are made smaller before sending (faster on slow data)
      img.onload = () => {
        const k = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok({ type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1] });
      };
      img.onerror = () => bad(new Error('We could not read that photo. Please try another one.'));
      img.src = String(r.result);
    };
    r.onerror = () => bad(new Error('We could not read that file. Please try again.'));
    r.readAsDataURL(f);
  });
}

/* ---------- society and member data ---------- */
async function loadSociety() {
  if (SOC) return SOC;
  if (!member.token) return {}; // the society's details are shown once signed in
  SOC = (await getDoc(doc(db, `societies/${SID}`))).data() || {};
  if (SOC.name) { $('sname').textContent = SOC.name; document.title = SOC.name; document.querySelectorAll('.socname').forEach((e) => { e.textContent = SOC.name; }); }
  return SOC;
}
async function loadMe() {
  const bp = member.bp;
  if (!bp) return null;
  busy(true);
  try {
    await loadSociety();
    ME = (await getDoc(doc(db, `societies/${SID}/members/${bp}`))).data() || null;
    return ME;
  } finally { busy(false); }
}
const popiaOk = () => ME && ME.popia && ME.popia.version === (SOC.popiaVersion || '1');

/** Screens that need a signed-in member go through here: sign in -> privacy -> screen. */
async function needMember(v) {
  NEXT = v;
  if (!member.token) return show('signin');
  if (!ME) await loadMe();
  if (!ME) { member.signOut(); return show('signin'); }
  if (!popiaOk()) return show('popia');
  return open(v);
}
function open(v) {
  if (v === 'family') renderFamily();
  if (v === 'pay') renderPay();
  if (v === 'report') renderReport();
  show(v);
}

/* ---------- sign in and privacy ---------- */
$('b-signin').onclick = async () => {
  $('e-signin').textContent = '';
  try {
    const r = await run('memberSignIn', { sid: SID, bp: $('in-bp').value, cell: $('in-cell').value, code: $('in-code').value }, 'Signing in…');
    member.set(r.token); // kept only until this tab closes (shared phones)
    $('in-code').value = '';
    ME = null; await needMember(NEXT);
  } catch (e) { fail('e-signin', e); }
};
$('b-popia').onclick = async () => {
  $('e-popia').textContent = '';
  if (!$('popia-ok').checked) { $('e-popia').textContent = 'Please tick the box to show you agree.'; return; }
  try { await run('acceptPopia', { agree: true }, 'Saving…'); ME.popia = { version: SOC.popiaVersion || '1' }; open(NEXT); }
  catch (e) { fail('e-popia', e); }
};

/* ---------- My family ---------- */
function renderFamily() {
  $('fam-who').textContent = `${ME.bp} · ${mask(ME.name + ' ' + ME.surname)}`;
  const hold = ME.onHold && ME.onHold.since;
  $('fam-hold').classList.toggle('hide', !hold);
  if (hold) $('fam-hold').textContent = 'Your family’s support is on hold because a contribution is not paid yet. Pay it to switch your support back on.';
  const people = [{ name: `${ME.name} ${ME.surname}`, role: 'Main member' }].concat(ME.family || []);
  renderFamilyForm();
  $('fam-list').innerHTML = people.map((p) => `<li><div class="n">${esc(mask(p.name))}${p.requestNo ? '<span class="tag">Request ' + esc(p.requestNo) + '</span>' : ''}</div><div class="r">${esc(p.role === 'next-of-kin' ? 'Next of kin' : p.role === 'Main member' ? 'Main member' : 'Dependant')}${p.relationship ? ' · ' + esc(p.relationship) : ''}</div></li>`).join('')
    + (people.length === 1 ? '<li><div class="r">Only the main member can be supported until the family list is registered.</div></li>' : '');
}

/** Open: first time, or for 7 days after an admin allows changes (as with the old family form). */
function familyOpen() {
  const live = (ME.family || []).filter((p) => !p.deceasedAt);
  const until = ME.familyOpenUntil && ME.familyOpenUntil.toMillis ? ME.familyOpenUntil.toMillis() : 0;
  return !live.length || until > Date.now();
}
function famRow(i, nok) {
  return `<fieldset class="person" data-row="${i}"><legend>${nok ? 'Next of kin' : 'Person ' + i}</legend>
    <input type="hidden" data-f="role" value="${nok ? 'next-of-kin' : 'dependent'}">
    <div class="field"><label>Name (first names)</label><input type="text" data-f="name"></div>
    <div class="field"><label>Surname</label><input type="text" data-f="surname"></div>
    <div class="field"><label>Relationship to you</label><input type="text" data-f="relationship" list="rels"></div>
    ${nok ? '<div class="field"><label>Cellphone number (optional)</label><input type="tel" inputmode="tel" data-f="cell"></div>' : ''}</fieldset>`;
}
function renderFamilyForm() {
  const open = familyOpen();
  $('fam-open').classList.toggle('hide', !open);
  $('fam-closed').classList.toggle('hide', open);
  $('e-fam').textContent = ''; $('fam-ok').checked = false; $('fr-out').classList.add('hide');
  if (!open) return;
  const live = (ME.family || []).filter((p) => !p.deceasedAt);
  const hasNok = live.some((p) => p.role === 'next-of-kin');
  let n = 0;
  $('fam-rows').innerHTML = (hasNok ? '' : famRow(0, true)) + famRow(++n, false);
  $('fam-more').onclick = () => {
    if (live.length + $('fam-rows').querySelectorAll('.person').length >= 14) { $('e-fam').textContent = 'A family list can have 14 people.'; return; }
    $('fam-rows').insertAdjacentHTML('beforeend', famRow(++n, false));
  };
  const until = ME.familyOpenUntil && ME.familyOpenUntil.toMillis ? ME.familyOpenUntil.toMillis() : 0;
  if (live.length && until) $('fam-open-h').textContent = `You can add people until ${new Date(until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long' })}. People already on your list stay on it.`;
}
$('b-fam').onclick = async () => {
  $('e-fam').textContent = '';
  const people = [...$('fam-rows').querySelectorAll('.person')].map((f) => Object.fromEntries([...f.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value.trim()])))
    .filter((p) => p.name || p.surname || p.relationship);
  if (!people.length) { $('e-fam').textContent = 'Please add at least one person.'; return; }
  if (!$('fam-ok').checked) { $('e-fam').textContent = 'Please tick the box to confirm the information is true.'; return; }
  try {
    const r = await run('memberSaveFamily', { people, confirm: true }, 'Saving your family list…');
    ME = null; await loadMe(); renderFamily();
    $('fam-list').insertAdjacentHTML('beforebegin', `<div class="ok" id="fam-saved">Saved: ${r.added} ${r.added === 1 ? 'person' : 'people'} added. Thank you!</div>`);
    setTimeout(() => $('fam-saved')?.remove(), 6000);
  } catch (e) { fail('e-fam', e); }
};
$('b-fr').onclick = async () => {
  $('e-fr').textContent = ''; $('fr-out').classList.add('hide');
  try {
    await run('memberRequestAddPerson', { name: $('fr-n').value, surname: $('fr-s').value, relationship: $('fr-r').value }, 'Sending…');
    $('fr-out').textContent = 'Sent. An admin will check and add this person.'; $('fr-out').classList.remove('hide');
    $('fr-n').value = ''; $('fr-s').value = ''; $('fr-r').value = '';
  } catch (e) { fail('e-fr', e); }
};

/* ---------- Join ---------- */
$('b-join').onclick = async () => {
  $('e-join').textContent = ''; $('jn-out').classList.add('hide');
  try {
    const r = await run('joinSociety', { sid: SID, name: $('jn-n').value, surname: $('jn-s').value, cell: $('jn-c').value }, 'Saving…');
    $('jn-out').innerHTML = r.already
      ? `You are already a member. Your BP number is <span class="receipt">${esc(r.bp)}</span>. If you do not have your secret code, ask an admin.`
      : `Welcome! Your BP number is <span class="receipt">${esc(r.bp)}</span>. ${r.status === 'waiting' ? 'The main list is full, so you are on the waiting list. An admin will contact you when a place opens.' : 'An admin will send your secret code on WhatsApp. Then you can add your family list here.'} Please keep your BP number.`;
    $('jn-out').classList.remove('hide'); $('b-join').classList.add('hide');
  } catch (e) { fail('e-join', e); }
};

/* ---------- Pay ---------- */
let OWED = [];
async function renderPay() {
  $('pay-done').classList.add('hide'); $('pay-body').classList.remove('hide'); $('e-pay').textContent = '';
  busy(true);
  try {
    const [calls, mine] = await Promise.all([
      getDocs(query(collection(db, `societies/${SID}/calls`), where('open', '==', true))),
      getDocs(query(collection(db, `societies/${SID}/payments`), where('bp', '==', ME.bp))),
    ]);
    const pending = new Set(), pendNos = [];
    mine.docs.forEach((d) => { const p = d.data(); if (p.status === 'to-check') { (p.items || []).forEach((n) => pending.add(n)); pendNos.push(p.no); } });
    OWED = [];
    if (Number(SOC.regFee) > 0 && ME.status === 'active' && (ME.regFee || {}).status !== 'paid' && !pending.has('REG')) {
      const due = (ME.regFee || {}).due, ms = due && due.toMillis ? due.toMillis() : 0;
      const when = ms ? new Date(ms).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      OWED.push({ no: 'REG', label: 'Once-off registration fee' + (when ? (ms < Date.now() ? ` (was due by ${when})` : ` (pay by ${when})`) : ''), amount: Number(SOC.regFee) });
    }
    calls.docs.forEach((d) => { const c = d.data(); if (!(ME.calls || {})[d.id] && !pending.has(d.id) && ME.status === 'active') OWED.push({ no: d.id, label: `Bereavement contribution for the late ${c.person}`, amount: Number(c.amount || SOC.levy) }); });
    $('pay-owed').innerHTML = OWED.length
      ? OWED.map((o, i) => `<label class="check"><input type="checkbox" data-i="${i}" checked><span>${esc(o.label)} <span class="amt">R${esc(o.amount)}</span></span></label>`).join('')
      : '<div class="ok">Nothing to pay right now. Thank you!</div>';
    $('pay-other').innerHTML = (pendNos.length ? `<p class="note">Waiting for an admin to check: ${esc(pendNos.join(', '))}.</p>` : '')
      + ((ME.regFee || {}).status === 'paid' ? '<p class="small">Already paid: Registration fee.</p>' : '');
    const b = SOC.bank || {};
    $('pay-bank').innerHTML = [['Bank', b.bank], ['Account name', b.accountName], ['Account number', b.accountNumber], ['Branch code', b.branchCode], ['Reference', ME.bp]]
      .filter((x) => x[1]).map((x) => `<div class="bk"><span>${esc(x[0])}</span><b>${esc(x[1])}</b></div>`).join('');
    $('pay-date').value = today(); $('pay-date').max = today();
    const sum = () => { $('pay-amt').value = OWED.filter((o, i) => document.querySelector(`#pay-owed input[data-i="${i}"]`)?.checked).reduce((t, o) => t + o.amount, 0) || ''; };
    $('pay-owed').onchange = sum; sum();
    $('pay-steps').classList.toggle('hide', !OWED.length);
  } finally { busy(false); }
}
$('b-pay').onclick = async () => {
  $('e-pay').textContent = '';
  try {
    const items = OWED.filter((o, i) => document.querySelector(`#pay-owed input[data-i="${i}"]`)?.checked).map((o) => o.no);
    if (!items.length) throw new Error('Please tick what you paid for.');
    const file = await readFile($('pay-file'));
    const method = document.querySelector('input[name="pay-how"]:checked').value;
    const r = await run('submitPayment', { rid: rid(), items, amount: Number(String($('pay-amt').value).replace(/[^\d.]/g, '')), paidOn: $('pay-date').value, method, file }, 'Sending your proof of payment…');
    $('pay-body').classList.add('hide');
    $('pay-done').classList.remove('hide');
    $('pay-done').innerHTML = `<div class="ok"><p>Thank you! We received your proof of payment.</p><p class="receipt">${esc(r.payNo)}</p><p>An admin will check it and confirm.</p></div>`;
    $('pay-file').value = '';
  } catch (e) { fail('e-pay', e); }
};

/* ---------- Report a death ---------- */
function renderReport() {
  $('rep-done').classList.add('hide'); $('rep-body').classList.remove('hide'); $('e-report').textContent = '';
  const fee = Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid';
  const closed = SOC.supportOpen === false;
  $('rep-block').classList.toggle('hide', !fee && !closed);
  $('rep-block').textContent = closed ? 'Support is not open yet. Please speak to an admin.' : fee ? `Support is only open to members who have paid the once-off R${SOC.regFee} registration fee. Please pay it first, or speak to an admin.` : '';
  $('rep-form').classList.toggle('hide', fee || closed);
  const people = [{ id: 'main', name: `${ME.name} ${ME.surname}`, role: 'Main member', requestNo: ME.mainRequestNo }].concat(ME.family || []);
  $('rep-person').innerHTML = '<option value="">Choose a person</option>' + people.map((p) => `<option value="${esc(p.id)}" ${p.requestNo ? 'disabled' : ''}>${esc(p.name)}${p.requestNo ? ' (request ' + esc(p.requestNo) + ')' : ''}</option>`).join('');
  $('rep-dod').max = today();
  if (!$('rep-cell').value) $('rep-cell').value = ME.cell || '';
}
$('b-report').onclick = async () => {
  $('e-report').textContent = '';
  try {
    if (!$('rep-person').value) throw new Error('Please choose the person who passed away.');
    const file = await readFile($('rep-file'));
    const r = await run('submitRequest', { rid: rid(), personId: $('rep-person').value, dateOfDeath: $('rep-dod').value, claimant: $('rep-name').value, claimantCell: $('rep-cell').value, consent: $('rep-ok').checked, file }, 'Sending your request…');
    $('rep-body').classList.add('hide');
    $('rep-done').classList.remove('hide');
    $('rep-done').innerHTML = `<div class="ok"><p>Request received. We are sorry for your loss.</p><p class="receipt">${esc(r.requestNo)}</p><p>Please keep your request number. Our admins will check a few details and phone you.</p></div>`;
    ME = null; await loadMe();
  } catch (e) { fail('e-report', e); }
};

/* ---------- No sign-in needed ---------- */
$('b-status').onclick = async () => {
  $('e-status').textContent = ''; $('st-out').classList.add('hide');
  try {
    const r = await run('requestStatus', { sid: SID, no: $('st-no').value, cell: $('st-cell').value }, 'Checking…');
    $('st-out').innerHTML = `<p>Request ${esc(r.no)} for ${esc(mask(r.person))}</p><p>${esc(r.status)}</p>`; $('st-out').classList.remove('hide');
  } catch (e) { fail('e-status', e); }
};
$('b-find').onclick = async () => {
  $('e-find').textContent = ''; $('fd-out').classList.add('hide');
  try {
    const r = await run('findMyNumber', { sid: SID, cell: $('fd-cell').value, surname: $('fd-sur').value }, 'Looking…');
    $('fd-out').innerHTML = r.found.map((x) => `<p>${esc(x.name)}: <span class="receipt">${esc(x.bp)}</span></p>`).join(''); $('fd-out').classList.remove('hide');
  } catch (e) { fail('e-find', e); }
};

/* ---------- navigation ---------- */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-go]'); if (!t) return;
  const v = t.getAttribute('data-go');
  if (['family', 'pay', 'report'].includes(v)) needMember(v).catch((e) => alertBox(e)); else show(v);
});
function alertBox(e) { show('home'); const p = document.createElement('p'); p.className = 'err'; p.textContent = e.message || String(e); $('v-home').prepend(p); setTimeout(() => p.remove(), 6000); }
loadSociety().catch(() => {});
