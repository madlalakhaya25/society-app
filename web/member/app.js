// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member site. Reads the member's own data straight from Firestore (fast, no server call);
// anything that changes data goes through a Cloud Function in Johannesburg.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { getAuth, signInWithCustomToken, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFirestore, doc, getDoc, collection, query, where, getDocs, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { SOCIETY_ID } from './config.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const EMU = new URLSearchParams(location.search).has('emu') || location.hostname === '127.0.0.1' || location.hostname === 'localhost';

// On Firebase Hosting the project settings come from /__/firebase/init.json; locally we use the emulators.
const cfg = EMU ? { projectId: 'demo-society', apiKey: 'demo-key' } : await fetch('/__/firebase/init.json').then((r) => r.json());
const app = initializeApp(cfg);
const auth = getAuth(app);
const db = getFirestore(app);
const fns = getFunctions(app, 'africa-south1');
if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
}
await setPersistence(auth, browserSessionPersistence); // shared phones: signing out when the tab closes

const SID = SOCIETY_ID;
let SOC = null, ME = null, NEXT = 'home';

/* ---------- small helpers ---------- */
let ldN = 0;
function busy(on, text) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = text || 'Loading…'; $('loader').classList.toggle('hide', !ldN); }
async function run(name, data, text) {
  busy(true, text);
  try { return (await httpsCallable(fns, name)(data)).data; }
  catch (e) { throw new Error(e.message || 'Could not reach the system. Check your data and try again.'); }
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
  SOC = (await getDoc(doc(db, `societies/${SID}`))).data() || {};
  if (SOC.name) { $('sname').textContent = SOC.name; document.title = SOC.name; }
  return SOC;
}
async function loadMe() {
  const bp = auth.currentUser && auth.currentUser.uid.split(':')[2];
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
  if (!auth.currentUser) return show('signin');
  if (!ME) await loadMe();
  if (!ME) { await signOut(auth); return show('signin'); }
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
    await signInWithCustomToken(auth, r.token);
    $('in-code').value = '';
    ME = null; await needMember(NEXT);
  } catch (e) { fail('e-signin', e); }
};
$('b-popia').onclick = async () => {
  $('e-popia').textContent = '';
  try { await run('acceptPopia', {}, 'Saving…'); ME.popia = { version: SOC.popiaVersion || '1' }; open(NEXT); }
  catch (e) { fail('e-popia', e); }
};

/* ---------- My family ---------- */
function renderFamily() {
  $('fam-who').textContent = `${ME.bp} · ${mask(ME.name + ' ' + ME.surname)}`;
  const hold = ME.onHold && ME.onHold.since;
  $('fam-hold').classList.toggle('hide', !hold);
  if (hold) $('fam-hold').textContent = 'Your family’s support is on hold because a contribution is not paid yet. Pay it to switch your support back on.';
  const people = [{ name: `${ME.name} ${ME.surname}`, role: 'Main member' }].concat(ME.family || []);
  $('fam-list').innerHTML = people.map((p) => `<li><div class="n">${esc(mask(p.name))}${p.requestNo ? '<span class="tag">Request ' + esc(p.requestNo) + '</span>' : ''}</div><div class="r">${esc(p.role === 'next-of-kin' ? 'Next of kin' : p.role === 'Main member' ? 'Main member' : 'Dependant')}${p.relationship ? ' · ' + esc(p.relationship) : ''}</div></li>`).join('')
    + (people.length === 1 ? '<li><div class="r">Only the main member can be supported until the family list is registered.</div></li>' : '');
}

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
    if (Number(SOC.regFee) > 0 && ME.status === 'active' && (ME.regFee || {}).status !== 'paid' && !pending.has('REG')) OWED.push({ no: 'REG', label: 'Once-off registration fee', amount: Number(SOC.regFee) });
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
  const fee = Number(SOC.regFee) > 0 && (ME.regFee || {}).status !== 'paid';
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
onAuthStateChanged(auth, () => { ME = null; });
loadSociety().catch(() => {});
