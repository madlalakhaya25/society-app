// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Claude (the robot) talks to the app's api with its own key, instead of an admin login or SQL. It can only do what the server
// lets the robot do (supabase/functions/api/lib/robot.js): look up what a member owes, record a payment from the bank statement
// (shown as "Claude for <owner>"; it counts as recorded by that owner, so a different admin confirms it in the app), and add a
// proof to a payment that has none, while it waits for a check or after it was confirmed. It never replaces a proof, never touches
// a rejected or undone payment, and can never confirm, approve, reject, undo, pay out or change members or admins (it can suggest
// that a confirmed copy is undone, by two full admins: suggest-undo, 2.22.0). A death certificate
// it reads whose names do not match the family list puts that request on a name hold for the admins (2.17.0, below).
//
// The key is read from the environment variable BP_ROBOT_KEY and is never printed or written anywhere. Set it in the shell or
// in the session's environment settings, never in a file in the repository.
//
// Usage:
//   node tools/money/robot.mjs owed BP-0042
//   node tools/money/robot.mjs record entries.json [--dry-run] [--allow-dup]
//       entries.json: [{ "bp": "BP-0042", "amount": 75, "date": "2026-12-01", "line": "Payment Received: Bp-0042", "bal": 1234.50 }]
//       (the same file as record.mjs: line exactly as statement_check prints it, bal the balance after the line)
//   node tools/money/robot.mjs proof P-0101 picture.png
//       adds the proof to a payment that has none: waiting for a check, or already confirmed (only the picture is added; the
//       payment, holds and credit stay as they are). Refused when it has a proof, was rejected or undone, or the same picture
//       is already the proof of another payment.
//   node tools/money/robot.mjs new-pictures
//       2.111.0: the payments whose proof is a statement picture you made and added (numbers only): "todo" may get a new one, "waiting" has a
//       new one that a super admin must still swap in, "swapped" is done. A picture made since 28 Dec 2026 needs no new one: leave it.
//   node tools/money/robot.mjs new-picture P-0101 picture.png
//       a new picture for one of them (PNG, made with proof.py --line-only), without the account's balance or other people's lines. It waits
//       beside the old one, which stays the proof. A super admin looks at both and swaps them (App health > Storage and backups); you can
//       never swap or delete one. Refused for a member's slip and for a proof a person added. Sent again, it replaces the one that waits.
//   node tools/money/robot.mjs seen 2026-11-06 2026-12-07 P-0101 P-0102 ...   (or a file with one P-no per line instead of the list)
//       the money check: marks these payments as seen on the statement of those dates (a note only). Payments already marked are
//       left as they are. In To do, payments Claude marked are left out of "Confirm the N on the statement": a person opens each.
//   node tools/money/robot.mjs topups
//       2.83.0: the confirmed payments smaller than their bank line (numbers only: P-number, BP, amount, the line, the difference).
//       2.109.0: each with its mark and why ("say"), as admins see them: "" (a top-up is due), check (money added by hand may be this
//       money), given (an admin added the difference by hand already) and ties (tied to two bank lines). The last two are not suggested.
//   node tools/money/robot.mjs topup-suggest topups.json
//       [{ "no": "P-0101", "total": 90, "why": "Bank line R90, payment R75" }] ("why": numbers and plain words, never a name).
//       Kept on the payment and shown in Fix the money > Payments smaller than their bank line, "Suggested by Claude". A full admin
//       asks for the top-up and a DIFFERENT full admin confirms it; Claude never does either. The same rules as for an admin:
//       R5 or less more on a cash or ATM deposit is the cash deposit fee (kept by the society, no top-up), never a line tied to
//       another member, one open top-up per payment, at most R1,000 more. Only a payment with a bank line tied (or its slip read).
//   node tools/money/robot.mjs settle lines.json
//       saves statement lines as dealt with in the money check: [{ "key": "L<16 hex>", "d": "2026-12-01", "desc": "...",
//       "amount": 75, "payNos": ["P-0101"], "bp": "BP-0042", "why": "same amount, date and reference on slip and line" }]
//       2.72.1: a line with payNos is never tied: it is kept as Claude's suggestion in Bank vs app (two admins approve it), and
//       only for a line on a statement an admin saved there ("why": numbers and plain words, never a name). (key as the money check makes it, or leave it out and
//       give "bal", the balance after the line, and "fee" if any: the key is made the same way). Lines already saved by anyone are skipped; Claude never takes a line back off the list.
//       2.31.0: a line with no payNos needs "reason", one of: bank-charges, interest, payout, refund, other-money, reversal,
//       own-transfer (the note may add more). Without one nothing is saved. Every such line shows in the nightly money check.
//
// "Read today's slips" (2.8.0, robot suggestions; the routine is in .claude/skills/bank-statement-check/SKILL.md):
//   node tools/money/robot.mjs queue [folder]
//       what still needs reading: proofs of payments waiting for a check, death certificates of open support requests and open
//       pairs on the Doubles page. 2.39.0: slips an admin asked for with "Robot, read this" come first, with "asked": { by, at };
//       read those first (sending the read with suggest clears the ask). Prints it as JSON and saves each picture in the folder (default ./robot-queue, kept out of
//       git), named by its payment or request number (P-0101.jpg, C-0003.pdf). The pictures hold members' details: delete the
//       folder when done, and never put it in the repository.
//   node tools/money/robot.mjs suggest suggestions.json
//       what was read: [{ "kind": "payment", "no": "P-0101", "fields": { "amount": 150, "date": "2026-12-03", "reference": "BP-0042",
//       "payer": "..." }, "confidence": "high", "notes": "" }, { "kind": "request", "no": "C-0003", "fields": { "idNumber": "...",
//       "names": "...", "surname": "...", "certNo": "...", "dateOfDeath": "2026-11-30" }, "confidence": "medium" }]
//       Kept on the payment or request for the admin who checks it. Nothing else on a payment changes; only the last 4 digits of an
//       ID number are kept. Never confirms or approves.
//       2.75.0, on a payment also: "time" (24-hour "14:32"; 2:32 PM is "14:32"), "kind" ("deposit" for a cash deposit slip or an ATM
//       receipt, "eft" for a banking app's proof; money sent to a cellphone, Send Cash, Cash Send or an eWallet, is "eft", never
//       "deposit") and, for a deposit, "where" ("ATM 51234" or "Branch Maponya Mall"). The admin is
//       asked whether a payment sent as EFT is really a cash deposit when you say "deposit".
//       The name check (2.17.0): on a certificate, give "surname" and "names" (the first names) each exactly as printed in its
//       own box on the certificate, spelling and all; never correct them to the family list. The server checks them against the
//       list: the exact surname and at least one of the first names (one typing slip allowed in a first name of more than 3
//       letters). Names that do not match, at any confidence, put that open request on a NAME HOLD: it can never be approved as it
//       is, and the admins phone the family. Nothing is rejected by your read: only two full admins can reject for the names, and
//       an admin who finds you misread it clears the hold. If the family sent a wrong or unclear certificate, a full admin replaces
//       it in the app (2.17.2; you cannot): the old file and your read of it stay in the request's history, and the new file
//       comes back in your queue to read. Give confidence honestly ("high" only when both lines are sharp and you are sure of
//       every letter); it is shown to the admins.
//       A family's bank confirmation letter (2.20.0, "letters" in the queue, saved as C-0003-letter.jpg): { "kind": "bankletter",
//       "no": "C-0003", "fields": { "holder": "...", "bank": "...", "last4": "7731" }, "confidence": "high" }. Only the account
//       holder exactly as printed, the bank, and the LAST 4 digits of the account: never the whole account number. The admins see
//       it next to the payment they fill in; a holder who is not the claimant or the member is a red flag for them, never a decision.
//   node tools/money/robot.mjs note notes.json
//       a note on each pair of possible doubles: [{ "pair": "P-0101+P-0102", "text": "Same slip time and reference ...",
//       "verdict": "same-money" | "both-real" | "unsure" }]. Advice only: the pair stays on the Doubles page until an admin decides.
//   node tools/money/robot.mjs suggest-undo undo.json
//       (2.22.0) a CONFIRMED payment that is a copy of another confirmed payment of the same member (the same bank line recorded
//       twice): [{ "no": "P-0102", "copyOf": "P-0101", "line": { "date": "2026-12-03", "amount": 75, "bal": 1234.5 },
//       "reason": "Same bank line as P-0101 (3 Dec R75)" }]. line: the bank statement line both were recorded from, bal the balance
//       after it. reason: up to 160 characters, no names; it becomes the undo reason. A suggestion only: the payment, the money and
//       the member do not change. Full admins see it under To do > Payments recorded twice: one accepts, a different one undoes it (2.89.0;
//       as themselves, with your reason), or one dismisses it. Refused: a payment
//       that is not confirmed or already undone (a waiting copy is rejected in Payments by an admin: use note or tell the owner), a
//       copy of a payment that is not confirmed or is another member's, a line amount that is not the copy's money, one an admin
//       dismissed, and a copy of a payment that is itself suggested as a copy. You can never undo a payment yourself.
//
// Bank line repair (2.40.0): the nightly check "Confirmed payments seen in the bank" lists confirmed payments with no bank line.
//   node tools/money/robot.mjs queue --bank [folder]
//       the slips of ONLY the confirmed payments on that list right now (the same rule as the nightly check: not cash to an admin,
//       inside the saved statements, at least 3 days old, no bank line or assigned deposit, not seen on a statement), unread ones
//       first, with what the phone and Claude read before (the BP numbers in a reference only). Saved in the folder (default
//       ./robot-queue) as P-0101.jpg. Read only: no other confirmed payment's file can be fetched. Send what you read with suggest
//       ({ "kind": "payment", ... } as above): on a confirmed payment only the read is kept, nothing else on it changes.
//   node tools/money/robot.mjs repair-suggest rows.json
//       suggestions only, for a person to check and approve: [{ "kind": "move", "payNo": "P-0102", "lineKey": "L0123456789abcdef",
//       "fromPayNo": "P-0101", "toPayNo": "P-0102", "evidence": "same line 2026-12-03 R75 balance after R1234.50, ref BP-0042" },
//       { "kind": "undo", "payNo": "P-0103", "sameAs": "P-0101" | "hand credit 2026-11-20 R75", "evidence": "..." }].
//       move: the bank line (saved in the money check) is tied to the wrong payment; it is moved from fromPayNo to payNo (toPayNo
//       is payNo). "shared": true when the line paid both (it stays on fromPayNo too; its amount must cover both). Instead of
//       lineKey you may give "line": { "d", "amount", "bal", "fee" } and the key is made as settle makes it.
//       undo: payNo is the same money as another confirmed payment of the member, or as credit an admin added by hand on that day.
//       evidence: up to 160 characters, numbers and plain words only, never a name (anything else is refused).
//       Each row is kept in bankRepairs for a super admin (More > Fix the money > Bank lines, 2.41.0; was Repair tools > Advanced),
//       checked again there, and a different full admin approves. A row already sent (in any status, a dropped one too) is
//       left as it is. You can never apply, approve, move, undo or drop anything.
//
// Money out from the bank statement (2.41.0): the nightly check "Bank and ledger: each side within R50" fails when money left
// the bank and was never booked in the ledger (society costs, bank charges, a bank fee on a payment to a family).
//   node tools/money/robot.mjs book-out rows.json [--dry-run]
//       rows.json: [{ "kind": "cost", "line": { "d": "2026-12-03", "out": 400, "fee": 0, "bal": 12345.67, "desc": "..." }, "amount": 400,
//                     "reason": "Society cost: printing" },
//                   { "kind": "charges", "month": "2026-11", "lines": [{ "d": "2026-11-30", "out": 7.5, "fee": 0, "bal": 23000.1 },
//                     { "d": "2026-11-12", "in": 75, "fee": 2.5, "bal": 1500, "part": "fee" }], "amount": 10, "reason": "Bank charges Nov 2026" },
//                   { "kind": "payoutFee", "line": { "d": "2026-12-11", "out": 9200, "fee": 0, "bal": 30000 }, "request": "C-0005", "part": 1,
//                     "amount": 50, "reason": "Bank fee on the payment to the family" }]
//       Each line exactly as the statement shows it: the date, money in ("in", 0 for money out), money out ("out"), the fee column
//       ("fee") and the balance after the line ("bal"); "desc" the line's words (kept for the admins only). The key is made as the
//       money check makes it. kind: "cost" (the line's money out; amount must be exactly that), "charges" (one month's bank charges:
//       the lines' fees, or a fee line's money out, summed; amount must be exactly the sum; "part": "fee" or "out" to say which), or
//       "payoutFee" (what the bank sent less what the family received for that part of the request, part 0 for a family paid in one
//       go; at most R250; the part must be marked paid in the app by the admins before it can be booked). reason: up to 120
//       characters, numbers and plain words only, never a name (anything else is refused). First the lines are saved (bankOut,
//       inside a saved statement; a line already saved is left as it is), then the bookings are suggested (outBookings). Nothing is
//       booked: a super admin checks them in More > Fix the money > Money out and a different full admin approves. You can never
//       check, drop, ask, approve or book. --dry-run prints the keys and totals and sends nothing.
//       2.42.1: lines that together add up exactly to one other money entry already in the ledger (such as M-0004, within 3 days) are
//       refused with why ("Already in the ledger as M-0004 (R11,000, 4 bank lines)"). Never send them again as something else.
//
// Bank vs app (2.56.0; suggestions into its queue since 2.59.0): the statement is saved by an admin in the app (PDF or Capitec CSV).
//   node tools/money/robot.mjs gap [statement id, e.g. 2026-12-01_2026-12-20]
//       the gap in numbers only (never a line's words): the headline, each group with its count and amount, and the likely ties
//       the app found ({ keys, payNos, bps, why }). Use it to see which lines are left before you suggest.
//   node tools/money/robot.mjs tie-suggest ties.json
//       suggestions only, for a person to tick in Bank vs app (marked "Suggested by Claude", with your reason) and send as the usual
//       two-admin tie: [{ "keys": ["L0123456789abcdef"], "payNos": ["P-0101"], "why": "same amount and date as the slip, ref 4471 on both" }]
//       (or "line": { "d", "in", "fee", "bal" } instead of keys: the key is made as the app makes it; 1 to 4 lines and 1 to 4
//       payments a tie). why: up to 160 characters, numbers and plain words only; a name or a cellphone number is
//       refused. Only confirmed payments with no bank line, and lines that are free. Sending one again replaces your earlier one on
//       that line. You can never tie, ask, approve or put back.
//
// Claude's proposals (2.84.0; the rules are in supabase/functions/api/lib/proposals.js; a super admin switches them on):
//   node tools/money/robot.mjs propose fixes.json
//       proposes fixes, each for a full admin to accept and a DIFFERENT full admin to confirm (never the admin you work for):
//       [{ "kind": "setAmount", "payNo": "P-0101", "to": 75, "read": 75, "lineKey": "L0123456789abcdef",
//          "reason": "bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150",
//          "evidence": { "agrees": ["amount", "date", "slip"], "sure": "certain", "rival": "none found" } }]
//       evidence (2.105.0) is needed for EVERY kind below too; without it the server refuses. "agrees": one or more of amount, date,
//          reference, slip (what you checked yourself; slip only when the payment has one). "sure": "certain", or "likely" (an admin then
//          opens and decides it on its own, never with others). "rival": "none found", or what else it could be:
//          { "what": "P-0102" (or a BP, M, C or K number, a line key, or a hand entry crd-…), "why": "same amount and date" }.
//       The answer says what it will do ("if done: …"), worked out by the server for the member and for Bank vs app. Read it: when it is
//          not what you meant, tell the owner to turn it down. It is worked out again when an admin accepts.
//       setAmount: a CONFIRMED payment captured for more than the bank shows, set to the bank line's amount. "to" is the bank line's
//       money in, "read" what you read on the slip (the same; with no slip, the same as "to"; a phone read must agree too), and the
//       line must be the payment's ONLY bank record, tied to it alone, for exactly "to" (a payment over two lines is by hand). Only the
//       money it added as paid ahead can come off (more is "fix by hand"); never a payment that has a top-up or is one.
//       Captured for LESS than its bank line: use topup-suggest (below), never a proposal (2.91.7: the kind topUp is retired).
//       reason: numbers and plain words only, never a name, never 9 or more digits in a row (both are refused).
//       Caps: R500 a proposal, 30 waiting, 50 made a day (R2,000 confirmed a day). Never about the membership of the admin you work for.
//       Each is checked again when accepted and when confirmed; one whose payment changed is "out of date".
//   node tools/money/robot.mjs proposals
//       the list (numbers only): each proposal, its status and why it waits, and today's counts against the caps.
//
// The bank-line tools (2.85.0; the rules are in supabase/functions/api/lib/banktools.js). Each kind is OFF until a super admin switches
// it on; no money moves; two different admins as above; a confirmed one can be put back within 30 days. The candidates are hints
// from the records only: check each against the statement (and the slip) before you propose it, as bank-statement-check step 6l says.
//   node tools/money/robot.mjs candidates copies|ties|methods
//       copies:  waiting payments whose one bank line already backs a confirmed payment of the same member, or that are the money an
//                admin added by hand on the line's day (copyOf: the P- number or the hand entry crd-BP-…-…)
//       ties:    money added by hand with exactly one free bank line that fits it (same amount, 7 days, the line names that member
//                alone); "several" lists the ones with more than one line (a person decides those)
//       methods: confirmed "Cash to an admin" payments whose one bank line, tied to them alone, shows an EFT or a cash deposit
//   node tools/money/robot.mjs propose fixes.json   with these kinds:
//       { "kind": "removeCopy", "payNo": "P-0110", "lineKey": "L…", "copyOf": "P-0101" or "crd-BP-0042-1701590400000", "reason": "…" }
//          a payment WAITING for its first check that is a copy of money already counted; confirming withdraws it quietly (the member
//          never sees it). Refused when another free bank line of the same money is 3 days or less away (it may be real), when taking
//          it away could put the member on hold for days already past, for cash or a slip with no bank line, or with anything else on it.
//       { "kind": "tieHandMoney", "bp": "BP-0042", "entry": "crd-BP-0042-…", "lineKey": "L…", "reason": "…" }
//          money paid ahead an admin added by hand, and the FREE bank line it came from (same amount, 7 days or less apart, the line
//          names that member alone by BP number or a name that fits only them). Refused when a payment of that money has no bank line.
//       { "kind": "setMethod", "payNo": "P-0101", "lineKey": "L…", "method": "EFT" or "Cash deposit", "reason": "…" }
//          a CONFIRMED "Cash to an admin" payment whose one bank line is tied to it alone: "Payment Received" is EFT, a cash or ATM
//          deposit is Cash deposit (the line's amount, or up to R5 more on a cash deposit). Never one in a cash batch.
//       The caps count the money each is about (R500 a proposal, R2,000 a day), and one waits at a time per payment, line or entry.
//
// Moving a payment to its own bank line (2.86.0; the rules are in supabase/functions/api/lib/linemove.js). OFF until a super admin
// switches the kind on; no money moves; two different admins (B opens BOTH bank lines, and the slip); put back within 30 days.
//   node tools/money/robot.mjs candidates moves
//       confirmed payments on one bank line alone, more than 3 days from their own dates, with exactly one free line of their money that
//       names them within 3 days of their paid or slip date (a hint: check the statement and the slip first)
//   node tools/money/robot.mjs propose fixes.json   with
//       { "kind": "moveToLine", "payNo": "P-0101", "fromKey": "L… (the line it is on now)", "lineKey": "L… (its own free line)", "reason": "…" }
//          a CONFIRMED payment on the wrong bank line, moved to the free line that is its money: same member, exactly its amount (2.88.1: or up to R10 more on a cash deposit line), the
//          line names that member alone, within 3 days of its paid date or a slip date. Refused when the new line is recorded, tied,
//          parked, noted, hand-tied, suggested for another payment or held by a deposit or a waiting payment ("remove or reject P-…
//          first": admins reject that copy in To do, then propose the move), when the payment is on more than one line or
//          shares its line, and when another payment of that money with no bank line could be the new line's. When the old line fits
//          money added by hand (tieHandMoney's rule, checked in the save), the move ties it there too: the done proposal says "tied"
//          (proposals), no tieHandMoney step. Otherwise it says "held": the old line cannot be recorded for 30 days; tell the owner.
//       This is not repair-suggest's "move" (that gives a line to a payment with NO line; this one takes a payment OFF its wrong line).
//
// 2.91.7 (the owner, 26 Dec 2026, "tools that do the same job? ... use one"): Claude no longer proposes declinePending, bookBankLine,
// undoInsideCopy, untieSecondLine or topUp; the server refuses them and their candidates. Tell the owner what you found instead: a waiting
// payment to turn down is rejected by an admin in To do; a bank line that is no member's money is booked with book-out (money out) or
// recorded as other money; a payment counted twice is undone with "Payments recorded twice" (or suggest-undo); a payment on a second
// line is put back on This statement; a payment captured for less is a topup-suggest.
//
// A paid date (2.88.1; the rules are in supabase/functions/api/lib/morekinds.js). OFF until a super admin switches the kind on; two
// different admins (B opens the evidence); put back within 30 days.
//   node tools/money/robot.mjs candidates dates
//       dates:   confirmed payments whose paid date is not their one bank line's date (or, with no line, their slip's), 7 days or less,
//                the same month and no contribution opening or due between
//   node tools/money/robot.mjs propose fixes.json   with
//       { "kind": "setPaidDate", "payNo": "P-0101", "date": "YYYY-MM-DD", "lineKey": "L… (its one bank line; leave out for its slip's date)", "reason": "…" }
//          a CONFIRMED payment's paid date set to its bank line's date (or its slip's, when it has no line and the phone's read shows one
//          date that Claude's read, if any, agrees with), 7 days
//          or less away. Refused across a month, or across the day a contribution opened or was due (a person looks), for a top-up, help
//          to a family, or a payment with no time it reached the app. An R0 correction entry in the ledger. Records only.
//       moveToLine (2.88.1): the new line may be up to R10 more than the payment when it is a CASH DEPOSIT line (its words say cash or
//          ATM); the extra is the deposit fee, kept by the society. An EFT line must be the payment's amount. Top-ups stay at R5.
//
// Two more kinds (2.105.0; the rules are in supabase/functions/api/lib/undocounted.js and paircorrection.js). Each is OFF until a super
// admin switches it on; two different admins (B opens the bank line, or the bank statement of those days, and the slip).
//   node tools/money/robot.mjs propose fixes.json   with
//       { "kind": "undoCounted", "payNo": "P-0101", "code": "bank", "reason": "…" }
//       { "kind": "undoCounted", "payNo": "P-0101", "code": "someone", "lineKey": "L… (its bank line)", "reason": "…" }
//          a CONFIRMED payment whose money was counted but is not in the bank (saved statements hold every day around it and no free line
//          fits it), or whose one bank line names one OTHER member alone. "sure" must be "certain". It runs "Reverse a payment": what it paid
//          is owed again, credit it gave comes off. It CANNOT be put back; the payment can be recorded again. Refused for a copy of
//          another payment (suggest-undo), cash handed to an admin, a payment two admins said is real, money given on to a family, and
//          when a contribution would be owed past its due time (a super admin uses Reverse a payment). After "someone": an admin puts the
//          line back on This statement, then use record or repair-suggest for the right member.
//       { "kind": "pairCorrection", "no": "M-0004", "payNos": ["P-0101", "P-0102"], "reason": "…" }
//       { "kind": "pairCorrection", "no": "M-0004", "payNos": ["P-0101"], "entries": ["crd-BP-0042-1701590400000"], "reason": "…" }
//          money out (M-…) that was only written to correct payments counted too high, paired with those payments. entries (2.108.0): money
//          paid ahead an admin ADDED BY HAND that was the same money as a payment, by its id in the money ledger (as tieHandMoney names it).
//          payNos or entries, or both; at most 6 in all. Together they must be more than their bank lines by exactly the money out, to the cent:
//          an entry with no bank line counts whole, one tied to a line counts against that line. A payment with no bank line only next to a
//          payment of the SAME member, not smaller, that has one (its money is inside it: P-0102 R75 inside P-0103 R300). Refused when a free bank
//          line of the same amount names that member near that day (for an entry 7 days before to 1 day after, for a payment 3 days either
//          way): look at that line first. Records only; put back within 30 days.
//
// Claude's flags (2.84.2; the rules are in supabase/functions/api/lib/claudeflags.js): warnings for the admins, never a decision.
//   node tools/money/robot.mjs flag flags.json
//       leaves flags, each shown "Flagged by Claude" on the card it is about, with a reason the server writes from the records
//       (numbers only: you send no words). The server checks each against the records and refuses one they do not show:
//       [{ "kind": "cert", "why": "date" | "id" | "unreadable" | "sameFile", "no": "C-0003" }]   a death report's certificate: the
//          date of death you read is not the report's, the ID number is not the one on file, you could not read it (send your read
//          with "low" first), or the same file is on another case. Names that do not match are a name hold already, not a flag.
//        { "kind": "paid", "bp": "BP-0042", "lineKey": "L0123456789abcdef" }   may have paid: on hold or owing, a saved bank line with
//          their BP number alone (or a name that fits only them), and nothing recorded from it
//        { "kind": "family", "why": "soon", "bp": "BP-0042", "personId": "a1b2c3d4", "no": "C-0003" }   added 60 days or less before
//          that death report; "why": "sameId" (the same ID number on another member) or "age" (listed as a parent or older relative,
//          under 12 by the date of birth on the list)
//        { "kind": "payout", "no": "C-0003", "part": 2 }   a family payment (part 0 or none: paid in one go) with no proof after 2 days
//        { "kind": "doubles", "pair": "P-0101+P-0102" }   kept as "both real" while the bank shows one line for the two
//       At most 50 flags a day, never a second open flag for the same thing. A full admin dismisses a flag with why; you never can.
//   node tools/money/robot.mjs flags [YYYY-MM]
//       the open flags (numbers only) and today's count against the cap; with a month, Claude's month in numbers (flags raised and
//       dismissed, suggestions sent and taken up, proposals made, confirmed and put back: counts and rands only).
//
// What admins asked you to fix (2.87.0, "Ask Claude to fix this" on a payment or a bank line; supabase/functions/api/lib/adminapprovals.js).
// Read them at the START of every run, before anything else, and answer each one in the same run.
//   node tools/money/robot.mjs asks
//       the open asks: [{ no: "A-0001", what: "payment" | "line", ref: "P-0101" | "L…", bp, note }] (never who asked)
//   node tools/money/robot.mjs answer A-0001 proposal Q-0012     the proposal you made for it (propose first): made after the ask,
//                                                               about the same payment or bank line; the server checks both
//   node tools/money/robot.mjs answer A-0001 flag F-0007         the flag you left for it, the same way
//   node tools/money/robot.mjs answer A-0001 cannot hand|nothing|never|cap|unclear|waiting
//       why you cannot (fixed words the admins read in Approvals): hand (an admin fixes it by hand: not a kind you may propose),
//       nothing (nothing wrong in the records), never (a kind you may never propose), cap (over R500 or too many waiting), unclear
//       (the slip, the line and the records do not show enough), waiting (a proposal or fix for it already waits).
//       Answering only marks the ask answered: it accepts, confirms or changes nothing.
//
// Other settings (optional): BP_API (default the live api), BP_SID (default busizwe-phuthuma).
import fs from 'fs';
import path from 'path';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const API = process.env.BP_API || 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api';
const SID = process.env.BP_SID || 'busizwe-phuthuma';
const KEY = process.env.BP_ROBOT_KEY || '';
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const MAX_BYTES = 3 * 1024 * 1024; // the server's limit for a payment proof

