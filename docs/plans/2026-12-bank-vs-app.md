# Plan: Bank vs app and Fix the money (R1 = 2.56.0 shipped; R2 = 2.58.0 shipped; R3 = 2.59.0)

Owner's words: "tying payments to bank lines one by one... the bank vs app thing is still hard to understand and follow or fix."
Owner said: build it. Defaults chosen for the open questions (owner may change):
1. Bulk ties of *likely* matches: a second full admin approves (one tap for the whole batch).
2. *Certain* matches: the app ties them by itself (on save of a statement and in the night run), logged "by the app", undoable with "Put back".
3. Money-in bank line text (payer names) is kept in the app, admin-only (as deposits and money-out lines already are).
4. Unknown payers: park with a note (R2).
5. Paid date vs bank date: up to 3 days counts as timing.

## What's wrong today (planner's findings, origin/main 182eee9)
A. Only the opening/closing balance and settled lines are saved (adminSaveStatement, alerts.js:56). Each tie needs the PDF uploaded again on the phone (web/admin/moneycheck.js:51), then one adminSettleLines call per line (moneycheck.js:152). No "tie all". Suggestions only within R5 / 1 day (reconcile.js `could`) and skipped whenever the reference has any BP (`if (bpIn(x.line)) continue;`). "Dealt with…" saves a note only. Moving a wrongly tied line = super admin + second admin, one at a time (adminMoveBankLine, adminsuper.js:112) or robot rows (adminbankrepair.js).
B. reconcile.js ignores the payer register (payers.js/adminpayers.js), guesses by name only (`byName`). Two BP readers: reconcile.bpIn misses "Bpoo42"; payers.BP_RE handles it. No cellphone match. Several lines → one payment only for exactly 2 lines of one member; one line → several members not handled. One bank line has two ids: deposits use 'line'+sha(date|in|bal) (adminpay.js:606), statementLines use lineKey → a line can be used twice. Doubles judged without bank lines (two separate R75 lines on one day with different balances were undone as a copy).
C. Three different "bank vs app" numbers (money check page: confirmed by paid date + manual credit, moneycheck.js:96–100; "Since cover started"; night check: ledger net vs closing − opening within R50, nightcheck.js `statement`). None adds up to the gap. Never counted: waiting payments in the bank, money in the bank not recorded, unknown payers, money-out recorded twice / wrong amount, payments undone by mistake whose line is in the bank, paid date ≠ bank date, payouts marked paid after the statement's last day.
D. Fixes scattered over the money check page, Fix the money, To do, Payments, adminsuper, Ledger, Money out; each with its own words/rules.

## Design for R1
Foundation: on "Save this check", save every statement line (in and out) to `bankLines/{lineKey}` (date, text, in, out, fee, balance, statement id), admin-only. One key everywhere: deposits and statementLines point to lineKey (one-off migration with a dry run first) so a line is never used twice.

Gap explained (new pure lib/bankgap.js): per saved statement, every bank line and every ledger entry in the period is tied or untied; bank change − ledger change = Σ untied bank lines − Σ untied ledger entries + differences on tied lines (exact by construction; unit test on random invented data). Untied items go into plain groups with one button each:
| Group | Fix (R1 = link to the existing fix; R2 adds in-place buttons) |
|---|---|
| In the bank, waiting for your check | Confirm |
| In the bank, member known, not recorded | Record |
| In the bank, payer not known | Who is it? |
| In the app, bank line found (certain) | tied by the app ✓ |
| In the app, bank line likely | Tie all N → 2nd admin |
| In the app, not seen in the bank | Ask for slip |
| Undone by mistake (own line in the bank) | Restore |
| Money out in the bank, not in the ledger | Book |
| Money out in the ledger, not in the bank (double / wrong amount) | Reject / Correct |
| Date differs from bank (≤3 days) | explained: timing |
| Cash-deposit fees / spare few rand | explained: bank charge |
Headline "All explained" / "Bank and app agree (R0.00 apart)" when nothing is left. The same function feeds the nightly `statement` check so the screen and the night check always agree.

Tying in bulk (new pure lib/tiematch.js, used by the screen, the night run and Claude):
- Certain → tied by the app: same amount (or R5 more for a cash deposit), dates ≤3 days apart, plus the member's BP or an admin-confirmed payer, plus it is the only possible pair on both sides and the line isn't tied elsewhere. A tie is a note only, never moves money (as adminSettleLines). Logged "by the app"; "Put back" undoes.
- Likely → bulk: name, cellphone, slip read, or one of several close pairs. One admin ticks and taps "Tie all 12"; a different full admin approves all in one tap (new fix kind `tieLines`). Moves of wrongly tied lines join the same queue.
- Matching: one BP reader (payers.js), payer register, cellphone, search ±7 days best first, split one line across members, group up to 4 lines into one payment.

