# Build "The way back" (branch wayback): working notes

The lead removes this file before release. Kept current with each commit. Not pushed by the builder; no version, CHANGELOG or HANDOFF change here.

## Done
- `web/member/wayback.js`: the pure rule for Home while on hold (kind, day, what must be paid, rows). In `SHELL` of `sw.js`.
- `web/member/holdtext.js`: `lastIn`, and `holdState` counts from the latest payment that matters (it could say a day too early).
- `quickSteps` (both `money.js`): `first` (one contribution first) and `late` (nothing ahead while something is late).

## Not done yet (in this order)
1. (done) `tests/unit/wayback.test.mjs`: the days against the server's own confirm code, also at random; each guard was broken once.
2. Home card in `app.js` and `style.css` (design idea 1), Pay (R75 first, cash line), zu/xh/st/tn drafts.
3. Admin On hold: the "answer with a number" WhatsApp, order, "Phone them", answer buttons; `adminPledge` ops `help` and `saidLeave`.
4. Remind: last day, days 1 and 3 of a hold, at most three, "N reminded, N paid"; Help's "You get a reminder first".
5. tests/int for the new server ops, logwords (`node tools/logwords.mjs`), pages looked at by eye at 360 px.

## Decisions about the days
- The hold ends when the last payment that cleared what was late reached the app, once an admin has checked it. Support is back the
  day after those 72 hours end: paid any time today means today + 4.
- To pay: everything (oldest first) up to the last item that is late or falls due before that day; else a new hold would start.
- Sent: counted from the latest waiting payment, as admins may confirm in any order; so the day may be late, never too early.
- CI on 13c6008, waitingpays "on hold: back from": the old test's rule was wrong, not the new code. It said money paid ahead, sent
  after what was late, changes nothing. The server agrees only if admins confirm in the order sent; if the ahead payment is
  confirmed first (or in between), the hold ends at ITS arrival, up to days later. `wayback.test.mjs` proves all three orders with
  the server's code; the test now expects the later day. No time of day or time zone matters (checked at 5 clock times and 4 zones).
- No day at all when: joining fee owed, a payment held for a double check or with no plan, money paid ahead about to pay a
  contribution, on hold with nothing left to pay, or the member is not active.
- Extra time: not late, shown as "due". Kept owing: shown like the others. A death before support is back is always mentioned.

## Decisions about the steps
- Keep the ids `owecard`, `holdpick`, `pk-*` and `data-go="pay"`, `data-pick`: the screens check and the demos use them.
- "Pay R75 first" is hidden while the joining fee is owed (money pays that first).
- "3" from a WhatsApp answer only leaves a note; the member confirms leaving in the app, as today.
- Hold reminders skip members who chose something, were contacted, or have a death in the family.

## How to test
`npm test --prefix tests` (about 4 minutes), or one file: `cd tests && node --test unit/wayback.test.mjs`. CI runs the rest.