const stop = (msg) => { console.error(msg); process.exit(1); };
const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const [cmd, a1, a2] = args.filter((x) => !x.startsWith('--'));

/** One api call as the robot. Errors come back as the server's own words (never with the key). */
async function call(fn, data) {
  let r;
  try {
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) });
  } catch (e) { throw new Error(`Could not reach the api (${e.code || e.message}).`); }
  const b = await r.json().catch(() => ({}));
  if (b.error) throw new Error(`${b.error.message} (${b.error.code})`);
  if (!r.ok) throw new Error(`The api answered ${r.status}.`);
  return b.result;
}

/** What a member owes, by BP number only (names stay in the app). */
const owedLine = (o) => `${o.bp} owes ${o.owed.map((x) => `${x.no} R${x.amount}`).join(', ') || 'nothing'}; credit R${o.credit}` +
  (o.waiting.length ? `; WAITING for a check: ${o.waiting.map((w) => `${w.no} R${w.amount}`).join(', ')}` : '');

async function owed(bp) {
  if (!/^BP-?\d{1,6}$/i.test(String(bp || ''))) stop('usage: node tools/money/robot.mjs owed BP-0042');
  console.log(owedLine(await call('adminOwed', { bp })));
}

async function record(file) {
  if (!file) stop('usage: node tools/money/robot.mjs record entries.json [--dry-run] [--allow-dup]');
  const entries = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(entries) || !entries.length) stop('entries.json must be a list of { bp, amount, date, line, bal }.');
  let problems = 0;
  for (const e of entries) {
    const o = await call('adminOwed', { bp: e.bp }).catch((err) => ({ error: err.message }));
    if (o.error) { console.log(`${e.bp}: ${o.error}`); problems++; continue; }
    console.log(owedLine(o));
    if (o.waiting.length && !flag('allow-dup')) { console.log(`  skipped: ${e.bp} has a payment waiting for a check (look first; --allow-dup records anyway)`); problems++; continue; }
    if (flag('dry-run')) { console.log(`  would record R${e.amount} ${e.date} "${e.line}"`); continue; }
    const amounts = Number.isFinite(Number(e.bal)) ? [Number(e.amount), Number(e.bal)] : [];
    try {
      const r = await call('adminRecordFromStatement', { bp: e.bp, amount: Number(e.amount), date: e.date, line: e.line, amounts, ...(flag('allow-dup') ? { allowDup: true } : {}) });
      console.log(`  recorded ${r.payNo}: pays ${r.items.join(', ')}${r.plan && r.plan.credit ? `, R${r.plan.credit} kept as credit` : ''}. A different admin (not the owner) confirms it in the app.`);
    } catch (err) { console.log(`  not recorded: ${err.message}`); problems++; }
  }
  console.log(problems ? `${problems} to look at.` : 'done.');
  if (problems) process.exitCode = 2;
}

