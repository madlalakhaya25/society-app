# Data model

One project hosts many societies. Every society's data sits under its own `societies/{sid}` path,
so societies never see each other's data.

## Storage

Each record is one JSON document in the Postgres table `public.docs`, keyed by its path
(`societies/busizwe-phuthuma/members/BP-0001`). Dates are stored as `{ "$date": "<ISO time>" }`.
The table has row level security switched on and no policies, and the browser roles have no rights on it
or on its functions, so only the server (the `api` Edge Function, with the service key) can reach it.
Changes that must happen together (a payment and the member it pays for) are written in one database
transaction; if someone else changed the same records first, the server retries.

```
societies/{sid}                      Society profile and settings (name, cap, fees, bank details, branding; extraTime { on, maxDays, by, at } 2.26.0)
  members/{bp}                       One member: details + whole family list in one document (one read per lookup)
                                     When the main member died and the next of kin took over (lib/kin.js): pastMain [{ name, surname, cell, idHash, mainRequestNo,
                                     mainDeceasedAt, ... (the late member's own fields), kin (the next of kin's entry as it was on the list), at, by }] and
                                     mainSince (the new main member's own date for the 30 days). joinedAt, the fee, calls, credit and holds stay.
                                     Members read only kin.addedAt and kin.firstList of pastMain (lib/reads.js)
                                     2.100.0: the cash deposit fee kept on a bank line is `fee-{line key}` (kind cashFee, money in, line, n, the line's
                                     day; cashfees.js); a change is `-2`, `-3` and so on with the difference (undo: true below R0). A line's fee is
                                     its entries added up. Added by the app only while `society.cashFees.on` is true
  joinGroups/{JF-0001}               2.101.0: a joining fees group: { no, name, from, to, fee, keys (bank lines), payNos, status 'on' or 'undone', rev,
                                     by, approvedBy, at, edits }. Each line has statementLines/{key} with joinGroup, joinName, joinFee and payNos: []
                                     (so it is not free, and not bank proof); each payment has joinGroup (null once taken out). Nothing says which
                                     line paid which payment. Admins only (lib/joinfees.js, adminjoinfees.js)
  payments/{paymentNo}               Proof-of-payment uploads and cash entries, with the check/confirm trail
                                     memberWhy (2.55.6): why it was not accepted or was undone, as the member reads it (a key of lib/payreasons.js,
                                     or ''). undoneReason and every other note are for the admins; members read only MEMBER_PAY_FIELDS (lib/reads.js)
                                     2.128.0, for the admins only (lib/saywhy.js): rejectNote, what the admin typed when rejecting; sameMoney, which
                                     money it is the same as (a payment number, or 'hand': money added by hand; an undone one has undonePair for a
                                     number); whyAdded { by, byEmail, at }, who gave the reason afterwards (adminPaymentWhy). null once checked again.
                                     They only say something: nothing counts or ties money by them
  calls/{callId}                     Contribution calls (one per death), who has paid. main: true when the main member died (none on older ones). collected, contributors (also on requests/{requestNo} and each of its
                                     parts): a snapshot from when the family was last paid, not today's total: late contributions come after it. For
                                     what was collected so far, count the members whose calls hold this callId, times amount
  requests/{requestNo}               Support requests (claims): keyedByEmail (the admin who reported it for the member; they never approve it), idKind ('other' passport or permit, 'none'; none for a South African ID number), certNo, idPep (2.29.0; idHash on requests approved before)/idLast4, firstApproval { by, email, at, reason, warns, ... } while a second admin must approve (any ✗; 2.7.0), approvedBy, secondApprovalBy, payout
                                     (the one waiting payment: version, part, final, release, held, keep, ask, accountChange, callCheck; 2.20.0), parts
                                     [{ n, final, release, amount, keep, account, bankRef, approvals, proof, paidBy, paidAt, ... }] and paidSoFar (paid
                                     in parts, 2.20.0), heldBack { amount, from, at, finalPart, cap, released { amount, part, at, by } } (2.20.1 to 2.118.0 only, nothing new is held since 2.119.0: R500; 2.48.0: the last part is everything collected up to R15,000 less what was paid
                                     held back from the final part, from when collection ended, until released as one last part; the request stays
                                     approved until then; also on calls/{callId}), finalEarly { fix, by, at, how, reason } (2.120.0: the family took its last part as its final payment;
                                     status paid, paidAmount = paidSoFar, paidAt = that part's; finalEarly: true on calls/{callId}),
                                     payoutVersion, partsStop { stopped, ask, last, history }, finishAsk, bankLetter { file, hash, at, by, changedAt,
                                     robotRead, facts { holder, bank, last4 } } and bankLetterBefore (the family's bank confirmation letter, 2.20.0).
                                     Rejected (2.55.6): rejectedBy, rejectedByEmails, rejectedAt, rejectedReason (admins only), rejectedFor ('hold' since 2.94.0: the member sees the hold's dates) and phoneOpen; the person's
                                     requestNo is cleared and rejectedNo set (mainRejectedNo for the main member). A requestNo that points at a rejected
                                     request counts as free
  approvals/{id}                     Family changes waiting for an admin (kind add, fix, merge, replace, move, correct or putback)
  doubleChecks/{P-a+P-b}             A possible double an admin decided: "both are real" (with why, and the bank line when needed) or one undone;
                                     or only robotNote (Claude's note, 2.8.0) while the pair is still open (no decision field). 2.37.0: a restore
                                     (payments.restored) makes it both-real and keeps what it said before in was { decision, undone, reason, by, at }
  admins/{email}                     Admin: name, role (full | limited), privacy acceptance, super (true: super admin, set by data, or a deputy the owner made: deputy { by, byEmail, at }, 2.103.0), bp (2.29.0:
                                     their own BP number when they are also a member, set by the owner; they never confirm or approve for it),
                                     pinHash, pv (PIN version: a new PIN signs out every phone), pinLink (2.29.0: the id of the one-time link to
                                     choose a new PIN after the owner reset it; never sent to a browser)
  cellChanges/{N-0001}               2.29.0: a new cellphone number asked by one admin, waiting for a different full admin: { no, bp, member, who:
                                     'main' | family person id, person?, from, to, status: to-check | confirmed | rejected, askedBy, askedByEmail,
                                     at, decidedBy, decidedByEmail, decidedAt, note }. Full admins only
  payers/{PY-0001}                   2.26.0: the payer register: { id, bank, last4 (3 or 4 digits, never the whole account), names: [as the bank
                                     or slip shows them], refs: [references it uses], pays: [BP numbers], links: [{ bp, from { kind: statement |
                                     slip | admin, ref, pay, day, amount }, suggestedBy, confirmedBy, confirmedByEmail, confirmedAt }], removedLinks
                                     (taken off, with removedBy, removedAt, why), createdAt, createdBy, updatedAt }. Admins only, via actions.
                                     2.36.0: names are only people's names (payers.cleanName); refs are kept but no longer recognise a payer. A
                                     link with confirmedBy "Own name (the app)" was made when a payment was confirmed for a member whose own name
                                     is on the line (payerLearn); it is taken off (removedLinks) when that payment is undone or rejected
  learnQueue/{P-0001}                2.78.0: a note { no, key, by, byEmail, at }, saved with an admin's decision on a payment and deleted once the
                                     payer register and memory have learned from it, after the answer (afterpay.js). One still there was
                                     missed: the nightly run does it. Never readable by a browser; nothing about money
  payerLinks/{pl + 16 hex}           2.26.0: a suggestion "this payer pays for BP-…" (from Claude or the backfill): { key, ident, payer { bank,
                                     last4, name, ref }, payerId, bp, from: [...], refSays: [BP numbers the reference names instead], status:
                                     suggested | confirmed | rejected | withdrawn, by, robot?, backfill?, at, decidedBy, decidedByEmail, decidedAt,
                                     note, withdrawnAt?, withdrawnBy?, withdrawnWhy? }. The key is a hash of the payer and the BP number, so a
                                     rejected suggestion is never made again. 2.27.2: made only from confirmed payments (from[].pay), when an
                                     admin confirms one (adminpayers.payerLearn) or by the backfill; withdrawn when the only payment it came from
                                     is undone or rejected (it may then be suggested again from another payment). 2.36.0: read through
                                     payers.payerReview (one item per payer for the admins; no-payer junk left out); adminPayerTidy confirms the
                                     own-name ones and closes the junk (status withdrawn, withdrawnWhy "No payer in it: …", withdrawnByEmail)
  flags/{kind_…}                     2.26.0: a flag for admins (linked:BP-a+BP-b, late:BP-…, soon:C-…; ':' kept as '_'): { key, kind, bps, why,
                                     firstSeen, status: kept | fine, note, by, byEmail, at, whySeen, history: [{ status, note, by, at }] }. Worked
                                     out from the records (flags.js) every night and when opened; only the record of what an admin said is kept.
                                     whySeen leaves out the number of holds (2.27.2), so a "Watch" flag said fine does not reopen when it changes
  extraTime/{callId}_{bp}            2.26.0: extra time asked for one member on one contribution: { callId, bp, days, reason, status: asked |
                                     given | refused | taken back, askedBy, askedByEmail, askedAt, until, givenBy, givenByEmail, givenAt, ... }.
                                     Once per contribution per member (the id). When given, also members/{bp}.extra[callId]. 2.34.0: given
                                     at once by one full admin (status given, asked and decided by them, oneAdmin: true); an ask from
                                     before 2.34.0 still asked is given or refused by any full admin
  credits/{bp-ms-hash}               2.30.0: every change to a member's credit (money paid ahead), kept for good: { id, bp, amount, reason, ref, by,
                                     at, balance (the credit it left), callId?, payNo?, copied? (a line from before 2.30.0, copied from the
                                     member), rebuilt?/approx? (put back by Repair tools > Credit history, now More > Other tools) }. Written in the member's own
                                     transaction (adminauth.withMember, credits.saveCreditMoves); the member keeps only the last 20 in creditLog.
                                     2.38.0: a "Used for L-…" line added by the one-time repair (usedline.js) also has repair
                                     ('credit-used-line-2.38.0'), repairedBy (who asked), approvedBy, repairedAt, approx? (dated when the
                                     contribution opened) and no balance; the same fields are on its copy in members/{bp}.creditLog
  deposits/{id}                      (2.48.0: before [payment numbers] when its first payment was rejected or undone and it was recorded again; sameAs: the
                                     payment it is the same money as, so the line is not free) Bank lines: unlinked deposits ({ id, date, desc, amount, status: open | assigned | set aside, ... }) and,
                                     since 2.30.0 created in the same transaction as the payment, each statement line recorded as a payment
                                     (id: line + hash of its date and amounts; payNo), so one bank line is one payment. 2.37.0: alsoPays [payNo]
                                     (a payment restored after it was undone as a copy of payNo: one R150 line, two R75 payments; the money
                                     check and banked.bankLineNos count it as banked) and tied [{ no, why: 'restored', by, at }]; statementLines
                                     get the restored payment added to payNos, with the same tied list. An unlinked deposit whose payment was
                                     rejected or undone is on the list again and can be linked again. second { why, of [ids], by, byEmail, at }: the
                                     same date and amount was already here and an admin said it is a second bank line
  fixes/{F-0001}                     2.31.0: a risky fix asked by one admin, waiting for a different full admin (fixes.js, To do > Second
                                     admin): { no, kind (undoPayment | undoCopies | closeRemove | memberLeft | paidDate | moveLine | fixProof |
                                     waitFrom | wait3From (2.115.0) | askedDay | overBanked | earlyMore (2.110.0: data { no, picks: [{ bp, amount }] }; boosts/{no}.gifts[bp].extra [{ amount, pay, fix, at }], in its amount) | moveHelp (2.118.0, movehelp.js: data { no: the family that gets it, from, amount: rands each, picks: [{ bp, amount }] }; boosts/{from}.gifts[bp].out [{ amount, to, pay, fix, at }], not in its amount any more, and boosts/{no}.gifts[bp].extra [{ amount, pay, from, fix, at }], in its amount; a gift of only moved money has via 'moved') | finalEarly (2.120.0, finalearly.js: data { no, how, why, was: the figures the asker saw }) | kinTakeover, kinUndo (kin.js: data { bp, personId or requestNo, name, late }) | restorePayment (2.37.0) | reversePayment (2.104.0, adminreverse.js: data { no, reason, memberWhy, steps: what the asker saw }) | undoClosedPayment (2.43.0; 2.44.0: data { no, reason, reopen?, partBefore? }; verified earlier parts are saved and shown to the approver; 2.48.0: always reopen, to-check without returning closed shares to credit) | usedLine (2.38.0, data.items [{ bp, id, amount }], bps) | holdChain (2.39.1, data.items ['BP-…|void or back|L-…|since ms'], bps) | bankRepair (2.40.0, data { items: the asked rows' keys 'id|move|L…|from|to|shared?' or 'id|undo|P-…|same as', left: OK rows over the 100 cap, before: ms (rows suggested later are left out), reason }, bps) | bookOut (2.41.0, key 'all', data { items: the asked bookings' keys 'id|kind|amount|L…:part,…', left, before, reason }, bps: the BP numbers of the families whose payout fee is booked)), label, data (what to do once approved), key (one waiting fix per thing),
                                     summary (record numbers only), reason, bp?, bps?, status: to-check | running | done | rejected, askedBy,
                                     askedByEmail, askedSuper, askedBp?, at, decidedBy, decidedByEmail, decidedAt, note, result, lastTry { by, at, error } (it
                                     could not be done when approved; still to-check) }. The asker never approves; a fix older than 7 days cannot
                                     be approved (ask again). Full admins only. 2.34.0: only undoPayment, overBanked, moveLine, askedDay and
                                     waitFrom are still asked (fixes.TWO_ADMIN_FIXES; 2.37.0 adds restorePayment and 2.38.0 usedLine, both asked by a super admin only); the other kinds are made at once by one full admin, and a
                                     fix of those kinds from before 2.34.0 still waiting is approved by any full admin, the asker included
  bankRepairs/{id}                   2.40.0: a bank line repair suggested by Claude or a full admin (bankrepair.js, adminbankrepair.js): id
                                     move-{lineKey}-{toPayNo} or undo-{payNo}; { id, kind: move | undo, payNo, lineKey?, fromPayNo?, toPayNo? (= payNo),
                                     shared? (the line stays on fromPayNo and also pays toPayNo), sameAs? (undo: a P number, or 'hand credit
                                     YYYY-MM-DD R75'), evidence (numbers, dates, amounts and plain words only, never a name), by, byEmail, robot,
                                     at, status: open | done | dropped, doneAt?, doneBy?, approvedBy?, fix? (the F number), droppedBy?,
                                     droppedByEmail?, droppedAt?, dropReason? }. Created once (an id already there is skipped, never
                                     overwritten); only a person drops one; only an approved bankRepair fix marks one done. Not readable with the
                                     generic read: only adminBankRepair (super admins) shows them. statementLines/{key}.moved[] entries made by a
                                     repair have repair (the row id)
  bankOut/{key}                      2.41.0: a money-out line of a saved bank statement (moneyout.js, adminmoneyout.js), keyed as the money
                                     check keys a line (reconcile.lineKey: date, in, out, fee, balance): { key, d, in, out, fee, bal, desc (the
                                     bank's words, 160 characters), by, byEmail, robot?, at, booked? { out?, fee?: the booking id }, bookedAt? }.
                                     Saved by a full admin (Money > Bank statement check, Save the money-out lines) or Claude (book-out), only
                                     inside a saved statement's dates; created once, never changed except booked (by an approved bookOut fix)
  outBookings/{id}                   2.41.0: money out to book in the ledger, suggested by Claude or a super admin: id cost-{hash8},
                                     chg-{YYYY-MM}-{hash8} or fee-{C-…}[-p{n}]-{hash8} (of the lines and amount, so the same booking is never
                                     saved twice); { id, kind: cost | charges | payoutFee, amount, reason (Claude's: numbers and plain words
                                     only), items [{ key, part: out | fee | auto }], month? (charges), request? and part? (payoutFee, 0 = paid in
                                     one go), by, byEmail, robot?, at, status: open | done | dropped, entry?, doneAt?, doneBy?, approvedBy?,
                                     droppedBy?, droppedByEmail?, droppedAt?, dropReason? }. 2.93.0: kind moneyIn (id in-{hash8}, items
                                     [{ key, part: in }]): money in with no member (bank interest) on one saved bank line; done makes an M-
                                     other money in with line and booking (the id), its ledger entry has line and bookedAs (never booking),
                                     and the row keeps other (the M- number) instead of entry. Created once (2.125.1: an
                                     open moneyIn of Claude's that it may not suggest is taken over by a super admin's own, robot
                                     removed); only a person drops one; only an approved bookOut fix marks one done. Checked again before asking and once more in each booking's
                                     transaction: every amount is exactly the bank line's (a cost: its money out; charges: the sum of the parts
                                     named, all in that month; a payout fee: the line less what the family received, at most R250, the part
                                     marked paid between 3 days before and 30 days after the line); a part of a line is booked once; a cost that
                                     may be other money already recorded, a payout, or an approved payout not marked paid yet is by hand. The
                                     approver is neither the asker nor the admin who suggested any of them (Claude counts as the super admin it
                                     works for). Not readable with the generic read: only adminBookOut (super admins) shows them
  robotCalls/{autoId}                One line per call by Claude (the robot): when, which action, about what, allowed or refused
  log/{autoId}                       Admin activity log (never edited, never deleted; 2.31.0: a database trigger refuses any change or delete)
  ledger/{id}                        The money ledger (2.10.0): one entry per payment, payout, credit and other money. 2.31.0: never edited or
                                     deleted (the same trigger, `docs_append_only`); a mistake is put right with a new entry. A corrected paid date
                                     is a correction entry `fix-{P-no}-{ms}` { kind: 'correction', amount: 0, fixes (the entry it corrects), field:
                                     'day', now, was, note }; the pages show the corrected entry on its new day with `dayWas` (ledger.withCorrections)
                                     and the totals leave corrections out. 2.41.0: money out booked from the bank statement (an approved
                                     bookOut fix) is `bank-{booking id}` (kind other, ref 'Bank statement' or 'Bank charges Nov 2026') or
                                     `bank-fee-{C-…}[-p{n}]` (kind payout, ref the request, part n: the bank fee on that payment to the family),
                                     with booking (the outBookings id) and lines (the bankOut keys), dated the latest line's date; the ledger
                                     check wants one for each done booking and counts none extra
  errors/{autoId}                    System errors and refused requests, for the problems list in Insights (owner)
  stats/roster                       One small list of every member's key facts (admin screens read it in 1 read)
  stats/bankSides                    2.106.0: the newest statement's two sides as last worked out (banksides.js): { id, from, to, bankMore, appMore,
                                     apart (cents), at }. Used for 5 minutes; full admins only
  stats/moneyCheck                   2.31.0: the last nightly money check (nightcheck.js): { day, at, by, checks: [{ id, title, status: ok | fail |
                                     unchecked, count, items (record and BP numbers only, at most 50), note }], failed, unchecked, passed,
                                     counts }. Full admins only (adminMoneyCheck); the log has one line a night. 2.103.0: the statement check also
                                     keeps gap and sides { bankMore, appMore, explained }, in cents
  private/...                        Code hashes, wrong-code counters, number counters (never readable from any browser)
                                     2.29.0: private/limits/ip/{hash} (wrong tries from one internet address, a peppered hash of it; never the
                                     address), private/limits/joinip/{hash} (joins a day from one address), private/links/members/{bp} (the
                                     member's sign-in link: hash, exp, tries, set: the member chooses a code with it, by), private/links/admins/{id}
                                     (the one-time link to choose a new PIN), private/calls/requests/{requestNo} ({ callId }: the one contribution
                                     a support request ever opens)
                                     private/partrefs/refs|proofs/{key}: a bank reference or proof file used for a part (once only, 2.20.0)
```

