# Build "The way back" (branch wayback): handover, 24 Dec 2026

The lead removes this file before release. No version, CHANGELOG or HANDOFF change was made here. Brief: build1.md (four parts).

## Done and tested
- Part 3, the day: `web/member/wayback.js`, `holdtext.js` (`lastIn`, `holdState`), `quickSteps` in both `money.js`.
  `tests/unit/wayback.test.mjs` compares each day with the server's own confirm code, in every order and at random (300 members).

## Written, NOT yet looked at in a browser
- Home, `web/member/app.js`: `isLate`, `homeWay`, `holdLine`, `soonLine`, `wayCard`, `homeCard`, `drawHoldPick` (three rows, opened
  by a tap). Styles `.way`, `.string`, `.bd`, `.pk-tabs` in `style.css`; `--endbead` in both `theme.css`.
- Part 2, Pay, `renderPay` in `app.js`: `PAY_FIRST`, `PAY_ONE`, `chooseOne`, `oneShow`; `#pay-one` and `#pay-cash` in `index.html`.
- Help's "You get a reminder first" is corrected. 28 new sentences have zu/xh/st/tn DRAFTS (a first-language reader must check).
- No test yet for `wayCard` or the Pay choice. The full unit run has not been done since these changes, only the nearest files.

## Not started
- Part 1, admin On hold: "answer with a number" WhatsApp (`web/admin/holdtalk.js` `holdMsg`), order (one owed, two, the rest), "Phone
  them" for those who never paid, buttons 1 (op `agree`), 2 (new op `help`), 3 (note only, new op) in `lib/pledge.js` `adminPledge`.
- Part 4, reminders (`lib/week.js` `remindToday`, `lib/adminweek.js`): last day, days 1 and 3 of a hold, at most three for each
  contribution, "N reminded, N paid". Then tests/int for the new ops and `node tools/logwords.mjs`.

## Exact next step
Run `npm test --prefix tests` (4 minutes) and fix what fails. Then open Home (on hold: nothing paid, part, sent, gap) and Pay at
360 px with made-up data, against design/1-the-way-back.png, and check that "Pay R75 first" fills R75. Update `tests/demos/record.cjs`
(about line 349): "I am staying" must now be tapped before `#pk-date` shows. Then part 1, then part 4.

## Decisions about the day
- Paid any time today means today + 4, once checked. To pay: all up to the last item late or due before that day (else a new hold).
- Sent: counted from the latest waiting payment, as admins may confirm in any order: it may be late, never too early.
- No day when: joining fee owed, a payment held or with no plan, or money paid ahead about to pay a contribution.
- CI on 13c6008 (waitingpays "on hold: back from"): the OLD test's rule was wrong. It held only if admins confirm in the order sent;
  money ahead confirmed first moves the hold's end to its own arrival. Proven with the server's code in three orders. Checked at 5
  clock times and in 4 time zones. (A time in my own test helper had no zone; fixed.)
- Hold reminders should skip members who chose something, were contacted, or have a death. "3" only leaves a note.