async function proof(no, file) {
  if (!/^P-\d{4,6}$/.test(String(no || '')) || !file) stop('usage: node tools/money/robot.mjs proof P-0101 picture.png');
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) stop('Use a .png, .jpg, .webp or .pdf file.');
  const buf = fs.readFileSync(file);
  if (buf.length > MAX_BYTES) stop('The file is larger than 3 MB. Make the picture smaller first.');
  try {
    const r = await call('adminPaymentProof', { no, file: { type, data: buf.toString('base64') } });
    console.log(`${no}: proof added (${path.basename(r.file)}).` + (r.status === 'confirmed' ? ' It was already confirmed: nothing else changed.' : ' A different admin (not the owner) opens the payment and confirms it.'));
  } catch (e) {
    if (/^Possible duplicate/.test(e.message)) stop(`${no}: NOT added. This picture is already the proof of another payment. ${e.message}`);
    throw e;
  }
}

async function newPictures() {
  const r = await call('adminNewPicture', { op: 'list' });
  console.log(JSON.stringify(r, null, 2));
  console.error(`${r.todo.length} may get a new picture, ${r.waiting.length} wait for a super admin, ${r.swapped.length} swapped.`);
}
async function newPicture(no, file) {
  if (!/^P-\d{4,6}$/.test(String(no || '')) || !file || path.extname(file).toLowerCase() !== '.png') stop('usage: node tools/money/robot.mjs new-picture P-0101 picture.png');
  const buf = fs.readFileSync(file);
  if (buf.length > MAX_BYTES) stop('The file is larger than 3 MB. Make the picture smaller first.');
  const r = await call('adminNewPicture', { op: 'add', no, file: { type: 'image/png', data: buf.toString('base64') } });
  console.log(`${no}: ${r.same ? 'this picture waits already' : `the new picture waits${r.replaced ? ' (it replaced the one before)' : ''}`}. The old one stays the proof until a super admin swaps them.`);
}

