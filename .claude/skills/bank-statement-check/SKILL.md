---
name: bank-statement-check
description: Check a Capitec bank statement against the app's payments - who paid into the bank but is not captured, which bank line went to which payment, which claim each payment belongs to - and, only when the owner asks and the match is certain, record the missing payments for another admin to confirm, with statement proof pictures. Use whenever a bank statement is uploaded or someone asks "who paid but is not in the app", "why is collection slow", "was this captured".
---

# Bank statement against the app

The statement is the truth about money in. The app is the truth about who it was for. Most gaps are not missing money but the
two sides written differently. Read this whole page before starting; the pitfalls are the job. All examples below are invented.

**First, every run (robot key only, 2.87.0): the ask queue.** Admins tap "Ask Claude to fix this" on a payment or a bank line. Run
`node tools/money/robot.mjs asks` before anything else and answer every open ask in the same run (section 6n).

## 1. Get both sides into files (never into chat)
1. `pdftotext -layout statement.pdf st.txt` (in the scratchpad). Note the first and last date and the page count. If the owner
   shares the **CSV file from the Capitec app** instead (2.59.0), read it the way the app does, so the balances are checked:
   `node -e "import('./web/admin/bankcsv.js').then(m=>{const r=m.parseCsvStatement(require('fs').readFileSync(process.argv[1],'utf8'));if(r.error){console.error(r.error);process.exit(2)}require('fs').writeFileSync(process.argv[2],JSON.stringify(r));console.log(r.lines.length,'lines',r.from,r.to)})" st.csv st.json`
   (prints only counts; a refusal names the row of the file that does not add up). Admins can upload either file in Bank vs app.
2. Run each query below with the Supabase tool (project aobqjeejzbsyxapeykwn). The result is too big to show, so the tool saves
   it to a file; turn that into JSON with `python3 -I tools/money/sql_to_json.py <saved file> <out.json>` (prints only a count).
   - payments.json:
     `select json_agg(json_build_object('no',data->>'no','bp',data->>'bp','amount',data->'amount','paidOn',data->>'paidOn','status',data->>'status','items',data->'items','method',data->>'method','from',data->>'from')) from public.docs where path ~ '^societies/busizwe-phuthuma/payments/[^/]+$'`
   - members.json:
     `select json_agg(json_build_object('bp',data->>'bp','name',data->>'name','surname',data->>'surname','status',data->>'status','onHold',data->'onHold','regFee',json_build_object('status',data->'regFee'->>'status'),'calls',data->'calls','credit',data->'credit')) from public.docs where path ~ '^societies/busizwe-phuthuma/members/[^/]+$'`
   Always use the `[^/]+$` path pattern: `coll='members'` also returns sub-documents.
3. Names stay in files in the scratchpad. Report to the owner with BP numbers; payer names only in admin-only pictures.

## 2. Find the gaps
`python3 -I tools/money/statement_check.py st.txt payments.json members.json > check.md`, then run it **again from the opening
date of each open claim** (`--from YYYY-MM-DD`). The whole-period run lets old payments hide new gaps (a registration paid "cash
to an admin" cancels a later bank line of about the same size); the per-claim run catches those. Members on hold come first.

The script links a bank line to a member by, in order: a BP number in the reference; a payer name that paid for exactly one
member before; initial + surname when one active member fits; surname alone (marked "check"). It compares totals per member.
**Totals only say where to look.** Open every flagged member and read her lines and payments one by one.

## 3. Pitfalls (each one has fooled a check before)
- **Amounts are not exact.** R70 and R80 are R75 (cash-deposit fees, rounding); R140 can be R65 + R75. Allow R5 either way.
- **One line, two payments; two lines, one payment.** A member pays R65 and R75 separately and an admin captures R140, or
  one R150 covers two claims. Match by the member's total over a few days, not line by line.
- **"Cash to an admin" registrations** are often really in the bank. Do not count them as missing money, and do not let them
  hide a bank line either (see the per-claim run).
- **References are typed by members:** `Bpoo42` (letter o), `Pb 042`, `0042 Atm Town`, `No 0042`, and account or transfer
  numbers (6+ digits) that look like BP numbers. A 4-digit number starting with 0 is usually a BP number.
- **Payer is not the member.** Family pay for each other (a mother for her son, an aunt for her niece). A name that matches no
  member, or several, is never recorded: list it for the admins to say who it is for. When they answer, check whether that
  member's payment is already in the app (often it was captured from a slip with an admin's name in `from`).
- **Already used lines.** Payments recorded from the statement keep the line in `from` ("Bank statement: ...") and the line is
  in `deposits` (status assigned). The script treats those lines as taken.