## Member document (`societies/{sid}/members/{bp}`)

| Field | Type | Notes |
|---|---|---|
| bp | string | `BP-0001`, never reused |
| name, surname | string | |
| cell | string | 10 digits, `0821234567` |
| status | string | `active`, `waiting`, `left` |
| joinedAt, leftAt | timestamp | |
| pastLeaving, rejoinedAt | array (last 10), timestamp | Set by "Bring back": `{ leftAt, reason, backAt, backBy, backReason, familyWaits? }`. A death between `leftAt` and `backAt` is never supported (waiting.js `awayOn`); with no `leftAt` the admins are warned instead. `familyWaits`: a return from this release on, when everyone living on the list got `backAt` (an earlier one in `backWas`) and waits 30 days again; returns before it have none. The member reads the two dates only. |
| regFee | map | `{ status: 'paid' \| 'unpaid' \| 'checking', paymentNo, paidAt }` |
| family | array (max 14) | `{ id, name, surname, role: 'next-of-kin' \| 'dependent', relationship, cell?, addedAt, approved, deceasedAt? }` One entry per person (2.19.0): a merge keeps the next of kin with the earlier `addedAt` (its own in `addedAtWas`) and lists the removed entry in `merged`. A corrected relationship or date of birth keeps `correctedAt`, `correctedBy` and `correctedWas`. A person removed by mistake and put back keeps `addedAt`, and `offList: [{ removedAt, backAt, by }]`: a death in those days is never supported. The member reads neither who nor why. |
| popia | map | `{ version, acceptedAt }` |
| onHold | map | `{ since, callId, fromDue? }` when a contribution is unpaid after 5 days (`rules.PAY_DAYS`; 48 hours before 2.16.0). 2.30.0: `since` is the member's own due time (with any extra time, `rules.holdStart`) and `fromDue: true`; before, it was when the check ran. A payment that reached the app before `since` ends such a hold as void (`endedBy: 'paid-in-time'`). Since 2.23.0 also `also: [callId]` (an undone payment made another contribution owed again while on hold: one hold, from the earlier start, ending when all are paid) and `again: [{ ref, at, was }]` (the undone payments that put it back on). 2.117.0: `own`: only on a hold put together from two (`also` and `again`): when it began for its own `callId`, before `since` moved to the earlier start (`rules.holdBack`). Once the undone payments count again, `rules.holdSplit` makes two of it: the older one goes back to `holds`, and `since` is `own` (which is then gone). A hold put together before 2.117.0 has no `own`: its own start is the due time (`rules.holdStart`), or nothing is changed when that is not certain. |
| holds | array | 2.23.0: every hold that ended, oldest first: `{ callId, since, until, endedBy: 'payment' \| 'credit' \| 'joined-late' \| 'not-due' \| 'paid-in-time', ref, also?, again?, void?, rebuilt? }`. Written only by `rules.endHold` (2.117.0: `rules.holdSplit` uses it too, and puts the record in its place by `since`, with `again` kept). `until` is when the payment reached the app (`payments.receivedAt`) or the credit was applied, never before `since`. `void: true` for holds the app lifted itself (never a stop). `rebuilt: true` for holds worked out from the activity log by the one-off `adminRebuildHolds` (2.23.0; gone since 2.91.8, its holds stay). A death from the SA day of `since` to the SA day of `until` + 72 hours (`rules.HOLD_GAP_HOURS`; 48 hours in 2.23.0) is a hard stop. The window is worked out from `since` and `until` each time; it is not stored. An undone payment takes its record out again (`rules.holdBack`). 2.37.0: a record put right by a restore has `restored: { from: paymentNo, at, was: { until, endedBy, ref, void } }` (what it said before); `void`/`endedBy`/`until`/`ref` are then the restore's. 2.39.1: a record changed when the member's later holds were checked again with all her payments (holdchain.js, by a restore or by the one-time repair) has `chain: { from: paymentNo, how: 'void' \| 'back', why, was: { until, endedBy, ref, void }, at, by?, approvedBy? }`; `back` puts a hold a restore voided back as `restored.was` said; the repair also sets `repair: 'hold-after-restore-2.39.1'`. |
| extra | map | 2.26.0: `{ [callId]: { until, days, reason, askedBy, givenBy, givenByEmail, at } }`, extra time given on one contribution (the owner's decision of 19 Dec 2026: at most 3 days, `societies.extraTime.maxDays`; once per contribution; asked before the due time with a reason; a different full admin confirms it). Until `until` there is no hold for that contribution (`rules.memberDue`, used by `rules.holdsDue`). The member reads only `{ until, days }`. |
| credit, creditLog, creditKept | number, array, bool | Money paid ahead, to the cent. `creditLog`: the last 20 changes for the pages; every change is also in `credits/{id}` (2.30.0). `creditKept`: the lines from before 2.30.0 were copied there. |
| early | map | 2.55.8: early help, money paid before Help to finish was switched on, kept apart for it (earlyrules.js). `{ left, marks: [{ pay, amount, left, gave: { [boost no]: rands }, back, fams: [L…], why, by, approvedBy, fix?, at, done: '' \| 'used' \| 'back' \| 'left' \| 'member' \| 'admins' \| 'removed' }], told?: { amount, kind, at } }`. Kept money is not in `credit`: each move has a credit line ("Kept for Help to finish (P-…)", "Early help used (P-…)", "Early help back to money paid ahead (P-…)", "Early help mark removed (P-…)"). `left` is the sum of the marks' `left` (nightly check "Early help adds up"). A payment waiting for a check has `early: { amount, fams, why, by, approvedBy, at }`, kept when it is confirmed (`applied.early`). A gift from it has `early: true` in `boosts/{no}.gifts`. Members read only `left` and `told` (30 days). |
| part | map | `{ [callId or 'REG']: rands }` paid towards something not yet paid in full. 2.30.0: a contribution is paid only when money (or credit) covers all of it, to the cent; before, R5 short counted as paid. |
| cv | number | The secret code's version. 2.29.0: every member session carries it, and a new code (or leaving) ends them all at once. |
| resets | array | 2.29.0: the latest 10 `{ what: 'link' \| 'cell', by, byEmail, at }`: who sent a sign-in link or asked to change the cellphone number. For 30 days that admin does not confirm a payment sent from this member's account (`resets.js`). Admins only. |
| fullyActive | bool | derived: active + registration fee paid + family list registered |

Why the family list is inside the member document: a member lookup is then a single read
(fast and inside the free quota), and a family can never be half-saved.

## One admin, one decision (payments, 2.6.0)

Fields on `payments/{paymentNo}` and `doubleChecks/{key}` that keep two admins from deciding the same money twice:

| Field | Type | Meaning |
|---|---|---|
| payments.checking | map or null | `{ by, email, at, until, seen? }`: the admin who opened the payment to decide it. Theirs until `until` (10 minutes with no heartbeat; since 2.25.0 `seen` is the server's time of the admin site's last "still checking", sent once a minute while the payment is open on a screen that is showing, and `until` is seen + 3 minutes: lib/claim.js); written in a transaction, so of two admins opening it at once exactly one gets it. Given back with `release`; after `until` another admin takes it by opening it; the super admin can take it over earlier with a reason (log: "Took over a payment"). |
| payments.held | map | `{ at, pairs: [paymentNo], kinds, line }`: when it was saved, it looked like the same money as these earlier payments (`kinds`: `double` same member and amount within 2 days or the same paid date, `file` the same proof file, `slip` the same slip, `second` paid ahead within 3 days of about the same amount). `line: true`: "Both are real" needs the bank line. Shown to the admin and the member; the server works it out again at Confirm. |
| doubleChecks.line | string | The bank statement line of the second payment, required when the pair is `second`. |
| doubleChecks.bps | array | Both members' BP numbers, when one slip or file paid for two members. |
| payments.reversed | map | 2.104.0: undone by a full reverse: `steps` (each step, no names) and `at`. null after it was re-opened (kept in `earlier`). |
| payments.restored | map | 2.37.0: the payment was undone as the same money as `pair` by mistake and confirmed again (adminrestore.js, asked by a super admin, approved by a different full admin): `{ at, by, byEmail, approvedBy, approvedByEmail, reason, pair, proof: 'bank' \| 'slip' \| 'asker', proofWords, line?, receivedAt, paidOn }`. `receivedAt` and `paidOn` are the payment's own, unchanged. The round the undo ended is in `earlier` (with its `undonePair`) and `undonePair` is null. A payment with `restored` is never restored again. Its new ledger entry is `pay-P-…-r{round}`, dated the day of the restore. |

## Secret codes

Member secret codes are stored only as HMAC-SHA256 hashes in `private/codes`, using a pepper that is
created inside the Supabase Vault (a copy of the tables alone is not enough to test guesses), and checked
inside the server. Wrong-code limits (5 an hour, 15 in 6 hours per member; admin alert at 30/100/300
society-wide) are kept in the function, as in the current app.

2.29.0 (the owner's decision of 19 Dec 2026): admins never see a member's code. A member chooses their own code (6 digits) with a
one-time sign-in link an admin sends on WhatsApp (48 hours, once, replaced by a newer one); codes from before keep working. Every try
is counted in a transaction before the code is checked; one internet address may have 20 wrong tries an hour, and after 600 wrong
codes in an hour in one society, codes wait until the hour is over (a sign-in link still works). ID numbers (on members, requests and
what Claude read) are kept as a hash with the vault pepper (`idHash` on members, `idPep` on requests); requests approved before keep
their older `idHash` and both are compared.

## Sign-in

- **Members:** BP number + cellphone (or their next of kin's) + secret code -> `memberSignIn` -> a session
  token `{ sid, bp, role: 'member' }` signed by the server, valid 12 hours and kept only until the tab
  closes. The server then lets that browser read only its own member document, payments and requests.
  2.29.0: every member session (and a super admin's "view as member") carries the code's version `cv` and ends when the code
  changes or the member leaves.
- **Admins, option 1: name + PIN** (as in the old app). The sign-in list shows only admin names. PINs are stored
  as HMAC hashes with the vault pepper; PINs from the old app arrive as their old hashes and are re-stored on first
  use. 5 wrong PINs an hour (15 in six hours) lock that admin. 2.29.0: an admin makes only their own new PIN (signed in with
  Google); the owner resets another admin's PIN with a one-time link with which that admin chooses a new one (logged). The
  session lasts 6 hours, ends when the tab closes, and counts only for its own society.
- **Admins, option 2:** Google sign-in through Supabase Auth (2-step verification on the Google account). Roles come
  from `societies/{sid}/admins/{email}`; every request re-checks that document, so removing an admin stops
  their reads and actions at once. Only owners (`owners` on the society) manage admins.

## Super admin

A full admin whose admin record has `super: true` (the owner). There is no button for it: set it in the database, for example
`update public.docs set data = jsonb_set(data, '{super}', 'true'), version = version + 1, updated_at = now() where path = 'societies/<sid>/admins/<email>';`
(and `'false'` to take it away). On a limited admin it counts for nothing. Beyond a full admin, a super admin can (`adminsuper.js`):

- **View as a member** (`adminViewAs`): the member page opens in a new tab with a 30-minute member session that names the admin.
  The page shows "Viewing as BP-xxxx (read only)". The server answers that session with reads only, and stops it at once if the
  admin is no longer a super admin. Every open is logged.
- **Three months' waiting** (2.115.0, `adminSetWait3From`, More > Society settings; a different full admin approves, fix kind `wait3From`):
  `society.wait3From` (yyyy-mm-dd), today or later when asked and when approved, not changed once it has come; `society.wait3Set { by, email,
  at, was }`, never sent to members. A wait that counts from that day or later is three calendar months, before it 30 days (`waiting.waitEnd`);
  not set: always 30 days. While it is set the member page's rules box is version `waiting.RULES_THREE` (`2026-12-28`): `rules.rulesNow` is
  what `adminSetRulesVersion` saves, and `waiting.rulesWant` what members are asked for (the older version when the day was taken back).
- **Fix records**, each with a reason, a log line and the old value kept on the record: a payment's paid date (and its ledger day),
  which payment a bank statement line belongs to (`deposits` and `statementLines`), and the proof of a payment in any state.
- **Cash deposit fees** (2.100.0, `adminSetCashFees`, More > Society settings; `admincashfee.js`): `society.cashFees` { on, by, at, why? }, off
  unless `on` is exactly true, never sent to members. While on, the app adds the fees to the ledger (`ledger/fee-…`).
- **Confirm alone** (2.89.0, `adminSetSuperAlone`, More > Society settings; `alone.js`): `society.superAlone` { on, by, at, why? }, off
  unless `on` is exactly true, never sent to members. While on, `asAdmin` gives a super admin `admin.alone` and the "a different admin"
  rules are lifted for them (never own membership, Open before Confirm, caps or versions; never what `ALONE_NOT` names). Where a rule was
  lifted the record keeps `alone` { by, byEmail, at } (payments, proposals, fixes, cellphone changes, others/M-, a member's `refund`, never
  sent to the member; `undoneAlone` on an undone payment) and the log line says "confirmed alone by a super admin". Only for a super admin
  whose own membership is known (`ownKnown`): `admins/{email}.bp`, or `admins/{email}.notMember` { by, at }, "I am not a member", stated in
  the step that switches it on (`notMember: true`) and set to null when a BP number is saved. `admins/{email}.hadBp` (2.89.1, `guard.bpFields`;
  never sent to a page): earlier BP numbers the admin cleared or changed themselves; still their own membership (`alone.ownBps`), and the
  statement is refused while any is kept; a different owner clearing `bp` empties it. A fix keeps the asker's as `askedHadBp`.
- **Who confirms payments** (2.103.0, `adminSetConfirmBy`, More > Society settings; `confirmby.js`): `society.confirmBy` 'two' (or absent) or
  'super', with `confirmBySet` { by, at, why? }, never sent to members. While 'super', only a super admin makes a payment confirmed
  (`adminDecidePayment`, top-ups too, and `adminFixDecide` for a `restorePayment` fix). Recording, rejecting, other fixes and everything
  about a family are as before.
- **The amount the admin saw** (2.126.0): `adminDecidePayment` takes an optional `sawAmount`, `adminRejectPayments` an optional `amounts`
  { payNo: amount }. When the payment has another amount by then, it is refused inside the same transaction and nothing is saved.
- **The payout the admin saw** (2.126.0): `adminPayoutPrepare` takes an optional `sawVersion` (`payout.version`, 0 when nothing is filled in) and
  `sawLast` (`payoutVersion`: one filled in meanwhile and paid or taken back counts too). Another one by then is refused, inside the transaction too.
- **A deputy** (2.103.0, `adminSetDeputy`, the owner only): a full admin made a super admin: `admins/{email}.super` true and `deputy`
  { by, byEmail, at }. Making one is a `pendingChange` of kind 'deputy' (48 hours, `guard.js`; the one kind that does not pause payouts);
  stopping is at once. Claude never works for a deputy (`robot.bossOf`). Made limited, an admin loses `super` and `deputy`.
- **Re-open** a rejected payment (back to "to check"). Undoing a confirmed payment is `adminUndoPayment`, as for full admins.
- **Ask members to accept the updated rules** (2.27.0, `adminSetRulesVersion`, More > Privacy and rules): saves
  `rules.RULES_VERSION` (the version of the rules box the member page shows now: `2026-12-19` since 2.28.0, `2026-12-17` in 2.27.0;
  every version shown is in `rules.RULES_VERSIONS`) as `society.rulesVersion`, with `society.rulesSet { by, email, at, was }` (never
  sent to members). Every active member whose `member.rules.version` is older sees the rules and privacy screen at their next visit.
  Only that one version can be saved. Since 2.28.0 `member.rules.version` is the version of the box the page showed when the member
  accepted (`acceptPopia` gets it as `rulesVersion`, checked by `rules.rulesSeen`), which can be newer than `society.rulesVersion`;
  a newer version counts as accepted (`rules.rulesAccepted`). An admin recording an acceptance outside the app still records
  `society.rulesVersion`.

- **Fix the money** (2.41.0, More > Tasks > Fix the money, was Repair tools; `adminFixMoney`, `fixmoney.js`): one page that shows
  only what is wrong now, grouped as Bank lines, Payments, Credit, Support holds and Money out: the failed nightly money checks
  (`stats/moneyCheck`), each repair with something to fix (for a super admin, from each repair's own dry run: bank line repairs,
  money out not in the ledger, credit used with no "Used for" line, support holds after a restore) and the fixes waiting for a
  second admin (2.47.0: a count that opens Approvals, where they are approved). Every repair has the same three steps: Check (its own call
  with `dryRun`, nothing saved), Send for approval (with why), and a different full admin approves (`adminFixDecide`). Any full admin
  opens it; only a super admin checks and sends. Claude cannot use it. It only reads.

The two-admin rule stays: nobody confirms a payment they recorded or re-opened, a super admin included. Payout rules are unchanged.

## Claude (the robot)

Claude can work for the super admin from a computer (`tools/money/robot.mjs`) with a secret key sent in the `x-robot-key`
header. Only the key's SHA-256 hash is stored, as the Edge Function secret **`ROBOT_KEY_SHA256`**; the key itself is never in
git. With no hash set, robot access is off. The local test stack (only) accepts the public test key in `robot.js`.

- Switch on: make a key (`openssl rand -hex 32`), keep it in a password manager, store its hash with
  `supabase secrets set ROBOT_KEY_SHA256=$(printf %s "$KEY" | sha256sum | cut -d' ' -f1)`, and give the key to the robot's
  environment as `BP_ROBOT_KEY`. Switch off or change: unset or replace the secret.
- It works only for a society that has a super admin, and shows as "Claude for <first name>" in payments and the log.
- Allowed: read what a full admin reads; record a payment from the bank statement (`adminRecordFromStatement`, waits for a
  check); add a proof to a payment that has none, while it is waiting for a check or after it was confirmed (`rules.proofAddBlock`);
  look up what a member owes. On a confirmed payment it stores only the file, `fileHash` and who added it (`proofAddedBy`,
  `proofAddedByEmail`, `proofAddedVia: 'robot:claude'`, `proofAddedAt`), with the log line "Added the proof of a payment
  (confirmed)"; the status, amount, items, holds and credit do not change. It never replaces or removes a proof, never adds one to
  a rejected or undone payment, and a picture already used as another payment's proof is refused (on a confirmed payment even
  with `allowDup`). Full admins still add or replace a proof only while a payment waits for a check. Everything else is
  refused twice (`app.js` before the action, and `asAdmin` unless the action allows the robot): never confirm or reject, payouts,
  member or admin changes, or viewing as a member. For the two-admin rule, what it records or adds counts as done by the super
  admin it works for (`recordedVia` / `proofAddedVia` and `via` in the log mark that Claude did it), so that admin cannot confirm
  it and a different admin must.
- Money check (2.6.1): it may mark payments as seen on a statement (`adminMarkSeen`: `seenOnStatement` gets `robot: true`; a
  payment already marked is left as it is) and save statement lines as dealt with (`adminSettleLines`: `statementLines/{key}` gets
  `robot: true`; a key already saved is skipped; 2.48.0: a line tied to payments worth more than the linked lines hold is not saved and comes
  back in `over`, and only a person may save it, with `rest`: where the rest came in). Notes only. It can never take a line back off (`undo`). To do's "Confirm the N
  on the statement" leaves out payments with `seenOnStatement.robot`, so a person opens each of those.
- Payer register (2.26.0, `adminpayers.js`): it may read the register (`adminPayers`) and suggest a link (`adminPayerSuggest`,
  saved in `payerLinks` as suggested). It never confirms or rejects a link, never changes the register (the one-off backfill, `adminPayerBackfill`,
  is gone since 2.91.8; its suggestions keep `backfill: true`). Flags, extra time and This week are full admins' only; Claude cannot use them.
- 2.31.0: a statement line Claude saves without a payment needs a reason from a fixed list (`robotlines.js`: bank-charges, interest,
  payout, refund, other-money, reversal, own-transfer), kept as `statementLines.reasonCode` with its words in the note. The nightly
  money check lists every such line until a person saves the line themselves. Claude cannot approve a second-admin fix
  (`adminFixDecide`), run the money check or ask to pay more than banked.
- At most 300 calls an hour per society; every call is kept in `robotCalls`.
- Bank line repairs (2.40.0, `adminbankrepair.js`): Claude may suggest rows (`adminBankRepairSuggest`, at most 50 a call, saved in
  `bankRepairs` as open): move a bank line tied to the wrong payment to the confirmed payment it belongs to, or undo a confirmed
  payment that is the same money as another payment or as credit added by hand. It never checks them, asks, drops, approves, moves a
  line or undoes a payment. A super admin checks them again (More > Fix the money > Bank lines, 2.40.0's Repair tools, `adminBankRepair` with `dryRun`: each
  row OK, by hand with why, or gone) and asks for all the OK rows at once (fix kind `bankRepair`); a different full admin approves.
  When approved the plan is worked out again: if the OK rows are not exactly the ones asked, nothing changes. Each row is then made
  in its own transaction: a move changes that one statementLines doc (payNos, bp, moved[]), an undo goes through `undoPayment`.
- Money out from the bank statement (2.41.0, `adminmoneyout.js`, `robot.mjs book-out rows.json`): Claude may save the money-out
  lines of a saved statement (`adminSaveOutLines`, at most 300 a call, in `bankOut`; a line already saved is left as it is) and
  suggest bookings (`adminBookOutSuggest`, at most 50 a call, in `outBookings` as open): a society cost (one line), one month's bank
  charges (lines summed) or the bank fee on a payment to a family (the line less what the family received, C-… part n). A payment
  to a family itself is never booked this way: it is in the ledger when it is marked paid. Claude never checks, drops, asks or
  approves. A super admin checks them (More > Fix the money > Money out, `adminBookOut` with `dryRun`: OK, by hand, waiting for the
  payout to be marked paid, or gone) and asks for the OK ones at once (fix kind `bookOut`); a different full admin approves, not one
  who suggested a booking in it.
  2.42.1: lines whose money out adds up exactly (to the cent) to one confirmed other money-out entry (`others`, M-…) within 3 days
  are already in the ledger (`moneyout.inLedger`, matched when read; one line to one entry; 2 to 8 lines; a bounded search). They
  are refused when suggested (person or Claude: "Already in the ledger as M-… (R…, n bank lines)"), gone when checked, not counted
  as open by the nightly statement check, and shown under All clear in Fix the money. Nothing is saved for them.
- Slips of confirmed payments not seen in the bank (2.40.0, `adminRobotBankQueue`): only the confirmed payments on the nightly
  "Confirmed payments seen in the bank" list right now (`nightcheck.notSeenInBank`, the same rule), with 10-minute links to their
  slips and `proofRead` / `robotRead`. No other confirmed payment's file is given. `adminRobotSuggest` saves `robotRead` on such a
  payment and changes nothing else on it; on any other confirmed payment it is refused.
- Robot suggestions (2.8.0, `adminrobot.js`; full admins may call them too): `adminRobotQueue` lists what still needs reading
  (proofs of payments waiting for a check, certificates of open support requests, open pairs in Possible doubles) with 10-minute
  file links, and facts about pairs with BP numbers only (no names, cellphones or ID numbers). `adminRobotSuggest` and
  `adminRobotDoubleNote` keep what it read (below). They never change a status, amount, items, hold or anything an admin typed,
  and a note never decides a pair. Members never see `robotRead` (`reads.js`).
- Payments to check fold out (2.39.0, `adminhistory.js`, full admins only, never Claude): `adminPayHistory` reads one payment's
  member history for its fold-out (payments newest first, credit history, credit now, what they owe) and its warnings
  (`payhistory.payWarnings`: the same amount within 7 days of the paid date, the same slip, credit of the same amount added by hand
  within 7 days, a bank line also tied to another payment; rejected payments never count), or with `nos` only how many warnings each
  has. Numbers, dates, amounts and statuses only. Nothing is saved, and a warning never stops a confirm.
- **The bank line at the confirm (2.104.0, claim.js `bankStop`, confirmline.js).** A saved statement (with its lines) covers a payment when it runs
  from the paid date or before to at least 3 days after it. Then every confirm (`adminDecidePayment`: To do, "Confirm the N on the statement", a
  top-up in Approvals; and a restore shown by the slip alone) needs the payment's bank line or a reason: `lineKey` ties the line in the same
  transaction (`statementLines/{key}` with `how: 'confirm'`, `alone: true` when a super admin confirmed alone; a free line, at most R5 more, at most
  7 days away, never one that names another member, was put back from this payment, or waits in a tie), or `noLineWhy` (at least 10 letters,
  `payments.noLine`). `adminPayHistory` gives the free lines to choose from (`bank`), or with `nos` and `lines: true` the one certain line of each.
  Never asked: cash handed to an admin, a payment with a line already, a date no statement covers, a reject.
- **Reverse a payment, the preview (2.104.0, reverse.js `reversePlan`, `adminReversePreview`).** For a confirmed payment the usual undo leaves to be done by
  hand, a super admin sees what a full reverse would do (a read, nothing is saved): its own share comes off the joining fee and each
  contribution (`callstoprules.sharesOf`, so the member's record, the payments and the credit history must agree to the cent), its credit
  comes off money paid ahead, and contributions paid from that credit since are owed again, newest first, until it is R0 or more. Refused, with
  why, when the records do not agree, Help to finish was given from it, a later payment built on it, or it is in a joining fees group.
  2.117.0: also for a payment with no `applied` (confirmed before the app kept it) that was only the joining fee: `items` is `['REG']`, the amount is
  `society.regFee`, and `regFee` is paid with this `paymentNo`. An option (`oldFee`) of the preview, the ask and the approved fix only, never of Claude's
  `undoCounted`. The preview also gives `paidOn` and `lines: [{ d, in }]`, the bank lines tied to it (date and money in, never their words).
- **Reverse a payment (2.104.0, `adminReversePayment`, fix kind `reversePayment`).** Asked by a super admin with a reason and the reason the member reads,
  approved by a different full admin (alone while that setting is on). Everything is read and planned again in the save; when the steps are
  not the ones asked for, nothing is changed. The payment is `undone` with `reversed: { steps, at }`, the ledger gets the undo entry (the first
  entry stays), and holds go back on as for any undo. "Bring it back" works after it (`reversed` then moves to `earlier`).

| Field | Type | Meaning |
|---|---|---|
| payments.robotRead | map | What Claude read from the proof: `{ amount?, date?, reference?, payer?, confidence: 'high' \| 'medium' \| 'low', notes, at, robot, by }`. Only for a payment waiting for a check, with a proof (2.40.0: or a confirmed payment on the nightly "Confirmed payments seen in the bank" list, then only robotRead is saved). The card shows it and marks in red an amount or BP reference that differs from what was captured. 2.39.0: `asked { by, at }` when an admin had asked for it with Robot, read this (the ask it answered). |
| payments.robotAsk | map or null | 2.39.0: "Robot, read this" (`adminRobotAsk`, any full admin, never Claude): `{ by, byEmail, at }`. Only on a payment waiting for a check, with a slip, not read by Claude yet; once per payment. `adminRobotQueue` lists these slips first (oldest ask first, with `asked { by, at }`); saving Claude's read sets it to null and keeps it as `robotRead.asked`. Nothing else on the payment changes, and the app never calls an AI service: Claude reads it when the owner runs the robot. Members never read it (`reads.js`). |
| requests.holdClash | map or null | 2.23.0: `{ lines, at, by? }`, the hold lines (`rules.holdStops`) found when the death was reported, at approval (`by: 'approval'`) or by the rebuild (`by: 'rebuild'`). Admins only (not in `memberRequestView`); a hard stop the server checks again at approval, cleared there when it no longer applies. |
| requests.holds | array | 2.23.0: the member's holds when reported (`rules.holdsShown`), for the request card. |
| requests.robotRead | map | What Claude read from the death certificate: `{ names?, surname?, certNo?, dateOfDeath?, idLast4?, idHash?, idOnMember?, confidence, notes, at, robot, by }`. The full ID number is never kept: since 2.29.0 `idPep` is a hash with the vault pepper, the same as `requests.idPep` when approving, so the form can say whether the first approval's ID is the one read (an ID typed on the form is compared by its last 4 digits); reads from before 2.29.0 have `idHash`, SHA-256 of `<sid>\|<ID>`; `idOnMember` (`same` \| `different`) when the deceased is a main member with an ID on file. Open requests only (pending, disputed). |
| payments.newPicture | map or null | 2.111.0 (adminnewpics.js): a new statement picture sent by Claude that waits for a super admin: `{ file, fileHash, of (the picture it is for), at, by }`. The proof is still `file`. Never sent to members. |
| payments.pictureSwapped | map | 2.111.0: a super admin put the new picture in place: `{ at, by, oldHash, oldFile? }`. `oldFile` is there only while the old file is still to be deleted. Never sent to members. |
| payments.slipLink | map | 2.102.0: the member's slip linked to a payment recorded from the bank: `{ by, byEmail?, at, said? (the amount, date and way the member gave), from? (the closed payment the slip came from), sentBy?, sentAt? }`. `bankPicture`: the picture of the bank line it had before. The closed one: `withdrawn.linkedTo`. |
| doubleChecks.linked | map | 2.102.0: `{ from, to }`, with `decision: 'linked'`. |
| bankStatements.closed | map or null | 2.107.0: the month is closed: `{ by, byEmail, askedBy, askedByEmail, fix, at, sides: { bankMore, appMore } }` (cents). null after a re-open. Written only by `adminclosemonth.js`. |
| bankStatements.closes | array | 2.107.0: every close and re-open, oldest first, at most 50: `{ what: 'closed' \| 'opened', … as closed, why? }`. |
| stats/closedMonths | document | 2.107.0: `{ list: [{ id, from, to, at, lock }] }`, the closed statements. The store reads it in every save of a bank line, tie, deposit, payment, ledger entry, other money or statement (`closemonth.js`). |
| monthLocks/{id} | document | 2.107.0: what one closed statement holds: its line keys, deposits, payments and entry days. Deleted at the re-open. |
| bankLines.suggest.from | string | `'check'` (the money check) or, 2.102.0, `'admin'`: an admin said the line is a payment that waits (`adminLineIsPayment`). |
| bankLines.handTie | map or null | 2.85.0: this bank line is money an admin added by hand, so it is never recorded again: `{ entry, bp, amount, day, prop or fix, by, approvedBy, at }`. `entry` is the ledger id (`crd-…`), or, 2.117.0, `oth-M-…` for other money in (`adminHandJoin`, `othermatch.js`; `bp` is then empty). `private/handTies.ties[entry]` keeps the line's key, so one entry is on one line only. Taken off: null, kept in `handTiedBefore`. |
| doubleChecks.robotNote | map | Claude's note on a pair: `{ text (up to 400 characters), verdict: 'same-money' \| 'both-real' \| 'unsure', at, robot, by }`. Advice only: a record with no `decision` leaves the pair open and frees no payment (`confirmgate.decided` reads `decision: 'both-real'` only). Kept when an admin then decides the pair. |
| payments.noLine | map | 2.104.0: a saved statement covers the paid date, and the admin who confirmed it said why there is no bank line: `{ why, by, at }` (on a restore: who asked, with `byEmail`). The bank check still lists the payment under not seen. Only admins see it. |
| proposals.evidence, proposals.effect | map | 2.105.0: `evidence` `{ agrees, sure, rival }` as Claude sent it (`notes`, 2.108.0: lines the app adds, for a pair with money added by hand), `effect` what the app worked out it would do (`propeffect.js`: owed, money paid ahead, hold, bank against app, before and after). Worked out again at Accept. Not on proposals made before 2.105.0. |
| others.corrects | map or null | 2.105.0: this money out only corrected these payments (`pairCorrection`): `{ payNos, entries, prop, by, approvedBy, at }`; null after it was put back (kept in `correctedBefore`). `entries` (2.108.0): the ledger ids (`crd-…`) of money paid ahead an admin added by hand that it corrected too; not on a pair made before 2.108.0. |
| payments.reversed.prop | string | 2.105.0: the proposal (`undoCounted`) a full reverse was made for. |
| payments.payerCheck | map | 2.26.0: the payer register's word on a payment, saved when it was recorded from a bank line or Claude read its slip: `{ known, suggest: [BP numbers the payer pays for], payers?, warn, from: 'statement' \| 'slip', at }`. `warn` is "Reference says BP-0907 but this account pays for BP-0939" (or "Recorded for … but this account pays for …"): shown in red on the payment card. Advice only: the admin decides which member the money is for. Members never see it (`reads.js`). |

## Files (Supabase Storage, private bucket `files`)

```
societies/{sid}/payments/{paymentNo}/{file}
societies/{sid}/requests/{requestNo}/{file}
```
Never public. Admins open files through a 10-minute signed link from the server (payment slips: full admins only). The owner's backup
script copies slips of payments settled 90 days ago to the owner's Google Drive (`payments.driveUrl`, `archived { at, from, by,
driveId, size, driveSize }`). 2.66.0: the app's copy of a payment slip (only the slip sent with the payment) is deleted 120 days after
the payment was settled, when the script has checked the Drive copy that night and nothing is open on the payment (`lib/slipstore.js`;
then `file: ''`, `archived.deletedAt`, `deletedBy`, `checkedSize`); the backup and archive accept only the Google client set in
`BACKUP_CLIENT_IDS`. 2.105.0 (`lib/recentcopy.js`): every night the script also copies the slips and certificates that came in during the last 90 days to
that Drive; nothing on the payment or request changes. Times in `stats/storage` (`backupAt`, `archiveAt`, `scriptV`, `deletedAt`, `oldScriptAt`; 2.105.0 `recentAt`,
`recentLeft`, `recentFailed`). Death certificates
are deleted `certMonths` months after the family was paid or the request was not accepted (an owner sets it; not set: kept). The owner
chose 6 months on 24 Dec 2026.

## Who may read what

| Record | Member | Limited admin | Full admin |
|---|---|---|---|
| Society settings, open contributions | yes | yes | yes |
| Member record | own only | yes | yes |
| Payments | own only | no | yes |
| Support requests | own only | yes, without the family's bank account or the claimant's cellphone (2.29.0) | yes |
| Approvals, admins, activity log, roster | no | yes | yes |
| Errors, robot calls, code requests, credit and cellphone changes | no | no | yes |
| Admins' email addresses (anywhere, 2.29.0) | no | yes | yes |
| Payers, payer links, flags, extra time (2.26.0, through admin actions only) | no (own `extra` as `{ until, days }`) | no | yes |
| Code hashes, counters (`private/`) | no | no | no |

## Rules enforced by the server

- Payments: full admins only; cash recorded by an admin is confirmed by a different admin.
- One admin, one decision (2.6.0): Confirm and Reject are refused while another admin holds the payment's claim (10 minutes, or since 2.25.0 3 minutes after the last heartbeat).
  Confirm is also refused while the payment may be the same money as an earlier live payment (the same member and amount within
  2 days or the same paid date, the same proof file, the same slip, or paid ahead within 3 days of about the same amount; 2.102.0: also a
  slip and a payment recorded from the bank with no slip, the same money within 3 days, slipmatch.js) until an
  admin decides in Possible doubles (To do): "Both are real" (with a reason and the bank line for paid ahead within 3 days), or reject or
  undo one. A similar slip picture alone never holds a payment. A member's upload is never refused for this; it is saved and held.
  Claude (the robot) cannot claim, take over, confirm or decide a double.
- Extra time (2.26.0, the owner's decision of 19 Dec 2026): a full admin asks for at most 3 extra days (`societies.extraTime.maxDays`,
  1 to 7, set by a super admin; `on: false` switches it off) on one open contribution for one member, before its due time, once per
  contribution, with a reason; a different full admin confirms it, also before the due time. 2.34.0 (the owner's trim of 19 Dec
  2026): one full admin gives it at once, with the reason, before the due time. No hold for that contribution until
  `members.extra[callId].until`; after it the normal hold applies.
- Death soon after a hold (2.26.0): a death within 14 days after the member's last hold ended, past the 72-hour stop, is a
  warning on the request ("Hold ended 4 Dec, death 6 days later: second look"), never a stop.
- Family changes: whoever keyed a change in cannot approve it; only full admins remove people.
- Support requests: full admins approve (after phoning, with a valid 13-digit ID, no duplicate ID);
  a different admin marks it paid, with the bank reference. Approval opens a contribution call.
- 5-day rule (`rules.PAY_DAYS`, 48 hours before 2.16.0): before screens load (at most every 30 minutes per society), active members who owe a call (also those who joined after it opened, but not those who joined after it was due) and have not paid it 5 days
  after it opened go on hold; confirming their payment lifts the hold. A call opened with less time gets the later due time (only ever later; its first due
  time is kept as `firstDue` and still decides who owes it), and a hold for an open call that is not due yet is lifted unless the member owes something else past due.
- New members get the next free BP number (never reused), join the waiting list when the cap is reached,
  and (2.29.0) get a sign-in link with which they choose their own secret code; admins never see it.
- Cellphone numbers (2.29.0): a member's or next of kin's new number is changed only when a different full admin confirms it, never
  for their own membership; the admin then gets a WhatsApp message for the old number.
- Own membership (2.29.0): an admin linked to a BP number never confirms or approves its payments, support request, credit, family
  changes, cellphone changes or extra time, and never fills in or marks paid its payout. 2.34.0: nor does it, alone, mark that
  membership as left, remove it at closing, undo Claude's copies of its payments, or fix the paid date or proof of its payments.
- Second admin (2.31.0, fixes.js): undoing a confirmed payment or Claude's copies, marking a member as left, closing a contribution
  with removals, a paid date, a payment's proof, moving a bank line, the start of the waiting period and the day a person was asked
  are only asked; they happen when a different full admin approves them in To do > Second admin, never for their own membership.
  The record then says "Asker, approved by Approver". 2.34.0 (the owner's trim of 19 Dec 2026): only undoing one confirmed payment,
  paying a family more than banked, moving a bank line, the day a person was asked and the start of the waiting period are still
  asked (Approvals; 2.34.0 had it in To do), with cellphone changes. Undoing Claude's copies, marking a member as left, closing with
  removals, a paid date (still a correction entry) and a proof are made by one full admin with a reason, never for their own
  membership; so are extra time, taking credit off (creditChanges K-… saved as confirmed by them) and payer links. Claude's
  warnings (flags) are no longer in To do: they are shown, read only, on the member's page.
- Payout approvals (2.42.0, the owner's decision of 21 Dec 2026, parts.js `enoughApproved`): a payout, each part and the release of
  the held amount can be paid once 2 different people on `society.payoutApprovers` (2 to 5 full admins, changes wait 48 hours) have
  approved that exact version (`payout.approvals [{ name, email, at, version }]`; before 2.42.0 every approver on the list, and
  approvals had no version). An approval of another version, or by someone no longer on the list, never counts; with 2 on the list,
  both approve. `payout.agreedAt` is when it first had enough. Filling it in again clears the approvals. The admin who filled it in
  may be one of the 2; a different full admin pays it at the bank.
- Payout capped at the bank (2.31.0, banked.js): the final part, the release and a payout in one go are never more in all than the
  money of that contribution seen in the bank (a confirmed payment with its bank line linked or marked seen on a statement; cash only
  once its deposit or statement line is linked). 2.112.0: when a payment that paid ahead is undone, what its money had paid is paid by the member's other money, oldest first, then by later money
  (`creditUse`), so it counts once that money is seen. Earlier parts are not checked. More needs a second full admin and a reason, for that
  version of the payout only (`payout.bankedOk { version, banked, collected, askedBy, approvedBy, reason, at }`); the part keeps
  `banked { banked, collected, over?, approvedBy?, reason? }`.
- Money added by hand and the bank (2.119.0, banked.js `handTiesOf`, `tiedOf`): a credit entry an admin added by hand counts as seen in the bank up to
  the amount of the bank line tied to it, when `private/handTies` and `bankLines.handTie` agree. One entry for each tie, and never an entry that is
  already proven another way. Nothing new is saved.
- The last payment (2.119.0): nothing is held back (`parts.KEEP_BACK` 0). When it is less than all that can be paid by then, it is saved with
  `final: false`, the request stays approved, and `paidAmount` (the thank-you) waits for the next payment.
- Helper beads (2.112.0, boost.js `helperMonths`): nothing new is saved. `memberBoost` op 'see' also answers `beads: ['2026-12', …]`: the `month` of each `boosts/{no}` that has a gift of this member
  (`gifts[bp]`; since 2.118.0 one they gave themselves, not only help moved there), one each, not when `callStopped`. Only their own months; `boosts/` itself stays unreadable to every page.
- One request, one contribution (2.29.0): the final approval is one transaction; a request set back and approved again keeps its
  contribution. Only full admins change a request's status.