async function seen(from, to, rest) {
  const D = /^\d{4}-\d{2}-\d{2}$/;
  if (!D.test(String(from || '')) || !D.test(String(to || '')) || !rest.length) stop('usage: node tools/money/robot.mjs seen 2026-11-06 2026-12-07 P-0101 [P-0102 ...] | nos.txt');
  const nos = (rest.length === 1 && fs.existsSync(rest[0]) ? fs.readFileSync(rest[0], 'utf8').split(/\s+/) : rest).filter(Boolean);
  if (!nos.every((n) => /^P-\d{4,6}$/.test(n))) stop('Payment numbers look like P-0101.');
  let marked = 0;
  for (let i = 0; i < nos.length; i += 200) marked += (await call('adminMarkSeen', { nos: nos.slice(i, i + 200), from, to })).marked;
  console.log(`${marked} of ${nos.length} marked as seen on the statement ${from} to ${to}` + (marked < nos.length ? ' (the others were already marked, or are rejected or undone).' : '.'));
}

/**
 * Save one picture from the queue, named by its number; returns the file name ('' when it could not be fetched). A family's bank
 * letter is C-0003-letter (2.55.2: the name check refused it, so no bank letter was ever saved).
 */
async function save(dir, no, f, done) {
  if (!f || !f.url || !/^(?:P-\d{4,6}|C-\d{4,6}(?:-letter)?)$/.test(String(no))) return '';
  const name = `${no}${/^\.[a-z0-9]{2,5}$/.test(String(f.ext)) ? f.ext : ''}`;
  if (done.has(name)) return name;
  try {
    const r = await fetch(f.url);
    if (!r.ok) throw new Error(String(r.status));
    fs.writeFileSync(path.join(dir, name), Buffer.from(await r.arrayBuffer()));
    done.add(name);
    return name;
  } catch (e) { console.error(`${no}: could not fetch the file (${e.message}).`); return ''; }
}