Screen mock-up (More > Bank vs app; replaces the totals on the money check page and the "statement" row in Fix the money):
```
Statement 3 Nov – 20 Dec            [Upload newer statement]
Bank  R36,238.82   ·   App  R34,894.52
R1,344.30 to explain   ▓▓▓▓▓▓▓░░  6 of 9 groups explained

 TO FIX                                         count   amount
 In the bank, waiting for your check              7    R525.00  [Confirm 7]
 In the app, bank line found (certain)            6    R450.00  tied by the app ✓ [See]
 In the app, bank line likely                     4    R300.00  [Tie all 4 → 2nd admin]
 Undone by mistake (its own bank line)            1     R75.00  [Restore]
 Money out recorded twice                         2    R400.00  [Reject 2]
 Money out amount differs from bank               1    R120.00  [Correct to R380]
 Payer not known                                  2    R150.00  [Who is it?]
 EXPLAINED (no action)
 Date differs from bank (≤3 days)                 1     R75.00  timing
 Cash-deposit fees                               19     R95.00  bank charge
 Left to explain                                         R0.00  ✓ All explained once the above are done
```
Tap a group → its lines (BP, payment, date, amount, suggested match + confidence), a tick per row and one button for the group.

Two-admin rules and audit trail unchanged: certain ties = app or one admin (no money moves); bulk likely ties and moves = second full admin; restore/undo/money out = their current fix kinds, opened from the group. Logs record numbers only.
Claude may suggest ties (likely tier), payer links, labels for unknown payers, money-out bookings, all into the same queue as "Claude suggests"; never confirms, approves, rejects, restores, books or moves, and never auto-ties beyond the certain rule.
Statement upload: refuse to save if in/out/fees don't add up from opening to closing or a line can't be read; keep the "does not carry on from the last statement" warning; overlapping statements are safe (keyed by date+balance).

## R1 files
Server: new lib/banklines.js, lib/bankgap.js, lib/tiematch.js, lib/adminbankgap.js (adminSaveBankLines, adminBankGap, adminTieAsk + fix tieLines); nightcheck.js (statement and bank checks use bankgap.js); fixes.js (TWO_ADMIN_FIXES), fixmoney.js (CHECK_GROUP, WAITING_KINDS); adminpay.js (deposits use lineKey); reconcile.js (shared BP reader + payer register).
Admin: new web/admin/bankgap.js; moneycheck.js saves lines, drops its own totals; adminnav.js, fixtext.js, todo.js (one "Bank vs app" row).
Tests: tests/unit/bankgap.test.mjs (bank − ledger = Σ groups exactly, random invented data); tests/unit/tiematch.test.mjs (certain only when unique; Bpoo42; family BP; R5 cash); extend reconcile, controls, outgroups tests; tests/int/tielines.test.mjs (auto-tie, bulk ask+approve, can't approve own, Put back).
Risk: a wrong auto-tie could make a payout look banked → strict certain rule, undoable; key migration needs a dry run.

## Later
R2 (built as 2.58.0): in-place buttons for every group: split one line across members (2 to 8, exact), 2 to 4 lines as one payment (exact; or a two-admin tie to a confirmed payment), restore (super admin, as before), reject/correct money out (new two-admin fix otherCorrect: a new otherFix ledger entry, the first entry stays), use the bank date (super admin, as before), park/unpark an unknown payer (admins-only note), a button for adminBankKeys; undo as a copy refused when the two payments have different bank lines (server and doubles card).
R3 (built as 2.59.0): payer memory learns from approved ties (the app's certain ties, approved tieLines, a confirmed payment recorded from a bank line; never a buddy's payment), likely only, certain only together with the payment's own reference; Forget by one full admin, Put back unlearns; cellphone numbers in references (likely; never read as BP numbers) and slip reads (amount and date within 3 days, ticked only when unique); Capitec CSV upload beside the PDF (common headers, the same balance checks, the row named); Claude's tie suggestions with a reason into the likely list (robot.mjs gap, tie-suggest), sent by a person as tieLines; adminTieAsk leaves out a person's own membership. Skill and agent updated.
Still open: confirm the live Capitec CSV columns with a real download (the owner). None of this changes who approves what.
