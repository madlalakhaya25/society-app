---
name: society-facts
description: The checked facts about Busizwe Phuthuma (amounts, rules, what members see, words to avoid, what not to say in public). Load before writing anything a member, family or admin will read, before answering "can members/admins do X", and before checking a post or message.
---

# Busizwe Phuthuma: facts to write from

Check the source when it matters: the app's code (`supabase/functions/api/lib/`) is what actually happens;
`docs/society/Busizwe Phuthuma constitution (draft 2).md` is a **draft** until members vote on it. When the two differ, say so.

## Money and rules (as the app works now)
- Joining fee **R65**, once (draft 2: within 7 days of joining).
- When a death is approved, every active member pays **R75**, due within **5 days** (since 2.16.0, 9 Dec 2026; it was 48 hours). One setting: `rules.PAY_DAYS`.
- **One contribution at a time** (2.50.0, the owner's decision of 22 Dec 2026): when a death is approved while members still have time to pay another contribution, it waits in line. Its contribution opens by itself once the one before it has had its 5 days, in the order the deaths were approved, so members never get two new contributions in the same 5 days. A later family waits longer for the first money (a fourth one up to 15 days). A member who has not paid an older contribution can still owe more than one. Say "one new contribution at a time", never that nobody will owe more than R75.
- Approving a death (2.7.0): never when support was on hold on the date of death (since 2.23.0, the owner's decision of 16 Dec 2026: also never when the death was less than 72 hours after a hold ended (since 2.24.0; 48 hours in 2.23.0, changed by the owner the same day); a hold ends when the payment reached the app, not when an admin confirmed it and not the date on the slip; it counts from the day the member was put on hold, so a death the day before that is fine; holds the app lifted itself never count; the admins see "Hold clash" as soon as the death is reported), the death was before the person was listed or before the group went live, or the joining fee is not paid. Any other ✗ needs a second full admin. The certificate number and ID number can be used only once.
- A request rejected because of a hold (2.94.0, **the owner's decision of 26 Dec 2026**): only after the rejection, and only when the admin chose the hold as the reason, the member sees on their own request that support was on hold (or that the death was in the 72-hour gap) with the dates. Before that they see nothing new; a request rejected for another reason says only "Not approved. An admin will contact you to explain." Before then, say nothing to a family or the public about a hold as the reason for a death request.
- Names on the death certificate (2.17.0, the members agreed to be strict because the name is the only thing the society can check): the surname on the family list must be exactly the certificate's surname (van, der, de, du are part of it), and at least one of the list's first names must be among the certificate's first names (one is enough; only a one-letter typing slip in a first name of more than 3 letters, so "Florence" is not "Florra"). Names that do not match put the request on a **name hold**: it is never approved as it is, the admins phone the family (to tell them kindly and ask whether a wrong or unclear certificate was sent; a phone call never confirms who it is, only the certificate counts), and the member sees "We are checking the names on request C-…. The names on the death certificate must match your family list: the surname and at least one first name. An admin will phone you soon…" (2.17.1). Since 2.18.0 (the rules did not change): before uploading, the member sees the family-list name with the two rules and must tick "I checked: the names on the certificate are the same"; on a hold, Your requests shows a gold "Names being checked" label, "The names do not match yet", the family-list name next to the certificate name as read, and a "WhatsApp an admin" button, and Home shows "Request C-…: names being checked. For the late …. An admin will phone you soon." Admins record what the family said after the call (a new certificate is coming, the names really differ, or no answer), and since 2.19.1 can also WhatsApp the person who reported it from the same card, with a kind message ready (saved and logged; the item stays until the family answers), and the second full admin asked to confirm a rejection can instead say "I don't agree: keep it on hold" with a reason (the hold stays). Nothing is rejected automatically, and Claude's read never decides. Only two different full admins can reject it for the names; then the member is told "We are sorry for your loss. Request C-… could not be accepted because the name on the death certificate is not the same as the name on your family list" (2.17.1), is shown both names, and may report the death again with the right certificate. If the certificate was misread, an admin clears the hold with the names as printed and a different full admin gives the final approval. If the family sent a wrong or unclear certificate, a full admin can replace it on the open request (2.17.2, usually with the right one sent on WhatsApp): the first file is kept in the request's history, the names on the new certificate are checked against the family list by the same rule (they match: the hold ends and the member sees the usual "Received. Our admins are checking it…"; they do not: the hold stays), and a different full admin gives the final approval. The member does not need to report the death again. Names that are close (a short form like Thandi and Thandiwe, the names in a different order, one part of a double surname) are held the same way and never suggested for rejection; the admins look at the certificate carefully in case it was misread. Members must keep names on the family list exactly as on the ID or birth certificate. A spelling can be fixed only while the person is alive; after a death, or once there is a support request, a name changes only with two full admins. When talking to members, say "names must match", never "fraud".
- Not paid after 5 days: that member's family support goes **on hold** until it is paid (automatic, `adminmembers.js` applyHolds, at the first hold check after the 5 days: when a member signs in, an admin opens the site, or Check unpaid now; at most every 30 minutes). Since 2.24.0 the hold stays until everything late is paid **and an admin has checked (confirmed) it** (`member.onHold`); its end time is when the last payment needed reached the app (`rules.holdEndAt`), and support is back the day after that time plus 72 hours (`holdtext.js backFrom`): proof reached the app Monday, support from Friday if it is checked by then, otherwise from the check. Members are told "There is a 72-hour gap" (2.23.0 had 48 hours, the same day). Every hold is kept on the member (`member.holds`) and shown to admins.
  Since 2.55.6 the hold ends when the **last** payment that cleared what was late reached the app, whatever order admins confirm in.
  Say it to members as "Once everything late is paid and checked, support is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, support is back from Friday." Never "72 hours after you pay" without the check and the day after.
  **Closing a contribution never removes anyone** (2.55.6, the owner, 23 Dec 2026): everyone who has not paid is kept owing.
  Draft 2 adds: one reminder, then removal after 7 days unpaid. Draft 2 still says the society aims to pay the family within 2 days of approval (3.4); check with the owner before repeating that. Treat removal as draft, not practice.
- **Extra time on one contribution** (2.26.0, **the owner's decision of 19 Dec 2026**): a full admin can give a member extra days to pay one open contribution: **at most 3 extra days, once per contribution per member, asked before the due time, with a reason** (since 2.34.0, the owner's trim of 19 Dec 2026, one full admin gives it; before that a different full admin had to confirm it). During the extra days that member is not put on hold for that contribution; after the new time the normal hold (and the 72-hour gap) applies. The member's Home says "You have until {date} for the late {name}." It is not a right: the admins decide each case. Never promise extra time to a member in a post. A super admin can switch it off or change the most days (1 to 7) in More > Society settings; 3 is the owner's decision.
- **A payment recorded from the bank, and the slip sent later** (2.102.0, the owner, 27 Dec 2026): when the slip has the same amount (cash: R5
  more or less) and a date within 3 days, Pay asks "Is this the same payment?". Yes links the slip to the payment already recorded: no second
  payment, nothing about the money changes. No sends it as always and an admin checks both. An admin can link one in To do ("Same payment").
  Members never read "duplicate" or "rejected" for this.
- **A payment not accepted or undone** (2.55.6): the member reads one short reason from a fixed list (slip not readable, money not in the
  bank yet, wrong amount, counted twice, belongs to someone else, an admin will contact you). What an admin types is never shown to members.
  Since 2.91.1 (**the owner, 26 Dec 2026**, "build ... bulk reject") a full admin can tick up to 25 payments waiting for a check and
  reject them with one reason from that list; each is rejected exactly as on its own (holds, money paid ahead, the reason the member
  reads). Admins only; never Claude.
- **Which family** (2.105.0, **the owner, 27 Dec 2026**): every Help to finish row says which family it is for, on Your payments, the receipt and the admin
  page ("Help to finish for the late …" with the L number). Never the family's BP number, never another member's gift.
- **Help to finish in Your payments** (2.104.0): a gift given from money paid ahead has its own row there ("Help to finish", the late person's name,
  "Paid from money paid ahead"). A gift that came with a payment, or from early help, is on that payment's row.
- **Confirming a payment, and reversing one** (2.104.0, admins only): when a saved bank statement covers the paid date, Confirm asks for the bank line or
  a reason why there is none. A payment confirmed in error that the usual undo cannot take back can be reversed: a super admin asks, a
  different full admin approves (a super admin alone while "Super admin confirms alone" is on). Not when Help to finish was given from it.
- **Undoing other money** (2.91.1, admins only, **the owner, 26 Dec 2026**: "build undo for other money"): confirmed other money in or
  out (an M- number) can be undone: a full admin asks with a reason, a different full admin approves (a super admin alone while "Super
  admin confirms alone" is on). It stays in the ledger as undone, with a new entry taking it back out. Not for money booked from a bank
  line by Claude, or corrected in Bank and app. Never Claude. Never in a post.
- **The cash deposit fee** (the owner's decision of 24 Dec 2026): a member who pays by cash deposit or at an ATM adds R5 for the
  bank's charge (R80 for R75, R70 for R65). Those R5 are the cash deposit fee, kept by the society: never money paid ahead, never
  given back, no top-up. When a cash or ATM line holds more than R5 extra, R5 is still taken off once per cash line (R155 in cash
  captured as R75: the top-up is R75, not R80). Say "the cash deposit fee (R5, kept by the society)", not "the bank's fee".
  **In the ledger** (2.100.0, the owner's yes of 27 Dec 2026): the app adds each one as money in by itself, once a super admin turns on
  "Add cash deposit fees to the ledger" (More, Society settings; off at first; never Claude). Admins only: members never see it.
  **No cash was ever handed to an admin** (the owner, 27 Dec 2026): "Cash to an admin" on an old payment means a bank deposit or an EFT, recorded
  before the app had those choices for admins. Never ask an admin to bank it.
  **Joining fees groups** (2.101.0): November 2026 deposits with no payer and joining fees with no bank line, kept together because which is whose
  is not known. Records only, two admins, never Claude. Not proof of payment, and what is not covered is still to be sorted out.
  **Moves to a cash line: up to R10** (2.88.1, **the owner's decision of 25 Dec 2026**, "allow R10 on moves to cash lines", given
  by him directly; settled): when Claude's proposal
  moves a payment to its own CASH or ATM deposit line (moveToLine), that line may be up to R10 more than the payment (R150 on a R160
  cash line); the extra is the cash deposit fee, kept by the society. Moves only: a top-up still waits for R5 more (R5 above), and an
  EFT line ("Payment Received") must be the payment's amount.
- **Extra on a bank transfer** (the owner's decision of 25 Dec 2026): a transfer ("Payment Received", no bank fee) for more than
  the payment, such as R80 for R75, is the member's own money. It is topped up and goes to what they owe, then money paid ahead.
  The R5 rule above is for cash and ATM deposits only. Since 2.103.0 the app does this by itself when a transfer is confirmed.
- **A top-up** (2.83.0): when a payment was confirmed for less than the money in the bank (R90 in the bank, R75 confirmed), a full admin
  asks for a top-up of the difference and a **different** full admin confirms it (Claude may only suggest one; when it did, the admin
  Claude works for may ask for it but never confirm it). The admins who recorded or confirmed the first payment may confirm its top-up;
  only the admin who asked for it may not. It pays what the member
  owes now (joining fee, then contributions oldest first), the rest becomes money paid ahead. It counts from when it is confirmed, never
  earlier: it never ends a hold or makes a payment "on time" back in time. At most R1,000 in top-ups per payment in all; never for R5 or
  less on a cash deposit; from a slip only when a read of the slip shows the amount, once per payment. A payment with a top-up that
  counts or waits is never undone or re-opened on its own: its top-up is undone or rejected first.
  The member reads "R15 added to your money paid ahead (your R90 payment on 1 Dec 2026)." (or "paid what you owed").
- **2.109.0, admins only, no money moves:** a super admin joins a bank line to money an admin added by hand (the same amount, near each other) and a
  different full admin approves; any full admin takes one line off a payment that is on two ("Put one line back"). "Payments smaller than their
  bank line" shows what was already added by hand under "Already given": no second top-up for it.
- **Where admins find it since 2.106.0:** Money, "Bank and app" (was Bank and fixes): both sides, "Do next", and "What Claude did" with Put back.
  The switch and limits: More, Society settings, "Claude's proposals". What waits, and "Confirm with one tap": Approvals. "Check first" on a
  member on hold is for full admins only and lifts no hold; members never see it.
- **Claude's proposals** (2.84.0, admins only; not live until merged and switched on by a super admin): Claude only proposes; a full
  admin accepts and a **different** full admin confirms (never the admin Claude works for unless a super admin, see below; never the recorder). The first kind: set a payment
  captured for MORE than its bank line to the bank's amount. (A top-up proposal was the second kind; it was never used and was retired in
  2.91.7: Claude suggests a top-up instead, as above.)
  At most R500 a proposal, R2,000 a day, 100 waiting, 100 made a day (2.85.5, **the owner's decision of 25 Dec 2026**, "we can increase";
  it was 30 waiting and 50 made). A method change (setMethod, below) moves no money: it is not counted in the R500 or the R2,000, and
  since 2.87.1 (**the owner, 25 Dec 2026**, the 100 waiting were full with method fixes) not in the 100s either: it has its own 300
  waiting and 300 made a day (still one proposal a payment). **Clean-up limits** (2.87.1, **the owner, 25 Dec 2026**: high for now,
  during the clean-up and balancing, then back to normal): a super admin switches them on next to the switch, for at most 30 days;
  then 300 waiting and 300 made a day for the other kinds, 500 and 500 for setMethod. They go back to normal by themselves at the end
  (or at once when switched off); the R500 and the R2,000 never change; Claude never switches them. A payment is set only when its one bank line, tied to it alone,
  shows exactly the new amount (never one of two lines); the slip read must agree, and a phone read too when there is one (Claude's
  own read is never the only check). A change can be put back within 30 days by two admins, also while Claude's proposals are switched
  off: off stops new changes, never undoing one. Members never see Claude or a proposal, only "The amount was corrected to match the bank."
  **Bank-line tools** (2.85.0, admins only, each kind off until a super admin switches it on): Claude may also propose removing a
  waiting copy of money already counted (withdrawn quietly, as "Withdraw my recording"), tying a bank line to money paid ahead an admin
  added by hand, and setting a "Cash to an admin" payment's method to what its bank line shows (EFT or Cash deposit). No money moves;
  two different admins each time; put back within 30 days; members see nothing new. A removed copy and a hand tie count the money they
  are about in the R500 and the R2,000 a day; a method change does not (2.85.5).
  **A paid date** (2.88.1, **the owner's decision of 25 Dec 2026**, "build the missing kinds"; off until a super admin switches it on,
  two different admins, put back within 30 days): Claude may also propose setting a paid date to its bank line's or slip's date
  (records only; never across a month or a contribution's opening or due day; never for a top-up or help to a family). Admins only;
  never in a post.
  **One tool for each job** (2.91.7, **the owner, 26 Dec 2026**: "tools that do the same job? can't we confirm and if that's the case..
  use one"): Claude no longer proposes turning down a payment waiting for its check (an admin rejects it in To do, with the same
  fixed reasons the member reads, "This small amount was a bank test, so it does not count as a payment." among them), booking bank
  interest or charges (Money out, or other money), undoing money counted inside another payment (the normal undo of a payment
  recorded twice), or taking a payment off a second bank line (Put back on This statement). The few made before stay readable and can
  be put back by two admins until 24 Jan 2027. So Claude proposes eight kinds: set the amount, remove a waiting copy, tie money added
  by hand, set the method, move a payment to its own bank line, set the paid date, and since 2.105.0 the two below. Admins only; never in a post.
  **What agrees, and what it does** (2.105.0): every proposal must say what Claude checked, how sure it is and which other payment or line it looked
  at. The app works out what it changes (what the member owes, money paid ahead, hold, bank against app) and shows "If you do this:"; Accept is refused
  when that has changed since. One Claude is not certain of ("Claude is not certain: open it") is opened and decided by itself, never with others.
  **Undo money that should not count** and **Pair a correction with its payments** (2.105.0, each off until a super admin switches it on, two
  different admins): the first takes back a confirmed payment that is not in the bank or is another member's money. It cannot be put back; the payment can
  be recorded again, and the member reads that it was undone and why. The second only joins records (payments, and since 2.108.0 money paid ahead an admin added by hand), moves no money, and can be put back within 30 days.
  **A super admin may be the second admin** (2.85.2, **the owner's decision of 25 Dec 2026**, a third admin off sick): the admin Claude
  works for may confirm (be B) only if they are a super admin, type why (10+ letters) and tick "I confirm this myself and am responsible
  for it"; they are held responsible (name and reason kept, logged, counted in This week). The same for a top-up Claude suggested for
  them. Nothing else changes: B is still never A, never who recorded or proved what it corrects, never about their own membership, and
  still opens the slip and the bank line first. Admins only; never in a post.
  Since 2.88.6 (**the owner's decision of 25 Dec 2026**, "yes build the batch confirm with one reason"; it changes "one at a time" for
  this case only): in Approvals that super admin may tick several of Claude's proposals and confirm them with **one** reason and one
  tick for the batch ("You confirm K of these as the super admin Claude works for, held responsible for each. The same reason is kept on
  every one."). Each row is still checked on its own by every rule above; each keeps the reason and has its own log line, and the batch
  has one more; at most 25 a tap. The proposal's own card and a top-up in To do stay one at a time.
- **Approvals** (2.87.0, admins only, **the owner's decision of 25 Dec 2026**: "everything just needs to go through an approval system"):
  To do > Approvals has everything Claude suggested or proposed in one place (proposals, top-ups, ties, repairs, payments recorded twice,
  flags). A full admin accepts; a different full admin opens each line (slip and bank line) and confirms, up to 10 that change money in
  one tap; one reason turns several down. Every two-admin rule still holds for each line. Admins can tap "Ask Claude to fix this" on a
  payment or bank line; Claude answers with a proposal or says why it cannot. Undoing a payment recorded twice needs two admins, in
  Approvals and (since 2.89.0) on To do. Members see nothing new; never in a post.
- **Claude's "seen in the bank" marks need a second admin** (2.92.6, admins only, **the owner's decision of 26 Dec 2026**): when Claude
  says a confirmed payment is on the bank statement, it counts (for paying a family too) only after one full admin finds it on the
  statement and accepts it, and a **different** full admin confirms it, in Approvals (never the admin who accepted, never the admin
  Claude works for, never about their own membership). Since 2.92.9 (**the owner's decision of 26 Dec 2026**, "seen marks always need
  a second admin") this holds **even while "Super admin confirms alone" is on**: a super admin never confirms a mark alone. "Not seen"
  takes the mark off with one admin. A mark on a payment still waiting for its check needs one admin, because the payment itself still
  needs a second admin, but never about their own membership, and never the admin who accepted it (or the admin Claude works for) when it
  was accepted before the payment was re-opened. Marks confirmed before 2.92.6 still count. Since 2.93.3 Approvals leaves
  out a mark on a confirmed payment that already has its bank line, and an admin can accept several (25 a call) or confirm several (10 a
  call); every rule holds for each. Never in a post.
- **Super admin confirms alone** (2.89.0, admins only, **the owner's decision of 26 Dec 2026**: "super admin can do it alone.. or two normal
  admins... for now"): a switch under More > Society settings, **off** until a super admin switches it on, and to be switched off again when
  all is clean. While on, a super admin alone confirms payments, top-ups, Claude's proposals, Approvals, fixes, cellphone changes,
  other money in or out and refunds of credit, in two steps (accept or ask, then confirm); each is logged as "confirmed alone by a super admin". Everyone else still needs two different
  full admins. **Always two people, on or off:** approving and paying a family, death reports and name holds, family lists, the next of kin
  taking over, stopping an approved request, who is an admin, Claude's "seen in the bank" marks (2.92.9). Never about their own membership: it needs the super admin's own BP number,
  or their logged statement that they are not a member. Never in a post.
  Since 2.88.3 (**the owner's decision of 25 Dec 2026**, "yes build the first option"): Claude's proposals that move no money (set the
  method, set the paid date, take a payment off its second bank line) show their bank line, the payment as it is and the change on the
  row when the second admin taps "Show these on the rows" (25 a tap), and (**the owner's decision of 25 Dec 2026**, "show slips inline too") the payment's slip
  as a small picture that opens full size; showing it counts as the second admin opening it, so they can tick all and confirm 25 at
  once. A slip that could not be shown leaves that row to be opened by hand. Every row that moves money (amounts, top-ups, removing a
  copy, moving to a line, undoing, declining, booking a bank line, tying a line to money added by hand, undo suggestions, repairs) is
  still opened one by one. Bulk accept sends the rest by itself when the
  server stops for time.
  Since 2.88.6 (the same decision): an accepted proposal nobody can confirm ("stuck") can be ticked by an admin who cannot confirm it,
  for Turn down only ("Tick the stuck ones"), so several are turned down as Not sure at once. "Not sure" never counts against Claude.
  Since 2.88.8 (26 Dec 2026, after the second admin turned down 18 rows the owner was to confirm with the override): "stuck" means
  nobody can confirm it, not even a super admin with a reason; one admin, or a super admin with a reason, shows a grey "Waiting for
  the one admin who can confirm it." or "Waiting for a super admin to confirm it, with a reason.", never advice to turn it down, and
  the admin who accepted a row is never told to turn it down. Also 2.88.8: Claude's bank line repairs that cannot go ahead have Dismiss
  in Approvals (drops the row with a reason, as on Fix the money; any full admin, never Claude; no money moves).
  Since 2.88.5 (**the owner's decision of 25 Dec 2026**, "yes build the warning"): before an admin accepts one of Claude's proposals,
  its row says when only one other admin, or nobody, could confirm it once they accept it (the same who-rules as confirming: never who
  accepted, never the admin Claude works for except a super admin with a reason, never who recorded it, never their own membership).
  An accepted one that nobody can confirm (2.88.8: not even with the override) says "Stuck?": turn it down as Not sure so Claude can
  propose it again for another admin to accept ("Not sure" never counts against Claude). The override counts as a way to confirm
  (amber, never red). Bulk Accept asks first and can leave those out. Counts only, never names.
  Since 2.88.9 (under the owner's standing "build and merge all strong improvements that are necessary", 26 Dec 2026: he accepted
  Q-0150 to Q-0167 himself and only the away third admin could confirm them): the admin who accepted one of Claude's proposals can
  **take the accept back** while it still waits for its second admin (on its card, or several in Approvals, 25 a tap); it then waits to
  be accepted again, by any full admin. A super admin can take back another admin's accept, with a reason. Never Claude; never once it
  is confirmed or being confirmed. The second admin opens the slip and the bank line again. It never counts against Claude. And a super
  admin can **mark a full admin away** until a day (at most 30 days ahead, More > Admins and PINs; it ends by itself after that day): the
  warnings and "stuck" then do not count that admin as one who can confirm. Only a count: an admin marked away still signs in and does
  everything. Admins only; never in a post.
- **Who confirms payments** and **a deputy** (2.103.0, admins only, **the owner's decision of 27 Dec 2026**, "for now whilst we are fixing"): a
  switch under More > Society settings, **off** until a super admin switches it on. While on, only a super admin confirms payments and top-ups;
  other full admins still record and reject. Families are never slowed by it. The society owner can make a full admin a **deputy** (a super
  admin too) under Admins and PINs: after 48 hours, any full admin can stop it before then. A deputy cannot add or remove admins. Never write
  who the deputy is, and never in a post.
- **Payments sent without signal** are kept on the phone and sent when the app is opened again (2.55.6). They count from the moment they
  reach us, not from when they were saved.
- **An approved death request with a contribution stays approved** (2.55.6). A request that is not approved can be reported again.
- **On hold: three choices** (2.51.0, the owner's decision of 22 Dec 2026): a member whose support is on hold chooses on Home:
  *I am staying* (promises a day to pay everything late, at most 14 days away), *I need help* (an admin contacts them privately and can
  agree on a day, at most 28 days away) or *I want to leave* (7 days to change their mind, then one full admin confirms). A promise
  never ends the hold: support is back only once **everything late** is paid and checked, the day after the 72 hours end. If the day passes: no fine, no removal, one kind
  reminder; a new day within 60 days goes through an admin. Only full admins see the answers (To do > On hold). Since 2.55.3
  (the owner, 22 Dec 2026) that list also shows everyone on hold who has not chosen yet, from the first day (before, only after 14
  days), so an admin can save a day agreed with them, at most 28 days away. Not shown during an open support request or for 30 days
  after a death. Money paid ahead is given back when a member leaves; contributions are not.
  Since 2.77.0 an admin can also send the three choices on WhatsApp ("answer with a number": 1 a day, at most 14 days away; 2 needs help;
  3 only a note, the member still asks to leave in the app). Home on hold shows the way back with the day support returns if everything late is
  paid today and checked by then, never a day while something is unclear.
  Never post who chose what, and never say "forfeit".
- **Buddy link** (2.52.0, the owner's decision of 22 Dec 2026): a member on hold can make their own private link (Home, I need help) and
  send it to someone they choose, who pays for them and adds the proof without signing in. One buddy payment in 6 months; the link
  works 14 days, once. Since 2.74.0 (the owner, 24 Dec 2026) also a member who owes but is not on hold yet (Home, under the money
  card), never while the family is dealing with a death or after asking to leave. The two settle it between themselves; the society cannot give the money back. Never post who needs a buddy.
- **Reminders** (2.26.0): admins remind members who still owe an open contribution on day 3 and day 4 after it opened (To do > Remind today), by WhatsApp, one by one; the app cannot send WhatsApp messages itself. Since 2.77.0 (the way back, 24 Dec 2026) also on the last day before a hold and on days 1 and 3 of a new hold, at most three reminders for each contribution; a member on hold who chose something, was contacted or whose family is dealing with a death is not on that list. Never promise members a reminder: Help says "An admin may send you a reminder first, but please do not wait for it." Home tells the member how many days are left ("For the late {name} · due Mon, 21 Dec (2 days left)", since 2.33.0; the amount is said once, in "You owe R75") and, when everything is paid, "{n} in a row paid on time. Thank you!" (on time: the payment reached us before the due time, or paid from credit, and never on hold for it).
- **Flags and the payer register are for admins only** (2.26.0): linked accounts, "Watch" for a member on hold 2 or more times in 60 days, and a "second look" warning for a death within 14 days after a hold ended (past the 72-hour stop; a warning, never a stop). Never mention flags, "Watch" or the payer register to members or in any post, and never use the word "fraud" with members. Claude only suggests payer links and works out flags; an admin confirms or looks at each one.
- The family receives **up to R15,000** (`payout.js`: at most min(limit, collected)). If fewer members pay, the family receives
  what was collected. Anything above R15,000 goes to the society fund.
- **Paying in parts** (2.20.0, the owner's rules of 11 Dec 2026): the family may ask (on WhatsApp or in writing, from the cellphone on
  file) for what has come in so far. At most 3 payments for a death: two early parts (each at least R2,000, nothing kept back since
  2.20.1) and the final part when collection ends (R15,000 reached, 7 days after the contribution opened, or a full admin closed it).
  **Nothing is held back** (2.119.0, the owner's decision of 29 Dec 2026): the final part is everything collected up to R15,000 less what
  was already paid, and then the family is fully paid. (Before, R500 was held back for 7 days; a family whose amount was held then still
  gets it, one last payment 7 days after collection ended.) If the final payment is for less than what is left, the rest is paid in a next
  payment. It waits while help to finish is open and not full, unless an admin stops the help. Never more
  than R15,000 in all, never more than what was collected and confirmed, no top-up from the fund, no part paid to an undertaker.
  Every part goes through the same steps (filled in, 2 of the approvers approve, a different full admin pays, the bank's proof). The
  family sees "R… has been sent to you so far. Members are still contributing.", the date and the last 4 digits of the account,
  never an amount still to come (after collection ends, without "Members are still contributing").
  **Final early payment** (2.120.0, **the owner's decision of 29 Dec 2026**): a family that was paid a part early may choose to take it as its last payment. A super admin asks (how
  the family was told, and why), a different full admin approves; always two people. No money moves. What was here by the day of that part and was not paid out stays with the society fund;
  what comes in after it goes to the members who gave help to finish first, up to what each gave, then to the fund. Members who still owe the contribution keep owing it. The family reads
  that this was the final payment. Never say or post that such a family received more than it did, or why. It must be the family's own choice.
  Paying everything at once after collection ends stays the normal way. The thank-you post and picture come only after the final
  part, with the total paid by then. Progress posts always show everything collected, never
  less a part.
- **Boost pot** (2.54.0, the owner, 22 Dec 2026): built but **off until members vote yes** (14 days' notice and a poll); a super admin
  switches it on and writes down the vote. Never say it exists or helps families before that. It starts at R0, never uses the society
  fund or joining fees, and fills with contributions above what a family receives and R5 a member may choose to add. Once it holds
  R1,000 it can add to one family whose support is less than R15,000: the smallest of what is missing, R1,000 and half the pot. Late
  contributions repay the pot first. Nobody is paid back; it changes no hold and no one's support. Say "it can add a little", never
  that a family will get R15,000. Members never see its amounts.
- **Help to finish** (2.55.0, the owner, 22 Dec 2026; a trial, not the boost pot): **members voted yes on 21 Dec 2026**, but it is **off until a
  super admin switches it on** and writes down the vote. Never say it is running before that. When a contribution has ended below
  R15,000 (any amount short of it since 2.55.2, the owner's decision of 22 Dec 2026, for now), a full admin may ask members for a small amount (what is missing shared by active members not on hold, rounded up
  to R5, at most R30, at most R50 in any 30 days since 2.55.1), once per death, for 7 days or until the family can receive R15,000. It
  is each member's choice: never owed, never a hold, never a reason for support. Late contributions for that death go to the family
  first, until it has R15,000 (while it can still be paid); once the family has R15,000 or has had its last payment, what late members
  pay is given back to the helpers as money paid ahead, in proportion, **up to what each gave** (2.55.1; before, only money above
  R15,000 was given back); after 90 days the rest is written off. Members read: "What late members pay goes to the family first. Once
  the family has R15,000, or has had its last payment, what late members pay is given back to you, up to what you gave." Say "help
  the family reach R15,000"; never "you will get it back", "guaranteed" or that a family will get R15,000.
  A family gets help to finish or help from the pot, never both.
  **Left-over early help** (2.110.0, **the owner's decision of 28 Dec 2026**): what is left of the money a member paid early for Help to finish
  can go to a family that is still short, on top of what they gave it (two admins; at most R50 in 30 days). The members are **told first
  and can say no**. Say it went to the family only once it did.
  **Moved to another family** (2.118.0, **the owner's decision of 29 Dec 2026**): a small part of what members gave one family (R5 each, or the
  whole gift of those who offered it) can move to another that is still short (two admins). The members are **told first and can say no**.
- **Bank confirmation letter** (2.20.0): optional when reporting a death (or added later on Your requests until the family is paid).
  It helps the admins pay the right account; a missing letter never stops a request (the admins phone the family instead).
- Up to **15 people** on one membership (the member plus 14), any age, **no health questions**.
- **The next of kin is supported too**, the same as a dependant (the owner, 10 Dec 2026). **One entry per person**: the next of kin is
  never listed again as a dependant. Since 2.19.0 the app refuses a person whose name and surname are already on the same list (or
  waiting for approval): members read "{name} is already on your family list. Your next of kin is supported too, so there is no need
  to add them again." The member family list shows the next of kin as "Next of kin · supported" (admins see "Next of kin · covered").
  A person already listed twice is merged by two different full admins (To do, Possible doubles, "Listed twice on one family list"):
  the next of kin entry stays (cellphone, sign-in) with the earlier of the two dates added, so support never starts later; the
  dependant entry is removed and logged. Nothing is merged automatically. In member text say "supported", not "covered".
- **The main member dies** (2.57.0, the owner, 23 Dec 2026): the next of kin takes over the membership: same BP number, same dates, no
  new R65. A full admin asks after the death is approved and its contribution has opened; a different full admin approves. The next of
  kin's own date on the list counts for the 30 days. Someone with their own BP number cannot take over.
- **Leaving and coming back** (2.57.0, the owner, 23 Dec 2026): a death while the member had left is never supported, also after they come
  back. A member comes back on the old BP number and pays what they missed; the whole family then waits 30 days again.
  Our own mistake is different (2.57.1): two full admins can undo a wrong "Mark as left". It then counts as if the member never left (no
  30 days, a death in between is treated like any other); what they owed stays owed.
- **A death request approved by mistake** (2.76.0, the owner, 23 Dec 2026): before any money is paid to the family, two full admins can
  stop its contribution. Nobody owes it any more, nobody is on hold for it, and what each member paid for it becomes their money paid
  ahead (their money is safe; they do nothing). The request is checked again: rejected, or approved again with a new contribution.
  Not while a payment to the family is filled in, or after the next of kin took over because of this death.
  After the first payment to the family only "Stop further payments" is possible. To members: say only that the contribution was
  stopped, never why, who, or the family's name.
- **Who approves a death** (2.57.0, the owner, 23 Dec 2026): never the admin who reported it, never for their own family. A certificate with
  a passport or permit number, or no ID number, always needs two different full admins.
- **Family lists are closed to members** (since 23 Nov 2026), with one exception since 2.55.5 (**the owner's decision of 23 Dec 2026**: "new
  members should be able to add their list.. once a list is entered they cannot enter new people again"): a member who never had
  anybody on their list enters their own first list on the member page, **once**. After that only an admin adds or changes people (a
  different admin approves an addition). Say "add everyone the first time"; never say an admin can open the list for them.
- **Three months' waiting** (2.115.0, **the owner's decision of 28 Dec 2026**; his date is **1 January 2027**, and he says members were told). In the app only once
  a super admin has saved the day (More, Society settings) and a different full admin approved it: check before you write that it is in force. A wait that counts
  from that day or later is **three calendar months** (added 5 January, supported from 5 April; no such day: the last day of that month): new people on a
  family list, new members, members who come back with their whole family, the same person on a second list. Everyone from before that day keeps 30 days and
  their date. Everything else below stays (newborns, moves, 2 in 12 months, day asked). New members pay contributions while they wait: say so when they join.
- **Waiting period of 30 days**, agreed on **30 November 2026** and in force from that day. The app has enforced it since 2.21.0
  (12 December 2026), with details the owner settled on 12 and 13 December (`waiting.js`, the same file on the server, admin and
  member sites; start date `society.waitFrom` = 2026-11-30). Never say the rule started on 12 December: only the app caught up then.
  - A person added to a family list **on or after 30 Nov 2026** is supported **30 days after the South African day they were added**
    (the day the admin approved the addition), whatever the cause of death. No exemptions for accidents. Example: added 3 Dec,
    supported from 2 Jan. A death before that day is a stop: the request cannot be sent or approved.
  - People added **before 30 Nov 2026** are supported from the day they were added, as before.
  - A **new main member** waits too: their own death is supported 30 days after they joined (or came back after leaving), when that
    is on or after 30 Nov 2026. Members who joined before that are not affected.
  - **Newborns:** a parent or step-parent (the member) who adds their own baby within **60 days of birth**, with the birth
    certificate seen, has no wait. Anyone else adding a baby (a grandparent, an aunt) waits like everyone. A baby moved from another
    member's list to a parent's list keeps the earlier date.
  - The same person on a second member's list is allowed, but that listing waits 30 days from its own date.
  - **Asked earlier:** when a member asked for a person on an earlier day (WhatsApp, phone call, in person) and a super admin
    verified it with proof, the wait counts from that day (2.21.1). Until verified, it counts from the day added.
  - **Limit:** at most **2 new people per member in any 12 months**, counted from 30 Nov 2026. Not counted: the member's first family
    list (people added in the first 7 days; they still wait), a baby with no wait, a person moved from another list, spelling fixes
    and merges. More needs two full admins and a written reason.
  - Members and admins see a "Supported from" date for each person. In member text say "supported from {date}", never "covered" or
    "insured".
- Members can **pay ahead**; credit pays the next contributions automatically, oldest first (since 2.55.1 also a contribution kept owing
  from a closed one, so the hold can end).
- Maximum **400** members.
- Members get a short report **after every death**. Do not promise a money report every 3 months (not in place).
- Members **cannot see money totals** in the app. Do not say "every rand is visible in the app".
- Members can change their own secret code (My details); admins can give a new code or a one-time sign-in link.
- The member page (2.11.0): signed in, Home is one card with what the member owes and one "Pay R… now" button (or "All paid"),
  then five tiles: Pay, My family, Report a death, Help, My details. Pay lists **Your payments** (and money paid ahead); Report a
  death lists **Your requests** with their steps (the member's own only). Help keeps "Check a request with its number".
- Every payment, proof and contribution due is recorded and checked against the bank by a second admin.

## What the owner has asked for in public posts
- Member numbers: say **"just over 200 families"** and **"more than 3,000 people"**, not exact counts.
- Do not mention running costs, the society fund balance, or unpaid admin work to members. That goes only in admin-only messages.
- Do not present a monthly amount (R200–R415, R290, R300) as what members pay. "Keep about R300 aside, just in case. It is not a monthly fee."
- The comparison with funeral policies is the main selling point: policies charge every month, rise with age, often refuse people
  over 75–85, and charge for each extra relative; we ask R75 only when a death happens, the same for every age, up to 15 people.
  Always add, small: "A policy pays a fixed amount by contract. We are a burial society, not insurance: what we give depends on members paying."
- Do not promise that busy months will end. "Some months are busier than others."
- Do not claim growth makes it cheaper: each death still costs every member R75.

## Beads (the look of the sites)
- The owner's decision of 26 Dec 2026: bead icons lead, and all 8 bead accents are used (gold bead badges, the menu's pill plus three
  beads, section beads, a bead string on Next thing to do, a bead ring when a list is empty, the bead loader, PIN beads, the done glow).
- The owner's decision of 26 Dec 2026 (2.95.0): every bead icon, big or small, is **beads on a thread**: small even beads along the real
  outline, over a soft filled shape, with a few gold beads. Never the old square grid of beads. The muted candle stays quiet (blue and gold).
- The signs on messages (done, caution, error, sent, no signal) are beads on a thread too (2.113.0, **the owner, 28 Dec 2026**). A grieving
  family's screens keep the plain signs.
- Buttons are soft squares; the big filled one has a fine thread of small gold beads that fills while it sends (2.114.0, **the owner, 28 Dec
  2026**). Never on a grieving family's screens or the admins' support requests and Families to pay.
- Stages are beads on a thread (2.116.0, **the owner, 28 Dec 2026**): a member's payment (Sent, Being checked, Confirmed) in green and gold; a family's request is a calm blue thread with
  the days, never gold, a tick or movement; admins see Fill in, Approve, Pay, Proof when paying a family, with a bead that is half full after the first of two approvals.
- **Helper bead** (2.112.0, **the owner, 28 Dec 2026**): a gold bead with two hands in "Your own beads" for each month a member gave help to finish in. Only they see it, under "All paid".
  They keep it when the money comes back. Never say an amount, how many helpers there are, or who has one.
- **Never on** money rows, forms, warnings, deaths, families, name holds, on hold or rejections.

## Words
- Never in member-facing text: policy holder, premium, claim, payout, cover, covered, guaranteed, insurance (except "not insurance").
- Use: contribution, support, the family receives, helping hand, death report, support request, on hold.
- Motto: **Izandla Ziyagezana** (hands wash each other). Greetings: Sawubona, Siyabonga, Siyabonga kakhulu.
- Members read isiZulu, isiXhosa, Sesotho, Setswana and English; keep English short and plain (about Grade 6).

## Privacy (POPIA)
- Never put a member's name, BP number, cellphone, ID or family details in a group post, a file in the repo, or a request to an outside service.
- Aggregates only (counts, totals). Deceased person's name only in the death notice and progress posts the admins already approve.