/** 2.40.0: the slips of the confirmed payments on the nightly "not seen in the bank" list (adminRobotBankQueue), read only. */
async function bankQueue(dir = 'robot-queue') {
  const q = await call('adminRobotBankQueue', {});
  fs.mkdirSync(dir, { recursive: true });
  const done = new Set(), out = { payments: [], more: q.more };
  for (const p of q.payments) { const { proofs, ...rest } = p; out.payments.push({ ...rest, files: [await save(dir, p.no, proofs[0], done)].filter(Boolean) }); }
  console.log(JSON.stringify(out, null, 2));
  const unread = out.payments.filter((p) => !p.robotRead).length;
  // 2.66.0: a slip deleted from the app 4 months after the payment was settled is in the owner's Google Drive only (slipInDrive): no picture.
  const drive = out.payments.filter((p) => p.slipInDrive).length;
  console.error(`${out.payments.length} confirmed payments not seen in the bank (${unread} not read yet${drive ? `; ${drive} with the slip in Google Drive only, nothing to read` : ''}). ${done.size} file(s) in ${dir}/ (delete the folder when done).` + (q.more ? ` ${q.more} more: run it again after sending these.` : ''));
}

async function repairSuggest(file) {
  const rows = list(file, 'repair-suggest');
  // A move may give the bank line instead of its key: made the way the money check (and settle) makes it.
  for (const r of rows) if (r.kind === 'move' && !r.lineKey && r.line && r.line.d && Number.isFinite(Number(r.line.bal))) r.lineKey = lineKey({ d: r.line.d, in: r.line.amount, out: 0, fee: r.line.fee || 0, bal: r.line.bal });
  const send = rows.map(({ line, ...r }) => r);
  let problems = 0;
  for (let i = 0; i < send.length; i += 50) {
    const r = await call('adminBankRepairSuggest', { rows: send.slice(i, i + 50) });
    for (const id of r.saved) console.log(`${id}: saved for a super admin to check (Fix the money > Bank lines).`);
    for (const x of r.skipped) console.log(`${x.id}: already sent (${x.status}), left as it is.`);
    for (const x of r.refused) { console.log(`row ${i + x.i + 1}${x.id ? ` (${x.id})` : ''}: NOT saved: ${x.why}`); problems++; }
  }
  console.log(problems ? `${problems} not saved.` : 'done. Nothing changed: a super admin checks them and a different full admin approves.');
  if (problems) process.exitCode = 2;
}

