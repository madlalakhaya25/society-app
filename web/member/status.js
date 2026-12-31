// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.123.0, the status list (the owner's choice from pictures, 31 Dec 2026): one card at the top of Home. A header with the one most
// important thing, then three rows that always say how things stand now: Contributions, Family support, Last payment. Here only WHICH
// thing each part says, as pure rules so the unit tests can go through every state (tests/unit/status.test.mjs). The money, the dates and
// the waiting periods come from the functions that worked them out before (money.js, wayback.js, waiting.js); app.js puts the words in
// the member's language. A family dealing with a death never sees this card (quiet.js).

/**
 * What Home knows, as { list: on the waiting list; hold: '' or where the member stands (wayback.js kind, or 'credit': their money paid
 * ahead covers what is late); paused: '' or 'owe' or 'sent' (the joining fee is late, or sent and being checked); fee: the joining fee is
 * not confirmed yet; owed, late: how many things are owed now, and how many of them are late; covered: with nothing owed, a
 * payment being checked is what covers it; checking: a payment waits for a check; listed: somebody is on the family list; mainWait: the member's
 * own wait is not over; waitLater: and it ends after the day support is back from a hold; back: support came back this week; people: peopleNow's answer; last: the last payment's status, or '' }.
 * Returns { head, sign, id, contrib, support, last }: head is what the header says, the rows are { say, tone, sign } (last: null when there is no
 * payment). tone: ok, owe, wait or bad (only a colour; the words always say it too).
 */
export function statusCard(f) {
  const owes = f.owed > 0, late = f.late > 0, held = ['pay', 'sent', 'unclear', 'credit'].includes(f.hold);
  const row = (say, tone, sign) => ({ say, tone, sign });
  const last = !f.last ? null : f.last === 'to-check' ? row('checking', 'wait', 'clock') : f.last === 'confirmed' ? row('confirmed', 'ok', 'check') : row(f.last, 'bad', 'warn');
  if (f.list) return { head: 'list', sign: 'clock', id: '', contrib: null, support: null, last };
  const [head, sign] = held ? ['hold', 'warn']
    : owes ? ['owe', late ? 'warn' : 'clock']
      : f.paused ? ['paused', 'stop']
        : f.fee ? ['todo', 'info']
          : f.hold === 'gap' ? [f.waitLater ? 'from' : 'gap', 'clock']
            : !f.listed ? ['todo', 'info']
              : f.checking ? ['sent', 'clock']
                : f.mainWait ? ['from', 'clock']
                  : f.back ? ['again', 'check'] : ['ok', 'check'];
  const contrib = owes ? (late ? row('owed', 'bad', 'warn') : row('owed', 'owe', 'clock')) : row(f.covered ? 'covered' : 'paid', 'ok', 'check');
  return { head, sign, id: f.hold === 'credit' ? 'waycredit' : owes || f.hold ? 'owecard' : ['sent', 'from', 'again', 'ok'].includes(head) ? 'okcard' : '', contrib, support: support(f, held, row), last };
}

/** Family support, never "On" for a family that is not supported today: a hold, a pause, the 72 hours, the joining fee and the wait come first. */
function support(f, held, row) {
  if (held) return row('hold', 'bad', 'stop');
  if (f.paused) return row('paused', 'bad', 'stop');
  if (f.fee) return row('fee', 'wait', 'clock');
  if (f.hold === 'gap') return row(f.waitLater ? 'from' : 'gap', 'wait', 'clock');
  if (f.late > 0) return row('late', 'owe', 'warn'); // late, and the hold check has not run yet: no "On" that is about to be untrue
  const { on, wait } = f.people;
  if (on > 0 && (f.people.sure || !f.mainWait)) return row(f.people.sure ? 'on' : 'yes', 'ok', 'check');
  return f.mainWait ? row('from', 'wait', 'clock') : wait ? row('wait', 'wait', 'clock') : null; // null: nobody left on the membership
}

/**
 * How many people on this membership are supported today, and how many still wait: { on, wait, sure }. list: one for each living person,
 * the main member too: { waiting (waiting.js waitFor), listed (the day they were added, '' when the record has none), asked: a death request was made
 * for them }. sure: false when the count could be wrong (no date, or a request that was not accepted), and then no number is said.
 */
export function peopleNow(list) {
  const wait = list.filter((p) => p.waiting).length;
  return { on: list.length - wait, wait, sure: list.every((p) => p.listed && !p.asked) };
}

/**
 * The payment the row is about: one still being checked, else the newest one that was decided, help given to a family too. Never a top-up (the
 * admins' own correction of an earlier payment) or money paid ahead that was used. payments: newest first. null when there is none.
 */
export function lastPayment(payments) {
  const own = (payments || []).filter((p) => p && !p.topUp && !p.credit);
  return own.find((p) => p.status === 'to-check') || own.find((p) => ['confirmed', 'rejected', 'undone'].includes(p.status)) || null;
}

/** The sentences of a translated text, without their full stops: "All paid. Your family is supported." is said in two places on the card. */
export const sentences = (text) => String(text || '').split('. ').map((s) => s.replace(/\.$/, ''));
