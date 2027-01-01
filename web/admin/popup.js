// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.96.0: one pop-up message for the whole admin site (the owner's choice of 26 Dec 2026, the navy card). Before there were three: a
// strip over the logo that went away by itself even for a failure (toast), the Undo bar and the "Not saved" note. Now each is the same
// card, at the bottom above the menu (on the right on a computer), told apart by its icon and words as well as its colour:
//   done     a finished action                    a tick, green
//   sent     it waits for a different admin       a paper plane, light blue
//   hint     what to do first; nothing was done   a hand, gold
//   problem  it did not work                      a warning sign (no signal: its own icon), soft red
// done, sent and hint go away by themselves. A problem, and "a different admin must confirm" on a decision, stay until closed. The Undo
// card (5 seconds, todo.js queueUndo) has a clock: nothing is saved yet, so it never has the tick. A small message never takes away an
// Undo or an open problem: it is shown under them. The words and the rules are pure (the unit tests check them); the page part is below.
import { esc } from './format.js';
import { icon } from './ui.js';
import { beadSign } from './beads.js';

export const KINDS = ['done', 'sent', 'hint', 'problem'];
const ICON = { done: 'check', sent: 'send', hint: 'hand', problem: 'warn', wait: 'clock', nosignal: 'nosignal' };

/* ---------- which kind (pure) ---------- */
const PROBLEM = /^(?:not (?:saved|done|sent)\b|could not\b|cannot\b|something went wrong|we could not reach|no answer from the server)|\bnot (?:done|recorded|sent)\b/i;
const SENT = /^(?:sent\b|asked\. a different)|\b(?:a|for a) (?:different|second) (?:full )?admin\b|\banother admin \(not you\)/i;
const HINT = /^(?:tick|choose|type|say|write|add the|fill in at|enter|open|only|pick|speak|it is already|already|nothing|new items|no )\b/i;
const DONE = /^(?:done|kept|marked|moved|switched|forgotten|dismissed|copied|downloaded|viewing)\b|\b(?:saved|confirmed|approved|rejected|removed|recorded|undone|restored|changed|deleted|added|moved|put back|taken (?:off|back)|closed|stopped|linked|withdrawn|parked|unparked|corrected|tied|turned down|booked|set aside)\b/i;
/** The kind the words say for certain, or '' (then the call must say it itself: a unit test checks every call). */
export function wordsKind(m) {
  const t = String(m || '').trim();
  return PROBLEM.test(t) ? 'problem' : SENT.test(t) ? 'sent' : HINT.test(t) ? 'hint' : DONE.test(t) ? 'done' : '';
}
/** The kind of a message without one. Words that say nothing for certain are never "done": a failure must not look finished. */
export const kindOf = (m) => wordsKind(m) || 'hint';

/** The two-admin rule is how the app works, not a failure: never red. */
export const TWO_ADMIN = /\ba different (?:full )?(?:admin|owner) must\b/i;

/* ---------- the words: a bold line and a smaller second line (pure) ---------- */
const LONG = 64; // a bold line is at most about two lines on the smallest phone
const HEAD = { done: 'Done', sent: 'Sent to a second admin', hint: 'Before you go on', problem: 'Not done' };
const LEAD = /^((?:not (?:saved|done|sent)|saved|done|sent|paid|stopped|started|possible (?:double|duplicate))): (.+)$/is;
const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const noDot = (t) => t.replace(/\.$/, '');
/**
 * { title, sub }. A line break in the message is where the second line starts; else the first sentence is the bold line ("Not saved: …"
 * splits at its colon). A first sentence too long to be bold goes under a short heading, whole: no word is ever left out.
 */