/** 2.41.0: a money-out line as the server cleans it (moneyout.js cleanLine), with its key made the money check's way. */
const outLine = (l) => ({ d: l.d, in: Number(l.in || 0), out: Number(l.out || 0), fee: Number(l.fee || 0), bal: Number(l.bal), desc: l.desc || '', key: lineKey({ d: l.d, in: l.in || 0, out: l.out || 0, fee: l.fee || 0, bal: l.bal }) });

async function bookOut(file) {
  const rows = list(file, 'book-out');
  const lines = new Map(), send = [];
  for (const [i, r] of rows.entries()) {
    const ls = r.kind === 'charges' ? (Array.isArray(r.lines) ? r.lines : []) : [r.line].filter(Boolean);
    if (!ls.length || !ls.every((l) => l && l.d && Number.isFinite(Number(l.bal)))) stop(`row ${i + 1}: every line needs "d" and "bal" (the balance after the line).`);
    const made = ls.map(outLine);
    made.forEach((l) => lines.set(l.key, l));
    const { line, lines: _l, ...rest } = r;
    send.push(r.kind === 'charges' ? { ...rest, lines: made.map((l, j) => (ls[j].part ? { key: l.key, part: ls[j].part } : l.key)) } : { ...rest, lineKey: made[0].key });
  }
  if (flag('dry-run')) {
    for (const [i, s] of send.entries()) console.log(`row ${i + 1}: ${s.kind} R${s.amount} · ${s.lineKey || (s.lines || []).map((x) => (typeof x === 'string' ? x : `${x.key}:${x.part}`)).join(', ')}`);
    console.log(`${lines.size} line(s), ${send.length} booking(s). Nothing sent (--dry-run).`);
    return;
  }
  let problems = 0, saved = 0, had = 0;
  const all = [...lines.values()];
  for (let i = 0; i < all.length; i += 300) {
    const r = await call('adminSaveOutLines', { lines: all.slice(i, i + 300) });
    saved += r.saved; had += r.skipped;
    for (const x of r.refused) { console.log(`line ${all[i + x.i].key} (${all[i + x.i].d}): NOT saved: ${x.why}`); problems++; }
  }
  console.log(`${saved} money-out line(s) saved${had ? `, ${had} already saved` : ''}.`);
  for (let i = 0; i < send.length; i += 50) {
    const r = await call('adminBookOutSuggest', { rows: send.slice(i, i + 50) });
    for (const id of r.saved) console.log(`${id}: suggested for a super admin to check (Fix the money > Money out).`);
    for (const x of r.skipped) console.log(`${x.id}: already sent (${x.status}), left as it is.`);
    for (const x of r.refused) { console.log(`row ${i + x.i + 1}${x.id ? ` (${x.id})` : ''}: NOT saved: ${x.why}`); problems++; }
  }
  console.log(problems ? `${problems} not saved.` : 'done. Nothing is booked yet: a super admin checks them and a different full admin approves.');
  if (problems) process.exitCode = 2;
}

async function queue(dir = 'robot-queue') {
  const q = await call('adminRobotQueue', {});
  fs.mkdirSync(dir, { recursive: true });
  const done = new Set();
  // The links work for a few minutes only: they are replaced by the saved file's name in what is printed.
  const out = { payments: [], requests: [], letters: [], pairs: [], more: q.more };
  for (const p of q.payments) { const { proofs, ...rest } = p; out.payments.push({ ...rest, files: [await save(dir, p.no, proofs[0], done)].filter(Boolean) }); }
  for (const r of q.requests) { const { certificate, ...rest } = r; out.requests.push({ ...rest, file: await save(dir, r.no, certificate, done) }); }
  for (const l of q.letters || []) { const { letter, ...rest } = l; out.letters.push({ ...rest, file: await save(dir, `${l.no}-letter`, letter, done) }); }
  for (const x of q.pairs) {
    const side = async (s) => { const { proof, ...rest } = s; return { ...rest, file: await save(dir, s.no, proof, done) }; };
    out.pairs.push({ ...x, a: await side(x.a), b: await side(x.b) });
  }
  console.log(JSON.stringify(out, null, 2));
  const asked = out.payments.filter((p) => p.asked).length;
  console.error(`${out.payments.length} proofs${asked ? ` (${asked} asked for by an admin: read those first)` : ''}, ${out.requests.length} certificates, ${out.letters.length} bank letters, ${out.pairs.length} pairs. ${done.size} file(s) in ${dir}/ (delete the folder when done).` +
    (q.more && (q.more.payments || q.more.requests || q.more.letters || q.more.pairs) ? ' More are waiting: run queue again after sending these.' : ''));
}

/** A JSON file holding a list. */
function list(file, what) {
  if (!file) stop(`usage: node tools/money/robot.mjs ${what} file.json`);
  const a = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(a) || !a.length) stop(`${file} must be a list.`);
  return a;
}