- **Rejected or undone payments whose money is in the bank** (a member's own upload rejected without a reason). Do not record
  again: list it for the admins, the rejecting admin may know why.
- **One bank line, two confirmed payments** (the same money recorded twice and both confirmed: same member, same line, often a
  member's slip and a capture from the statement). Never record anything for it; use `suggest-undo` (step 6d) so a full admin
  undoes the copy in one tap. A copy still **waiting** for a check is not for `suggest-undo`: put it on the "please check" list
  (an admin rejects it in Payments) or, for a pair on the Doubles page, `note` it as `same-money`.
- **Slips in the app** carry `proofRead` (reference, dates, amounts, accounts read from the slip) on many payments, and
  `bankRef` on some. Use them to tie a payment to a line when the payer name differs. The slip images themselves are in file
  storage and need an admin login to open.
- **Two lines on the same day, same name, same amount** may be a real double payment (credit, or a second claim) or a family
  paying for two members. Ask.
- **Tiny amounts** (R0.65 and the like) are bank test payments when a member adds the account: ignore.
- **Lessons from the 24 Dec 2026 check (bank vs app, 3 Nov to 24 Dec):**
  - **Check credit added by hand before recording any line.** Before 2 Dec admins often added the bank money as credit by hand on
    the day it arrived ("Advance Payment"), then the same line was later recorded from the statement: 8 of the 17 payments waiting
    that day were such copies. A line whose member got hand credit of the same amount within a day is already counted: tie it, do
    not record it.
  - **Short captures.** A slip or line of R90, R100 or R150 was sometimes confirmed as R75 (or R65), and the rest was not given
    (15 found, R715; 8 fixed by hand credit the same day, 7 never fixed). A later full-amount copy of that line is not new money:
    only the difference is owed (Top up a payment, 2.83.0), and the copy is withdrawn (Withdraw my recording, 2.82.0).
  - **The reverse.** A payment captured from a bank-history screenshot or a slip already counted elsewhere counts money twice.
    Compare each slip with the member's other payments and hand credit before calling it new.
  - **R5 on a cash deposit is the fee** (the owner, 24 Dec 2026): R80 for R75 or R70 for R65 at an ATM is kept by the society as
    the deposit fee; nothing is given back and no top-up is made for R5 or less on a cash deposit. The bank's own cash fee is a
    separate line in the fee column.
  - **R65 lines are joining fees** (usually a member's first payment). Check the member's `regFee` and how it was paid (161 of the
    first 261 were "cash to an admin", many with a bank line) before calling an R65 line missing or a copy: usually it needs a
    tie, not a payment.
  - **A "both real" decision on Possible doubles** stops `suggest-undo` for that pair. If the bank shows only one line, say so and
    ask a full admin to look at the pair again.
  - **`suggest-undo` only fits a whole copy with the line's amount.** A copy of hand credit, a part of a bigger line, or a payment
    counted too high (R150 where R75 was new) needs an admin by hand, or the two-admin proposals of 2.84.0.
  - **Robot calls from a cloud session** need `NODE_USE_ENV_PROXY=1` for Node to use the session's proxy ("fetch failed" otherwise).
- **A cellphone number in the reference** (082 123 4567, 27821234567, +27 82 …) is not a BP number ("0821" is not BP-0821). Since
  2.59.0 the app compares it with the members' numbers and shows the member as likely. Never write a cellphone number in a
  reason, a report or the chat.

## 4. "100% sure": the only lines that may be recorded
All of these, checked for each line:
1. The line names the member: her BP number in the reference, **or** initial + surname that only she has **and** the same payer
   was credited to her before.
2. Her history (every line and payment over the statement) shows this money is not already in the app: no app payment of
   about the same amount within 3 days that is not already tied to another line.
3. Nothing of hers is waiting (`to-check`) and `possibleDoubles` finds nothing.
4. It pays something she owes now (a claim she is on hold for, an open claim, or registration), in the app's own order.
Anything less goes on the "please check" list for the admins, with the line, the date, the amount and the question.

## 5. Recording (only when the owner asked for it)
Never confirm, and never record a payment the owner did not ask for. Every payment is recorded 'to-check', so a person confirms
it in the app (two-admin rule).

**Preferred: the robot key** (when the environment variable `BP_ROBOT_KEY` is set; check with `test -n "$BP_ROBOT_KEY"`, never
print it). The api records as "Claude for <owner>" (it counts as the owner's own recording, so a different admin must
confirm it, never the owner), runs every check the app runs (what is owed, possible doubles, a line used
twice), and refuses anything the robot may not do. It can never confirm.
1. Write entries.json: `[{"bp","amount","date","line","bal"}]` (`line` exactly as statement_check prints it, `bal` the balance
   after the line; it makes the line's id, so the same line is never recorded twice).
2. `node tools/money/robot.mjs record entries.json --dry-run`: shows what each member owes and any payment waiting for a check.
   Stop on any waiting payment and look.
3. `node tools/money/robot.mjs record entries.json`: prints each payment number and what it pays. "Possible duplicate" or
   "already recorded" means stop and look (do not add `--allow-dup` without the owner).
4. `node tools/money/robot.mjs owed BP-0042` checks one member at any time.

**No robot key: nothing is written.** Since 2.105.0 is live, writing to the database by SQL is no longer a route, for recording or for any
fix (the old steps with record.mjs are retired). The records are read for the check as before; what should be recorded goes on the owner's
list, with the line, the date and the amount, and an admin records it in the app. What Claude can propose goes through `propose`; what it cannot, a
super admin does with the app's own tools (Fix a payment, Reverse a payment, Bank and app). A change typed into the database shows in the nightly
check as "changed outside the app" for 7 days.

## 6. Proof for the admins
`python3 -I tools/money/proof.py statement.pdf payments.json members.json P-0101 P-0102 --out <folder>` (refresh payments.json
first so the new payments are in it). The account's balance and other people's lines are never in the picture (the owner, 28 Dec
2026): keep it so in one made by hand too. Each picture shows the statement line cut from the PDF and marked, then the member's
whole history: every bank line, the payment that covers it, payments with no bank line (cash, slips), and which claims are paid
by what, so an admin can see why the money is for this claim and not a copy of an earlier one. Look at every picture.
Then attach each picture to its payment:
- **With the robot key:** `node tools/money/robot.mjs proof P-0101 "<folder>/P-0101 BP-0042 statement.png"` (one call per payment;
  only when the payment has no proof yet, while it is waiting for a check or after another admin already confirmed it). Admins
  then only open each waiting payment and **Confirm**. On a confirmed payment only the picture is added (log: "Added the proof of
  a payment (confirmed)"); nothing else about the payment, holds or credit changes. Refused, and left for a person: a payment
  that already has a proof (the robot never replaces one), and a rejected or undone payment. "NOT added ... already the proof of
  another payment" means the picture is wrong for this payment: stop and look, do not retry.
- **Without it:** send the pictures to the admins; they open each payment, **Add proof** (the picture) and **Confirm**.

The history under the line lists bank lines found by surname too, so one can be another person's of the same surname. `--line-only` makes the
picture with the title and the one bank line only.

**A new picture for an old one (2.111.0).** Pictures made before 28 Dec 2026 show the society's balance. `node tools/money/robot.mjs new-pictures`
lists which payments may get a new one (only a PNG you made and added; never a slip or a proof a person added). Make each with `--line-only`, look
at it, and send it: `node tools/money/robot.mjs new-picture P-0101 "<folder>/P-0101 BP-0042 statement.png"`. It waits beside the old one. A super
admin opens both and swaps them (App health, Storage and backups, "New statement pictures"); that deletes the old file for good. You never swap or
delete one.

## 6b. The app's money check (robot key only)
After recording and proofs, mark in the app what the statement showed, so the admins' bank statement check (in Money) and To do agree with it:
- `node tools/money/robot.mjs seen <first date> <last date> nos.txt` (nos.txt: one P-no per line) for every payment you tied to a
  statement line with certainty (BP number or a payer used only for that member). Never mark a payment you only guessed.
  Since 2.72.3 (the owner's decision of 24 Dec 2026) your mark is only a suggestion: it does **not** count as seen in the bank,
  nor for the payout cap, until a full admin taps "Yes, seen in the bank" on the Money check page ("Claude saw these in the
  bank"). Never say a payment you marked is banked. A payment an admin said "Not seen" for is skipped if you mark it again.
- `node tools/money/robot.mjs settle lines.json` for those lines: `[{ "d", "desc", "amount", "bal", "payNos": [...], "bp", "why" }]`
  (the key is made from the date, amount and balance). Since 2.72.1 (the owner: "make claude suggest only") a line with `payNos`
  is **never tied** by you: it is kept as your suggestion in Bank vs app's likely list ("Suggested by Claude", with `why`: numbers
  and plain words only, never a name or cellphone; the server refuses it otherwise), one admin ticks it and a different full admin
  approves. The line must be on a statement an admin saved in Bank vs app (otherwise it comes back as `notSaved`); a match an admin
  already sent from the money check is left as it is (`kept`). `payNos` on an app payment's line (`pay-P-…`) is refused.
  Certain lines (BP number or a linked payer) are tied by the app itself, not by you. A line with no payment needs a `reason` from the fixed list (2.31.0):
  `bank-charges`, `interest`, `payout`, `refund`, `other-money`, `reversal`, `own-transfer`, and may add a `note`. Without one the
  app saves nothing. A line tied to payments worth more than the bank shows is not saved and comes back in `over` (2.48.0): leave it
  for an admin. A line with more on it than the payment may be the payment and credit an admin added by hand (until 2 Dec 2026).
  Only use a reason you are certain of; otherwise leave the line for an admin. Every line Claude saves without a
  payment is listed in the nightly money check until a person saves it themselves.
Notes and suggestions only. Payments Claude marks are not in To do's "Confirm the N on the statement": an admin still opens each one.

## 6c. "Robot, read today's slips" (robot key only, 2.8.0)
When the owner asks, read the pictures waiting in the app and leave what you read next to each one for the admin who checks it.
There is no AI inside the app: you are the reader. Suggestions only: you never confirm, approve or decide a pair. One exception
(2.17.0): what you read of the names on a death certificate can make the system reject that request (step 2).
1. `node tools/money/robot.mjs queue "<scratchpad>/robot-queue"`: prints what waits as JSON (proofs of payments waiting for a
   check, death certificates of open support requests, open pairs in Possible doubles in To do) and saves each picture there, named by
   its number (P-0101.jpg, C-0003.pdf). Use a folder in the scratchpad; never the repository (`robot-queue/` is git-ignored as a
   safety net). The links in the app last 10 minutes, so run queue again if a download failed.
   2.39.0: slips an admin asked for with **Robot, read this** on the payment card come first and carry `asked: { by, at }`.
   Read those first. Sending your read with `suggest` (step 3) clears the ask, so the admin's card shows "Claude read: …" instead
   of "Waiting for the robot". Each ask is cleared only by a read; a payment decided before you read it simply leaves the list.
2. Look at each picture yourself. Write down only what is printed on it; leave out a field you cannot read clearly and say why
   in `notes`. Confidence: `high` only when every field is sharp and unambiguous.
   - Payment proof: `amount` (number), `date` (YYYY-MM-DD), `reference` (as printed, up to 60 characters), `payer` (up to 60).
   - Death certificate: `idNumber` (13 digits; the app keeps only the last 4 and a hash), `names`, `surname`, `certNo`,
     `dateOfDeath`. Nothing else from the certificate.
   - **Names (2.17.0, strict).** `surname` is the certificate's surname line and `names` its first names line, each exactly as
     printed (spelling, order, every name). Never correct them towards the family list, never swap them, never guess a blurred
     letter. The server compares them with the family list: exactly the same surname and at least one of the list's first names
     (one typing slip allowed in a first name of more than 3 letters: "Florence" and "Florra" do not match). Names that do not
     match, at any confidence, put the open request on a **name hold**: it can never be approved as it is, and "Phone the family"
     opens in To do. Your read never rejects anything: only two different full admins can reject for the names, and an admin who
     finds the certificate was misread clears the hold (a different full admin then approves). If the family sent a wrong or
     unclear certificate, a full admin replaces it in the app (2.17.2; the robot cannot): the old file and your read of it stay in
     the request's history, and the new certificate comes back in the queue for you to read. Give confidence honestly: `high`
     only when both lines are sharp and you are sure of every letter; `medium` or `low` when anything is unclear.
3. `node tools/money/robot.mjs suggest suggestions.json` (a list of `{ kind, no, fields, confidence, notes }`). The admin's card
   then shows "Robot read: R150 · 3 Dec · ref BP-0042 (high)", in red where it differs from what was captured; the approve form
   fills the empty surname, first names and certificate number boxes and says whether the ID typed matches the one you read. For a
   certificate it prints the name check: "Names match", or "on a name hold for the admins to phone the family".
4. Doubles: for each pair, compare the two proofs, times, references, items and the statement lines in the queue, then
   `node tools/money/robot.mjs note notes.json` (`[{ "pair": "P-0101+P-0102", "text": "...", "verdict": "same-money" | "both-real" |
   "unsure" }]`, text up to 400 characters, no names). Say what you compared. `unsure` is a fine answer. The pair stays on the
   Possible doubles list (To do) until an admin decides. When **both** payments of a pair are already confirmed and you are sure
   they are one bank line, also send `suggest-undo` for the copy (step 6d), so an admin can undo it in one tap.
5. Delete the queue folder. Tell the owner in a few lines: how many read, how many differ from what was captured (payment
   numbers only), how many certificates the name check put on a hold (request numbers only), how many pairs noted and with
   which verdict. Never confirm anything, and never say a payment "is fine".

## 6d. Confirmed copies: suggest the undo, a person approves (robot key only, 2.22.0)
The owner's rule: **the robot prepares, a person approves in one tap.** When the check shows that a **confirmed** payment is a copy
of another **confirmed** payment of the same member (both tied to one and the same bank line, nothing else on the statement for the
second), do not leave it as a note and never try to undo it (you cannot: `adminUndoPayment` refuses the robot). Suggest it:
1. Be sure, as in "100% sure": the same member, the same line (date, amount, balance after), and no second line of that amount
   within 3 days that could be the copy's own money. Keep the earlier payment (usually the one with the member's slip, or the one
   already tied to the line in the money check); the later one is the copy. If you are not sure which, or whether both are real,
   do not suggest: list it for the admins.
2. Write undo.json in the scratchpad: `[{ "no": "P-0102", "copyOf": "P-0101", "line": { "date": "2026-12-03", "amount": 75,
   "bal": 1234.5 }, "reason": "Same bank line as P-0101 (3 Dec R75), recorded twice" }]`. `reason` up to 160 characters, no
   names: it becomes the undo reason in the log and on the payment.
3. `node tools/money/robot.mjs suggest-undo undo.json`. Each one is kept on the payment for the admins; nothing about the payment,
   the money or the member changes. Refused (and said why): a payment that is not confirmed or already undone, a copy of a payment
   that is not confirmed or is another member's, a line amount that is not the copy's money (R5 either way), a suggestion an
   admin already dismissed, and a copy of a payment that is itself suggested as a copy. Sending one again while it is open
   replaces it (to correct your reason or line).
4. Tell the owner: "N confirmed copies are ready in To do > Payments to check > Payments recorded twice" (payment numbers only).
   **Two different full admins** (2.89.0, the owner's decision of 26 Dec 2026; from 2.22.1 to 2.88.9 one was enough): the first press
   accepts, a different full admin's press undoes; the same accept shows in Approvals. A super admin undoes alone only while "Super
   admin confirms alone" is on. You, the robot, never can. Every one is ticked; they untick any that is not a copy, see what each member
   will owe again (the same dry run as Undo on one payment), and press one button. Each is undone with the normal undo, by the admin
   who pressed last, with your reason; the page says which were accepted, undone or not (for example one that paid the joining fee is
   undone by hand). An admin can also dismiss one ("Not a copy"); you cannot suggest that one again.

## 6e. After settle: read the slips of confirmed payments not seen in the bank (robot key only, 2.40.0)
The nightly money check lists "Confirmed payments seen in the bank" that fail: confirmed, but no bank line or deposit is tied to
them. Many are only untied: the money is on the statement. Right after `settle` (step 6b), read their slips first:
1. `node tools/money/robot.mjs queue --bank "<scratchpad>/robot-bank"`: ONLY the confirmed payments on that list right now (the
   same rule as the nightly check; since 2.72.3 also the ones only you marked as seen, until a person confirms), unread first, with their slips saved there (P-0101.jpg) and what the phone and Claude read
   before. No other confirmed payment's file is given; links last 10 minutes, so run it again if a download failed.
2. Read each slip as in step 6c and send it with `suggest` (`{ "kind": "payment", ... }`). On a confirmed payment only your read
   is kept; nothing else on the payment changes. A confirmed payment not on the list is refused.
3. Suggest a line for the payment (`settle` with `payNos` and `why`, step 6b; two admins approve it) **only** when your 100%-sure rules prove it: the slip and the line
   have the **same amount and date**, **plus** at least one of a reference, a time, a branch or a transaction number that is the
   same on both. The line must not be tied to anything else, and no other line of that amount within 3 days could be this
   payment's money. Anything less goes on the "please check" list (payment number, line date and amount, what is missing).
4. If the slip proves the payment's line is already saved but tied to the **wrong** payment, or that the payment is the same money
   as another one, do not settle it: suggest a repair (step 6f). Delete the folder when done.

## 6f. Bank line repairs: suggest, a person checks and approves (robot key only, 2.40.0)
For lines the money check saved against the wrong payment, and confirmed payments that are the same money as another payment or
as credit an admin added by hand (many were added as credit by hand before the payment was captured):
1. Be 100% sure as in step 4 and 6e. A **move**: the saved line (its key, or date, amount and balance after) is tied to
   `fromPayNo` but is the money of `toPayNo` (confirmed, with no line of its own); `"shared": true` only when the one line paid
   both. An **undo**: `payNo` is the same money as `sameAs`, a confirmed payment of the same member and amount, or
   `"hand credit YYYY-MM-DD R75"` (credit added by hand that day, of that amount).
2. Write rows.json in the scratchpad (format at the top of `tools/money/robot.mjs`), with `evidence` in numbers and plain words
   only (dates, amounts, ref numbers, line keys; never a name, up to 160 characters), then
   `node tools/money/robot.mjs repair-suggest rows.json`. Up to 50 a call; a row already sent is left as it is.
3. Nothing changes. Tell the owner: "N bank line repairs are ready in More > Fix the money > Bank lines". A super admin taps
   Check there (each row OK, by hand with why, or gone), sends all OK rows for approval with one reason, and a **different** full
   admin approves (To do > Needs your approval). If the records changed meanwhile, approving
   changes nothing. You can never apply, approve, move, undo or drop a row.
   A payment that HAS a line, but the wrong one, while its own line is free, is not a repair row: see 6m (2.86.0).

## 6g. Money out not in the ledger: book it (robot key only, 2.41.0)
When the nightly check "Bank and ledger: each side within R50" (before 2.103.0: "The ledger matches the last bank statement") fails, list the statement's money-out lines and what each is:
- A **payment to a family** (a support payout, or a part of one): never book it as a cost. It is in the ledger when an admin marks
  it paid (Money > Families to pay). If the bank sent more than the family received (for example R15,050 for R15,000, or R9,200 for
  R9,150 to a helper "via" an admin), the difference is the **bank fee on that payout** (`payoutFee`, at most R250): it can be
  booked only once that part is marked paid; until then it shows as waiting. Ask the owner what a large line is if you are not sure.
- **Society costs** (`cost`, one line each, for example transfers for printing, a venue, airtime) and the **bank charges** of a
  month (`charges`: the fee column and the fee lines of that month, summed).
1. Check the other money already in the ledger (Money > Ledger, or `owed`/reads) so nothing is booked twice: a cost of the same
   amount within 3 days of the line is shown "by hand", never booked twice. Since 2.42.1, lines that together add up exactly to
   one other money entry within 3 days (several transfers an admin recorded as one, like M-0004 and M-0005) are already in the
   ledger: the server refuses them ("Already in the ledger as M-… (R…, n bank lines)"). Leave them out of rows.json.
2. Write rows.json in the scratchpad (format at the top of `tools/money/robot.mjs`): each line exactly as the statement shows it
   (date, in, out, fee, balance after), the amount exactly the line's (charges: exactly the sum), and a reason in numbers and plain
   words only (never a name). Try `node tools/money/robot.mjs book-out rows.json --dry-run` first, then without `--dry-run`. The
   statement must be saved first (an admin uploads it in Money > Bank and app, This statement), or the lines are refused.
3. Nothing is booked. Tell the owner: "N money-out bookings (R…) are ready in More > Fix the money > Money out". A super admin
   taps Check, sends the OK ones for approval with one reason, and a **different** full admin approves, one who did not suggest
   them (you count as the super admin you work for). Then run the money check again: say how far apart it still is, and why
   (for example a payout marked paid after the statement's last day counts in the next statement).

## 6h. Bank vs app: suggest ties into the admins' queue (robot key only, 2.59.0)
Bank vs app (Money) already ties the certain lines itself and lists the **likely** ones for two admins. It also finds a member by a
cellphone number in the reference, by the amount and date read from a slip (within 3 days), and by its **payer memory**: payers it
learned from ties admins approved (admins only; you never see it; an admin forgets a wrong one). For what is still left:
1. `node tools/money/robot.mjs gap` shows the groups and the likely ties in numbers only (never a line's words), and your own
   suggestions still waiting. The statement must be saved in the app first (an admin uploads the PDF or the CSV).
2. For a line you can tie from your own reading (the statement, the slips, the payments), write ties.json in the scratchpad:
   `[{ "keys": ["L…"], "payNos": ["P-0101"], "why": "same amount and date as the slip, ref 4471 on both" }]` (or `"line": { "d",
   "in", "fee", "bal" }` instead of keys; 1–4 lines and 1–4 payments a tie). `why` in numbers and plain words only: never a name or
   a cellphone number (the server refuses it). Then `node tools/money/robot.mjs tie-suggest ties.json`.
3. Nothing is tied. Each shows in Bank vs app's "likely" list as "Suggested by Claude" with your reason; an admin ticks it and taps
   "Tie the ticked ones", and a **different** full admin approves (the usual two-admin tie). You can never tie, ask, approve or put
   back. Tell the owner: "N tie suggestions are in Money > Bank vs app".
Suggest only what your 100%-sure rules (step 4 and 6e) support; a guess goes on the "please check" list instead.

### 6i. Payments confirmed for less than their bank line (2.83.0, top-ups)
Before 2.83.0 a payment was sometimes confirmed for less than the money in the bank (R90 in the bank, R75 confirmed) and the
difference was never counted. `node tools/money/robot.mjs topups` lists the confirmed payments smaller than their tied bank line
(numbers only). For each one you are sure of, write topups.json `[{ "no": "P-0101", "total": 90, "why": "Bank line R90, payment R75" }]`
and run `node tools/money/robot.mjs topup-suggest topups.json`. It shows in Fix the money as "Suggested by Claude"; a full admin
asks for the top-up and a **different** full admin confirms it. You never ask or confirm. The owner's rule (24 Dec 2026): **R5 or less
more on a cash or ATM deposit is the cash deposit fee, kept by the society**: never suggest those (the server refuses them); when a
cash line holds more, R5 still comes off once per cash line (the server works it out: give the line's amount as "total"). From a slip
only when your read of it (high or medium) shows the amount; the admin Claude works for never confirms what you suggest. Never
suggest when the line is tied to another member's payment too, or when credit was already added by hand that day for the same
difference (say so on the "please check" list instead).
Since 2.109.0 each row has a `mark` and why (`say`), as admins see them: none = a top-up is due; `check` = money added by hand may be this
money, look first; `given` = an admin added the difference by hand already; `ties` = the payment is on two bank lines. Suggest only rows with
no mark; the server refuses `given` and `ties`. For `ties`, tell the owner which line is not the payment's: an admin taps "Put one line
back" in Bank and app. The free line can then be a `tieHandMoney` proposal (6j) when it names the member alone; when it does not, a super
admin joins it ("Join to money added by hand", two admins). Never Claude.

## 6j. Claude's proposals: a confirmed payment set to its real amount (robot key only, 2.84.0)
A **confirmed** payment captured for MORE than the bank shows (e.g. R150 captured, R75 on the bank line and on the slip): propose
setting it to the bank's amount. Nothing changes until a full admin accepts it and a **different** full admin opens the slip and the
bank line and confirms it (never the admin you work for, never the admin who recorded it). Only when a super admin switched
"Claude's proposals" on (More > Society settings > Claude's proposals); `node tools/money/robot.mjs proposals` shows whether it is on.
**Never for a payment under "A few rand less, accepted as paid in full"** on Bank and app (2.126.2, the owner's decision of 1 Jan 2027: a
contribution counted up to R5 above its bank line, confirmed before 19 Dec 2026). Nothing is to be fixed there.
1. All three must agree: the bank line's money in, your read of the slip, and the amount you propose; a phone read of the slip, when
   there is one, must agree too. The payment must have exactly ONE bank record (statement line or deposit), that line, tied to it
   alone, for exactly the new amount: a payment over two lines is fixed by hand. With no slip, the bank line alone (say so in the reason).
2. Write fixes.json in the scratchpad: `[{ "kind": "setAmount", "payNo": "P-0101", "to": 75, "read": 75, "lineKey": "L…",
   "reason": "bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150", "evidence": { "agrees": ["amount", "date", "slip"],
   "sure": "certain", "rival": "none found" } }]`, then `node tools/money/robot.mjs propose
   fixes.json`. `reason` in numbers and plain words only, never a name, never 9 or more digits in a row (a cellphone, ID or account).
   **Captured for LESS** (R75 confirmed, R90 on its bank line): suggest a top-up with `topup-suggest` (6i). Since 2.91.7 (the owner,
   26 Dec 2026) there is no top-up proposal: the kind `topUp` is retired and the server refuses it.
   **Evidence is needed for every kind you propose** (2.105.0; the server refuses without it): `agrees`, one or more of `amount`,
   `date`, `reference`, `slip` (only what you checked yourself); `sure`, `certain` or `likely`; `rival`, `"none found"` or
   `{ "what": "P-0102", "why": "same amount and date" }` (a record number or a line key, never a name). Look for the rival before you
   write "none found": the member's other payments of that amount, other free lines of that amount, money added by hand. Say `likely`
   when anything is open: an admin then opens it and decides it on its own, never in a batch. The answer prints what the change does
   ("if done: …": what the member owes, money paid ahead, hold, and Bank vs app before and after). Read it; when it is not what you
   meant, ask the owner to have it turned down. The admins read the same words under "If you do this:".
3. The server refuses (and says why): more than R500 a proposal, 100 waiting, 100 made today (2.85.5, the owner's decision of 25 Dec
   2026; it was 30 and 50; setMethod is not counted in these since 2.87.1, see 6l; with the clean-up limits on, 300 and 300, for at
   most 30 days: `robot.mjs proposals` shows `cleanup` and `caps`; never ask to switch them, a super admin decides); a payment captured for LESS (that is a
   top-up, its own payment); a difference bigger than what the payment added as money paid ahead; a payment that gave help to finish
   or early help; the membership of the admin you work for; and anything that would make the member owe a contribution that is
   already past due, while the family has an open request or in the 30 days after a death, or in the first 7 days on hold; a payment
   that has a top-up or is one; a payment with a waiting proposal, or one that was put back before. Those go on the "please check" list
   to fix by hand.
4. Never propose a payout, a death decision, a hold, a family list change, a leaver or refund, cellphones or codes, roles or
   settings, Help to finish or the pot, or a message: the server refuses those kinds. Tell the owner: "N proposals wait in Approvals".
   What was confirmed is in Money > Bank and app > What Claude did, with Put back.
Members see only the new amount and "The amount was corrected to match the bank." A change can be put back within 30 days (two admins;
also while proposals are switched off). You never read why a person put one back.

## 6k. Claude's flags: warnings for the admins (robot key only, 2.84.2)
The owner's decision (24 Dec 2026): you only suggest and flag; people decide. A flag is a warning shown "Flagged by Claude" on the card
it is about (To do > Support requests, To do > Possible doubles, the member's page, Fix the money). It stops nothing and decides
nothing. You send no words: the server checks each flag against the records and writes the reason itself, in numbers only (BP, P, L
and C numbers, dates, rands). A flag the records do not show is refused, with why.
1. Look for these while you read slips, certificates and the statement:
   - **cert**: an open death report whose certificate you read: `"why": "date"` (the date of death you read is not the report's),
     `"id"` (the ID number does not match the one on file; for a person on a family list this cannot fire yet: family entries keep
     no ID hash until a death or an ID typed in), `"unreadable"` (send your read with confidence "low"
     first), `"sameFile"` (the same file is on another case). Names that do not match are already a name hold: never flag them.
   - **paid** ("may have paid"): a member on hold or owing, a line of a saved statement with their BP number alone (or a name that fits
     only them: the owner's rule), and nothing recorded from it (no tie, no deposit, no payment waiting or near it). Give `bp` and
     `lineKey`. When you are 100% sure, record it as in step 4 instead (only when the owner asked); a flag is for the rest.
   - **family**: `"why": "soon"` (added 60 days or less before the death report about that person: give `personId` and `no`),
     `"sameId"` (the same ID number on another member, from the stored hashes; cannot fire yet for most people, as family entries keep
     no ID hash) or `"age"` (listed as a parent or older relative, but under 12 by the date of birth on the list, a real YYYY-MM-DD).
   - **doubles** needs a BP number on the pair or its payments.
   - **payout**: a family payment (or part `"part": n`) recorded as paid with no proof from the bank after 2 days.
   - **doubles**: a pair kept as "both real" on Possible doubles while the bank shows one line for the two (`"pair": "P-0101+P-0102"`).
2. Write flags.json in the scratchpad (`[{ "kind": "cert", "why": "date", "no": "C-0003" }, { "kind": "paid", "bp": "BP-0042",
   "lineKey": "L…" }]`), then `node tools/money/robot.mjs flag flags.json`. `node tools/money/robot.mjs flags` lists the open ones and
   today's count; `flags 2026-12` gives the month in numbers (also on This week, "Claude this month").
3. At most 50 flags a day, never a second open flag for the same thing, and not again for 30 days after an admin dismissed one for it.
   At most 200 refused a day: send only what you checked. A full admin dismisses a flag with why; you never can, and you never read
   their reason (the activity log has only the flag's numbers). A payout proof's amount, date or account holder cannot be flagged yet (you cannot open payout proofs).
4. Tell the owner: "N flags are on the cards (Flagged by Claude)". Never tell a member about a flag, and never name anyone in one.

## 6l. The bank-line tools: copies, hand money, cash methods (robot key only, 2.85.0)
Three kinds of Claude's proposals that change records, never money (section 3 lessons of 24 Dec). Each kind is OFF until a super
admin switches that kind on (Society settings > Claude's proposals; Claude's proposals on is not enough). Two different admins, as in 6j;
a confirmed one can be put back within 30 days. Members see nothing new.
1. Find candidates (read only, numbers only): `node tools/money/robot.mjs candidates copies`, `... ties`, `... methods`. A candidate
   is a hint from the records, never proof: check each against the statement (and the slip) first, as in steps 6a to 6d.
   - **copies**: a payment waiting for its first check, recorded from a bank line that already backs a confirmed payment of the same
     member (the statement recorded twice), or that is the money an admin added by hand on the line's day. Before you propose: is there
     another line of the same money near it (2 deposits of R150 two days apart are two real payments)? The server refuses one 3 days
     or less from a free line of the same money, but look wider yourself.
   - **ties**: money paid ahead an admin added by hand, with exactly one free bank line that fits (same amount, the line from 7 days before to 1 day after the entry, the line names
     that member alone). `several` lists the ones with more than one line: leave those to a person.
   - **methods**: confirmed "Cash to an admin" payments whose one bank line, tied to them alone, says "Payment Received" (EFT) or a
     cash or ATM deposit (Cash deposit).
2. Add them to fixes.json and run `node tools/money/robot.mjs propose fixes.json`:
   `{ "kind": "removeCopy", "payNo": "P-0110", "lineKey": "L…", "copyOf": "P-0101", "reason": "same line 3 Dec R150 recorded twice" }`
   (copyOf is the confirmed payment, or the hand entry `crd-BP-0042-…` the candidates list gives);
   `{ "kind": "tieHandMoney", "bp": "BP-0042", "entry": "crd-BP-0042-…", "lineKey": "L…", "reason": "bank line 3 Dec R150 is the money added by hand 4 Dec" }`;
   `{ "kind": "setMethod", "payNo": "P-0101", "lineKey": "L…", "method": "EFT", "reason": "bank line 3 Dec shows payment received" }`.
3. The server checks each again and refuses with why: a copy that is cash or a slip with no bank line, in a cash batch, a top-up, with
   anything else on the line, near another free line of the same money, or whose removal could put the member on hold for days
   already past; a line that is parked, tied, recorded or held by another proposal; a hand entry already held by a line; a payment of
   the same money with no bank line (it may be that line's money); a method the line does not show, or a line that is not the
   payment's amount (up to R5 more on a cash deposit). Caps: for a copy and a hand tie the money each is about counts (R500 a
   proposal, R2,000 a day); a method change moves no money and counts in neither (2.85.5, the owner's decision of 25 Dec 2026), and
   since 2.87.1 (the owner, 25 Dec 2026) not in the 100 waiting and 100 made a day either: setMethod has its own 300 waiting and 300
   made a day (500 and 500 while a super admin has the clean-up limits on), so method fixes never fill the room the money fixes need.
   Copies, hand ties and moves keep the 100s (300 with the clean-up limits on). Still one proposal a payment.
   Since the security review of #331 also: a copy whose paid date or slip date is more than 3 days from its line, or after the newest
   saved statement ends; a copy of money added by hand whose line does not name that member alone; money added by hand that an admin
   took off (any of it) later and did not put back (since 2.85.3 not for a Help to finish or early help gift, the undo of a different
   payment, or a take-off put back within 7 days; the reason names the take-off, so look at it before proposing again); a deposit
   added by hand with no line key that fits the line; for a tie, a line more than 7 days before the hand entry or more than 1 day after it
   (the money comes first, 2.85.3). A removed copy of money added by hand ties
   its line to that money (the line is used). A wrong hand tie is taken off by two admins ("Untie from money added by hand" in Bank vs
   app, a super admin asks): never by Claude.
4. Tell the owner: "N bank-line proposals wait in Approvals" and which kinds are still switched off.

## 6m. A payment on the wrong bank line: move it to its own (robot key only, 2.86.0)
The shape of 24 Dec: a confirmed payment tied to a bank line that is not its money (P-0533 on the 29 Nov R150 line, which is really money
an admin added by hand that day, while its own 3 Dec R150 line is free; P-0254 the same with 24 Nov and 28 Nov). The repair of 6f moves a
line to a payment with NO line; this moves a payment OFF its wrong line onto the free line that is its money. One of Claude's proposals
(kind `moveToLine`), **off until a super admin switches that kind on**; records only, no money moves; two different admins (B opens the
old line, the new line and the slip); put back within 30 days.
1. `node tools/money/robot.mjs candidates moves` lists hints (numbers only): payments on one line alone, more than 3 days from their own
   dates, with exactly one free line of their money naming them within 3 days. Check each against the statement and the slip: the new
   line's reference (BP number, or a name that fits only that member), its date against the slip's date, and what the old line is
   (money added by hand that day? another payment?).
2. The new line must be free. When a waiting copy holds it (as P-1008 holds P-0533's 3 Dec line), the copy goes first: tell the owner
   which admins should reject it in To do (`removeCopy` does not fit it: its line backs no confirmed payment while the real payment sits
   on the other line). Propose the move only after that; the server refuses it until then and names the copy.
3. Add to fixes.json and run `node tools/money/robot.mjs propose fixes.json`:
   `{ "kind": "moveToLine", "payNo": "P-0101", "fromKey": "L… (the line it is on)", "lineKey": "L… (its own free line)",
   "reason": "P-0101 sits on bank line 29 Nov R150, money added by hand; its own line 3 Dec R150 is free, slip read R150" }`.
4. The server refuses with why: a payment on more than one line, sharing its line, in a cash batch, a top-up or with one; an old line
   that is a split, a cash batch's, held for a top-up, or a deposit added by hand; a new line of another amount (2.88.1: a cash or ATM line may be up to R10 more, 6p), more than 3 days from
   the paid and slip dates, naming nobody or someone else, or not free (recorded, tied, parked, noted, hand-tied, suggested for another
   payment, held by a deposit or a waiting payment); another payment of that money with no bank line (it may be the new line's).
5. Once confirmed, `node tools/money/robot.mjs proposals` shows on it what happened to the old line. `tied`: it fitted money that
   member's admin added by hand (tieHandMoney's rule, checked in the same save) and is tied to it already; propose nothing more for it.
   `held`: it was not tied (the reason is in `why`), and it cannot be recorded for 30 days: work out whose money it is and tell the
   owner, so two admins tie it to the right money, or the move is put back. Tell the owner: "N moves wait in Approvals"
   and whether the kind is switched on.

## 6n. "Ask Claude to fix this": the ask queue (robot key only, 2.87.0)
Admins ask from a payment card in To do, a member's page (super admins) or a line in Bank vs app. Each ask is a payment (P-…) or a
saved bank line (L…) with an optional short note. Check the queue at the START of every run, and answer each ask in the same run:
1. `node tools/money/robot.mjs asks` lists the open ones (numbers and the note; never who asked).
2. Look at the records as for any other check (owed, gap, proposals candidates, the slip). Then answer, one of:
   - a proposal (6j or 6l) when one of the kinds you may propose fixes it and the rules allow it: `propose fixes.json`, then
     `answer A-0001 proposal Q-0012`. The server checks the proposal is yours, made after the ask, about the same payment or line.
   - a flag (6k) when a flag kind fits: `flag flags.json`, then `answer A-0001 flag F-0007` (the same checks).
   - why you cannot: `answer A-0001 cannot <why>`, with hand (an admin fixes it by hand), nothing (the records are right), never (a
     kind you may never propose), cap (over R500, or too many waiting), unclear (the slip, the line and the records do not show
     enough) or waiting (a proposal or fix for it already waits). The admins read fixed words for each in Approvals.
3. Answering only marks the ask answered. You never accept, confirm or turn anything down: two people decide in Approvals (To do).
   Tell the owner: "N asks answered: X proposals, Y flags, Z could not be fixed by Claude (in Approvals)".

## 6o. Retired: turning down a waiting payment, booking a bank line, money inside another payment, a second bank line (2.91.7)
The owner, 26 Dec 2026: "tools that do the same job? can't we confirm and if that's the case.. use one". Claude no longer proposes
`declinePending`, `bookBankLine`, `undoInsideCopy`, `untieSecondLine` or `topUp`, and their candidates (`declines`, `bookings`,
`insides`, `unties`) are gone; the server refuses them. Put what you find on the owner's "please check" list instead, with the tool
the admins use:
- a payment waiting for its check that is a bank test, a copy, not in the bank or someone else's: an admin rejects it in To do with
  the fixed reason (a copy the member should never see is still removeCopy, 6l);
- a bank line that is no member's money (interest, a fee): book-out (6g) for money out; interest is recorded as other money by an admin;
- a confirmed payment whose money is inside another payment of the same member: suggest the undo (`suggest-undo`, "Payments
  recorded twice");
- a payment on a second bank line: an admin puts the line back on This statement;
- a payment captured for less than its bank line: `topup-suggest` (6i).
A turned-down payment or booked line made before 2.91.7 still shows in Approvals and can be put back by two admins until 24 Jan 2027.

## 6p. The paid date, and a cash fee on a move (robot key only, 2.88.1)
The same machinery as 6j: OFF until a super admin switches the kind on, A accepts, a different B opens the evidence and confirms, put
back within 30 days. Rules: supabase/functions/api/lib/morekinds.js (and linemove.js for the move). Numbers and plain words in every
reason, never a name.
1. `node tools/money/robot.mjs candidates dates` (hints; check the slip and the statement yourself first).
2. `setPaidDate`: { payNo, date, lineKey } (its one bank line, tied to it alone), or { payNo, date } for its slip's date when it has no
   bank line and the phone's read of the slip shows one date (Claude's read, if any, agrees; Claude's read alone is not enough). 7 days or less; refused across a month or the day a contribution opened or was due
   (that is for a super admin by hand, Fix the money: it could change what was late). An R0 correction entry in the ledger. Records only.
3. `moveToLine` (6m) onto a CASH or ATM deposit line may be up to R10 more than the payment (the owner's decision of 25 Dec 2026):
   the extra is the cash deposit fee, kept by the society. Say so in the reason ("R10 fee"). An EFT line must still be the payment's
   amount; top-ups stay at R5 (6i).
4. Tell the owner: "N proposed (setPaidDate), waiting in Approvals". Never accept or confirm.

## 6q. Money that should not count, and a correction with its payments (robot key only, 2.105.0; 2.108.0)
The same machinery as 6j: each kind is OFF until a super admin switches it on, A accepts, a different B opens the evidence and confirms. Evidence as in 6j.
Rules: supabase/functions/api/lib/undocounted.js and paircorrection.js.
1. `undoCounted`, only when `suggest-undo` cannot: a **confirmed** payment that was counted and should not be.
   - `{ "kind": "undoCounted", "payNo": "P-0101", "code": "bank", "reason": "…", "evidence": { …, "sure": "certain" } }`: the money is not in the bank. Saved
     statements hold every day around it, and no free line fits it.
   - `{ …, "code": "someone", "lineKey": "L…" }`: its one bank line names one OTHER member alone. Once it is undone, a person taps Put back on that
     line in This statement, and only then can the line be recorded for its owner.
   - It runs the app's own "Reverse a payment": what the payment paid is owed again, credit it gave comes off. **It cannot be put back**; the payment
     can be recorded again. So `sure` must be `certain`: anything less goes on the "please check" list.
   - Refused, with why: it looks like a copy of another payment of the same member (use `suggest-undo`), a top-up, cash handed to an admin, a payment two
     admins said is real or with a note, one a person marked as seen, one that gave Help to finish, one a later payment built on, or when the member would
     owe a contribution that is past due or go on hold again. A super admin does those by hand.
2. `pairCorrection`: `{ "kind": "pairCorrection", "no": "M-0004", "payNos": ["P-0101", "P-0102"], "reason": "…", "evidence": { … } }`. Other money OUT that was only
   written to correct payments counted too high, with those payments (at most 6). Together they must be more than their bank lines by exactly the
   money out, to the cent. Records only, no ledger entry; both sides then stand under "Corrections with their payments". Put back within 30 days.
   Two more shapes since 2.108.0 (every example is invented):
   - **Money added by hand.** The money out corrected money paid ahead that an admin added by hand and that was the same money as a payment. Send its
     ledger ids in `entries` (as `candidates ties` and `tieHandMoney` name them), alone or with `payNos`, at most 6 in all:
     `{ "kind": "pairCorrection", "no": "M-0004", "payNos": ["P-0101"], "entries": ["crd-BP-0042-1701590400000"], "reason": "…", "evidence": { … } }`.
     An entry with no bank line counts whole; one tied to a line counts against that line. Example: entries of R150, R150 and R80 with no line, and an entry
     of R100 with P-0101 of R75 on one R100 line: 150 + 150 + 80 + (100 + 75 - 100) = R455, the money out.
   - **A payment inside another.** A payment with no bank line, next to a payment of the SAME member, not smaller, that has one. Example: P-0102 R75 (no line)
     inside P-0103 R300 on a R300 line; money out M-0005 of R75: `"no": "M-0005", "payNos": ["P-0102", "P-0103"]`.
   - Refused when it is not certain: a free bank line of the same amount names that member near that day (it may be that very money: look at that line
     first, `tieHandMoney` or a tie), the entry is in another pair, or it is about the admin you work for. The card says for each member whether an
     admin took the money paid ahead off again. When it says nobody did, tell the owner: the member may still have that money.
3. Not for a payment on the wrong line (Put back on This statement) and not for a bank line with no payment (`record`): one tool for each job.
4. Tell the owner: "N proposed (undoCounted), waiting in Approvals; they cannot be put back". Never accept or confirm.

## 6r. A closed month (2.107.0): nothing in it changes, and Claude never closes or re-opens
1. A super admin closes a balanced statement (each side R50 or less) and a different full admin approves; the same two steps re-open it. **Claude never
   does either: the robot key can neither ask nor approve.** Never offer to, and never look for another way (never SQL, which goes past the lock).
2. On a closed month the server refuses, with "This month is closed. Re-open it first (two admins).": a tie or taking it off, a split, a park or note,
   recording or booking from its lines, a move, a repair, a put back, an undo, reverse or correction of its payments, other money dated in it, saving the
   same statement again, a suggestion or proposal for it, and approving one asked before the close. Stop there and tell the owner; do not try again.
3. A line is locked when ANY closed statement holds it. A longer statement from the same first day still uploads, and its newer lines work as always.
4. Still allowed: a new payment, a family's payout, holds, credit, confirming a waiting payment whose line is not in a closed month, and turning down one
   that is not tied to such a line.
5. The nightly check "Closed months have not changed" fails when a closed month moved (usually a payment confirmed later with a paid date in it). Say
   which payment it was, as facts. The owner decides whether to re-open.

## 7. Telling the owner and the admins
- Owner: a few short lines. How many recorded (payment numbers), how many to check, how much money that is, and the honest
  answer to "is slow paying because of missing captures" (usually: only a little of it).
- Admins: letterhead pictures (`letterhead-post`, "FOR ADMINS ONLY"): 1) "Please confirm these N" (payment, BP, amount, a
  note where it pays registration or leaves a claim owed); 2) "Please check these" (BP, date, payer, the one question) and
  payers who are not members ("who do they pay for?"). BP numbers and payer names are fine for admins; never for members.
- Proof pictures and reports have names: they stay in the scratchpad, never in git.
