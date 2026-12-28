// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Family changes for admins: what the approval cards say about a corrected person, a person put back on the list, the same person on
// another member's list and a person with the member's own name, and the form "Correct relationship or birth date". The words need no
// page or server access, so the unit tests check them (tests/unit/famchange.test.mjs). The server checks everything again (adminfamily.js).
import { esc, fmtDate, fmtWhen } from './format.js';
import { personKey } from './names.js';
import { newbornNoWait, supportedFrom, waitOn, waitSay, dayOf, NEWBORN_DAYS } from './waiting.js';

/** A person's details in words, before and after a correction (the same words as the server's log). */
export const detailsText = (p) => `${p.relationship || 'no relationship'}, ${p.born ? `born ${fmtDate(p.born)}, birth certificate ${p.bornSeen === true ? 'seen' : 'not seen'}` : 'no date of birth'}`;
/** What the card of a correction or a "Put back" says: { title, rows, note }, or null for any other change. */
export function changeCard(x, soc = {}) {
  const p = x.person || {}, sent = [['Asked by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)]];
  if (x.kind === 'correct') {
    const from = (d) => { const e = { ...d, addedAt: x.addedAt, ...(x.alsoOn ? { alsoOn: x.alsoOn } : {}) }; return supportedFrom(e, soc); };
    const a = from(x.was || {}), b = from(p);
    return { title: `Correct: ${p.name}`, rows: [['Member', `${x.bp} · ${x.member}`], ['Was', detailsText(x.was || {})], ['Becomes', detailsText(p)],
      ...(waitOn(soc) && a && a !== b ? [['Supported from', `${fmtDate(b)} (now ${fmtDate(a)})`, 'kvbad']] : []), ...sent],
    note: `The day they were added stays the same. A parent's baby added within ${NEWBORN_DAYS} days of birth does not wait, so look at the birth certificate yourself. A different full admin approves it.` };
  }
  if (x.kind === 'putback') return { title: `Put back: ${p.name}`, rows: [['Member', `${x.bp} · ${x.member}`], ['As', `${p.role === 'next-of-kin' ? 'Next of kin (a dependant if there is a new one)' : 'Dependant'}${p.relationship ? ' · ' + p.relationship : ''}`],
    ['On the list since', fmtDate(x.addedAt) || '(no date)'], ['Taken off', `${fmtDate(x.removedAt) || '(no date)'} by ${x.removedBy || 'an admin'}: ${x.removedWhy || 'no reason'}`], ['Why put back', x.reason], ...sent],
  note: 'Only for a person removed by mistake. They keep the day they were first added, so there is no new waiting period. A death while they were off the list is not supported. A different full admin approves it.' };
  return null;
}
/** A new person who is on another member's list already: this listing waits, also for a baby. [] when not, or no waiting period. */
export const alsoRows = (x, soc = {}) => (x.alsoOn && waitOn(soc) ? [['Also on another list', `Since ${fmtDate(x.alsoOn.since)}, so this listing waits ${waitSay(soc, Date.now(), fmtDate)}${(x.person || {}).born ? '. For a baby of this member: reject this, and use "Move to a parent\'s list" on the other member\'s page' : ''}`, 'kvbad']] : []);
/** No wait for this new person if approved now? A baby on another member's list always waits. */
export const noWaitNow = (x) => newbornNoWait({ ...x.person, addedAt: Date.now(), ...(x.alsoOn ? { alsoOn: x.alsoOn } : {}) });
/** A new person with the member's own name: maybe the member listed twice, maybe a father and son. */
export function sameNameRows(x) {
  const k = personKey((x.person || {}).name);
  return k && k === personKey(x.member) ? [['Same name as the member', 'The main member is not listed on their own list. Approve only if this is another person, such as a parent or child with the same name', 'kvbad']] : [];
}
/** Can this entry under "Removed from the list" be put back? Not one that was merged, moved or replaced (the server's rule). */
export const canPutBack = (p) => !!p && !p.moved && !p.deceasedAt && !p.requestNo && !/^(Merged a person listed twice|Moved to |Replaced by )/.test(String(p.reason || ''));

/** The form "Correct relationship or birth date" in the bottom sheet. Resolves to { relationship, born, bornSeen }, or null. */
export function askCorrectForm(p, rels) {
  return new Promise((resolve) => {
    const old = document.getElementById('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Correct ${esc(p.name)}</h2>
      <p class="muted">The day they were added stays the same (${esc(fmtDate(dayOf(p.addedAt)) || 'no date')}). A different full admin approves it.</p>
      <label for="co-rel">Relationship to the member</label><input id="co-rel" list="co-rels" autocomplete="off" maxlength="40" value="${esc(p.relationship || '')}"><datalist id="co-rels">${rels.map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
      <label for="co-born">Date of birth (only for a baby)</label><input id="co-born" type="date" value="${esc(p.born || '')}" max="${new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10)}">
      <label class="check"><input type="checkbox" id="co-seen"${p.bornSeen === true ? ' checked' : ''}><span>I saw the birth certificate. It shows this member as a parent.</span></label>
      <p class="msg err hide" id="ask-e" role="alert"></p><button type="button" class="btn" id="ask-ok">Send for approval</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); }, val = (id) => d.querySelector(id);
    val('#ask-ok').onclick = () => {
      const v = { relationship: val('#co-rel').value.trim(), born: val('#co-born').value, bornSeen: val('#co-seen').checked };
      if (v.relationship && (v.born || !v.bornSeen)) return done(v);
      val('#ask-e').textContent = v.relationship ? 'Type the date of birth from the birth certificate.' : 'Type how this person is related.'; val('#ask-e').classList.remove('hide');
    };
    val('#ask-no').onclick = () => done(null); d.onclick = (e) => { if (e.target === d) done(null); };
  });
}