async function suggest(file) {
  let problems = 0;
  for (const s of list(file, 'suggest')) {
    try {
      const r = await call('adminRobotSuggest', { kind: s.kind, no: s.no, fields: s.fields, confidence: s.confidence, notes: s.notes });
      const name = r.held ? ` Names ${r.nameCheck === 'soft' ? 'are close but do not match exactly' : 'do not match'}: on a name hold for the admins to phone the family.`
        : r.nameCheck === 'match' ? ' Names match.' : r.nameCheck ? ` Name check: ${r.nameCheck} (the request was already on a hold or cleared by an admin).` : '';
      console.log(`${r.no}: saved for the admin who checks it.${name}${r.dropped ? ` Left out (not allowed): ${r.dropped.join(', ')}.` : ''}`);
    } catch (e) { console.log(`${s.no}: NOT saved: ${e.message}`); problems++; }
  }
  if (problems) { console.log(`${problems} not saved.`); process.exitCode = 2; }
}

async function note(file) {
  let problems = 0;
  for (const n of list(file, 'note')) {
    try {
      const r = await call('adminRobotDoubleNote', { pair: n.pair, text: n.text, verdict: n.verdict });
      console.log(`${r.pair}: note saved (advice only; an admin decides on the Doubles page).`);
    } catch (e) { console.log(`${n.pair}: NOT saved: ${e.message}`); problems++; }
  }
  if (problems) { console.log(`${problems} not saved.`); process.exitCode = 2; }
}

async function suggestUndo(file) {
  let problems = 0;
  for (const u of list(file, 'suggest-undo')) {
    try {
      const r = await call('adminRobotSuggestUndo', { no: u.no, copyOf: u.copyOf, line: u.line, reason: u.reason });
      console.log(`${r.no}: suggested as a copy of ${r.copyOf}${r.again ? ' (replaced your earlier suggestion)' : ''}. Nothing changed: two full admins undo it in To do > Payments recorded twice (one accepts, another confirms), or one dismisses it.`);
    } catch (e) { console.log(`${u.no}: NOT saved: ${e.message}`); problems++; }
  }
  if (problems) { console.log(`${problems} not saved.`); process.exitCode = 2; }
}

async function gap(id) {
  const r = await call('adminBankGap', id ? { id } : {});
  const g = r.gap;
  if (!g) { console.log('No bank statement saved yet: an admin saves it in Money > Bank vs app (PDF or the CSV from Capitec).'); return; }
  console.log(JSON.stringify({ statement: g.id, head: g.head && g.head.text, sides: g.sides, groups: g.groups.map((x) => ({ id: x.id, title: x.title, count: x.count, net: x.net, fix: x.fix })),
    likely: g.ties.filter((t) => t.tier === 'likely').map(({ keys, payNos, bps, why, strong }) => ({ keys, payNos, bps, why, strong })),
    yourSuggestions: (r.suggest || []).map(({ keys, payNos, why }) => ({ keys, payNos, why })) }, null, 2));
}

async function tieSuggest(file) {
  const ties = list(file, 'tie-suggest').map((t) => ({ keys: t.keys || (t.line ? [lineKey({ d: t.line.d, in: t.line.in, out: 0, fee: t.line.fee || 0, bal: t.line.bal })] : []), payNos: t.payNos, why: t.why }));
  for (let i = 0; i < ties.length; i += 100) {
    const r = await call('adminTieAsk', { ties: ties.slice(i, i + 100) });
    console.log(`${r.suggested} suggested: a person ticks them in Bank vs app ("Suggested by Claude") and a different full admin approves.`);
    for (const x of r.refused || []) console.log(`NOT suggested: ${x.why}`);
    if ((r.refused || []).length) process.exitCode = 2;
  }
}

async function propose(file) {
  const fixes = list(file, 'propose');
  let made = 0;
  for (const f of fixes) {
    try {
      // 2.85.0: the bank-line tools send bp, entry, copyOf or method instead of an amount.
      const r = await call('adminProposalAdd', { kind: f.kind || 'setAmount', payNo: f.payNo, to: f.to, read: f.read, lineKey: f.lineKey, reason: f.reason,
        ...(f.bp ? { bp: f.bp } : {}), ...(f.entry ? { entry: f.entry } : {}), ...(f.copyOf ? { copyOf: f.copyOf } : {}), ...(f.method ? { method: f.method } : {}),
        ...(f.fromKey ? { fromKey: f.fromKey } : {}), // 2.86.0: moveToLine
        ...(f.date ? { date: f.date } : {}), // 2.88.1: setPaidDate
        ...(f.code ? { code: f.code } : {}), ...(f.no ? { no: f.no } : {}), ...(f.payNos ? { payNos: f.payNos } : {}), ...(f.entries ? { entries: f.entries } : {}), // 2.105.0: undoCounted, pairCorrection (2.108.0: entries)
        ...(f.evidence ? { evidence: f.evidence } : {}) }); // 2.105.0: needed for every fix that changes a record or money
      made += 1;
      console.log(`${r.no} proposed: ${r.words}. A full admin accepts it and a different full admin confirms it.`);
      for (const l of r.effect || []) console.log(`  if done: ${l}`); // 2.105.0: worked out by the server; read it before the next one
    } catch (e) { console.log(`NOT proposed (${f.payNo || f.no || f.bp || '?'}): ${e.message}`); process.exitCode = 2; }
  }
  console.log(`${made} of ${fixes.length} proposed.`);
}

async function proposals() {
  const r = await call('adminProposals', {});
  console.log(JSON.stringify({ on: r.on, kinds: r.kinds, today: r.today, caps: r.caps, cleanup: r.cleanup,
    list: (r.list || []).map((p) => ({ no: p.no, kind: p.kind, ...(p.ofKind ? { ofKind: p.ofKind } : {}), status: p.statusNow, payNo: (p.target || {}).payNo, bp: (p.target || {}).bp, words: p.words,
      from: (p.change || {}).from, to: (p.change || {}).to, ...(p.asked ? { topUpNo: p.asked.topUpNo } : {}), ...(p.tied ? { tied: p.tied } : {}), ...(p.held ? { held: p.held } : {}), why: p.staleWhy || (p.rejected ? p.rejected.chip : '') })) }, null, 2));
}

/** 2.85.0: the records that look like a bank-line tool's kind (read only; check each before proposing it). */
async function candidates(what) {
  if (!['copies', 'ties', 'methods', 'moves', 'dates'].includes(what)) stop('usage: node tools/money/robot.mjs candidates copies|ties|methods|moves|dates'); // 2.91.7: the rest are retired
  const r = await call('adminProposals', { op: 'candidates', what });
  console.log(JSON.stringify({ what: r.what, list: r.list || [], ...(r.several ? { several: r.several } : {}) }, null, 2));
}