export function popWords(m, kind = kindOf(m)) {
  const t = String(m == null ? '' : m).trim(), nl = t.indexOf('\n');
  if (nl > 0) return { title: noDot(t.slice(0, nl).trim()), sub: t.slice(nl + 1).trim() };
  const c = t.match(LEAD);
  if (c) return { title: c[1], sub: upper(c[2]) };
  const s = t.match(/^(.+?[.!?])\s+(?=["“(]?[A-Z0-9])([\s\S]+)$/), first = s ? s[1] : t;
  if (noDot(first).length <= LONG) return { title: noDot(first), sub: s ? s[2] : '' };
  return { title: TWO_ADMIN.test(t) ? 'For a different admin' : HEAD[kind], sub: t };
}
/** How long a message stays, in milliseconds: at least 4 seconds, longer for more words (about 14 letters a second, plus finding it). */
export const popTime = (t) => Math.max(4000, 2000 + String(t || '').length * 70);

/* ---------- a failure (pure) ---------- */
// Reads besides todowaves.js onlyReads (kept there as they are: that list also decides which answers are used again).
const MORE_READS = new Set(['adminLedger', 'adminPopiaStats', 'adminPayers', 'adminTopUps']);
/** A server call that saves nothing: a plain read, or a check that only says what would change (dry, dryRun). */
export const savesNothing = (name, data, onlyReads = () => false) => name === 'read' || onlyReads(name, data) || MORE_READS.has(name) || !!(data && (data.dry === true || data.dryRun === true));
const UNREACHED = 'We could not reach the system. Please check your internet connection and try again.';
const CHECK = 'It may already be saved. Check before you try again.';
/**
 * A failed call as a pop-up: { kind, title, sub, icon, stay, again }. e: the error (shell.js run: network, status, read).
 * The server keeps no repeat key for admin calls (only member.js once, for members), so a call that did not come back may have been
 * saved. "Try again" is therefore offered only when nothing reached us back AND the call only reads; any other says to check first.
 */
export function failWords(e, { canAgain = false, about = '' } = {}) {
  const check = about ? `${about}: it may already be saved. Check before you try again.` : CHECK;
  const m = String((e && e.message) || e || 'Something went wrong.'), err = e && typeof e === 'object' ? e : {};
  if (err.network && !err.status) {
    return err.read ? { kind: 'problem', title: 'We could not reach the system', sub: 'It did not load. Check your data or Wi-Fi.', icon: 'nosignal', stay: true, again: !!canAgain, load: true }
      : { kind: 'problem', title: 'We could not reach the system', sub: check, icon: 'nosignal', stay: true, again: false };
  }
  // Something broke on the server while saving: nobody knows how far it got.
  if (!err.read && /^Something went wrong on our side/.test(m)) return { kind: 'problem', title: 'Something went wrong on our side', sub: check, icon: '', stay: true, again: false };
  const kind = TWO_ADMIN.test(m) ? 'hint' : 'problem';
  return { kind, ...popWords(reachWords(m), kind), icon: m.includes(UNREACHED) ? 'nosignal' : '', stay: true, again: false };
}
/** A failure told inside a longer message (several payments at once): never "try again", because that one may be saved. */
export const reachWords = (t) => String(t || '').replaceAll(UNREACHED, 'no answer from the server. Check before you try again.');

/* ---------- what is shown together (pure) ---------- */
/**
 * The cards after one more: list of { id, slot: 'stay' | 'undo' | 'small', kind, title, sub }. Only a small message takes the place of a
 * small message, and only an Undo that of an Undo. The same problem again replaces itself. The newest is always nearest the thumb,
 * under the problems and the Undo. No open problem is ever dropped: shownOf says which are on the screen.
 * A list that did not load (load) comes right after a save with no answer; it never hides "It may already be saved".
 */
export function stackWith(list, card) {
  const same = (x) => x.slot === card.slot && (card.slot !== 'stay' || (x.title === card.title && x.sub === card.sub));
  const all = [...list.filter((x) => !same(x)), card], of = (s) => all.filter((x) => x.slot === s);
  const stay = of('stay');
  return [...stay.filter((x) => x.load), ...stay.filter((x) => !x.load), ...of('undo'), ...of('small')];
}
/**
 * What is on the screen of all that is open: { cards, more, label }. Only the newest open problem is shown in full, so the page's own
 * buttons stay free; label is the button on its card that opens the others (open: they are all shown now), '' when there are none.
 */
export function shownOf(list, open = false) {
  const stay = list.filter((x) => x.slot === 'stay'), rest = stay.slice(0, -1);
  if (!rest.length) return { cards: list, more: 0, label: '' };
  if (open) return { cards: list, more: rest.length, label: 'Show only the newest' };
  const word = rest.every((x) => x.kind === 'problem') ? 'problem' : 'message';
  return { cards: list.filter((x) => !rest.includes(x)), more: rest.length, label: `${rest.length} more ${word}${rest.length === 1 ? '' : 's'}` };
}
/**
 * The extra height at the end of the page, so that everything on it can be scrolled clear of the cards. All in pixels on the screen:
 * cards: the upper edge of the cards (null: none at the bottom); low: the lower edge of the screen; pad: what the page keeps free at its
 * end already (the menu); end: where the page's content ends now; scrolled: how far down it is; had: the height given now. It only
 * shrinks as far as nobody sees: taking away what is on the screen would make the page jump, so that goes when they scroll up.
 */
export function roomOf({ cards, low, pad = 0, end, scrolled = 0, had = 0, gap = 12 }) {
  const need = cards == null || end + scrolled <= cards - gap ? 0 : low - pad - cards + gap;
  return Math.max(0, Math.ceil(need), Math.min(had, Math.ceil(low - pad - end)));
}
const within = (x, y) => (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
/**
 * What a press means just after the cards changed: 'card' on one that did not move (steady); 'nothing' where a card was just before
 * (the second tap of two, or one meant for a card that has moved: it must not reach a button of the page under it); else 'page'.
 * grip: the press is on the grip of a slider (todo.js swipe). A tap there does nothing, only a full slide does, so it always counts:
 * after Undo the payment is back where the card was, and sliding again at once must work.
 */
export const pressOn = (x, y, before, steady, grip = false) => (steady.some(within(x, y)) ? 'card' : !grip && before.some(within(x, y)) ? 'nothing' : 'page');
/** Only the place of a card with a button is guarded: nobody taps twice on one without, and what it uncovers must work at once. */
export const guarded = (list) => list.filter((s) => s.button);
/**
 * Where the cards go, so they never cover the menu, a bar of buttons or a dialog: { bottom } (the cards' lower edge, from the top of
 * the screen) or { top }, and room (their greatest height). from, to: the part of the screen that can be used (under the header, above
 * the keyboard). blocks: [{ top, bottom, dialog }], what lies under them. They go up past each block they would cover; when there is no
 * room above a tall dialog they go to the top of the screen, away from its buttons.
 */
export function placeOf({ height, from, to, blocks = [], gap = 12 }) {
  let bottom = to - gap, moved = true;
  while (moved) {
    moved = false;
    for (const b of blocks) if (b.bottom > bottom - height && b.top < bottom) { bottom = b.top - gap; moved = true; }
  }
  if (bottom - height >= from) return { bottom, room: bottom - from };
  if (blocks.some((b) => b.dialog)) return { top: 8, room: Math.max(120, Math.min(height, to - 16)) };
  return { bottom: Math.max(bottom, from + Math.min(height, 120)), room: Math.max(120, bottom - from) };
}

/* ---------- the page ---------- */
let LIST = [], ids = 0, seen = null, open = false, down = false; // open: all problems are shown; down: show the end of the cards
const timers = new Map();
const node = (id) => document.querySelector(`#pops [data-popid="${id}"]`);
/** The two places a screen reader listens to, there before any message is: problems are said at once, the rest when it is quiet. */
function box() {
  let b = document.getElementById('pops');
  if (!b) {
    b = document.createElement('div'); b.id = 'pops';
    b.innerHTML = '<div class="popz" role="alert"></div><div class="popz" role="status" aria-live="polite"></div>';
    document.body.appendChild(b);
  }
  return b;
}
/** The words, with a number (P-0412) never broken over two lines. */
const words = (t) => esc(t).replace(/\b[A-Z]{1,2}-\d{3,}\b|\bWi-Fi\b/g, '<span class="nw">$&</span>');
function cardNode(c) {
  const d = document.createElement('div');
  d.className = `pop ${c.kind}${c.slot === 'undo' ? ' undo' : ''}`; d.dataset.popid = c.id;
  const act = c.act ? `<button type="button" class="popact"${c.slot === 'undo' ? ' data-undo="1"' : ''}>${esc(c.act.label)}</button>` : '';
  d.innerHTML = `<span class="popic" aria-hidden="true">${beadSign(ICON[c.icon || c.kind])}</span><div class="popt"><b>${words(c.title)}</b>${c.sub ? `<span>${words(c.sub)}</span>` : ''}${c.slot === 'stay' ? act : ''}</div>`
    + (c.slot === 'stay' ? `<button type="button" class="popx" aria-label="Close this message">${icon('x')}</button>` : act);
  // The Undo button is answered by app.js (data-undo), as before.
  const a = d.querySelector('.popact'); if (a && c.act.fn) a.onclick = () => { dropPop(c.id); c.act.fn(); };
  const x = d.querySelector('.popx'); if (x) x.onclick = () => dropPop(c.id);
  // A key held down closes one card, not the ones after it too, unread.
  d.addEventListener('keydown', (ev) => { if (ev.repeat && ev.key !== 'Tab') ev.preventDefault(); });
  if (c.ms) { // the cursor moved over it: it waits, then its time starts again (a cursor left where Undo was does not hold it)
    const hold = () => clearTimeout(timers.get(c.id)), go = () => timed(c);
    d.addEventListener('pointermove', hold); d.addEventListener('pointerleave', go);
  }
  return d;
}
function timed(c) { clearTimeout(timers.get(c.id)); timers.set(c.id, setTimeout(() => dropPop(c.id), c.ms)); }
/** Only cards that came or went are touched, so the Undo's time bar runs on and nothing is read out twice. */
function paint() {
  const b = box(), [loud, quiet] = b.children, { cards, label } = shownOf(LIST, open), on = new Set(cards.map((c) => String(c.id)));
  b.querySelectorAll('.pop').forEach((n) => { if (!on.has(n.dataset.popid)) n.remove(); });
  for (const c of cards) if (!node(c.id)) {
    const z = c.kind === 'problem' ? loud : quiet, n = cardNode(c), after = cards.slice(cards.indexOf(c) + 1).map((x) => node(x.id)).find((x) => x && x.parentElement === z);
    z.insertBefore(n, after || null);
  }
  const last = cards.filter((c) => c.slot === 'stay').pop();
  b.querySelectorAll('.popmore').forEach((n) => { if (!last || !label || n.closest('.pop') !== node(last.id)) n.remove(); });
  if (last && label) moreOn(node(last.id), label);
  down = true; watch(); place();
}
/** The small button on the newest problem that shows the others, or only the newest again. The same button stays, so the cursor does too. */
function moreOn(n, label) {
  let m = n.querySelector('.popmore');
  if (!m) { m = document.createElement('button'); m.type = 'button'; m.className = 'popmore'; m.onclick = () => { open = !open; paint(); }; n.querySelector('.popt').appendChild(m); }
  if (m.textContent !== label) m.textContent = label;
  m.setAttribute('aria-expanded', String(open));
}
function show(c) {
  const card = { id: ++ids, ...c };
  LIST = stackWith(LIST, card);
  if (card.slot === 'stay') open = false; // a new problem: that one in full, the others behind its button
  for (const [id, t] of timers) if (!LIST.some((x) => x.id === id)) { clearTimeout(t); timers.delete(id); }
  paint();
  if (card.ms) timed(card);
  return card.id;
}
/** Take a card away: its number, or 'undo'. The cursor is never left on a button that is gone. */
export function dropPop(id) {
  const gone = LIST.filter((x) => (id === 'undo' ? x.slot === 'undo' : x.id === id)); if (!gone.length) return;
  const had = gone.some((x) => { const n = node(x.id); return n && n.contains(document.activeElement); });
  gone.forEach((x) => { clearTimeout(timers.get(x.id)); timers.delete(x.id); });
  LIST = LIST.filter((x) => !gone.includes(x));
  if (LIST.filter((x) => x.slot === 'stay').length < 2) open = false;
  paint();
  if (had) { const x = document.querySelector('#pops .popx'), app = document.getElementById('app'); if (x || app) (x || app).focus({ preventScroll: true }); }
}
/** The button on a message has nothing to open any more: only the button goes, the words stay. */
export function dropAct(id) {
  const c = LIST.find((x) => x.id === id), n = c && c.act && node(id), b = n && n.querySelector('.popact'); if (!c) return;
  delete c.act; if (!b) return;
  const had = b === document.activeElement; b.remove(); if (had) n.querySelector('.popx').focus({ preventScroll: true });
  soon();
}
/**
 * Another page was opened (shell.js view): a list that did not load belongs to the page before, and its Try again would draw that page
 * over this one. A save with no answer stays: that one still has to be checked.
 */
export function dropLoads() { leftBehind(LIST).forEach((x) => dropPop(x.id)); }
/** Only of a page they left: many pages read first and are drawn after, so the card of the page being drawn now may be there already. */
export const leftBehind = (list) => list.filter((x) => x.load && x.here && !x.here());
/** Signed out: nothing about a member stays on a shared phone. */
export function clearPops() { LIST = []; open = false; timers.forEach((t) => clearTimeout(t)); timers.clear(); if (document.getElementById('pops')) paint(); }

/**
 * A pop-up message. m: the words (a line break starts the second line), or the error of a failed call. kind: one of KINDS; left out only
 * when the words say it for certain (wordsKind). again: runs the same reading call again (shown only when failWords allows it).
 * act: { label, fn }, a button on a message that stays ("Open P-0454").
 * about: what was being saved ("Confirming P-0412"), said when the answer never came. stay: until closed, for a hint that explains a refusal (a problem always stays).
 */
export function toast(m, kind, { again = null, stay = false, about = '', here = null, act = null } = {}) {
  if (m && typeof m === 'object') {
    const f = failWords(m, { canAgain: !!again, about });
    return show({ slot: 'stay', kind: f.kind, title: f.title, sub: f.sub, icon: f.icon, load: !!f.load, here, ...(f.again ? { act: { label: 'Try again', fn: again } } : act ? { act } : {}) });
  }
  const text = reachWords(m), k = kind || kindOf(text), w = popWords(text, k);
  const keep = stay || k === 'problem';
  return show({ slot: keep ? 'stay' : 'small', kind: k, ...w, ...(text !== String(m) ? { icon: 'nosignal' } : {}), ...(keep ? (act ? { act } : {}) : { ms: popTime(w.title + w.sub) }) });
}
/**
 * A list or page that was being opened did not load. here: shell.js stillHere(), taken when the read started. Once another page is
 * open nothing is said (it was about the page before), and a "Try again" still on the screen only closes its card: it must never draw
 * the old page over the one they went to.
 */
export function notLoaded(here, e, again, say = toast) {
  return here() ? say(e, 'problem', { here, again: () => { if (here()) again(); } }) : 0;
}
/** The 5 seconds before anything is saved (todo.js queueUndo keeps the time and does the saving). Never says it is saved. */
export const undoPop = (title, sub = 'Not saved yet. Tap Undo to stop it.') => show({ slot: 'undo', kind: 'sent', icon: 'wait', title, sub, act: { label: 'Undo' } });

/**
 * Said to a screen reader only, with no card: for what everyone else sees on the page itself. After Undo the payment is back in its
 * place, which is often where the card was: a card saying so would lie on its slider.
 */
export function sayOnly(text) {
  let n = document.getElementById('popsay');
  if (!n) { n = document.createElement('div'); n.id = 'popsay'; n.className = 'sr-only'; n.setAttribute('role', 'status'); document.body.appendChild(n); }
  n.textContent = ''; setTimeout(() => { n.textContent = text; }, 50); // the same words twice are read twice
}

/* ---------- where it goes ---------- */
const BLOCKS = '#botnav, #ap-bar, .pact.pin:not(.away), #newver, #rq, #kbhelp, .errnote, #ask .askbox, #lb .lbbar';
let frame = 0, room = 0; // room: the extra height at the end of the page now, in pixels on the screen
const soon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); };
/** With bigger text (theme.css html.big) the page is zoomed: how many pixels on the screen one CSS pixel of the cards' box is. */
function scaleOf(b) {
  if (!document.documentElement.classList.contains('big')) return 1;
  const at = b.getBoundingClientRect().bottom; b.style.bottom = '100px';
  const k = (at - b.getBoundingClientRect().bottom) / 100; b.style.bottom = '0px';
  return k > 0 ? k : 1;
}
function place() {
  const b = document.getElementById('pops'); if (!b) return;
  if (!LIST.length) { steady(b); if (room) { b.style.bottom = '0px'; roomFor(b.getBoundingClientRect().bottom, null, scaleOf(b)); } watch(); return; }
  const was = b.scrollTop;
  b.style.maxHeight = ''; b.style.top = 'auto'; b.style.bottom = '0px';
  const k = scaleOf(b), me = b.getBoundingClientRect(), base = me.bottom, vv = window.visualViewport;
  // The keyboard covers the lower part of the page: only what is still seen counts (not while zoomed in).
  const seenTo = vv && vv.scale < 1.05 ? Math.min(base, vv.offsetTop + vv.height) : base;
  const ask = document.querySelector('#ask, #lb'), head = document.querySelector('header'), low = head ? head.getBoundingClientRect().bottom : 0;
  const blocks = [...document.querySelectorAll(BLOCKS)].map((e) => [e, e.getBoundingClientRect()])
    .filter(([, r]) => r.width > 0 && r.height > 0 && r.right > me.left && r.left < me.right)
    .map(([e, r]) => ({ top: r.top, bottom: r.bottom, dialog: !!e.closest('#ask, #lb') }));
  const safe = (parseFloat(getComputedStyle(b).getPropertyValue('--safe-low')) || 0) * k;
  const at = placeOf({ height: me.height, from: ask ? 8 : Math.max(8, low + 8), to: seenTo - safe, blocks });
  // Scrolls only when the cards are taller than the room (a scrolling box would cut their shadow square).
  const tight = me.height > at.room + 1; b.style.maxHeight = tight ? `${Math.floor(at.room / k)}px` : ''; b.style.overflowY = tight ? 'auto' : ''; b.classList.toggle('tight', tight);
  if (at.top != null) { b.style.top = `${at.top / k}px`; b.style.bottom = 'auto'; } else b.style.bottom = `${Math.round((base - at.bottom) / k)}px`;
  if (tight) b.scrollTop = down ? b.scrollHeight : was; // the newest and the Undo are at the end: shown first
  down = false;
  steady(b);
  // Under a dialog the page cannot be reached: its room stays as it is until the dialog closes.
  if (!ask) roomFor(base, at.top != null ? null : at.bottom - Math.min(me.height, at.room), k);
}
/** The extra height at the end of the page (roomOf), in a box of its own after everything else. */
function roomFor(low, cards, k) {
  let r = document.getElementById('poproom');
  if (!r) { if (cards == null) return; r = document.createElement('div'); r.id = 'poproom'; r.setAttribute('aria-hidden', 'true'); document.body.appendChild(r); }
  const pad = parseFloat(getComputedStyle(document.body).paddingBottom) * k || 0;
  const h = roomOf({ cards, low, pad, end: r.getBoundingClientRect().top, scrolled: window.scrollY, had: room });
  if (h !== room) { room = h; r.style.height = `${h / k}px`; }
}

/* ---------- a press meant for something else ---------- */
const GRACE = 600; // about the time between aiming and touching
let spots = [], before = [], until = 0, held = false, eat = false, graced = 0;
/**
 * After each placing: the cards that came or moved let presses through to the page for a moment (.fresh), and until a finger that is
 * already down is lifted, so a slide to confirm goes on under a card that comes up. Where a card was before, a press does nothing.
 */
function steady(b) {
  // Measured without the short slide-in: the box, and each card's place in it.
  const o = b.getBoundingClientRect(), k = b.offsetWidth ? o.width / b.offsetWidth : 1;
  const now = [...b.querySelectorAll('.pop')].map((n) => { const left = o.left + n.offsetLeft * k, top = o.top + (n.offsetTop - b.scrollTop) * k; return { n, id: n.dataset.popid, left, top, right: left + n.offsetWidth * k, bottom: top + n.offsetHeight * k, button: !!n.querySelector('button') }; });
  const same = (x) => spots.some((s) => s.id === x.id && ['left', 'top', 'right', 'bottom'].every((e) => Math.abs(s[e] - x[e]) < 3));
  const moved = now.filter((x) => !same(x));
  if (!moved.length && now.length === spots.length) return;
  const guard = guarded(spots); before = performance.now() < until ? before.concat(guard) : guard; spots = now; until = performance.now() + GRACE;
  moved.forEach((x) => x.n.classList.add('fresh'));
  clearTimeout(graced); graced = setTimeout(settle, GRACE);
}
function settle() {
  if (held) { graced = setTimeout(settle, 100); return; }
  document.querySelectorAll('#pops .fresh').forEach((n) => n.classList.remove('fresh')); before = [];
}
if (typeof window !== 'undefined' && window.addEventListener) {
  const stop = (ev) => { ev.stopImmediatePropagation(); if (ev.cancelable) ev.preventDefault(); };
  window.addEventListener('pointerdown', (ev) => {
    held = true;
    eat = performance.now() < until && pressOn(ev.clientX, ev.clientY, before, spots.filter((s) => !s.n.classList.contains('fresh')), !!(ev.target.closest && ev.target.closest('.swk'))) === 'nothing';
    if (eat) stop(ev);
  }, true);
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { held = false; }, true);
  // A mouse button let go outside the window is never heard: moving without a button down says so.
  window.addEventListener('pointermove', (ev) => { if (held && ev.pointerType === 'mouse' && !ev.buttons) held = false; }, { capture: true, passive: true });
  // detail 0 is a key press (Enter on a button), which has no place on the screen.
  window.addEventListener('click', (ev) => { if (eat && ev.detail) stop(ev); eat = false; }, true);
}

/** While a card is open, or the page still has room for one: a dialog, a bar or the keyboard that comes or goes moves it. Else nothing is watched. */
function watch() {
  if (!LIST.length && !room) { if (seen) { seen.disconnect(); seen = null; removeEventListener('resize', soon); removeEventListener('scroll', soon); if (window.visualViewport) { visualViewport.removeEventListener('resize', soon); visualViewport.removeEventListener('scroll', soon); } } return; }
  if (seen) return;
  seen = new MutationObserver((ms) => { if (ms.some((x) => !(x.target.closest && x.target.closest('#pops')))) soon(); });
  seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
  addEventListener('resize', soon); addEventListener('scroll', soon, { passive: true });
  if (window.visualViewport) { visualViewport.addEventListener('resize', soon); visualViewport.addEventListener('scroll', soon); }
}
// Escape closes the newest open problem; a dialog, the picture or the list of keys on top of the page is closed first, by its own key.
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.repeat || ev.defaultPrevented) return;
  const inside = ev.target && ev.target.closest && ev.target.closest('#pops');
  if (!inside && document.querySelector('#ask, #lb, #kbhelp')) return;
  const c = LIST.filter((x) => x.slot === 'stay').pop(); if (!c) return;
  if (inside) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  dropPop(c.id);
}, true);