async function flagAdd(file) {
  const items = list(file, 'flag');
  let made = 0;
  for (let i = 0; i < items.length; i += 50) {
    const part = items.slice(i, i + 50);
    const r = await call('adminFlagAdd', { items: part });
    made += (r.saved || []).length;
    for (const x of r.saved || []) console.log(`${x.id} flagged (${x.kind}, ${x.why}): ${x.reason}`);
    for (const x of r.refused || []) console.log(`NOT flagged (${JSON.stringify(part[x.i] || {})}): ${x.why}`);
    if ((r.refused || []).length) process.exitCode = 2;
  }
  console.log(`${made} of ${items.length} flagged. A full admin looks at each and dismisses it; a flag stops nothing.`);
}

async function flagList(month) {
  if (month) { console.log(JSON.stringify(await call('adminClaudeFlags', { op: 'month', month }), null, 2)); return; }
  const r = await call('adminClaudeFlags', {});
  console.log(JSON.stringify({ today: r.today, flags: (r.flags || []).map((f) => ({ id: f.id, kind: f.kind, why: f.why, bp: f.bp, target: f.target, reason: f.reason })) }, null, 2));
}

/** 2.87.0: what admins asked Claude to fix, and its answer to one. */
async function asks() {
  const r = await call('adminClaudeAsks', {});
  console.log(JSON.stringify((r.asks || []).filter((a) => a.status === 'open'), null, 2));
  console.error(`${(r.asks || []).filter((a) => a.status === 'open').length} ask(s) waiting. Answer each: a proposal, a flag, or why you cannot.`);
}
async function answer(no, by, refOrWhy) {
  if (!/^A-\d{4,6}$/.test(String(no || '')) || !['proposal', 'flag', 'cannot'].includes(by) || !refOrWhy) stop('usage: node tools/money/robot.mjs answer A-0001 proposal Q-0012 | flag F-0007 | cannot hand|nothing|never|cap|unclear|waiting');
  const r = await call('adminClaudeAsks', { op: 'answer', no, by, ...(by === 'cannot' ? { why: refOrWhy } : { ref: refOrWhy }) });
  console.log(`${r.no}: ${r.status}.`);
}

async function topups() {
  const r = await call('adminTopUps', {});
  console.log(JSON.stringify(r.rows, null, 2));
  const n = (m) => r.rows.filter((x) => (x.mark || '') === m).length;
  console.error(`${n('')} to top up, ${n('check')} to check first, ${n('given')} given by hand already (do not suggest), ${n('ties')} tied to two bank lines (look at the ties first).`);
  console.error(`${r.rows.length} payment(s) smaller than their bank line. R${r.fee} or less more on a cash deposit is the cash deposit fee and is not listed.`);
}

async function topUpSuggest(file) {
  const items = list(file, 'topup-suggest').map((x) => ({ no: x.no, total: x.total, why: x.why || '' }));
  for (let i = 0; i < items.length; i += 50) {
    const r = await call('adminTopUpSuggest', { items: items.slice(i, i + 50) });
    for (const x of r.saved || []) console.log(`${x.no}: R${x.diff} top-up suggested. A full admin asks for it in Fix the money and a different full admin confirms it.`);
    for (const x of r.refused || []) console.log(`${x.no}: NOT suggested: ${x.why}`);
    if ((r.refused || []).length) process.exitCode = 2;
  }
}

async function settle(file) {
  if (!file) stop('usage: node tools/money/robot.mjs settle lines.json');
  const lines = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(lines) || !lines.length) stop('lines.json must be a list of { key, d, desc, amount, payNos, bp, note, reason }.');
  // No key: make it the way the money check does, from the date, money in, fee and the balance after the line.
  for (const l of lines) if (!l.key && l.d && Number.isFinite(Number(l.bal))) l.key = lineKey({ d: l.d, in: l.amount, out: 0, fee: l.fee || 0, bal: l.bal });
  let saved = 0, skipped = 0, suggested = 0, notSaved = 0, kept = 0, busy = 0;
  const refused = [], over = [];
  for (let i = 0; i < lines.length; i += 200) {
    const r = await call('adminSettleLines', { lines: lines.slice(i, i + 200) });
    saved += r.saved || 0; skipped += r.skipped || 0; suggested += r.suggested || 0; notSaved += r.notSaved || 0; kept += r.kept || 0; busy += (r.busy || 0) + (r.already || 0);
    refused.push(...(r.refused || [])); over.push(...(r.over || []));
  }
  console.log(`${saved} line(s) saved as dealt with` + (skipped ? `, ${skipped} already saved (left as they were).` : '.'));
  // 2.72.1: lines with payments are never tied by Claude: they wait in Bank vs app for two admins.
  if (suggested) console.log(`${suggested} tie(s) suggested: a person ticks them in Bank vs app ("Suggested by Claude") and a different full admin approves.`);
  if (kept) console.log(`${kept} left as an admin sent them from the money check.`);
  if (busy) console.log(`${busy} already tied (to these or other payments): nothing changed.`);
  if (notSaved) console.log(`${notSaved} NOT suggested: the statement is not saved in Bank vs app yet. Ask an admin to save it, then run settle again.`);
  for (const x of refused) console.log(`NOT suggested: ${x.why}`);
  for (const x of over) console.log(`NOT suggested: ${x.why}`);
  if (refused.length || over.length || notSaved) process.exitCode = 2;
}

if (!KEY) stop('Set BP_ROBOT_KEY first (the robot key; never put it in a file in the repository).');
const rest = args.filter((x) => !x.startsWith('--')).slice(3);
const run = { owed: () => owed(a1), record: () => record(a1), proof: () => proof(a1, a2), 'new-pictures': () => newPictures(), 'new-picture': () => newPicture(a1, a2), seen: () => seen(a1, a2, rest), settle: () => settle(a1),
  queue: () => (flag('bank') ? bankQueue(a1) : queue(a1)), 'repair-suggest': () => repairSuggest(a1), 'book-out': () => bookOut(a1), suggest: () => suggest(a1), note: () => note(a1), 'suggest-undo': () => suggestUndo(a1),
  gap: () => gap(a1), 'tie-suggest': () => tieSuggest(a1), topups: () => topups(), 'topup-suggest': () => topUpSuggest(a1),
  propose: () => propose(a1), proposals: () => proposals(), candidates: () => candidates(a1), flag: () => flagAdd(a1), flags: () => flagList(a1),
  asks: () => asks(), answer: () => answer(a1, a2, rest[0]) }[cmd];
if (!run) stop('usage: node tools/money/robot.mjs owed BP-0042 | record entries.json [--dry-run] [--allow-dup] | proof P-0101 picture.png | new-pictures | new-picture P-0101 picture.png | seen FROM TO P-0101 ... | settle lines.json | queue [--bank] [folder] | suggest suggestions.json | note notes.json | suggest-undo undo.json | repair-suggest rows.json | book-out rows.json [--dry-run] | gap [statement id] | tie-suggest ties.json | topups | topup-suggest topups.json | propose fixes.json | proposals | candidates copies|ties|methods|moves|declines|bookings|insides|unties|dates | flag flags.json | flags [YYYY-MM] | asks | answer A-0001 proposal Q-0012|flag F-0007|cannot why');
run().catch((e) => stop(e.message));
