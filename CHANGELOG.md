# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions: Semantic Versioning.

## [2.128.0] - 2027-01-02

For admins only (asked for by the owner, who saw "Rejected" on a payment and could not tell why). No rule about money, holds or approvals changes, and there are no new words for members.

### Added
- **A rejected payment says why.** Open it on the member's page: who rejected it, when, the reason, and the note the admin typed. The note used to be only in the activity log; it is kept on the payment from now on. An older one with no reason says "No reason was kept."
- **Add Why**, on a rejected payment with no reason: a full admin chooses the reason the member reads, and a note if they like. It can be done once, never on your own membership, and it is in the activity log. The money, the dates and any hold stay as they are.
- **Same money as which payment?** When you reject or undo a payment as "Counted twice", or withdraw one, you can say which money it is the same as: a payment number, or "It was already added by hand". You may leave it empty. It is shown on the payment.

### Changed
- **An undone payment also says what the member reads,** when that is something else than the reason the admin typed.
- **Money added by hand is plain in Credit History:** "Added by hand by", the admin's name, and the reason they typed.
- Undoing a payment with the number of another one is the same as undoing it from Possible doubles: it is brought back with Restore.

Members, buddies and pay links never get the note, the other payment or who added the reason.

## [2.127.1] - 2027-01-02

For admins only (asked for by the owner). No rule changes, and there are no new words for members.

### Changed
- **The death certificate is the first thing on an opened death request.** "View death certificate" is right under the name, on every request. Before, on an approved one it was inside "Request details", which is closed.
  The certificates that were replaced are under it. Opening one is written in the activity log, as before.
- **"Make a death notice picture" is beside it** once the request is approved, also while it waits its turn. Before, it came after the payment of the family. A paid request has it too, for the last 30 finished ones on Families to pay.
- Who sees them is the same: every admin the certificate, full admins the picture.

## [2.127.0] - 2027-01-02

Seven small fixes after a review (approved by the owner). No rule about money changes: nobody owes, pays or is credited anything else than before.

### Changed for members
- **Paying in cash.** Pay now says what to pay at a bank or ATM, worked out from what the member owes: "Pay R80: R75 + the R5 cash deposit fee". The R5 is once for a deposit, so two contributions are R155. Nothing is said when nothing is owed, and a member who pays by transfer is not asked for it.
  For a cash deposit, the R5 is now called the cash deposit fee. It was called a round-up kept by the fund. Where it goes is the same.
- **The payment reference is beside what they owe** on Home, with Copy, and it says to change the saved reference for our account in the bank app. It is there from the start, so nothing moves under a finger. The reminder at the bottom of Home is gone. It does not show when nothing is owed, or on the quiet Home in a death.
- **Weak signal.** When no answer comes back, the page stops waiting (30 seconds to open something, 90 to send, longer for big files) and says so. Before, it could load for ever. A payment is then kept on the phone and sent again with the same number, so it is saved once.
  For anything else that was being saved, the page says it does not know if it was saved and asks the member to look first.

### Changed for admins
- **Find** finds "Thandi Mokoena", "Mokoena Thandi" and "T Mokoena" for a member called Thandi Precious Mokoena.
- **Sign-in** remembers your name and the tick "This is my own phone" on a phone that is ticked as your own, and puts the cursor on the PIN. The PIN is never kept. On a phone that is not ticked, no name is kept.
- **The nightly check has one rule for the statement,** the same as for closing a month: it is red only when a side is more than R50. Money that is explained does not make it red any more; the amount is still said. It stays red when the lines of the statement were not all saved and bank and app are more than R50 apart.
- To do shows a red row when the nightly check has not run for more than 36 hours (full admins).
- **The same tap again** by the same admin within 10 minutes (the same payment and decision, or the same family payment with the same bank reference) says "Already saved" and does nothing. Before, it said another admin had dealt with it. Another admin, another decision or another amount is refused as before.
- After a decision on several rows, Approvals names each row in words, and messages use the names the pages have today.
- The weak signal change is for the admin site too. Approving a death and other work on many members may take up to 160 seconds.

### For the developer
- `docs/restore.md`: which server secrets to keep, and what stops working when they are lost.
- New strings in zu, xh, st and tn are drafts for first-language review.

## [2.126.2] - 2027-01-01

For admins only, on Money, Bank and app. No payment, member, money paid ahead or ledger entry changes, and there are no new words for members.

### Changed
- **A few rand less in the bank is accepted** (the owner's decision of 1 January 2027). A payment for a contribution was counted as R75, and its bank line is R70. It stood under "Tied, but the amounts differ" as something to fix, and it used up the R50 that each side may have when a month is closed.
  It now has its own group under Explained: **A few rand less, accepted as paid in full**. The group shows its total, because that money never reached the bank. It is on neither side, it does not stop a month from closing, and its rows have no buttons.
- It is R5 or less for everything on the bank line together, and only for confirmed payments that went to contributions in full. All of these stay under "Tied, but the amounts differ", as before: more than R5 less, a joining fee, a payment with money paid ahead, help or a round-up in it, a part payment, and money added by hand.
- Only payments confirmed before 19 December 2026, when R5 short still counted as paid in full. A newer one that is counted for more than its bank line is still something to fix.
- What a new payment pays is the same as before: R70 recorded for a R75 contribution still leaves R5 owed.

## [2.126.1] - 2027-01-01

Small corrections after 2.126.0. No rule and no amount changes, and there are no new words for members.

### Fixed
- **A payment kept on the phone could be made twice.** When the signal came back while Pay was open, the kept payment was sent, but only Home said so, and the same payment filled in again on Pay was still there: a tap on Send made a second one.
  Now Pay says it too ("Your saved payment was sent: P-…"), and the form is emptied when it is that very payment (the same slip, amount, day and way of paying). Any other payment being filled in stays as it is.
  When Send is tapped while the kept payment is on its way, it goes with the same number, however long it was kept, so there is one payment.
- Admins, To do: the message "There is a newer list", with its button **Show the New List**, stayed on the screen after the new list was drawn, and a tap on it then threw away what was typed since. It now goes when the list is drawn.
  So does "Not saved: this list changed…" when it has that button.
- Admins: when a wide window was made narrower than 900 px, the logo, the lists and Sign out of the side menu stayed in the bar at the bottom and covered half the page.

## [2.126.0] - 2027-01-01

**Payments to Check, redesigned for admins** (the owner's choice from drawings, 31 December 2026). Who may confirm, the second check, the undo window and every other rule are as before. New are two refusals: a payment whose amount is no longer the one the admin saw is neither confirmed nor rejected, and a family's payment is not filled in over what another admin did meanwhile. Members see nothing new.

### Changed
- **The list comes first**, on a phone and beside the opened payment on a laptop: **Look Carefully** (a warning, a difference between the slip and the app, a possible double, no slip, or another admin has it open), **Slip Not Read Yet**,
  **Slip and App Agree** (the slip was read and has the same amount and date, and there is no warning), **Seen in the Bank** (with "Confirm the N on the Statement") and **For a Different Admin** (this admin recorded or changed it).
  Every waiting payment is there once, with the name, a short reason and the amount. Nothing is read or claimed until a payment is opened.
- **A tap opens one payment** ("Payment 1 of 3", with the one before and the one after): the amount and who, the slip beside what the app and the slip say (Same, Different, Not Found, or Not Sure when Claude was not sure what it read), then every warning. All the notes on a payment and
  the words of its history's warnings are there without a tap; before, some were under Details or in the history only. When the slip has another amount, that sentence is the bold first line: it is said once.
- On the smallest phones the warnings use the whole width, and on the list the amount stands under the name, so a name is not cut in two.
- **The slide waits for the payment history**: until it has answered, "Checking its payment history…" stands where the warnings go. When it cannot be read, a warning says so, with Try Again, and the slide is there under it.
- A reading Claude was not sure of is a warning now ("Slip is hard to read" on the list). Before, the page said in green that Claude's reading matches the payment.
- **The slide says the amount** ("Slide to Confirm R75") and stays at the bottom of the screen, but only while every warning is on the screen above it. When they do not all fit (many warnings, a small phone, big writing) the slide comes after them.
- **Reject This Payment** is a line of its own under Details, never beside the slide. Its reasons and steps are as before.
- **Payment History** is a page of its own on a phone (what they owe now, paid ahead, warnings, payments, credit history); Back returns to the same payment. On a laptop it stays under the payment.
- After a decision the next payment of the list opens; with none left the list says "Nothing Left to Check". A payment another admin decided meanwhile is said to be not waiting any more; another one never takes its place by itself.
- Labels, buttons and headings of this page have capitals; sentences do not. Facts are not joined with dots.

### Fixed
**A confirm or a reject belongs to a payment number and the amount the admin saw, never to a place in the list.** Before this version the page went by the place, and the list is read again every 30 seconds. So, when another admin decided a payment at that moment:
- **The slide or a button could decide another payment** than the one on the screen: the one that had moved into its place. Now the slide carries the number and the amount; if that payment is gone or has another amount, nothing is saved and the page says so.
- **What was read of one payment could be shown on the next one**: the slip (read by the phone or Claude), the answer to "cash deposit or EFT", the payment history. Now a late answer is kept for its own payment only.
- **An amount corrected by another admin was not seen**: the page kept the old one and a confirm took the new one without a word. Now the page is drawn again, and the server refuses inside the same save:
  "The amount of P-… changed to R…. Look at it again." Confirm the N on the Statement, Reject, Reject Several and the laptop keys too.
- On a laptop, holding down C confirmed one payment after the other. A key that is held counts once, and after a decision the next payment's heading has the focus, not its slide.
- When one payment of "Confirm the N" could not be saved, the page waited for ever. When a confirm was refused, the next one waiting was saved at once, without its undo time. Undo could put a payment on the list twice.
- A family change is approved by its own number too, not by its place.
- **Possible Doubles could act on another pair. This was live until this version.** Its buttons (Undo, Reject, Both are real) went by the place in the list. When another admin decided one pair and a new pair came in the same half minute, the
  number of pairs was the same, the page was not drawn again, and a tap acted on the pair that now had that place. For Undo and Reject the question did name the payment; a person in a hurry could miss it. Now each button carries the two payment numbers
  and the amount. They are looked up at the tap and again after each question; if the pair is gone, or is another amount, nothing is saved and the page says so.
- **The other lists of To do had the same fault** (also live): support requests, Families to pay and their payouts, phone the family, sign-in code requests, family changes, people listed twice. Their buttons still go by the place, but none
  acts on an item that changed, went or moved since the page was drawn: "Not saved: this list changed while you were looking. Look at it again." The page is also drawn again by itself when one item went and another came. Credit, cellphone and fix cards go by their number.
- **A family's payment could be saved with another family's amount and bank account. This was live until this version.** On Families to pay, "Save" with a picture of the family's message first made the picture ready and only then read the
  amount, the name and the account, by the place in the list. When the page was drawn again in that moment, they could be the next family's. Two approvers still had to approve it before it could be paid. Now every box is read at the tap,
  and if that family's request changed meanwhile, nothing is saved and the page says so. The server checks it too: the page sends which version of the payment the admin saw, and when another admin filled it in, changed it or took it back
  meanwhile, it is not saved over: "Not saved: another admin changed this payment meanwhile. Open it again and check it." The same was wrong, and is right now, for a new death certificate (the names typed on it) and for recording a payment for a member (another member opened while the slip was made ready).
- **What an admin typed is not thrown away any more** when another admin changes something in the same list. The page is not drawn again by itself while something typed is not saved; it says once that there is a newer list, with the button "Show the New List".
  Until then a button still works for an item that did not change. For one that another admin changed or finished it is refused: "Not saved: this list changed while you were looking. What you typed is still here." Payments to Check says it too.
- **A payment history that never answers** left the payment without a slide and without Try Again for ever. After 15 seconds it counts as not read, with both; a late answer is still taken.
- **When an amount changes**, the payment history and the number of warnings worked out for the old amount are thrown away and read again.
- When a history could not be read again, one sentence says so and keeps the warnings that were known: "Its payment history could not be read again. These warnings are from before." Before, "2 warnings" and "could not be read" stood one under the other.
- A confirm that is refused after the page moved on to the next payment has a button in its message, "Open P-…", as long as that payment still waits.

### Added
- `web/admin/paycheck.js` (which part of the list a payment is in, its reason, the slip beside the app, the order; plain rules with unit tests) and `web/admin/payone.js` (how the page looks, and the slide at the bottom).
- `reasonsOf` in `paycheck.js`: the one list of reasons to look carefully, for the row and for the warning box, so neither can leave one out.
- `adminDecidePayment` takes `sawAmount` and `adminRejectPayments` takes `amounts` (both optional: a page opened before this version works as it did), with unit and integration tests.
- `adminPayoutPrepare` takes `sawVersion` and `sawLast` (both optional, in the same way).

## [2.125.3] - 2027-01-01

**Two quick taps on Send send once.** For members; no rule, amount or permission changed.

### Fixed
- Two quick taps on Send, while the photo was still being made smaller, could send a payment or a death report twice, with two numbers. Now the button shows it is busy from the tap until all is done, and a second tap does nothing. The same for every
  button that sends or saves something for a member (the family list, My Details, the bank letter, help to finish, the choices on hold, the buddy link). The button always comes back after an error.
- A payment, a death report or a bank letter sent again unchanged, after the signal was lost or when the page could not say if it was sent, is saved once: the answer is the first one's. This holds for 10 minutes, or while a payment
  still waits on the phone; after that it is a new one, so something an admin has rejected since can be sent again. The same slip sent twice without signal is kept on the phone once.
- A payment kept on the phone because there was no signal is not offered again on Pay after signing in. It is sent by itself, as before.
- A photo too large for the phone's memory says it could not be read, where Send could wait for ever.

## [2.125.2] - 2027-01-01

**A death report or a payment never stops without a word.** For members; no rule, amount or permission changed.

### Fixed
- **Send could do nothing at all.** When the sign-in ended behind an open form (for example while a payment saved on the phone was being sent), a tap on Send on Report a Death, Pay or the family list sent nothing and said nothing, so a family
  could think the death was reported. Now the page goes Home and says the sign-in ended, and every button that sends something for a member either sends it, or says that it was not sent and opens the sign-in or Home.
- **A half-filled death report was lost** when the sign-in ended by itself (since 2.125.0). Now the person, the date and the certificate are still there when the same member signs in again without closing the page; so are a slip shared into the
  app and the names typed for the family list. They go when the member signs out or another member signs in.
- **A second window.** With another member signed in from a second window on the same phone, a form left open in the first window could be sent as that other member. Now it is not sent, and the page says why.
- When the page changed before the answer came, it says that it was sent, or that we do not know and to sign in and check.
- The four new sentences in isiZulu, isiXhosa, Sesotho and Setswana are drafts for a first-language reader.

## [2.125.1] - 2027-01-01

**Bank interest over R100 can be booked again.** For admins only; no rule or limit changed, and nothing changed for members.

### Fixed
- Claude may suggest bank interest of R100 or less; more than that is suggested by a person. But a larger one Claude had suggested was still saved, and then it stood in the way: a super admin who tapped **Money out** on the same line only read
  "Already suggested", and the line could never be booked. Now the super admin's own suggestion takes Claude's over (kept in the activity log), and it is checked, sent and approved by a different full admin as always.
- What Claude may not suggest (more than R100, or a line without the bank's own interest wording) is refused at once and not saved. The reason says what to do: on This statement, open the line and tap Money out.
- Every other suggestion stays as it is: one that is done, dropped, made by a person, or that Claude was allowed to make is never written over.

## [2.125.0] - 2026-12-31

**Report a Death and My Family, easier and clearer** (the owner's choice from drawings, 31 December 2026). Words and layout only; no rule, amount, permission or server answer changed.

### Changed
- **Report a Death**, for a member with earlier requests: a calm card on top with one button that opens the form. Under it **Your Requests**, one line for each: for the late who, and where it is now. One that asks something of the
  member (the names on the certificate do not match) stands first, with its own sign and "See what to do."
- **One request on its own**: a tap opens it with what matters now first (both names, why it was not approved with the days of the hold, how much the family received, the bank letter, WhatsApp an Admin), then its steps with their days.
  Back goes to the list, to the line that was tapped. "See My Request" on Home opens that request. Every request has a WhatsApp button now, with its number in the message.
- While support is closed, or the joining fee is not paid, the card says why and has no button. With no earlier requests the form opens straight away, as before.
- **My Family**: everybody is a beaded circle with their initials, first name and relation, in groups (You and Your Husband or Wife, Children, Parents, Brothers and Sisters, Grandchildren, Grandparents, Other Family). Somebody still waiting
  has a small clock and "From 2 Jan". While the family's support is off (a hold, a late contribution, the joining fee, the waiting list) no circle is green, and one line at the top says why.
- **One person**: a tap opens a card with the name, the relation, whether they are supported or from when and why, and **Something Is Wrong Here** (WhatsApp to an admin with the BP number). Back, Escape, Close and a tap beside it close it.
- Somebody whose death was reported but not approved is grey with the request's number: neither supported nor passed away is said. After the next of kin took over, everybody is in one group, **Family List**: the relations on the list are to the member who died.
- My Family opened first (signing in straight to it) reads the account itself. While it loads nobody is called supported; when it cannot be read, one line says so with **Try Again**.
- A request not accepted because of the names has a **Report a Death** button, while that person is still on the list and was not reported again already.
- **Add Someone** at the top goes to the form when the list can be added to. A locked list has **Change My List**, as before to an admin on WhatsApp.
- Headings and buttons on these two pages use capitals in English ("Your Requests"); sentences stay as they were.

### Added
- `web/member/familymap.js` (who stands in which group; an unknown or empty relation goes to Other Family, so nobody can drop off the page) and `web/member/reqlist.js` (the order and sign of each request), with unit tests.
  The new sentences in isiZulu, isiXhosa, Sesotho and Setswana are drafts for a first-language reader.

### Fixed
- A shared phone: when a sign-in ends or a member signs out, everything the page kept for them goes, and an answer that comes late is not shown to, kept for or sent for the member who signs in next.
- Short month names: Sesotho June was "Jan" (read as January) and is "Phupj", July "Phupu", November "Pud"; isiZulu April "Eph". Setswana says "tlhokafetseng", not "suleng", for a person who passed away.

## [2.124.0] - 2026-12-31

**Find and the member page, redesigned for admins** (the owner's choice from drawings, 31 December 2026). Layout and words only: no rule, amount or permission changed, every action is still there with the same steps, and nothing changed for members.

### Changed
- **Find before a search**: the search bar is in a band under the header with "Add" beside it, then **Who Needs Something** (Joining Fee Not Paid, On Hold, Paused, No Family List, Waiting List), each with one short line and its count, then Groups A to D and the totals.
- **Find results**: a beaded circle with the initials, the name, and the BP number under it. A word at the right only when something is wrong ("On Hold", "Paused", "Fee Not Paid", "Waiting List", "Left", "Main Member Passed Away",
  "No Family List"); otherwise how many people are on the family list. The order is Needs Something, All in Order, Left. With more than 60 found the server groups them before it cuts the list, so nobody who needs something is left out.
- **A chosen list** says which one it is, with "Show All" to go back. The due date, Remind on each member, reminding everyone and extending the deadline are as before. "Download for Excel" is one button with an arrow.
- **The member page** starts with a name card like the one on the member's Home: Contributions, Family Support and Joining Fee, each with what is wrong or missing in a small line. Family Support never says "On" on hold, while paused, in the
  72 hours after a hold, while somebody still waits, or with a contribution that was not paid in time, also when the money was sent after its due time and waits for a check (the next hold check still puts support on hold).
  Until the server has said what they owe, Contributions and Family Support say "Checking…" ("Could Not Load" and "Not Known" when it fails); a hold, a pause or a waiting period is said at once. A limited admin, who does not see what
  members owe, reads "No Hold" and that only a full admin sees whether a contribution is late. A joining fee paid in part says what is still to pay ("Owes R20").
- An answer that comes after another member or page was opened is never drawn in it, on a phone or beside the list on a laptop. Closing Record a Payment and tapping Try Again keep the keyboard's place.
- Under it three buttons, **Record Payment**, **WhatsApp** and **Phone**, then four tabs: **Payments**, **Family**, **Requests** and **More**. More has everything that was in "More for this member", and details, sign-in help, next of kin and support holds.
  A dot marks a tab with something that needs attention (on More it goes when the last warning is dismissed); credit to give back opens More by itself. The card of a main member who died, clues and what waits to be checked are above the tabs. Back returns to the same tab.
- Labels, buttons and statuses on these two pages have capitals ("On Hold", "Record Payment"); sentences do not. Facts are on lines of their own, without dots between them.

### Added
- `web/admin/memberstate.js`: the word on a row, its part of the list and the rows of the name card, as plain rules with a unit test for every state.
- `adminOwed` (full admins, read only) also answers `holdNext`: the contribution the next hold check would put the member on hold for, by the check's own rule (`rules.holdNext`).

## [2.123.0] - 2026-12-31

**The status list: one card at the top of the member's Home says how everything stands now** (the owner's choice from pictures, 31 December 2026). Words and layout only; no rule, amount or permission changed.

### Changed
- **One card, three rows.** The header says the one most important thing ("Your family is supported", "You owe R75", "Your payment arrived", "Your family's support is on hold"). Under it, always: **Contributions**, **Family support** and
  **Last payment**, and the Pay button inside the card when something is owed.
- **Contributions** lists everything still owed, each with its amount, who it is for and its date; a late one says "R75 is late".
- **Family support** says for how many people it is on today, how many are still waiting, or from when it starts. It never says "On" on hold, in the 72 hours after it, with a late contribution (also when its payment
  reached us after the due time and still waits for a check), or before the joining fee is confirmed.
- **Last payment** is always there and always current: confirmed with its date, being checked, not accepted, or undone (with why, for 7 days as before). So "Thank you! Payment … is confirmed" is gone from Home; Your payments keeps its tick. A second copy that was not accepted, when the money itself was confirmed, is told for 7 days too.
- **On hold**, the day support can be back, what it needs, and that a death before it cannot be supported are on the card without a tap. The string of beads of the way back is folded under them.
- **Pay on hold** (the owner's choice, 31 December 2026): when more is owed than what ends the hold, the payment that ends it ("Pay R75 first") is the first, filled button, right under "If you pay R75 today, support is back from …";
  "Pay R150 now" is under it. Same words and amounts as before.
- **On hold inside their own waiting period**, Home, Pay and My family say one day, the later one (the server stops a death for both). Before, they gave the day the hold ends, which was too early for a new member.
- **The three choices** ("We would love you to stay") are not shown when there is nothing to pay now. An answer already given still shows.
- **Your own beads** moved from Home to a row on My details. They work the same, and only the member sees them. They are there while something is owed or support is on hold too.
- A family dealing with a death keeps the calm Home as it was.

### Added
- `web/member/status.js`: which thing the header and each row say, as plain rules with a unit test for every state. 15 new sentences in isiZulu, isiXhosa, Sesotho and Setswana (drafts for a first-language reader).

## [2.122.2] - 2026-12-31

**Thank-you messages go once they are seen on the member site** (the owner, 31 December 2026: they stayed far too long and confused members).

### Changed
- **"Thank you! Payment … is confirmed"** on Home is told once: it goes when the member opens another page or leaves the app (it stayed 7 days). The big tick on Your payments follows the same rule; the payment stays in the list as always.
- **"You gave R… to help finish … Thank you"** is told once too. Before, it stayed until the help was closed (up to 90 days) and 30 days more. If money is given back later, that is told once in the same way.
  Neither is told for the first time more than a week after it happened.
- What a member must still know stays as it was: a payment being checked, one not accepted or undone (7 days, with why), what is owed, and support on hold.

## [2.122.1] - 2026-12-31

**The admin pages ask the database for less at once.** On 29 December 2026 one page sent many calls together, each read the same records, and the small database stopped some of them after 8 seconds. For admins; no
rule, permission or amount changed, and nothing changed for members.

### Changed
- **Reads take turns** on the admin site (`web/admin/callgate.js`): at most four calls on their way before a read waits, and two heavy ones for each page. The page that is open now goes first. Anything that may save
  is sent at once, as before: it never waits, and is never joined or sent again. The same read asked twice at the same moment is sent once, but never across a save.
- **The same records are read once.** To do, Money, Fix the money, a member's page, Bank and app and the money ledger use the records kept in the server's memory while nothing in them changed (2.88.2), and calls that need
  the same records at the same moment share one read. The database is asked first whether anything changed, so the answer is the same as a fresh read. Every check that decides a save still reads for itself.

### Fixed
- A plain read that the database stopped at its time limit is asked once more after a short wait (`store.js`). A save never is.

## [2.122.0] - 2026-12-31

**A link that opens Join, and what to know before joining** (the owner, 30 December 2026). All how-to videos are recorded again.

### Added
- **Join link:** society-app-a8c32.web.app/join opens the Join form at once (also `?go=join`). Someone already signed in goes to their own Home.
- **A picture with the link:** WhatsApp shows the logo, the name and what joining costs when a link to the member site is shared. The same picture shows for every link to the site, so it says nothing about a person.
- **Know before you join**, at the top of the Join page: "Join today: supported from {date}", the joining fee, the contribution, the wait for family, and that it is not insurance. When joining is closed, the page says so before the form is
  filled in.

### Changed
- **All 35 how-to videos** (10 for members, 25 for admins) are recorded again: three months' waiting, today's screens and buttons, dates as in South Africa. Phones fetch the new videos at once.
- Wording made right in some videos: a hold ends after everything late is paid **and checked**; the family's last payment waits until Help to finish closes; approvals are under To do, Approvals.

## [2.121.0] - 2026-12-29

**Help that was never used goes back to the helpers** (the owner's decision of 29 December 2026), and money that is in the bank is followed through corrections made by hand. For admins; nothing new to read for members.

### Changed
- **Final early payment:** when all the Help to finish for that family was given only after its last payment, none of it can have reached the family. Then all of it goes back to the helpers at once as money paid
  ahead, each exactly what they still have with this family. Everything else that was not paid out stays with the society fund, also what late members pay after it. Before, only as much went back as late
  members had paid. If one gift came before or with that payment, or its time is not known, the rule of 2.120.0 holds for all of it. Families paid in the usual way are not touched.
- Never more than was given, never twice, and never more than the money seen in the bank that the family did not receive. What is not seen yet goes back when it is, every night.
- The box and the approval say it plainly: the help was not used, how much goes back now and to how many members, what goes back later, and what the society fund keeps.
- The approval is refused when the help changed after it was asked (moved, undone or added to): ask again, so both admins see the right figures.
- Help to finish for a family closed this way asks nobody any more, and nothing of it can be moved to another family.

### Fixed
- **Money seen in the bank** (the most a family can be paid, and what goes back to helpers) was sometimes too low, because the app lost track of a member's money when credit was corrected by hand. It now follows
  the same money:
  - early help that was kept and then given counts as the money it came from, in whatever order the lines are read;
  - credit put back by an admin ("put back to unpaid") or by an undo ("owed again") is the money that was used, as proven as it was. A payment corrected to a smaller amount proves only that amount;
  - credit an admin took off by hand and gave back ("Correction: the R75 taken off on 30 Nov …") is that same money, once;
  - credit added by hand that an admin found "is not on the bank statement" is taken back as an undo: that entry's own money goes, and the member's real money pays what it had paid;
  - a part a payment paid before credit paid the rest still counts when an earlier use of credit came back.
- The same rand is never counted twice, and a payment that was undone or not seen is never proof.

## [2.120.1] - 2026-12-29

**Viewing as a member shows what the member sees.** For super admins only; members always saw their own page right.

### Fixed
- A super admin's "view as member" page left out some parts without saying so: the helper beads, the help to finish lines, the names of the families a payment helped, Your requests, the quiet Home of a family
  dealing with a death, and the choices of a member on hold. The page did not ask the server for them. They show now, as the member sees them.
- It is still read only. A button that would change something (giving from money paid ahead, using early help for own payments, a choice on hold) says "Viewing as a member is read only. Nothing can be changed."
- Viewing a member keeps nothing about that member's requests on the admin's phone.

## [2.120.0] - 2026-12-29

**Final early payment** (the owner's decision of 29 December 2026). A family that was paid a part early can choose to take it as its last payment. Its request is then closed at what it received.

### Added
- **"This was the family's final payment"** on Families to pay, for a super admin, once a part was paid. Before anything is asked the box shows every figure: what was paid to the family, what was here by the day of
  that payment and was not paid out, what came in after it, what members gave as Help to finish, what goes back to them now, what may still go back, and what is left for the society fund. The admin says how
  the family was told and why. A different full admin approves it in Needs your approval and sees the same figures. **It always takes two people**, also while "Super admin confirms alone" is on.
- **No money moves**: no bank payment, no new ledger entry, nothing held back. The family was paid on the day of its last part, not the day this is approved.
- **What was here by that day and was not paid out stays with the society fund.** It is never given to helpers as late money. What reaches the app after that day goes to the members who gave Help to finish
  first, up to what each still has with this family (help moved to another family does not count), once it is seen in the bank, and never twice. The rest stays with the society fund.
- Nothing more can be filled in for that family, and Help to finish takes nothing more for it. The contribution stays open for members who still owe it.
- It is refused while a payment to the family is filled in, while help is waiting to be moved to or from it, while an amount held back before 2.119.0 must still be released, or before the proof of the last part
  is in. It works when Help to finish is open, closed or stopped.
- The family reads on its own page: "This was the final payment, as agreed with your family. We are keeping you in our thoughts." (zu, xh, st, tn: drafts for first-language review). No other amount, no reason.

### Changed
- For a request closed this way the boost pot does not count the money left below R15,000 as its own: it belongs to the society fund.

## [2.119.0] - 2026-12-29

**Nothing is held back from a family any more** (the owner's decision of 29 December 2026), and money an admin added by hand counts as seen in the bank once its own bank line is tied to it.

### Changed
- **The last payment to a family is everything that is left**: what was collected, up to R15,000, less what was already paid. Before, R500 was held back for 7 days. The request is then paid and closed. This is for
  every family from now on. The approvals, the bank's proof and the limit of the money seen in the bank stay exactly as they were.
- **A last payment for less than what is left no longer closes the request.** This happens when more money came in after it was filled in, or when it was filled in for less because not all the money was seen in
  the bank yet. It is saved as one more part, the page says how much is still to pay, and the rest can be paid at once.
- While Help to finish is still open for a family and not full, its last payment waits, as the held R500 did before. The page says so before anything is filled in. An admin can stop the help to pay sooner.
- An amount that was held back before this version is still released to the family as before, 7 days after collection ended.

### Fixed
- **Money added by hand counts as seen in the bank when its bank line is tied to it** ("Join to money added by hand"). Before, the line was tied but the money still showed as "not seen in the bank", so a family's last
  payment could be stopped for money that is there. It counts up to the amount of the line, once, and only while the tie is there. No money moves.

## [2.118.0] - 2026-12-29

**Move help from another family** (the owner's decision of 29 December 2026). Members gave Help to finish to two families. A small equal part of what each helper gave one of them can now go to the other, which
is still short of R15,000. The helpers are told first and can say no.

### Added
- **"Move help from another family"** on a family's Help to finish card (Families to pay), for a super admin. The box shows the other family, each helper with their name and what they gave, how much moves (R5
  each at first; the amount can be changed), and what the family is short before and after. As many helpers as are needed are ticked, the first gifts first. "Tick none" clears the list, "Tick as many as needed"
  fills it again. Anyone who said no is taken off. A different full admin approves it in Needs your approval.
- It can be done more than once: for example the whole gift of a few helpers first, then R5 of the rest. Someone who has nothing left with the first family is not in the list any more.
- **Members read it in plain words** in Your payments: "R5 of your help for the late … now helps the family of the late …", and each family's amount is what it has now. Money paid ahead stays the same.
- The member's page on the admin site and the Help to finish card say what was moved, and from which family.

### Safety
- Only the help moves. The first family's request, contribution and Help to finish stay as they are, also when its help was closed, stopped or its further payments were stopped. It never keeps less than was
  already paid for it, or is filled in to be paid.
- The other family must still be payable and short of R15,000, and never gets more than it is short: the last helper's part is cut to fit. Everything is checked again for each member when it is saved.
- Left out, with why: a member who is not active, who already got something back, who gave less than the amount, or whose own family it is. Never for the membership or family of the admin who asks or approves,
  and never by Claude.
- Each move is two lines in the member's credit history that come to R0. The ledger, the bank check and money seen in the bank do not change, and late payments are given back for each family as its gifts are now.
- Someone who only has moved help with a family can still give what that family asks. A payment whose help was moved is undone by hand. The nightly check compares what left one family with what came to the other.

## [2.117.0] - 2026-12-29

**Reversing a payment, and what a mistaken reverse leaves behind.** Three small things for super admins, approved by the owner on 29 December 2026, and one for full admins in Bank and app. No new page, and nothing members read.

### Added
- **"Reverse a payment" works for an old payment that was only the joining fee.** A payment confirmed before the app kept where its money went could only be put right by hand. Now a super admin can ask
  for the reverse when it was for the joining fee and nothing else, for exactly the joining fee, and the member's record says it was this payment. A different full admin approves it, as always. Every
  other old payment that cannot be worked out for certain still stays by hand, and Claude's own proposals may not use this.
- **The reverse box says which payment it is**, first and in bold: its number, amount and paid date. When a bank line is tied to it, it warns: "This money is in the bank", with the date and amount of the
  line (never its words) and "If you meant another payment, choose it above". The admin can still go on.
- **"Match it to its bank line"** in Bank and app, on other money in that an admin recorded by hand. Such an entry and its own bank line showed once on each side ("not recorded" and "not seen in the bank"),
  and nothing in the app could put that right; money out could already be matched. The box lists the free bank lines of exactly the same amount, 3 days or less from its day. Any full admin asks and a different
  full admin approves. Only the link is saved: no money moves. A super admin can ask to take the match off again, with "Undo" on the entry in the Money ledger;
  a different full admin approves that too.

### Fixed
- **A hold's start date is right again after a payment undone by mistake is brought back.** While a member was on hold for another contribution, the undo made one hold of the two, from the earlier date, and
  it kept that date after the payment was confirmed again. So a death between the two holds would have been stopped, although support was not on hold then. Now the first hold is a past hold again, ended when its
  payment reached the app, and the current one starts on its own date. The hold check puts right a member it already happened to, by itself, with one line in the activity log ("Support hold date put right").
- Open support requests of that member are checked again at the same time, as after a restore.

### Safety
- The two holds are only taken apart when it is certain: everything the first one was for is paid by confirmed payments, nothing else late is owed, and the first hold ended before the second one began.
  Otherwise nothing changes. The 72 hours after the first hold still count.
- Reversing only the joining fee never puts a hold on or lifts one: a hold for a contribution stays as it is, with its date.
- A bank line is matched to other money in only while it is free: not tied, noted, parked, suggested, moved, in a deposit, or waiting in another ask or proposal. It is checked again when it is approved. Never in a
  closed month, never by Claude, and the approver is told when the line names a member. The entry cannot be undone while it is matched.

## [2.116.0] - 2026-12-28

**Stages are beads on a thread** (the owner's choice from drawings, 28 December 2026). Only the look changed: no word, rule, step or permission.

### Changed
- **A member's payment** (Pay, Your payments): Sent, Being checked and Confirmed are three big beads on a thread. Done is green with a tick, where it is now is gold in a ring of fine beads, and small beads
  reach half way to the next one. Once confirmed, the last bead is gold too, with its tick. The small beads come one by one when the page opens; they stand still when the phone asks for less motion.
- **The family's request** (Report a death, the names being checked, and the quiet Home): a calm blue thread down the card with the day beside each step. No gold bead, no tick and nothing that moves. The
  muted candle stands once beside the first request on Report a death. A grieving family's payment has the calm thread too.
- **Paying a family** (admins): one line with Fill in, Approve, Pay and Proof for each part, the final part and the release. The Approve bead fills half with the first approval ("1/2") and is whole with the
  second. Pay shows "!" while the payment may not be made yet. It always needs two approvers, also while "Super admin confirms alone" is on.
- "Big and clear" keeps plain round steps. Screen readers hear the same list, with the step it is at.

### Fixed
- On a small phone with wide letters the last digits of the new account were cut off in "The bank account changed". The new account now goes under the old one. Long status labels wrap too.

## [2.115.0] - 2026-12-28

**The waiting period can become three months, from a day a super admin sets.** The owner's rule change of 28 December 2026. Until the day is saved nothing changes: everyone waits 30 days.

### Added
- **"Three months instead of 30 days"** under More, Society settings, Waiting period: the day it starts. The owner's date, 1 January 2027, is filled in as a suggestion. A super admin saves it with a
  reason and a different full admin approves it, best the day before.
- From that day the wait is **three calendar months** for new people on a family list, new members, members who come back (with their whole family) and the same person on a second member's list. Added on
  5 January: supported from 5 April. If the month has no such day, it is the last day of that month.
- Before that day the rules, Help, Join and "I want to leave" say both: 30 days now, and three months from the date. From that day they say three months. Join also says that a new member pays
  contributions while they wait.

### Not changed
- Everyone whose wait counts from a day before the date keeps 30 days, so their "Supported from" date does not move. Somebody added earlier on the day itself, before it is approved, does move to three months. A day asked for earlier, once a super admin has verified it, counts as before.
- A parent's own baby added within 60 days of birth still does not wait. A baby moved between lists, at most 2 new people in 12 months, the first family list and the 72-hour gap after a hold stay the same.

### Safety
- The day must be today or later, also when it is approved, and cannot be changed or cleared once it has come. An addition counts from the day it is approved, so approve the ones waiting before that day.
- One place works out the length of the wait, for the server and both sites, and a test checks that nothing goes around it.
- The rules with three months are a new version (2026-12-28). Members are **not** asked to accept them by themselves: a super admin asks, under More, Privacy and rules, once the day is saved.
- The new words are in isiZulu, isiXhosa, Sesotho and Setswana as a draft: a mother-tongue reader has not checked them yet.

## [2.114.0] - 2026-12-28

**Buttons are soft squares with a fine thread of gold beads** (the owner, 28 December 2026). Members and admins see a new shape: no word, rule or money changed.

### Changed
- **Every button has soft corners like the cards**, no longer fully round.
- **The big filled button has a fine line of small gold beads** just inside its edge. The outlined, small, red and WhatsApp buttons stay plain, and so does "Big and clear".
- **The beads fill while it sends.** After a tap on that button its beads light one by one in place of the loading picture. The page still takes no second tap, and after 4 seconds the loading
  picture shows with its words, as before.
- **No beads around a death**: the quiet Home, Report a death, the message after it, and the admins' support requests and Families to pay keep plain buttons.

## [2.113.0] - 2026-12-28

**The signs on messages are beads on a thread** (the owner, 28 December 2026). Members and admins see new drawings only: no word, colour, rule or time changed.

### Changed
- **The tick, the caution, the error, "sent", "wait" and "no signal" are drawn as beads**, as the other icons have been since 2.95.0: in the admin pop-ups, "Payment confirmed", the message boxes on both
  sites, the tick after something is sent, and the card of a page that could not load. They are a little larger, so each bead shows.
- **A grieving family's screens keep the plain signs**: the quiet Home, Report a death, the message after it is sent, and the box about names that do not match.

## [2.112.0] - 2026-12-28

**A helper bead for members who gave extra help, and money seen in the bank after a copy is undone.** The owner chose the bead ("Two hands") and asked for an edition for every month with
help to finish, 28 December 2026.

### Added
- **The helper bead** in "Your own beads" on a member's Home: a gold bead with two hands lifting a heart, for members who gave help to finish. One for each month they gave in, also when they
  helped two families that month. It hangs from the middle of the string; older ones are smaller, in a row under it. "Helper bead, December 2026. For the extra help you gave."
- Each calendar month has its own ring (December: navy with gold and cream beads). A new month needs no setting. A month without help to finish has none.
- It counts however they gave: with a payment, from money paid ahead or from early help. They keep it when the money comes back and after help to finish has ended.

### Fixed
- **A contribution first paid by a payment recorded twice now counts as seen in the bank once the real payment is seen.** When the copy was undone, the contribution stayed "not seen in the bank" for
  good. So a family could be paid less than the bank shows, and helpers got their money back later than they should. An invented example: a copy of R150 paid two contributions of R75, and the real
  R150 is on the statement. After the undo both now count, R75 each. Before, neither did.
- The same money is still counted once only. No money, payment or hold changes: only how much of a contribution the app can show was in the bank.

### Safety
- Only the member sees their beads. The server tells their own page only their own months: no amount, no family, no count of helpers, and nothing about anyone else. No extra data is used.
- The beads show only under "All paid", as before: never on hold, with something owed, or for a family dealing with a death. None for a contribution that was stopped, or a gift taken back because its
  payment was undone.
- The new words are in isiZulu, isiXhosa, Sesotho and Setswana as a draft: a mother-tongue reader has not checked them yet.

## [2.111.0] - 2026-12-28

**New statement pictures without the society's balance.** Older pictures of a bank statement line, made by Claude as the proof of a payment, also showed the society's balance and the payments next to
it. No member can open them, only full admins, but a picture can be passed on. Each can now get a new picture with its own line only. Members see nothing new.

### Added
- **"New statement pictures"** in App health, Storage and backups, for super admins: each payment by number, with its old and its new picture to open, a tick for each and "Swap all". The ask says that
  the old pictures are deleted for good. It works in small groups and can be pressed again; an old picture that could not be deleted is tried again.
- Claude can send a new picture for one it made itself (`robot.mjs new-pictures`, `new-picture`). It waits beside the old one, which stays the proof. Claude cannot swap or delete a picture.
- `proof.py --line-only`: a picture with only the title and the one bank line.

### Safety
- Only a PNG that Claude made and added to a payment recorded from the statement. Never a member's slip, a PDF or a photo, or a proof that a person added or replaced. Checked again at each swap.
- Only the picture changes: no money, status, hold, credit, bank line or "seen" mark, so it also works for a closed month. A payment with a fix waiting is left until that is decided. Never your own membership.
- Another payment that points to the old picture (a possible double) points to the new one. Who swapped it and when stays on the payment and in the activity log.
- Copies in the owner's Google Drive are not deleted by the app. The new pictures are copied there the next night.

## [2.110.0] - 2026-12-28

**What is left over of members' early help can go to a family that is still short.** The owner's decision of 28 December 2026: the members are told first and can say no. Members read
nothing new: only the amount they helped with is higher. No hold and nobody's support changes.

### Added
- **"Add the left-over early help"** on an open Help to finish, for a super admin: the members who gave this family what it asks and still have early help left that may go to it, by BP
  number, with what is left and what they gave. An invented example: R40 kept, R15 and R20 given to two families, R5 left. A left-over of exactly R5 is ticked; a larger one is not. Take
  off anyone who wants to keep it. The page shows the total, and what the family is short before and after.
- A different full admin approves it, and sees who gives how much. Members who can no longer give are left out and named with why; the others still give.

### Safety
- Checked again for each member when it is approved: Help to finish is still open, the family can still be paid and is still short, the money is still kept. Never more than the family is
  short (the oldest early help first), and at most R50 a member in 30 days. Run twice, nobody gives twice.
- It is the same gift made larger, so the member counts once, and late payments are given back up to all they gave. Never your own membership or family, and never Claude.
- A payment whose help had left-over early help added to it is undone by hand.

## [2.109.0] - 2026-12-27

**The top-up list knows what was already given by hand, a bank line can be joined to money added by hand, and one line can be taken off a payment that is on two.** Admins only: members see
nothing new, no money moves by itself, and no rule about holds, support or who may confirm changed.

### Added
- **"Join to money added by hand"** on a free bank line, and **"Join to a bank line"** on money an admin added by hand (Money, Bank and app), when the amount is the same to the cent and the
  days fit. A super admin picks one and says why, and a different full admin approves it. Until now only Claude could propose this, and only for a line that names one member. An invented
  example: R75 added by hand on 5 December and a line of R75 on 4 December with no name. Joined, both sides come down by R75. When more than one fits, the page says so.
- **"Put one line back"** on a payment that is on two bank lines: each line with its day, amount, words and balance, which one fits the paid date, and its own Put back. Also in Repair tools
  on the member's page. Before, the app said to put them back one at a time and had no button for it. The free line can then be joined to money added by hand, or recorded.

### Changed
- **"Payments smaller than their bank line" counts only what still needs a top-up.** Where an admin already added the difference by hand, the row is under "Already given", closed, with the
  day and no button: R75 confirmed, a line of R100, and R25 added by hand that day. Also with the R5 deposit fee still in it, or the whole line added and the rest taken off again.
- A payment on two bank lines is not offered a top-up there: "Look at the ties first", with a button that opens its lines.
- When it is not sure, the row stays, with one line that says what to check. One amount added by hand explains one payment only.
- Bank and app says the same on "Tied, but the amounts differ". The amounts of both sides are worked out as before.

### Safety
- Asking for a top-up that looks already given warns first, and the admin who confirms reads the warning. Claude cannot suggest one.
- Joining keeps every check of Claude's proposal except the name: a line with another member's BP number, a payment of the member that may be the line's money, a parked, tied or recorded
  line, money taken off again, or a closed month still refuse it. Everything is checked again when it is approved. Never for your own membership. "Untie from money added by hand" undoes it.
- A line that waits for a top-up cannot be put back until the top-up is decided.

## [2.108.0] - 2026-12-27

**A correction can also be paired with money an admin added by hand, and with a payment that is inside another one.** Admins only: members see nothing new, no money moves, and no
rule about holds, support or who may confirm changed. The switch is the one of 2.105.0, "Pair a correction with its payments".

### Added
- **Money paid ahead that an admin added by hand**, when it was the same money as a payment and money out was recorded to put it right. It can be paired alone or with payments, at most
  6 in all. With no bank line it counts whole; tied to a bank line, it counts against that line. An invented example: R150 and R80 added by hand with no bank line, and money out of R230.
- **A payment with no bank line that is inside another payment of the same member**, when that one has a bank line and is not smaller: R75 inside R300, whose line is R300.
- **The admin who confirms sees every one of them** on opening it: whose it is, the date, the amount, and its bank line or that it has none. No names.
- The card also says, for each member, whether an admin took the money paid ahead off again after it was added. If nobody did, it says to check.

### Safety
- Exact to the cent or refused, worked out again every time: when anything in a pair changes, both sides of the difference show again.
- Refused while a free bank line of the same amount names that member near that day: it may be that very money.
- Never the admin who added the money, two different admins, and it can be put back within 30 days. A closed month refuses it, also for money added by hand.
- Pairs made before this version work as they did.

## [2.107.0] - 2026-12-27

**Close a month: a statement that is balanced can be closed by two admins, and after that nothing about it changes without two admins opening it again.** Admins only: members see
nothing new, and no rule about holds, support or who may confirm changed.

### Added
- **"Close this month"**, on Money, Bank and app, for a super admin, when the bank has at most R50 more and the app has at most R50 more. A different full admin approves it, there or
  in Approvals. The two sides are worked out when it is asked and again when it is approved. Not while the statement's last day is not over (more money can still come in), its lines were not kept, its own balances do not add up, or a change
  to it still waits for approval (the page says how many). Until then the page says which two amounts must come down.
- **A closed month refuses every change** to its bank lines, their payments and its two sides: "This month is closed. Re-open it first (two admins)." That is a tie and taking it off, a
  split, a park or a note, recording or booking from a line, a move, a repair, a put back, an undo, a reverse or a correction, other money dated in it, saving the same statement
  again, and approving something asked before the close. Its rows on the page have no buttons and say why.
- **A longer statement works as before.** Only its lines that belong to a closed month are locked.
- **"Re-open it"**: a super admin asks with a reason, a different full admin approves. No time limit. Every close and re-open is kept with the statement and in the activity log.
- **One more nightly check (17 now): "Closed months have not changed".** When the two sides of a closed month are 2 cents or more off what they were at the close, it says so with both
  pairs of amounts. A payment confirmed later with a paid date in that month can do that: it is not refused, so that no member is kept waiting.
- After two closed months in a row, while "Super admin confirms alone" is on, a super admin sees a quiet line that it may not be needed any more, with a button to that setting. The
  app never switches it.

### Fixed
- Bank and app: two statements chosen quickly after each other could show the first one's numbers when its answer came last. Only the one chosen last is shown now.

### Never in the way
- Paying a family, support requests, holds, a contribution paid from money paid ahead, and new payments are never looked at. A waiting payment can be confirmed unless its bank line is
  in a closed month, and turned down unless it is tied to such a line.

### Security
- Both need two people, also while "Super admin confirms alone" is on. Claude can neither ask nor approve.
- The refusal is one check inside the store itself, in the same save as the change, so no way of saving can go around it. When it cannot read what a closed month holds, it refuses.
  A new unit test lists every function that saves these records and fails when one is added.

## [2.106.0] - 2026-12-27

**One page says how the bank and the app stand, and what to do next, the largest first.** Bank and fixes is now called "Bank and app". Admins only: members see nothing new, and no
rule about money, holds or who may confirm changed.

### Added
- **Bank and app opens with the position**: "The bank has more", "The app has more", and "Balanced" or "Not balanced yet. Each side must be R50 or less." Under it "Do next": one list,
  the largest effect first, each row with what it is, the amount, and "sure", "likely" or "ask who paid". A row opens to one card (on a laptop, beside the list): who it most likely
  is and why, who else fits, what the button does, and the same buttons as before. "By kind" shows the same rows under their headings, with the tick boxes.
- **"If you do this"** on such a row: what the member owes and how much more the bank has, before and after. The app works it out on a copy of the records with the same code that would
  record it. Where it cannot be sure (help, a joining fee group, a line nobody is known for) it says nothing.
- **What Claude did**, on Bank and app: each confirmed proposal and each change written straight into the database, with what, why, who, when, and Put back where there is one (a different
  full admin confirms it, as before). A database change has none, and says so. Turned down and expired ones are under "Not done".
- **"Check first: a bank line of R… may be theirs."** on the page of a member on hold and in Talk to them today, when a bank line that names them is not recorded, or when a payment
  undone in the last 30 days made them owe again. Full admins only. It lifts no hold.

### Changed
- **The Money tab, Checks and the page say the same two amounts.** The first two showed the last nightly check; now they show the statement as it is, at most 5 minutes old.
- **The money ledger shows an undo with the entry it takes back**, in one box. The Excel file and the totals are as before.
- **Claude's proposals** is now only its switch, kinds and limits, in Society settings. The waiting ones are in Approvals. **Confirm with one tap** is a part of Approvals and is not in More.
  Old links open the new places.

## [2.105.0] - 2026-12-27

**Claude's proposals say what they change before anyone decides, and Help to finish says which family.** Also: two more things Claude may propose, a second
copy of every new slip and certificate, and a check that keeps members' details out of the repo.

### Added
- **Help to finish says which family** (the owner, 27 Dec 2026). Your payments: "Help to finish for the late …" with the L number, on a gift's own row and on a payment that
  carried help, also while it waits. The receipt says the amount and the family for each. No new words to translate. The admin's member page lists help given from money paid ahead
  as its own rows, and a payment's row says which family and how much, early help too. The admin page reads the last 20 credit lines on the record, so an older gift from
  money paid ahead is not in that list. No money changes.
- **"If you do this:"** on Claude's proposals in Approvals: what the member owes, money paid ahead, a hold, and the bank against the app, before and after. The app works it out, not
  Claude. Under it: what Claude checked, how sure it is, and which other payment or line it looked at.
- **Two more kinds Claude may propose**, both off until a super admin switches each on (Bank and fixes, Checks on all records, Claude's proposals), both with two different admins:
  - **Undo money that should not count.** A confirmed payment that is not in the bank, or whose bank line names another member, when the usual undo of a copy does not fit. It
    makes the same full reverse as "Reverse a payment". It cannot be put back; the payment can be recorded again. Refused when the member would owe a contribution that is past due
    or go on hold again, when Help to finish was given from it, for a copy (its own tool), a top-up, cash handed to an admin, and a payment admins already said is real.
  - **Pair a correction with its payments.** Money out that was only written to correct payments counted too high, joined to those payments. Records only, exact to the cent, put back
    within 30 days. This statement shows them together under "Corrections with their payments".
- **A second copy of new slips and death certificates.** The nightly backup held every record but no file. The script now also copies the files of the last 90 days to the owner's
  Google Drive, certificates first. It stops before Google's time limit and goes on the next night, never copies one twice and never deletes one. Storage and backups shows
  "New files copied". **The owner pastes the new script in once** (`docs/restore.md`), and deletes old months of certificates in Drive by hand.
- **`docs/restore.md`**: check a backup file, restore one into a practice database, a second Google account, and what to do when a night fails. `tools/backup/restore-check.mjs` reads a
  backup file and runs the money check on it; with `--local` it loads it into a database on that computer only.
- **A check for members' details in the repo** on every pull request (`tools/privacycheck.mjs`): cellphones, ID numbers, e-mail addresses, and a member number beside money or a
  hold. It says the file and line, never what it found.
- **Both sites send a Content-Security-Policy that only reports.** The browser notes in its console what a later, real one would stop. Nothing is stopped.

### Changed
- **Every proposal needs evidence**, or it is refused. Proposals made before this release have none: they open, and are decided and put back, as before.
- **Accept is refused when a proposal would now do something else than the admin was shown.** The new effect is then on the card, to look at and decide again.
- **One Claude is not certain of says "Claude is not certain: open it".** It has no box: it is opened and decided by itself, never with others.
- **This statement: a payment undone after the statement was saved** is only a matter of time ("Undone after this statement"), and its bank line shows by itself. When it was undone as
  another member's money, the row says so, and Put back frees the line so it can be recorded for its owner.
- **A failed backup night says which part failed.** "BACKUP FAILED" in Google's mail means no records were saved. "The records were backed up, but the files were not all copied"
  means the backup itself is fine. Before, a failed copy of slips was only in the log.

### Removed
- The money notes about single members left the handoff and older handoffs, and the old import script no longer holds admins' addresses. The money check skill's steps for writing to the
  database by SQL are gone: a fix is a proposal, or a super admin's tool in the app.

## [2.104.0] - 2026-12-27

**A payment is confirmed with its bank line, and a wrong one can be fully reversed.** When a saved bank statement already covers the day a payment was
made, Confirm asks which line it is. And a payment the usual undo left "to be done by hand" can now be reversed in the app, by two admins.

### Changed
- **Confirm asks for the bank line.** Only when a saved statement covers the paid date and the payment has no line yet: choose its line (the lines the app
  finds are listed first, and it is tied in the same save), or say why there is none (at least 10 letters; kept on the payment). A payment made in
  the last 3 days of a statement, cash handed to an admin, and a payment that has its line are confirmed as before. Families are never slowed by it.
  - "Confirm the N on the statement" gives each payment the line the app is certain of. The others stay in To do, and it says which.
  - A top-up with no line is confirmed on its card in To do, not in Approvals. Bringing back a payment asks the super admin for the reason.
  - An older page that is still open says what is missing instead of confirming.
  - A line that names another member, waits for something else or is on another payment is never offered. One line is never two payments.

### Added
- **Reverse a payment** (super admins: the member's page, Fix a payment, "Should not have been confirmed"). When the usual undo cannot do it, the app
  shows every step a full reverse would take, and what the member owes before and after. Nothing changes until it is sent and another full admin
  approves it; the approver sees the same steps.
  - It covers the joining fee, a part of a contribution, money paid ahead that was used since, and closed contributions. The ledger keeps the first
    entry and gets a new one that takes the money back out. The payment can be recorded again, or brought back.
  - When the records are not certain it refuses and says why: help to finish was given from it, a later payment built on it (reverse that one
    first), a joining fees group, or amounts that do not add up. If anything changed after it was asked, nothing is made.
- **Help to finish given from money paid ahead shows in Your payments** (the owner, 27 Dec 2026), with the amount, the day and the late person's name. Early
  help says on its payment which family it went to. The Paid ahead list shows names too. No money changes.

## [2.103.0] - 2026-12-27

**The nightly check and the Money page say what is true.** Money the bank had and the app did not, and money the app had and the bank did not, used to
be taken off each other: R1,000 each way read as "R0.00 apart" and passed. Also: who confirms payments, a deputy, and R5 or less over on a bank transfer
stays the member's own money.

### Changed
- **Bank and app: both sides.** Bank and fixes, the Money page, To do and Checks now say "The bank has R… more, the app R…". The nightly check is
  called "Bank and ledger: each side within R50" and fails when either side is over R50 (the owner, 27 Dec 2026). What failed before still fails:
  more than R50 apart is red even when every line of it is explained. When it fails it always lists the groups to fix.
  - Two lines that go opposite ways are never taken off each other, not even inside one group. A bank line and the payment it looks like count as one.
  - A statement with no saved lines keeps the old check: one difference, within R50.
- **The time of the check** is on the Money page and To do's line ("checked Mon, 21 Dec, 00:00"), so two admins who see different numbers know which is
  newer. A check saved before this version does not show its old number there; "Run it now" gives the new ones.
- **A backup is late after 36 hours** (one missed night), not 2 days: on Storage and backups and in To do.
- An admin made limited loses super admin, and does not get it back by being made full again.
- Claude always works for the owner, never for a deputy.
- Messages that said "super admin" for things only the owner does now say "the society owner"; taking over a payment now says "a super admin".

### Added
- **"Changed outside the app"**: the nightly check fails when a record was changed straight in the database in the last 7 days, and says which record and
  when. Ask who made this change and why. The database keeps the list (what was changed, how, when, and the database role: never what the record
  holds). It never stops or changes a write. If the list cannot be read, the check says "could not check".
- **"No backup last night"**: every full admin sees it in the nightly check. Before, only super admins did, after 2 days.
- Both have the small red badge in To do.
- **Who confirms payments** (More, Society settings; off until a super admin switches it on, with a reason): for now only a super admin confirms
  payments and top-ups, or restores one. Other full admins still record and reject. Families are never slowed by it. It says first when some payments
  would have nobody to confirm them, and so does the payment's card.
- **A deputy** (More, Admins and PINs; the owner only): a full admin becomes a super admin too, after 48 hours. Any full admin can stop it before then, and
  payouts go on meanwhile. The owner can stop a deputy at once. A deputy cannot add or remove admins.

### Fixed
- **A few rand more on a transfer is the member's own money.** Bank and fixes called up to R5 more on any line "the cash deposit fee" and said "No top-up
  for it". That is true only for cash and ATM deposits. On a transfer it is now under "Tied, but the amounts differ" and says a top-up is due: tap
  Put the amount right. The total difference is the same; only where it is shown changes. "Payments smaller than their bank line" already had it right.
- **R5 or less over on a transfer is kept for the member when the payment is confirmed** (the owner's rule of 25 Dec 2026): R80 by EFT for R75 leaves R5
  money paid ahead. Before, the app kept it for the fund, as on a cash deposit. Cash and ATM deposits stay as they were. The Pay page, the record form
  and the card say the same. Payments confirmed before this are not changed.
- **Early help offers only what can be kept.** A R40 that went to a contribution is not offered any more; when the member's next payment holds the money
  over, that one is offered. What is left after a member helped every family still collecting is not offered.
- **The "Joining fees groups" button** on Bank and fixes was the browser's plain grey button; it now looks like the others.
- **A bank fee is no longer offered as money out** when an admin corrects an amount in the ledger to its bank line.

## [2.102.0] - 2026-12-27

**"We may already have this payment"** (the owner, 27 Dec 2026: "when we record and then when the member uploads the same payment, we should not
necessarily reject the members but find a way to swallow it and link it to the one we recorded"). A payment recorded from the bank statement and
the slip the member sends later become one payment. No amount, contribution, hold, credit or ledger entry changes when a slip is linked.

### Added
- **Pay asks the member**, before anything is sent, when the slip fits a payment of theirs that was recorded from the bank and has no slip yet
  (the same amount, at most 3 days apart; for cash, R5 more or less): "We saw R75 in the bank on Sat, 5 Dec. Is this the same payment?"
  - **Yes, it is the same:** no new payment is made. The slip is saved on the payment that was recorded, and the member reads that it is linked.
  - **No, this is another payment:** it is sent as always, with a note for the admins: "The member says this is not P-0101". If two fit, the member
    chooses which one.
  - The server decides again when it saves. When the answer does not fit (that payment was undone, or has a slip by then), the slip is saved as a
    normal payment to check with a note why. The member is never refused because of the question.
- **"Same payment: link the slip to P-0101"** in To do (Possible doubles, and the payment's own card), for slips that came in as their own payment: from
  an older app, or recorded from the statement after the member sent it. The slip moves to the recorded payment and the other one is closed. The
  member never reads that a payment was not accepted; the payment says "Your slip P-0105 is linked to this payment". One full admin, as for Reject; never
  Claude, never on your own membership, and never when both payments are confirmed: undo one first.
- **Recording a bank line whose money already waits as a member's slip** now says which payment it is and offers "Yes, it is P-0105". Nothing is
  recorded: the line waits with that payment, and is offered to tie to it once the payment is confirmed.

### Changed
- **Possible doubles** also holds a slip and a payment recorded from the bank for the same money up to 3 days apart. Before, days could pass between
  the two and nothing said they may be the same. "Both are real" still lets both count.
- A picture of the bank line that Claude added does not count as the member's slip. When a slip is linked, the picture is kept beside it.
- "Withdraw my recording" is refused for a payment that has the member's slip.

## [2.101.0] - 2026-12-27

**Joining fees groups in Bank and fixes** (the owner, 27 Dec 2026: "a few November cash deposits that show only a branch, these are most likely
registration fees, which was before the app was this advanced ... I think we need a way to group those"). Which deposit is whose cannot be known,
so the deposits and the joining fees are kept together under one name, and nobody has to guess. Records only: no money, member, hold, joining fee
or ledger entry changes, and members see nothing new.

### Added
- **Bank and fixes, Joining fees groups** (full admins; the link is under the list of This statement). Make a group: choose a name and the dates
  (30 Nov 2026 at the latest). The deposits with no owner and the joining fees with no bank line that fit are ticked; untick any that do not
  belong. One that looks like a certain member's is shown with a hint and is not ticked. A different full admin approves, as for a tie. Never Claude.
- **It says what is not covered,** for example "11 deposits, R895. 17 joining fees, R1,105. At least 4 fees (R260) are not covered by these
  deposits." R65 or R70 is one fee, R130 to R140 is two; a deposit that is not made of whole joining fees is refused.
- **Take one out** at any time, the same way: when an owner is found, take that deposit and that payment out and tie them as always. Or undo the
  whole group.

### Changed
- **This statement** shows a group as one row. While its two sides do not cover each other it is under Say who paid, with the BP numbers to
  ask, also when the gap happens to be R0. It is under Explained only when all is covered. The list still adds up to the gap, to the cent.
- A group is **not** proof that a payment is in the bank: "seen in the bank" and the limit on paying a family do not count it.
- A payment or a bank line in a group is not tied, moved, topped up, undone, recorded or put in a cash batch before it is taken out. The message says so.
- **Cash deposit fees in the ledger** (only while that is turned on): for a group, what is over its joining fees on each cash or ATM line, R5 a line at
  most. Never on a transfer. It is taken back when the line leaves the group.

## [2.100.0] - 2026-12-27

**The app adds each cash deposit fee to the ledger by itself** (the owner said yes on 27 Dec 2026 to: "The app adds each R5 cash deposit fee
to the ledger by itself"). The society keeps the R5 a member adds on a cash or ATM deposit (R80 for R75). It is in the bank, but it was not in
the ledger, so "The ledger matches the last bank statement" could never settle. The R50 limit of that check stays as it is. Admins only;
members see nothing new. **Nothing is added until a super admin turns it on.**

### Added
- **More, Society settings: Add cash deposit fees to the ledger** (super admins, off at first). It shows how many cash deposits there are and
  how much would be added. Turn it on only after the deposits with no owner and the payments not in the bank are sorted out. If it is turned
  off later, what was added stays and nothing new is added. Never Claude.
- While it is on, the app adds the fee as money in, on the day of the bank line: only for a cash or ATM deposit tied to a confirmed payment, one
  fee for each deposit, R5 at most (up to R10 when two admins moved a payment to that line). Never for an EFT: that extra is the member's own
  money. A top-up that is still owed is left for the top-up.
- It runs every night with the money check, and also with Check now, when a statement is saved, on Put back, and when ties are confirmed in
  Approvals. If a tie or a payment changes, a new entry puts the fee right. Nothing in the ledger is edited or deleted, and no fee is added twice.
- **Money ledger:** Cash deposit fees has its own line under "Where it came from and went", and one folded row by month in Other money. It is
  never counted as members' money. There is no Undo on it: it follows the bank lines.

### Changed
- **Bank and fixes:** a cash deposit whose fee is in the ledger has nothing left to explain.
- **Record other money:** the amount can be typed as "R75.00", "75,00" or "1 500". Before, these were refused with a message that did not help.

## [2.99.6] - 2026-12-27

**The admin sign-in is in the middle of a big screen** (the owner, 27 Dec 2026: "sign in page in big screen not centered"). From 900px wide
only; a phone looks as before.

### Fixed
- **Admin, Sign in:** the card sat left of the middle on a laptop, with "Hands wash each other" further left. It is now one narrow card in the
  middle, with its boxes and buttons as wide as the card.
- The other admin pages with no menu beside them (the first-time privacy page, and "Welcome back" when the app could not start) are in the
  middle too.

## [2.99.5] - 2026-12-27

**Other money has its own view in the Money ledger** (the owner, 27 Dec 2026, looking for the Undo of an M- entry: "there is no undo"). The
button was there, but under 660 newer entries, 60 at a time. Admins only; no rule or amount changed.

### Added
- **Money ledger, Other money:** a third view beside Entries and By month. It lists all other money at once (the M- entries and bookings from the
  bank statement), with the Undo button on those that can be undone, and the undos and corrections already made.

## [2.99.4] - 2026-12-27

**"Should not have been confirmed" offers the right button** (the owner, 27 Dec 2026: "P-0951 does not pay a closed contribution"). Super
admins only; no rule or amount changed.

### Changed
- **Member page, Fix a payment:** "Should not have been confirmed" now shows **Undo this confirmed payment** first. Before, it showed only
  Undo & re-open for correction, which is refused unless the payment paid a contribution that is closed now. That button says so.
- When it is refused for that reason, the message names the button to use instead.
- **Fix a payment, "On the wrong bank line":** new **Put the bank line back**. A line a person tied, whose amounts agree, is in no group of This
  statement, so it could not be put back anywhere. It names every payment on the line before it is taken off. No money moves; the same rules
  as Put back in Bank and fixes.

## [2.99.3] - 2026-12-27

**No number for members on hold nobody has contacted yet** (the owner, 27 Dec 2026). Talk to them today showed a 1 for all of them together,
which looked like one task waiting. Admins only; nothing changes for members.

### Changed
- **To do, Talk to them today:** the number counts only reminders due and members who answered (they need help, their day passed, or they are
  ready to leave). With none of those, the row stays with an arrow in place of the number and still says how many were not contacted yet. The
  number on the To do button and "Next" follow it.
- "Nothing is waiting" is not said while that row is still on the page.

## [2.99.2] - 2026-12-26

**The bank line of an undone copy goes to the payment it is a copy of.** Two admins undid a payment as a copy of another one, but its bank
line stayed held by the copy: the other payment could not be tied to it ("a bank line was recorded as another payment") nor put right from
it ("Tie its bank line first"), and the page advised Bring it back, which counts the money twice. No amount or limit changed, and no check
is weaker. No member sees anything new.

### Changed
- **Bank and fixes, Match:** such a line is offered to the payment it is a copy of, ticked, with why. One full admin ticks it, a different
  one approves; the second admin reads whose line it is. When the line holds more, Put the amount right is there once it is tied. The app
  never ties it by itself. Not ticked when it was put back from that payment before, when the line names another member, or while a top-up of
  the payment waits for a check.
- **Only that payment may take it** (with its top-ups that count), in a tie, a top-up or a repair. Any other payment is refused by name. Still
  refused, as before: a parked line, a line tied to money added by hand, a payment not confirmed or with a bank line of its own, payments
  worth more than the line, the admin's own membership.
- **Put the amount right** on the payment also offers that line at once, held until a different admin confirms the top-up.
- **Undone, but its money is in the bank:** a copy that cannot be linked yet says what is true and what to do first (confirm the other payment,
  look at both lines, look at the slip). Bring it back is not offered for a copy; when the other payment was undone too, the button brings
  back that one.
- **Match:** a line that names another member (BP number or cellphone number) is no longer ticked because only the slip's amount and date fit.

### Technical
- New `lib/undoneline.js`: whose money such a line is, from its records (`undonePair`, `sameAs`, or "Same money as" in the reason); nothing when
  any payment on the line counts or waits. The approval reads the line, its deposits and their payments again in its save, then moves the
  deposit to the payment (its history kept), so Restore of the copy is refused: one line backs its money once. Put back gives the deposit and
  the old tie back to the copy.
- The gap's headline and sums are the same: only the group and the words of such a line change.
- A bank line repair of a line that only a deposit holds says where to do it, not "not saved in the money check".

## [2.99.1] - 2026-12-26

**Two small faults, found while building the laptop layout.** No rule, limit, amount or server call changed.

### Fixed
- **Members: Pay that could not load** showed the card with Try again, and under it the empty steps with no bank details and a working "I
  have paid. Next". Now there is only the card, and Back. Try again opens step 1 as usual. A member whose Pay has loaded before keeps the
  steps when the signal is gone and can still save a payment on the phone, as before; Try again no longer clears a payment they have begun.
  A slow answer that comes after a newer one changes nothing. The page for helping someone pay and the pay link were already right.
- **Both sites: Back returned to a place 57 to 100px off** on a page with an opened row (Help, for example). The browser moved the page by itself
  while it was put back; that is now off until the page is back or the person touches it.

### Technical
- `keepplace.js` sets `overflow-anchor: none` on the page, and on lists that scroll on their own, only while it puts the page back. The Back
  check now allows 3px in place of 60px, with the browser as people have it.

## [2.99.0] - 2026-12-26

**The member site on a computer** (the owner, 26 Dec 2026: "big screen or laptop looks not proper, like small screen just enlarged").
Phones, and any window under 900px, look and work exactly as before. No rule, limit, amount or server call changed.

### Changed
- **A menu in the header** for a signed-in member: Home, Pay, My family, Help, beside the BP number. The open page is marked, also for
  screen readers. A family dealing with a death gets no menu: their Home stays as quiet as it was.
- **Home in two parts** from 1100px: what you owe (or All paid, a hold, a request) with the admins' notice on the left, the tiles on the
  right. Signed out: who we are, Join and Sign in on the left, what you can do on the right, from 900px.
- **Pay: the three steps side by side** from 1100px (from 1265px with Bigger writing): what you owe, our bank account, send the proof. What you
  owe and the bank details stay in view while the proof is scrolled, when they fit in the window. The
  order and the checks are the same: a step waits, greyed, until Next on the one before it. A change to the amount, the date, the way of
  paying or what it is for after that closes the last step again until Next.
- **The slip can be dropped on its box** on a computer with a mouse: the same checks as choosing it. A file dropped anywhere else on the
  page does nothing. "Choose a file" there, and no "Take a photo".
- **Every page:** buttons as wide as their words, amounts next to their names, forms at most 560px wide, lines at most about 75 letters;
  My family's people in two columns. A payment kept on this phone, and the card of a page that could not load, have the width of the
  money card.

### Technical
- New `web/member/wide.css` (loaded from 900px only) and `wide.js` (menu mark, side by side, drop). The Back check in CI also runs
  `tests/screens/navwide.cjs`; the screens check at 1280px expects Pay side by side.

## [2.98.0] - 2026-12-26

**The admin site has its own layout on a laptop** (the owner, 26 Dec 2026: "big screen or laptop looks not proper, like small screen just
enlarged"). Admins only; members see nothing new. Phones, and anything under 900 px wide, look and work as before. No rule, limit, sum or
two-admin step changed.

### Changed
- **The menu is down the left, navy with the gold zigzag on its edge**, and a round button there makes it slim or opens it. That computer
  remembers the choice; the first time it is open from 1100 px wide and slim under that. The logo, the society's name, your name and Sign out
  are in it, so the strip at the top is gone there. Under To do are its pages with their counts, only the ones you may open.
- **To do has two columns** (from 1100 px): the next thing to do, with who, how much, when and what for, and what else waits; beside it
  Approvals, Checks and the open contribution (so far, how many paid and still owe, when it is due). Skip shows the next waiting payment
  in the card; the one skipped still waits.
- **A list keeps the opened one beside it** (from 1100 px): Approvals, Support requests, Possible doubles, Families to pay and Find, as
  Payments to check already did. In Approvals the slip and the bank line are next to each other.
- **The first row is only shown, never opened by itself.** On Payments to check it is no longer claimed for you, and its slip is not read,
  until you open it (a tap, Enter, the arrow keys, or C or R, which first only open it). In Approvals nothing is kept as opened until you
  open it.
- **Back works the same with a list and the opened one:** Back on a member closes it and Find has the same words, results and place in the
  list. A row of Approvals is never asked for again, and a payment is only shown again, not claimed.
- Buttons are as wide as their words, forms and lines of text are not too long, amounts are near their names; Money shows its four parts
  two beside each other.

## [2.97.0] - 2026-12-26

**Seven pages say what is wrong, why, and what to do** (the owner, 26 Dec 2026: "not have generic warning and errors"). The clear stop of
2.94.0 (a coloured bar with an icon, a white panel) in place of a plain warning or error box. Looks and words only: no rule, limit, sum or
permission changed, and every amount and date is the server's own, as before.

### For members
- **Your payments, not accepted:** the newest payment shows Sent, Not accepted, Counted, why, and the next step for that reason. "Send the
  slip again" is there only when the slip could not be read or the amount was wrong; the others say who to speak to, or that nothing needs to
  be done. Wherever a member could think of paying a second time, it says not to. A payment an admin recorded does not say "Sent". What an admin typed is never shown.
- **My family, the 30 days:** a bar from the day the person was added to the day they are supported, with the days to go.
- **No signal while sending:** "Kept on this phone": open the app again with signal, it counts from when it reaches us, do not pay this
  money again, and Try now, on Home and right after sending. No green tick, because nothing was sent yet. A family's quiet Home keeps its one line. Trying twice never counts it twice.
- **A page that cannot load:** a calm card that tells no signal, a fault on our side and signed out apart, with Try again. Back to a page that
  cannot load says why too; it went to Home with no reason.
- **"Counted twice"** now reads "This is the same money as another payment."

### For admins
- **Families to pay, not enough seen in the bank:** an amber stop, "Do not pay this yet": a bar of the money seen with a mark at this
  payment, then seen, still to be seen, and the most it can be for now when filled in again. The payments not yet seen in the bank are in a fold.
- **Families to pay, the bank account changed:** a red stop with the old and the new account side by side, last 4 digits only, "Phone the
  family before you approve" and a phone button when we have their number. The full old number is no longer shown there.
- **Possible doubles:** the two payments side by side; what is the same is marked in words, and which payment cannot be confirmed until you choose.
- **A page that cannot load:** the same calm card. It takes the place of the pop-up of 2.96.0 on those pages, so a failure is said once. To do and Families to pay no longer say everything is done when the list could not be
  read. "Nothing was changed" is said only where only reading failed, and never
  about a member's payments.

### The same thing is not said twice
- **Your payments:** the reason of the payment in the box is not repeated in its row under it; a row without a box keeps its reason.
- **My family:** why people wait is said once, not for every person. **No signal:** the red offline bar is not shown over a page that
  already says "No signal right now".
- **Possible doubles:** who sent each payment and the paid date are in the table only; each payment keeps when it reached us, what it paid
  for and its buttons. **Families to pay:** who must phone, and which account was on file, are said once.
- **Support requests, names that do not match:** the names box says it, in the same clear stop, and no red bar above it says it too. When
  something else stops the request as well, the bar lists that and the names box follows.

### Fixed
- Your payments: a long reason under a payment ran off a small screen.

## [2.96.0] - 2026-12-26

**One pop-up message on the admin site** (the owner's choice of 26 Dec 2026, the navy card). Admins only; members see nothing new. No rule,
limit, check or server word changed.

### Changed
- **Every message is now the same navy card at the bottom**, above the menu (on the right on a computer), and no longer covers the logo. It
  has a round icon, a bold line and, when there is more to say, a smaller second line. It moves up for a bar of buttons, a question or the
  keyboard.
- **Four kinds, by icon and words as well as colour:** done (green tick), sent to a second admin (light blue, paper plane), what to do
  first (gold hand), a problem (soft red; its own icon for no signal). Before, "confirmed", "moved" and "put back" looked like "Tick at
  least one", and a failure went away by itself.
- **A problem stays until you close it** (the cross, or Escape on a computer). The others go after a time long enough to read.
- **Only the newest problem is shown in full.** "2 more problems" on it opens the others, and closing one shows the next; none is dropped.
  A list that did not load never hides "It may already be saved". While a card is open the page has extra room at its end, so every
  button (Reject, Slide to confirm) can be scrolled clear of it. The page does not jump when a card comes or goes.
- **A press goes where it was meant:** for a moment after a card comes up, the page under it still gets the press (a slide to confirm goes
  on), and a second tap where a card was just closed does nothing. Sliding again right after Undo counts.
- **Undo and "Not saved" are the same card.** The 5 seconds are as before. While they run it says "Confirming P-0012 … Not saved yet", and
  only after the save "P-0012 confirmed". After Undo the card goes and the payment is back in its place, with no message over its slider
  (a screen reader hears "Undone. Nothing was saved."). A small message no longer hides a waiting Undo or an open problem: it shows under them.
- "A different admin must confirm" stays calm, never red.
- **When the system could not be reached:** a list or page that did not load has "Try again". Something being saved has no such button,
  because it may have been saved: it says "It may already be saved. Check before you try again."
- That "Try again" belongs to its page: when you go to another page its card goes too, so it never opens the old page over the new one. A
  save that may not have gone through stays on the screen.
- Signing out clears the messages.

## [2.95.1] - 2026-12-26

**Back goes to the page you came from** (the owner, 26 Dec 2026: on some pages Back went to the main screen instead of the screen before).
Admins and members. No rule, limit, amount or server call changed.

### Fixed
- **Admin: the Back button at the top of a page goes one step back, the same as the phone's Back button**, and says the name of the page
  it goes to. Before, each page had a fixed page behind it: Bank and fixes > Checks on all records > Back went to Money, and Approvals >
  Payer register > Back too. Opened from a link, with no page before it, Back opens the page it belongs to and stays on the site.
- **A page you come back to is as you left it:** the place you scrolled to, the rows you opened, Find's words and filter, the tab of
  Approvals and of the ledger, the activity log's words. The data is read again, so a row dealt with meanwhile is gone.
- **A row on Approvals that was open is open again, but coming back never counts as opening its slip or bank line.** Only what you already
  saw is shown, and only while the server still counts the row as opened by you; otherwise the row stays closed until you tap it.
- **Pictures to share and the Close page of a contribution:** Back to one of them showed nothing. Now it opens again. After a contribution is
  closed or a family's payment is finished, Back does not return to the form that was sent.
- **Back closes a slip shown large**; before, the page under it changed.
- Back pressed twice quickly, on a slow connection: the page still loading is not drawn over the one you went to.

### Changed
- **A refresh keeps you on the page you were on**, on both sites, and Back still works. Pay and Report a death start again at their first
  step (nothing typed is kept), and the Close page goes back to Money. Search words are never saved on the phone, so a refresh clears them.
- **Member site:** Back returns to the same place on the page, with the same rows open.

## [2.95.0] - 2026-12-26

**Bead icons are beads on a thread** (the owner's choice of 26 Dec 2026, over the grid icons, smaller grid beads and plain line icons).
Members and admins see new drawings only: no words, page or rule changed.

### Changed
- **Every bead icon is drawn again**: small, even beads along the real outline of the shape, over a soft filled shape, with a few gold
  beads. Before, about 80 beads on a square grid looked like blurry pixels on a small tile. The same fifteen icons in the same places: the
  Home tiles, To do, Checks, Approvals, Backup, "Payment sent", "Your family is supported again" and the after-death picture.
- **The candle has a real flame**, filled soft gold, and a taller body. The quiet one, for a grieving family and Report a death, is blue
  and gold only.
- The soft shapes have their own colours in every look, so they show on the tile in the day looks and the dark ones.

## [2.94.0] - 2026-12-26

**A request stopped by a hold: a clear stop, and the dates as a timeline** (the owner, 26 Dec 2026: "yes build both, family sees it only
after rejection"). For the admins on the support request, and for the member once the request was rejected because of the hold. No rule
changed: what can be approved, who must approve and the 72 hours are as before.

### Added
- **To do > Support requests:** one red bar, "This cannot be approved", with everything that stops it said once. For a support hold a
  timeline shows on hold, the 72-hour gap and support back, a line on the day of the death, and each date in words. Two holds that both
  stop it: the timeline of the last one and a line for the other. Holds that overlap or touch are one time on hold, for the admins and
  the member (`holdspan.js`), so support never shows as back while another hold is on. A request without the hold's times shows the words as before.
- **The member's own request (Report a death > Your requests)**, only when it was rejected and the admin chose "On hold, or less than 72
  hours after a hold" while a hold still stops that death: a calm navy notice, "We could not approve this request", why, the same timeline,
  what happens now and WhatsApp an admin. The quiet Home says it in two sentences with "See my request". No contribution number, no
  amount.
- The Reject panel, the message after saving and the phone card say when the family can see the dates.

### Changed
- The other ✗ are in a gold box, "Please check"; when nothing stops the request it says two different full admins must approve. The
  passed checks are folded: "6 checks are fine".
- The other checks no admin can approve past (listed too late, before the group went live, joining fee not paid, had left) are in the red
  box too; they stood between the ones two admins can approve.

### Privacy
- The hold's dates go only to the signed-in member, for their own request, after the rejection (`why`, `died`, `hold` in memberRequests).
  Before it, for any other reason, for requests rejected before this release, and when the hold is void as our mistake: nothing new is
  sent. "Check a request with its number" and the WhatsApp message to the family are as before and never say it was a hold.

## [2.93.4] - 2026-12-26

**A support request says each stop once** (the owner, 26 Dec 2026: the red box showed the same hold twice). Admins only; members see
nothing new. No rule, stored check or server word changed, nor what can be approved.

### Changed
- **To do > Support requests, the red box:** a death while support was on hold has one bold line per hold, with its contribution and dates
  ("Support was on hold on the date of death, … (L-0003: on hold 12 Dec to 16 Dec 09:08). This cannot be approved."). The general line
  shows only when the request does not say which hold.
- A death in the waiting period was said twice too, once a request reported with that check was marked again: now one line.
- The line above the buttons is shorter: "Locked: Approved is not possible. Support was on hold (see the red line above). …"
- The words in the red and green boxes no longer touch the edge.

## [2.93.3] - 2026-12-26

**Claude's seen marks: only the ones that need a decision, and several at once** (the owner: 96 "Claude saw it in the bank" rows, each to
be opened and pressed). Admins only; members see nothing new. No rule changed: always two different full admins on a confirmed payment
(also while "Super admin confirms alone" is on), never who accepted it or the admin Claude works for at the confirm, never your own
membership, never Claude.

### Changed
- **Approvals leaves out a mark when the confirmed payment already has its bank line** (about 81 of the 97): it counts by the line, so
  there was nothing to decide. The mark itself is not touched; if the line is taken off, the mark is listed again. To do, Money and
  Approvals count the same list. A payment still waiting for its check is listed as before.
- **"Claude saw it in the bank" rows have a tick box**, with "Tick all" and "Accept all", and Accept or Confirm in the bar at the
  bottom. The ones to accept and the ones to confirm are two groups with their own button, never sent together. Accept goes 25 at a time,
  Confirm 10, because confirming makes the payment count for paying a family; the page now says so. Each is checked and logged on its own;
  one that is refused says why and the others go on.
- Not seen, and the Yes on a payment still waiting for its check, stay one at a time on the opened row.

### Server
- `adminSeenDecide` also takes `nos` (with `seen: true` and the step) and answers with a result for each payment.

## [2.93.2] - 2026-12-26

### Changed
- Claude's proposals page: "Not right" fold restored for waiting proposals.

## [2.93.1] - 2026-12-26

**Claude's proposals page: settings and history only.** Every yes is in Approvals. Admins only; members see nothing new. No rule, limit,
sum or server call changed.

### Changed
- **Claude's proposals** keeps the switch, the limits, the history and Put back. A waiting one shows where it stands and a link to
  Approvals: Accept, Confirm, the Open buttons, Not right and Take back are gone from this page.
- **Approvals, an opened proposal:** a super admin can take back another admin's accept there, with a reason; and an admin who cannot
  take another step on it (their own ask to put a change back or to put an amount right, or one for another admin) can turn it down. Both
  were only on the page's cards. "Confirm on its card" is gone: Confirm asks for the reason on the row, as before.

## [2.93.0] - 2026-12-26

**Fewer money tools: one tool for each job** (release 5 of the owner's order of 26 Dec 2026; the owner: "tools that do the same job? ...
use one"). The two-admin rules, reasons, tap-twice, caps and "Super admin confirms alone" are unchanged. No money sum changes, except
that bank interest can now be booked from its bank line. Members see nothing new.

### Changed
- **One "Put the amount right" button** on a confirmed payment (member page) and on a bank row whose amount differs. Less money in the
  bank than the payment counts: the admin says why, and a different full admin opens the bank line and confirms it in Approvals; it is
  made exactly as Claude's "Wrong amount" (the same payment, a difference entry in the ledger, money paid ahead less; R500 at most, R2,000
  a day, never the recorder or your own membership, put back the same way). It is not frozen when Claude's proposals are switched off.
  More money in the bank: the top-up, as before.
- **One "Money out" for bank statement lines**, money in included. A line of money in with no member (bank interest) is booked with
  Money out: a super admin asks, a different full admin approves. It lands in the ledger as other money in, tied to its bank line, so Bank
  vs app is right to the cent. "Bank interest" is a hint in Checks; "Money out" (no member) is on the bank row. Claude may suggest only
  the bank's own interest lines, up to R100. Record other money is for money that is not on a bank statement. Claude's old "Not in the
  books yet" proposals can still be decided until 24 Jan 2027.
- **Withdraw is in the Reject dialog**: "I recorded this by mistake" (only the admin who recorded it; the member sees nothing; the bank
  line is freed). Its own rules stay.
- **One "Bring it back" button** on an undone payment: it restores one undone as a copy (a super admin asks, a different full admin
  approves) or re-opens it for a check, whichever fits.
- **Cash paid in together** is no longer on Money (none was ever made). Old records still open.
- **To do: one "Talk to them today" row** with Remind today, On hold: talk to them, and a door to Reference reminders. Every mark and
  WhatsApp link stays.

### Fixed (the review of #366)
- Put the amount right (less) is a person's ask, not Claude's: the super admin Claude works for may confirm one another admin asked
  (every other confirm rule holds), and its log lines say "amount fix", never Claude. Its accept is not taken back (it would hold the
  payment); the admin who asked turns it down instead.
- Record other money refuses money in that Money out already booked from its bank line (the same amount, 3 days or less away), when it
  is recorded and when it is confirmed. The other order was already refused.
- Bring it back on a Bank and fixes row: a full admin re-opens an undone payment from there; only an undone copy needs a super admin.

## [2.92.9] - 2026-12-26

**Claude's seen marks never confirmed alone** (the owner's decision of 26 Dec 2026: "seen marks always need a second admin"), and the
review of #364. Admins only; members see nothing new. No money calculation, limit or other rule changed.

### Changed
- **"Super admin confirms alone" no longer covers Claude's "seen in the bank" marks.** On a confirmed payment one full admin accepts the
  mark and a different full admin confirms it, whether the setting is on or off: the admin who accepted it, and the admin Claude works
  for, never confirm it. It is in the settings' "Always two people" list. Marks a super admin confirmed alone in 2.92.6 still count.
- **Never your own membership, on a payment still waiting for a check too.** Saying Yes to Claude's mark there is still one admin, but
  never the admin whose own membership it is.
- **A mark accepted, then its payment undone and re-opened:** the accept stays on the mark, so the Yes on the re-opened payment is the
  second admin's: never the admin who accepted it, and never the admin Claude works for.
- **Approvals says why a seen mark waits for someone else** on its row, in the same words as when it is opened (you accepted it, Claude
  works for you, or your own membership), instead of "Asked by you".
- **The bank check's what to do** names Approvals' buttons: Accept, then Confirm by a different full admin, on a confirmed payment; Yes
  on a payment still waiting for a check.

### Tests
- `unit/robotseen`: the setting on refuses the accepter and the admin Claude works for (a second super admin too), own membership on a
  waiting payment, an accepted mark on a re-opened payment; `unit/bankr2`: a "Reject (recorded twice)" asked before 2.92.6 is refused at
  approve and nothing is made; `unit/alone`, `unit/aprows`, `unit/checklines`.

## [2.92.8] - 2026-12-26

**The old deposits list: close and retire** (the owner, 26 Dec 2026). The 38 bank deposits typed in by hand from 15 to 23 Nov are the
same money as lines of the saved statement, which Say who paid already shows: two lists of one money. Admin screens and server; no rule,
limit or sum changed, no money moves. Members see nothing new.

### Added
- **Old deposits: find the bank line**, on This statement under Say who paid (only while some are open; its count and amount on the group).
  One row per open deposit, with one thing to do: a **certain** line gets "Link to this line"; a few **possible** lines are ticked from a
  short list (or "None of these: set it aside"); **none** gets "Set aside" with a reason. The app finds the lines by amount to the cent,
  within 3 days, and the same BP number, name or day (`lib/olddeposits.js`, pure). A line already used (a payment, a note, a deposit, money
  added by hand, a payment moved off it) is never suggested, and is shown on the row ("Used already: P-0123"). A deposit is never
  "certain" when a used line fits it as well: it may be money recorded already.
- **Linking closes the deposit and nothing else** (`adminOldDepositLink`): the deposit is "on statement" with the line it is, the line
  stays in Say who paid, where it is recorded for the member and a different admin confirms it, as any line. No payment, no ledger entry;
  Bank vs app adds up the same to the cent. Who may: one full admin, never Claude, as Link to member and Set aside on the old list.
  Set aside is the old call, with one more refusal (below).
- **Never set aside a deposit that is a free bank line** of its exact date and amount: This statement would count that line as dealt
  with and its money would not be recorded. The row then says to record that line in Say who paid first; the server refuses it too
  (`adminDepositAssign`), whatever the page shows.

### Changed
- An open deposit no longer stops recording its line from the statement once it is linked ("Same date and amount…").
  A linked deposit never changes which line another deposit is (the matching by date and amount is the same as while it was open).
- Checks on all records: the old Bank deposits box is a row ("Find their bank lines", the count, opening them on This statement) and a
  Closed fold (what happened to each, by whom and when). Old links to Bank deposits open the new rows. Money's Bank and fixes row says
  "3 old deposits to close".

### Removed
- **Add a deposit** (`adminDepositAdd`): every statement line is kept since 2.56.0, so nothing is typed by hand any more.
## [2.92.6] - 2026-12-26

**Checks made simple** (release 3 of the owner's order of 26 Dec 2026; he found the check drop-downs "too information centric... the way
it's displayed is tedious"). The 14 nightly checks are unchanged; no rule, limit or money calculation changed, apart from one small read
on the server, "Reject (recorded twice)" taken out, and Claude's seen marks needing a second admin (the owner's decisions). Members see
nothing new.

### Changed
- **The checks as 6 lines.** Checks on all records shows the 14 nightly checks as 6 lines: the ledger, credit, paid marks have money
  (contributions, joining fees and what a contribution collected), family payments add up (paid to families, part payments), bank and
  ledger, and confirmed payments in the bank. The five quiet checks (one contribution per request, stopped contributions, Help to finish,
  early help, bank lines Claude set aside) keep running every night and show only when they fail.
- **A line that failed, closed:** what is wrong in 8 words or fewer ("Confirmed, but no bank line", "Bank and ledger R1,192.90
  apart"), the count, the amount and one button that lands on the thing ("Find them" opens the statement at its group; one member opens
  that member; several: "See the 3"). **Opened:** one line per thing found, each with its own button; its facts behind a small "Facts"
  tap; at most one grey line of 15 words or fewer; what to do in full, folded. **Passed:** one closed line, "11 of 14 fine".
- **The Nightly check page is folded into Checks on all records.** Its head says when it last ran, with Run it now (at most every 5
  minutes, as before). To do's line and Money's row are one entry, "Checks", and open the page at the failing line. The old `nightcheck`
  name, "Run the money check now" and old links open it.
- **Approvals is the one place for a yes.** Claude's "seen in the bank" marks (in a two-admin section: Accept, then a different full admin
  Confirms; Not seen) and other money waiting for a second admin (Confirm, or Reject with a reason; a different full admin, or a super admin alone when that is on)
  are rows in Approvals and counted in its number. The money ledger still lists other money waiting, with a link to Approvals.
- **Other tools** (rebuild the member list, check unpaid now, part payments, credit history), the bank line keys and the old one-tap ties
  are a fold at the end of Checks on all records, "Other tools (super admin)". More no longer lists Other tools; the old name opens the fold.
- The repairs "Credit used, but no Used for line" and "Support holds after a restore" did their work: their rows are hidden (the server
  keeps them, and anything of theirs waiting stays in Approvals).
- Approvals titles say "ledger", not "books".

### Removed
- **"Reject (recorded twice)"** on money out in the app but not in the bank (the owner's decision of 26 Dec 2026). Undo M-… on the money
  ledger (a different full admin approves) is the one way to take other money back; "Undo it in the ledger" is there instead. Correct (to
  a bank line's amount) stays. An old reject already made still reads in the ledger; one still waiting is refused when approved.

### Changed (server): Claude's seen marks need a second admin
- The owner's decision of 26 Dec 2026. Claude's "seen in the bank" mark on a **confirmed** payment now counts (for the payout cap, the
  nightly bank list and the money check) only after one full admin accepts it and a **different** full admin confirms it, like Claude's
  proposals: never the admin who accepted, never the admin Claude works for, never about their own membership; while "Super admin confirms
  alone" is on, a super admin passes the first two (kept on the mark and in the log as confirmed alone). `adminSeenDecide` takes
  `step: 'accept' | 'confirm'` and refuses a Yes without the right step. Not seen stays one admin. A mark on a payment still waiting for its
  check stays one admin (the payment needs its own second admin). Marks confirmed before this release still count. A person
  cannot mark a payment seen instead (refused since 2.92.4).

### Added (server)
- `adminWaitingMoney` (full admins; read only; Claude refused): Claude's seen marks waiting for a person (one filtered read) and other
  money waiting, with counts, for Approvals' rows; each mark says its step, who accepted it, and why this admin cannot take the next step.

## [2.92.4] - 2026-12-26

**One statement, one list** (release 4 of the owner's order of 26 Dec 2026). Admins only; members see nothing new. No rule, limit or
money calculation changed, apart from removing "Save this check" (the owner's decision). The statement's total is the same, to the cent.

### Changed
- **This statement is the one list of a bank statement.** Its 18 groups are now 6 action groups, in the order they are worked: Confirm,
  Say who paid, Match, Put right, Money out, and Explained (folded). Every row keeps its own buttons (Record, Split, Park, Note, Restore,
  Reject, Correct, Use bank date, Untie, Put back, Ask Claude), with the same reasons, tap-twice steps and warnings. The groups still add
  up to the gap, to the cent.
- **What only the line by line check had is in This statement now**, for every saved statement (not only right after an upload):
  "Paid twice?" (the joining fee again, when it is paid already) and "Odd amount" on Say who paid lines; "2 lines, one payment" on a Match
  line that adds up to one payment; and "Add a note" (was "Dealt with…") on a line to record, a payer not known and a payment not in the
  bank, with "Take the note off" under Explained. A note moves no money and is never bank proof.
- **Totals and Excel** (under the list) shows the totals of the statement chosen (joining fees and contributions, bank against the app,
  since going live, contributions and money paid ahead) and downloads every line of it for Excel, in the 6 group names. A file that could
  not be kept shows what to do, with its totals and work list from the file (nothing saved).
- **Old names still work.** Links to the money check, the line by line check, and the old group names (find, undone, twice, again) open
  the right group, and Back works.

### Removed
- **"Save this check."** Bank proof for a confirmed payment comes only from a tie: two admins, or the app when it is certain. A person can
  no longer mark payments as seen (the server refuses it). Marks already saved stay and still count where they counted (family payment
  amounts, the nightly check). Claude's marks still wait for a person's Yes.
- **A person naming a payment on a bank line outside a tie.** The server now refuses it (it was "Save this check"'s way in), refuses a
  payment on an app payment's line for everyone, never writes a note over a tie, a booking or a link, and "Take the note off" removes
  a note only: anything else needs Put back (two admins).
- **The line by line check's duplicate list:** its groups, Record all, Tick all and "Dealt with N ticked…". Each line is in This statement.

## [2.92.3] - 2026-12-26

**Tidier admin screens, part 2: the member page fix picker** (release 6 of the owner's order of 26 Dec 2026; the UX review's item 9).
Screens only: no rule, limit, sum or server call changed. Members see nothing new.

### Changed
- **What is wrong first.** On a member's page, Super admin > Fix a payment now asks "What is wrong with P-…?" with one list: Wrong paid
  date, Proof missing or wrong, On the wrong bank line, Should not have been confirmed, Counted wrongly, Undone or rejected by mistake,
  Wrong amount, or Not sure: ask Claude. Only the tool for that case shows. "Show all
  tools" at the bottom shows every tool, as before. The nine stacked tools and the "Do it by hand instead" fold are gone.
- **The reason is filled in.** The case's words go in "Why (kept in the log)"; the admin can change them. Suggested reasons for that
  case show as chips above the box (from the reasons lists). A reason is still needed for every fix and is kept in the log.
- **Top up from the same place.** "Wrong amount" also shows "Top up this payment", the same ask as under the payment (a different
  full admin confirms it).
- **A greyed button says why**, in one line under it, also for Top up ("Only for a confirmed payment.").
- Every tool keeps its rules: super admins only, a reason, tap twice where it was, and a different admin approves where it did.

## [2.91.9] - 2026-12-26

**Quick wins on the admin money pages** (release 1 of the owner's order of 26 Dec 2026: quick wins, then the warm look, then checks made
simple). Screens only: no rule, limit, sum or server call changed. Members see nothing new.

### Changed
- **One Approvals door and one number.** To do's Approvals line and Money's Approvals row show the same number as the Approvals page's
  For me tab, with "3 with other admins" under it. The separate "Needs your approval" and "With another admin" rows on To do are gone:
  they opened the same page. If the inbox cannot be read, they show as before. Old links (Needs your approval, Confirm with one tap) still
  open Approvals.
- **One title per check.** The Nightly check page uses the same titles as Checks on all records ("Payments not seen in the bank", not
  "Confirmed payments seen in the bank · 2 found").
- **Buttons land on the thing.** A check's button sits above what it found: "Open the statement" opens This statement at "In the app, not
  in the bank"; a check about one member opens that member ("Open BP-0102"; with several, their BP numbers are the buttons); "Confirm it
  in To do" opens Payments to check with that payment's card open.
- **A check's fold is shorter.** No "What happens", "About this fix" or "Tap a line to see its facts"; one "How this works" at the bottom of
  Checks on all records.
- **Bank: amounts in words.** Each closed group says what it does to the gap ("in the bank only", "in the app only", "out in the bank
  only"), with the amount unsigned and no R0.00. Under the headline: "Bank R… · App R… · R… apart". Money's Bank and fixes row says its gap
  is from the last nightly check and which statement.
- **Totals and Excel.** The line by line fold under This statement is called "Totals and Excel" and has no upload button of its own (the
  one upload is at the top). Its words: "Since going live", "Balance when the society went live", "Contributions and money paid ahead", "Paid straight to
  contributions" (no more "cover", "claim", "advance" or "calls"). "Save this check" stays for now.
- **Today's page names.** Old directions are put right: "use Bank lines", "Fix the money, Money out", "Bank vs app", "To do, Needs your
  approval" and "Approvals (To do)" now name Bank and fixes, Checks on all records and Approvals; "at the top of this page" is gone from
  Checks on all records.
- **A greyed fix says why.** On a member's page, Super admin, Fix a payment: each button that is off says why in one line ("Only for a
  confirmed payment.").
- **The screen counter** counts every screen of today (Bank and fixes, Approvals, Claude's proposals, the Nightly check, Families to pay,
  This week, Society settings, App health and the others; on the member side My details, Payment history, the buddy page and the pay link page), so
  the next look at what is used has real numbers.

## [2.91.8] - 2026-12-26

**Server clean-up: unused actions taken out** (the owner, 26 Dec 2026: cut what is not used; the feature audit, section 5).
Nobody notices anything: no page, no tool and not Claude called these. No rule, limit, check or record changed, and nothing in the
database was touched. Every record these actions once made is kept and read as before.

### Removed
- `adminUsage`, the old "How the app is doing" numbers (Insights and This week replaced it). Its tests now ask Insights.
- `adminIdeaAdd`, `adminIdeas`, `adminIdeaSet` and `ideas.js`, the admins' suggestion box (its screen went in 2.9.0; no idea was ever
  saved).
- `adminSendList`, `adminSendInvite`, `adminMarkSent`, the WhatsApp work lists (their screen went in 2.9.0). Sign-in links and invites
  work as before: the invite when a member is added, and "Send sign-in link" on a member's card.
- One-offs that have run: `adminLedgerCredits` (money added as credit, 1 Dec; its button went in 2.32.0), `adminPayerBackfill`
  (19 Dec) and `adminRebuildHolds` with `holds.js` (16 Dec). The ledger entries, payer suggestions and past holds they made stay.
- `adminFlagReview`: warnings have been read only since 2.34.0. What admins said about a warning before is still shown.
- `/api/migrate`, the import from the old Google Sheets app (off since 2.29.0), with its server settings (`FIRST_MIGRATORS`,
  `MIGRATE_ON`, `MIGRATE_CLIENT_IDS`; those Supabase secrets are no longer read and can be deleted). The nightly backup and slip
  archive are unchanged.
- Kept on purpose: the one-time repairs `adminUsedLineRepair`, `adminHoldChainRepair`, `adminLedgerBackfill` and `adminBankKeys`
  (they wait for the clean-up to finish), and `adminEarlySuggest` and `adminPayerSuggest` (Claude uses them).
- The admin page's unused `rebuildText` (Past holds) and a comment about `adminLedgerCredits`. `tools/old-app/migrate.gs` says it no
  longer works.

### Fixed (the review of #357, before merge)
- `adminpayers.js` keeps its `HttpsError` import: without it, an own-name payer link refused while it is saved (another admin decided
  it first) would have thrown instead of staying a suggestion. A unit test covers it. An `eslint no-undef` run over every server file
  finds nothing new compared with 2.91.1; the unused `levelOfRow` import in `usage.js` is gone.
- A unit test keeps the old crd-… ledger entries covered: they count in the totals and are never reported as extra.

## [2.91.7] - 2026-12-26

**One tool for each job: Claude's duplicate proposals retired** (the owner, 26 Dec 2026: "tools that do the same job? ... use one").
Admins only; members see nothing new. No rule, limit or two-admin check changed. Saved switches are not changed, but a switch saved for
one of the kinds below is no longer used: the main switch of Claude's proposals still freezes everything waiting, and only it (an old
one is never stuck because its own switch was off).

### Removed
- Claude no longer proposes these. Each did a job one of the app's own tools already does, and they were never or hardly used:
  - **Top up a confirmed payment to its bank line** (none was ever made): Claude suggests a top-up on the payment instead, and an admin
    asks for it with Top up, as before.
  - **Undo a payment whose money is inside another payment** (none made): undo it as counted twice, as before.
  - **Take a payment off its second bank line** (none made): Put back on This statement.
  - **Turn down a payment waiting for its check**: Reject in To do, with the same reasons the member reads.
  - **Book a bank line that is not a member's payment** (bank interest): Record other money (More), or Money out for charges.
  - The few of these last two that Claude made before can still be read, accepted, confirmed or turned down, and put back within their
    30 days, until 24 Jan 2027.
- The switch list in Claude's proposals now shows only the kinds Claude may still propose: set the amount, remove a waiting copy, tie
  money added by hand, set the method, move a payment to its own bank line, and set the paid date. This week no longer counts the
  retired ones.
## [2.91.6] - 2026-12-26

**The warm look ("Warm hands")** (the owner's decisions of 26 Dec 2026: the warm look on the admin and member sites, a new
Evening look by choice, bead icons lead). Only how the pages look: no rule, amount, check, server step or flow changed.

### Changed
- **Warm paper, softer text.** Shweshwe (the default) has warm paper and cards, softer dark text, warm lines and slightly rounder
  cards. Night is gentler (warm dark blue, not black; softer white text). Shweshwe gold, Indigo and Night ember keep their colours.
  **Big and clear is untouched**: every new rule skips it.
- **Admin pages:** a slimmer header, cards with a hairline and a soft shadow, more room between rows, soft tabs and chips, bolder
  amounts, quiet secondary buttons. The bottom menu has a warm pill behind the chosen item and three small beads under it.
- **Bead icons lead on To do:** Approvals, Remind today (each contribution), the money check and the backup line now have bead icons
  like the other tiles. Count badges are gold beads (not on family, death, hold or warning counts, which keep their colours).
  Small bead dots before the section headings on To do and More, a bead string on "Next thing to do" (not when it is about a
  family, a death or a hold), a ring of beads round an empty list's tick, three beads while a list loads, and a soft glow on
  "All done". Never on money rows, forms, warnings, deaths, families, name holds, on hold or rejections.
- **One set of line icons** (Lucide, a little bolder) for both sites, made by `ui.js`; the second copy in each `index.html` is gone.
  Drawn icons in place of typed ✓ ✗ ⚠ › on admin pages (More, family rows, buttons that go on, checks, warnings).
- **Friendlier empty lines (admins only):** "Nothing waiting for you. Well done.", "Every payment is checked. Siyabonga.",
  "Nothing to fix. Nice work.", "Go and rest." under All done, and Find says "No one by that name. Try the BP number."
- **Secret codes and PINs** show as round gold dots while typed (both sites).
- **Members:** the same warm paper and softer Night; bolder amounts on Home and Pay. The quiet Home for a grieving family is unchanged.
- Movement (the bead loader, the ring, the glow) only runs when the phone allows motion.

### Added
- **Evening**, a new look in Colours and writing (admins and members): warm, dim paper for after sunset, for eyes that find dark
  screens hard. The server accepts it as a saved look. Member word for it in zu, xh, st and tn (drafts for the translator).
- Contrast tests for the new colour pairs in every look, and a test that every warm-look rule skips Big and clear and only moves
  when motion is allowed.

## [2.91.2] - 2026-12-26

**Tidier admin screens (part A)** (the owner's plan of 26 Dec 2026, from the review of every feature: "quick wins, look, checks").
Screens only: no rule, money or server change, every tool is still there with the same buttons, reasons and two-admin steps, and
each is for the same admins as before. Members see nothing new.

### Changed
- **The member page: 6 folds in view, the rest in one.** Record a payment, Add people, Support holds, Edit details, Help them sign in
  and Report a death are in view, in that order. Everything else is under one fold, **More for this member**: Credit (correct), Credit
  history, ID number, Their own pay link, Rules and privacy, Removed from the list, Marked as left by mistake, Bring back, Mark as left,
  Extra time and Give back credit. For a member who left with credit to give back, that fold is open by itself. Paid by, Claude's
  warnings and the Super admin fold are where they were.
- **More: 14 items became 11.** **Member notice**, **Help number** and **Loading picture** (it was in Colours and writing) are the first
  part of **Society settings**, "For members". Every admin now opens Society settings and sees what they may change: the notice (every
  admin), the help number (full admins), the loading picture and the society's rules and switches (super admins), as before.
  **Errors and slow calls** and **Storage and backups** are one page, **App health** (super admins and the owner; storage for super
  admins only), each part read only when it is opened. Other tools stays where it is for now.
- **This week: four numbers first**: money in, payments waiting, on hold, and sign-in problems (the share of sign-ins this week that
  did not work). Then the summary with Share and Copy, and the folds as before. The owner's numbers (sign-ins, funnels, most used
  screens, admin workload, busy hours, top refusals) moved from This week to **App health, How the app is used** (the owner, as before).
- Old links and Back still land on the right place: Member notice and Help number open Society settings at that part; Errors and
  slow calls, Storage and backups and the old Problems and Insights open App health at that part.

## [2.91.1] - 2026-12-26

**Undo other money, and reject several payments at once** (the owner, 26 Dec 2026: "build undo for other money and bulk reject").
Admins only; members see nothing new: a rejected payment shows the same short reason as before. The rows look like the
rows of the new Approvals page (2.91.0).

### Added
- **Undo M-…** on a confirmed row of other money in the Money ledger (full admins). It asks why (3 to 160 letters, no phone, ID or
  account numbers) and a different full admin approves it in Approvals. While "Super admin confirms alone" is on, a
  super admin may ask and then approve it themselves, as for undoing a payment. Claude can never ask, approve or make it.
  - Approved, in one save: the entry is read again and must still be confirmed. It is kept, marked undone with who, when and why
    (never deleted), and a new ledger entry takes its money back out, on the entry's own day (as a correction in Bank and fixes is), so
    that month, the nightly checks and Bank and fixes see it as if it never moved. The activity log keeps the M number, the amount and
    the reason.
  - Not possible for money booked from a bank line by Claude's proposal (put it back from that proposal: that frees the line in the same
    save), for money corrected in Bank and fixes (put it right there), or for a booking already put back. The safe choice: no bank line
    is ever left pointing at money that is gone, and no line is freed here.
  - Money out that a saved bank line matches by amount and date: the reason box and the approval row say so ("This explains bank line
    on 3 Dec 2026 R400. After the undo it shows as money out not in the app."). Money out that is the sum of several bank lines is
    not undone here: look at those lines in Bank and fixes first. If the matched lines change between the ask and the approval, it is
    refused: turn it down and ask again.
  - The approval row says what is undone: the M number, money in or out, the day, the amount and what it was for (never who recorded it).
  - In the ledger, the entry that takes money in back out is not green.
- **Reject several**, under the list in To do, Payments to check (full admins): tick payments, choose the one reason the member reads ("Counted twice",
  ...), add a note for the admins if you like, and tap "Reject ticked". At most 25 a tap. Each payment is rejected on its own, exactly as
  its own Reject: its own save and log line, the member's reason, and holds and money paid ahead worked out the same. One that its own
  Reject would refuse (another admin is checking it, or it was already decided) says why on its row; the others go on. The server stops
  before its time runs out and the page sends the rest, as Approvals does; if the connection is lost, To do is read again and the page
  says how many were really rejected.
- The same in Possible doubles, for the waiting copy of a pair whose other payment is confirmed ("Same money as P-…", as its own Reject
  there). A pair where both wait stays one by one, and so does a pair that may be two real payments: each has its own bank line,
  Claude's note says both are real, or they are two different members' payments.

## [2.91.0] - 2026-12-26

**One Approvals page.** Admins only; members see nothing new. No rule, limit or server call changed, and nothing about who may accept
or confirm. Old links and the Back button still work.

### Changed
- **Approvals** has three tabs: **For me**, **With others** and **Done**. It brings together what was on Approvals, Needs your
  approval, Confirm with one tap and With another admin, each thing once.
  - For me is in four parts, never mixed: Families, Moves money (open each one first), No money moves, and One admin is enough.
  - A **family payment** is only a link to its full card in Families to pay. It has no tick box and no approve button on Approvals:
    it is approved on its card, always by two people.
  - Each row says what is wrong first ("Wrong amount: R100 to R75"), the amount on the right, then the member and the number in grey.
    Tap it to open it in place: the slip, the bank line and its buttons. A row that moves money is opened before it can be ticked.
  - The bar with Accept, Confirm and Turn down shows only when something is ticked. "Show these on the rows", one reason for a batch,
    "Tick the stuck ones", "Tick the ones you accepted", Dismiss and every warning work as before.
  - Under the tabs, "N waiting · N you can accept · N you can confirm"; over each kind, "N to accept · N waiting for a second admin".
  - A row alone of its kind that moves no money has its buttons on the row (Accept, "Show it here", then Confirm, Turn down): no
    extra tap to open it.
  - With others: what you asked for or accepted, waiting for a different admin. Done: what you decided on this visit, with links to
    the activity log and Claude's history.
- "Needs your approval", "Confirm with one tap" (More) and "With another admin" (To do) open Approvals at that part.
- The money ledger, Reference reminders and Record a payment use the same rows: the name or what it is first, the numbers in grey.
- Claude's proposals: Back goes to Approvals.
- To do and More count an undo of Claude's copies with the fixes that need a second admin, as Approvals and its card show it.

## [2.90.0] - 2026-12-26

**Money in four parts, and one page for the bank and the fixes.** Admins only; members see nothing new. No rule, limit or calculation
changed, and nothing about who may confirm. Old links and the Back button still work.

### Changed
- **Money** has four parts: Money in, Families, Bank and fixes, Books. Each open contribution is one line (how many paid, the amount, the
  day it is due); tap it for its full card, with the bead cloth and every button. "Who pays for whom" (was Payers) and "Cash paid in
  together" (cash batches) have their own buttons there.
- **Bank and fixes** is one page for what were Bank vs app, Check the bank statement and Fix the money (which was in More).
  - **This statement**: what is in the bank and not in the app, by what you must do ("Say who paid", "Match to a payment"...). Each part
    shows how many and how much; tap it for its lines, and a line for its facts and buttons. The parts always add up to the gap, to the cent.
  - **Checks on all records**: the nightly checks, the repairs, payments smaller than their bank line, Claude's flags and money not linked
    to a member. Never added to the statement's total.
- **One upload** for the statement, the PDF or the CSV. It is checked line by line and its lines are kept at once. "Save this check" is
  still a tap of its own.
- The numbers say what they count: "2 nightly checks to look at" on Money, "15 to look at in this statement" on the page.

### Fixed
- Recording one ticked bank line opened its form but also said something went wrong.

## [2.89.1] - 2026-12-26

Fixes from the independent review of 2.89.0. Admins only; members see nothing new.

### Security
- **Nobody takes their own BP number off to confirm something about themselves.** When an admin clears or changes the BP number on their own
  admin record, the app keeps the earlier one (on the server only, never sent to a page): it still counts as their own membership for every
  "never your own membership" check, and "I am not a member" cannot be ticked while it is kept. A different society owner who clears the
  number lets it go.
- **Undoing a payment recorded twice** checks again, in the save, that Claude still suggests the same thing you agreed to: the same step, the
  same other payment and the same accept. If not, it says "changed a moment ago" and does nothing.

### Changed
- To do's door for credit to pay back gets only the BP number and the amount from the server (full admins), not the member's record. It
  shows the amount.
- The setting's "How this works" says that on To do a payment recorded twice is undone in one press, and that everywhere else you accept or
  ask first, then open and confirm.

### Fixed
- A pair you decided "Both are real" is no longer in Approvals either, so To do does not say "counted below" for it.

## [2.89.0] - 2026-12-26

**One confirmer, or two normal admins** (the owner's decision of 26 Dec 2026: "super admin can do it alone.. or two normal admins... for
now", "for all money and app related"; "once done and everything is clean.. two admins"). Admins only; members see nothing new.

### Added
- **Super admin confirms alone** (More > Society settings). It is **off** until a super admin switches it on, with a reason; only a super
  admin can change it, never Claude, and no code switches it on. While it is on, a super admin can confirm alone what otherwise needs a
  different full admin: payments to check (also ones they recorded, and top-ups), Claude's proposals, everything in Approvals, fixes
  waiting for a second admin, cellphone changes, other money in or out (M- numbers), and paying back the credit of a member who left. The
  typed reason of 2.85.2 and 2.88.6 is not asked while it is on. Everyone else still needs two different full admins. While it is off,
  nothing is different from before.
- **Their own membership first.** It cannot be switched on until the super admin's own BP number is filled in (on the same screen, saved as
  under Admins and PINs), or they tick in the same step that they are not a member of this society, which is kept on their admin record and
  logged. Without one of the two the app could not stop them confirming something about their own membership. If the BP number is cleared
  later, they need a second admin again at once. The server checks all of this.
- It is still two steps: accept or ask, then open and confirm (on To do, a payment recorded twice is undone in one press). Nobody confirms anything about their own membership, a row that moves money
  is opened first, and the R500, the R2,000 a day, the batch limits and the 7 days all stay. Claude still confirms nothing.
- Every confirm that needed the setting is kept on the record (who and when) and says "confirmed alone by a super admin" in the log.
- **Always two people, also while it is on:** approving and paying a family, death reports and name holds, changes to family lists, the next
  of kin taking over, paying a family more than the bank has shown, stopping an approved request, and who is an admin.

### Changed
- **Payments recorded twice** (To do) need two different full admins, as in Approvals (one was enough since 2.34.0). The first press accepts
  and undoes nothing; a different full admin's press undoes. Each card and the button say what the press will do, and an accept in one place
  shows in the other. A super admin undoes at once while the new setting is on. The server checks it for every way in.
- The warnings about who can still confirm, and the counts of what waits for you, follow the setting.
- **To do counts each waiting thing once** (step 1 of the money pages plan). A fix sent from Approvals, a top-up to confirm and a payment
  recorded twice were counted on the Approvals line and again in the lists below it; the line now leaves them out and says how many are
  counted below. A pair Claude says is recorded twice is no longer counted in Possible doubles too (its card stays there), and a main member
  who passed away is not counted again once the next of kin's takeover waits for approval. The number on the To do button follows.
- **Doors on To do** to approvals that were only on their own page, for full admins, only while something waits: a family's payments to stop,
  restart or finish (opens the request on Families to pay), and credit to pay back to a member who left (opens the member's page). They
  only open the page; nothing is approved from them and they are not counted.

## [2.88.10] - 2026-12-26

**Take back your accept, hardened** (the security review of #350, 2.88.9; under the owner's standing "build and merge all strong
improvements that are necessary"). Admins only; members see nothing new. No money rule changed: every two-admin rule still holds.

### Fixed
- Since an accept can be taken back, one of Claude's proposals can stay "accepted" while its accept changes (taken back and accepted
  again, by the same admin or another). Confirming now uses the accept read in its own save (who asked for the change, and the log line
  "Accepted by …"), and when it is not the accept the confirm checked (who may confirm, the super admin's override), nothing is made:
  "Q-… changed since you opened it: its accept was taken back or it was decided. Nothing changed. Open it again."
- Opening the slip, a bank line or the bank statement of a proposal is checked again in its save: it must still wait (or still be the
  top-up it asked, in To do), and an opening made while it was accepted is kept only for that same accept. An opening that would land
  after a take-back (which clears every opening) is not kept, and says it changed.
- The test of 2.88.9's take-back end to end also checks that the row's openings in Approvals are cleared.

## [2.88.9] - 2026-12-26

**Take back your accept, and mark an admin away** (under the owner's standing "build and merge all strong improvements that are
necessary": 18 rows are stuck live). Admins only; members see nothing new. No money rule changed: every two-admin rule still holds.
At 07:07 UTC on 26 Dec 2026 the owner accepted Q-0150 to Q-0167 himself, about payments the second admin recorded. Then only the
third admin could confirm them, and he is away for days; the warning was only amber ("Only one other admin can confirm this") because
he counted. It was the second time, and the only way out was to turn each down on its card and have Claude propose it again.

### Added
- **Take back my accept** (Claude's proposals only). The admin who accepted a proposal that is still waiting for its second admin (not
  being confirmed, not confirmed, not turned down) can take the accept back: it goes back to "Waiting for a first admin", and any full
  admin may accept it again, the second admin too. A super admin can also take back another admin's accept, with a reason of at least
  10 letters (never a cellphone, ID or account number). Never Claude. The server checks it again in the save, clears the accept and
  every opening kept for it (so the next second admin opens the slip and the bank line again), keeps a short history on the proposal
  and logs "Took back their accept" with the Q number. That history is never sent to a page or to Claude (a page gets a count only),
  and a take-back never counts against Claude (it is not a turn-down). A put-back keeps Not right only.
  - In To do > Approvals, each row you accepted has a tick for this only, and its group has "Tick the ones you accepted (N)"; "Take back
    my accept" sends them in the usual batches (25 a call, the same time budget). Tick all, Accept, Confirm and Turn down leave them
    out. A row of yours that nobody else can confirm says "No other admin can confirm it now. Take back your accept, so another admin
    can accept it."
  - On the proposal's card (More > Fix the money > Claude's proposals): "Take back my accept", or for a super admin "Take back this
    accept" with the reason.
- **Mark an admin away** (More > Admins and PINs, where the owner manages admins; a super admin only). Choose a full admin and the last day they are away (today to 30 days
  ahead); "Back now" ends it at once, and it ends by itself after that day. While marked, Claude's proposals do not count them as an
  admin who can confirm (the warnings before accepting, and "stuck"), so the warnings say how it really is: the owner would have seen
  red, "Nobody else can confirm this if you accept it." It is only a count: an admin marked away still signs in and does everything
  as before. The admins page shows "(away until Mon, 28 Dec)"; Approvals shows only the numbers. Kept on the admin's record and
  logged ("Marked an admin away", "Marked an admin back"). Only a super admin sets it; no code ever does.

## [2.88.8] - 2026-12-26

**Approvals: drop a bank-line repair that can't go ahead, and "stuck" only when nobody can confirm** (under the owner's standing
"build and merge all strong improvements that are necessary"). Admins only; members see nothing new. No money rule changed.

### Added
- **Dismiss on Claude's bank line repairs** (To do > Approvals). The owner could not find a Dismiss for three move repairs the server
  refuses ("Nothing to ask for: no row is OK now"): repair rows never had one. Now a repair row that was refused (not "already done")
  has Dismiss, as every other group. It asks for one short reason, starting with "No longer needed: the bank line is already in order"
  (change it if you like), and drops the row the same way as Drop on More > Fix the money > Bank lines (`adminBankRepairDrop`): open
  rows only, a person (never Claude), a reason of at least 3 letters. "Dismiss the N that cannot go ahead" drops them all with one
  reason, each in its own save with its own log line ("Bank line repair dropped"), plus the usual Approvals line. Turn down with a chip
  still works on repair rows too. A row that only a super admin can accept keeps no Dismiss for other admins (a super admin deals with
  it). A row dropped already says "already done" (grey), on Fix the money too ("was already dropped").
- The reason for dropping a repair, on both pages, may not hold a cellphone, ID or account number (9 or more digits), as every other
  reason the log keeps from Approvals.

### Changed
- **"Stuck" only when nobody can confirm a proposal** (the coordinating session's brief of 26 Dec 2026, after 06:47 UTC: the second
  admin accepted 18 re-proposed rows, Q-0132 to Q-0149, for the owner to confirm with the super admin's override, and 33 seconds later
  turned all 18 down as Not sure, because 2.88.6's "Stuck?" note told her to). A row is stuck only when no admin can confirm it, not
  even a super admin with the override (the server now says so as a flag, `overridable`, never who). Only those get the Turn-down-only
  tick, "Tick the stuck ones" and the advice to turn it down. One admin, or a super admin with a reason, shows a grey note instead:
  "Waiting for the one admin who can confirm it.", "Waiting for a super admin to confirm it, with a reason." or both. The admin who
  accepted a row is never told to turn it down. The warning before accepting (2.88.5) counts the override as a way to confirm: amber,
  never red.

## [2.88.7] - 2026-12-25

**The override reason and the batch id, hardened** (the security review of #347, 2.88.6). Admins only; members see nothing new.

### Fixed
- A reason given as the super admin Claude works for may not hold a cellphone, ID or account number (9 or more digits) on any route
  now: the proposal's own card and a top-up in To do refuse it too, with the same words as the Approvals batch ("The reason may not hold
  a cellphone, ID or account number (9 or more digits)."). One check on the server (`proposals.js overrideBlock`, with `longNumber`
  moved there; `approvals.js` uses the same one), and the page says it before anything is sent.
- A batch's id that a page sends back with the rest of a batch is kept only when the server gave it to this admin, in this society,
  less than 15 minutes ago (signed with the server's own signing key, nothing new to set up). A made-up, old or other admin's id gets a
  new one, so a page can no longer put its rows in someone else's batch.
- No rule changes: B is still never who accepted it, who recorded it, or about their own membership, and an admin who is not a super
  admin has only the rows that need the override refused (new tests keep both).

## [2.88.6] - 2026-12-25

**A super admin can confirm a batch with one reason** (the owner's decision of 25 Dec 2026, "yes build the batch confirm with one
reason, merge when green"; it changes his "one at a time" rule for the super admin's override, 2.85.2, in this case only). The second
admin recorded the payments, so she accepts and the owner, the super admin Claude works for, confirms with the override. About 18 rows
waited for that, one card, one reason and one tick each. Admins only; members see nothing new.

### Added
- **Confirm several with one reason** (To do > Approvals): a row the super admin Claude works for can confirm only as that admin now
  has a tick ("Accepted by … · open and confirm (as the admin Claude works for)") and can be ticked with the others (Tick all takes it).
  Confirm asks once: "You confirm K of these as the super admin Claude works for, held responsible for each. The same reason is kept on
  every one.", with one reason box (at least 10 letters) and the tick "I confirm this myself and am responsible for it". Rows that need
  no override go through as usual in the same tap.
- The server checks the reason and the tick once a call, then each row on its own exactly as a single confirm: the override lifts only
  "Claude works for you", and only on a row it stops; B is still never who accepted it, never who recorded or added what it corrects,
  never about their own membership, still opens the slip and the bank line(s) first, and the caps, the switch and the checks in the save
  all hold. Each row keeps the reason, the tick and the batch's id (`confirmed.override`) and has its own log line; the batch has one
  more line with its Q numbers only. No reason, a short one, no tick, or a reason with a cellphone, ID or account number (9 or more
  digits) in it: those rows are refused with why, the others go through.
- At most 25 a call (the inbox's limit); no daily limit beyond the R500 and the R2,000 a day. A call that stops for time answers with
  the rest, which the page sends with the same reason and the same batch id. Claude can never send a reason. The card's own confirm
  (Claude's proposals) is unchanged: one at a time.
- **Stuck rows can be turned down together**: an accepted proposal that only one admin or nobody can confirm (2.88.5's count), and that
  you cannot confirm, has a tick for Turn down only. "Tick the stuck ones (N)" in its group ticks them (Tick all does not); Accept and
  Confirm leave them out with a short note ("17 stuck rows were left out: only Turn down takes them."). Any full admin, the same rule as
  Not right on the card. "Not sure" never counts against Claude.

### Changed
- The 2.88.5 warnings no longer say "one at a time": "Only a super admin can confirm this, with a reason, if you accept it."

## [2.88.5] - 2026-12-25

**Approvals says who can still confirm, before you accept** (the owner's decision of 25 Dec 2026, "yes build the warning"). The owner
accepted 17 of Claude's proposals about payments the second admin had recorded. The admin who accepts, the admin Claude works for and who
recorded what a proposal corrects can never confirm it, so only the third admin could, and nothing said so before he accepted. No rule
changed: every row is still checked by its own route.

### Added
- **A warning on each of Claude's proposals you can accept** (To do > Approvals), from the server's count of the other full admins who
  could confirm it if you accept it now (the same rules as Confirm: never who accepted it, never the admin Claude works for except a
  super admin with a reason, never who recorded or added what it corrects, never about their own membership):
  nobody: red, "Nobody else can confirm this if you accept it. Let another admin accept it instead."; only a super admin's override:
  amber, "Only a super admin can confirm this, one at a time with a reason, if you accept it. Better: let another admin accept it.";
  one admin: amber, "Only one other admin can confirm this if you accept it."; two or more: no warning.
- **A note on one already accepted** that only one admin or nobody can confirm (not shown to the admin who can): "Stuck? Only one admin
  can confirm this. If they cannot, turn it down as Not sure, so Claude can propose it again for another admin to accept." "Not sure"
  never counts against Claude (only "Wrong record" can switch a kind off).
- **Bulk Accept asks first** when any row it sends has a warning: "3 of these can be confirmed by only one admin (or nobody). Accept
  them anyway?", with "Accept all 10 anyway", "Leave those out" (unticks them and accepts the rest) and Cancel. Accept all asks too.
- The count goes to the page as a number and a flag only (`confirmers`, `onlyOverride`), never a name or an email. Claude reads the
  count only for proposals already accepted, so it can see one that is stuck. An admin record marked `active: false` does not count;
  there is no away or sick mark, so an admin who is away still counts.
- Cheap: the admin records are read once a call (they were already read to find the admin Claude works for) and the recorder facts the
  list already worked out for each row are reused.

## [2.88.4] - 2026-12-25

### Fixed
- **"Tick to confirm with others" lay over the Confirm button** on a proposal (More, Claude's proposals; the owner's screenshot of 25 Dec).
  The label shared its style name (`tick`) with the big green tick, so it was squeezed into a 56 px box. It now uses the app's usual tick
  box row, with the words on one line. The same mistake is fixed on the override tick and in the pop-up that asks before an action. How
  it looks only: no rule changed.

## [2.88.3] - 2026-12-25

**Bulk accept no longer runs out of time** (25 Dec 2026, 18:19 UTC: "Accept all" on 82 of Claude's "set the method" proposals; the
server stopped with "CPU Time exceeded" after saving 23 of the first 25, and the page said "0 of 82 accepted"). No rule is weaker: every
row is still checked by its own route, every check inside a save still reads its records itself, and the server's limits stay.

### Fixed
- **Each "set the method" accept costs about a seventh of what it did** (about 60 ms of the server's CPU a row, now about 8 ms, measured
  with invented records the size of the live ones). Every row worked out the old deposit id of all 946 bank lines again (a SHA-256 each);
  an id is now worked out once and kept (`banklines.depositId`).
- **A bulk decide stops before its time runs out** (`lib/budget.js`). After each row it checks the CPU used (the runtime's count, never
  more than the time passed) and the time passed, and stops at about 55% of the platform's 2 s of CPU (or 20 s), with room for the
  costliest row so far. It answers what it did (`doneKeys`, `notDone`), `stoppedForTime` and the keys it did not reach (`remaining`);
  the page sends those first in its next call, so one tap still sends every row. At least one row is always done.
- **After a call that failed, the page says what really happened.** It reads the inbox again and counts what was saved: "23 of 82
  accepted before the server stopped; 59 left. Tick them again and tap to send the rest." (or "before the connection was lost"). The
  rows done show their new state. When the inbox cannot be read either, it says some may be done and to open Approvals again.
- **A retry is harmless.** A proposal already accepted (or confirmed, or turned down) is skipped at once as "already done", shown neutral,
  never kept as a refusal or in the problems list; the log line says "already done: Q-…".
- Claude's proposals go 10 at a time from the page (the progress line moves more often on a phone); other rows keep 25.
- Why rows were not done is read and kept in one go (2.88.2 read each record twice and saved each row on its own).

### Changed
- **Proposals that move no money show their evidence on the row** (**the owner's decision of 25 Dec 2026**, "2nd admin has to open every
  single one? no bulk action?", then "yes build the first option"). For the second admin, each group of set the method, set the paid
  date and take a payment off its second bank line has "Show these on the rows (N)": one tap shows up to 25 rows' bank lines (account
  numbers masked, amount, date), the payment as it is now and the change. The server serves them (`adminApprovalOpen` op `inline`) and
  keeps each row it served as opened by that admin, on the proposal and with the row's version, exactly as Open does (its own line only
  when that line was served, the line it is on now only when that was; the bank lines read again in the save); so "Tick all" and Confirm
  take 25 at once. Nothing is kept as opened when the page loads. Which kinds may is the stored proposal's kind (`approvals.INLINE_KINDS`), never the page's; an unknown kind counts as
  money. A row whose bank line is not saved, tieHandMoney (it counts in the rand caps and decides whose money a line is), and every row
  that moves money (setAmount, topUp, removeCopy, moveToLine, undoInsideCopy, declinePending, bookBankLine, put-backs, undo suggestions,
  repairs, top-ups, ties) keep Open, one by one. A row that changed after it
  was shown says "changed since you opened it" at Confirm.
- **Their slips show on the row too** (**the owner's decision of 25 Dec 2026**, "show slips inline too"). For those kinds only, the
  payment's slip is served in the same tap as Open serves it (a link made for 10 minutes before the save, or its https Google Drive
  link): a picture shows small, loaded only when the row scrolls into view, and opens full size on tap; a PDF or a Drive slip is a link.
  The slip counts as opened only when its link was made, in the same save as the row's version; a slip that could not be served
  (including one moved to Drive with no Drive link) leaves that row not shown, with nothing kept for it (2.87.2's rule), and it keeps
  Open. Links never go in the log or errors/; the page puts only https links in a picture or a link. 25 signed links cost about 6–10 ms
  of CPU a call (measured), inside the same 25 a call and time budget.

## [2.88.2] - 2026-12-25

**Approvals: fixes from the owner's first use** (25 Dec 2026: "seems like a few issues", "so many errors", and "when something is
awaiting a second admin, can we hide the tick"). No rule is weaker: every row is still checked by its own route, the server's limits
stay, and every check inside a save still reads its records itself.

### Fixed
- **"Tick all" and "Accept all 82" were refused** ("At most 25 at a time"). The page now sends what is ticked in batches of the server's
  limits (25 accepted or turned down; Confirm at most 10 that change money and 25 in all), one after another, saying how far it is
  ("Accepting 26–50 of 82…"); each row done says Done at once. A batch that does not reach the server stops the run and the page says
  what was done (`web/admin/apbatch.js`).
- **Six top-ups were refused as a "Possible duplicate"** of a top-up asked a minute earlier in the same batch: the same member, the same
  R5 or R1, two payments, each from its own saved bank line. Two top-ups of two different payments, each asked from its own bank line
  with no line in common, are two monies (`rules.ownLineTopUps`, used by the duplicate warning, the second-payment check and the
  double stop). A top-up from a slip, or with no known line, is looked at as before. The seventh (a R5 already added by hand as money
  paid ahead) is a correct "Possible double": its row now says so and offers Dismiss instead of Accept.
- **A row the admin accepted showed "Confirm"**, and Confirm was refused. Each row now says where it stands for this admin (the server's
  `approvals.rowState`): "Accepted by you · waiting for a second admin" with no tick box; for another admin "Accepted by Thandi · open
  and confirm" with a tick for Confirm only; why this admin cannot take it; or why it was not done the last time. "Tick all" and
  "Accept all" take only rows that can go now. Group counts read "N to accept · N waiting for a second admin".
- **Slow bulk decides and page time-outs** (3–13 s a call; a statement timeout and "CPU time exceeded" while Claude's candidate runs
  read the same records). Whole-collection reads outside a save (saved bank lines, statement lines, deposits, live payments) are kept
  in the server's memory with the collection's stamp (`lib/kept.js`, `doc_stamp`): the next call reads the stamp only and reads again
  when anything changed, so the answer is always that of a fresh read. The rows of one decide are read in one round trip. The bank
  records of every payment are built once a run (`topup.tieIndex`), not once a payment.

### Changed
- **Why a row was not done is kept**: on the row (for 12 hours, for the admin refused, until the record changes), in the Approvals log
  line ("19 of 25 accepted · not: P-0564, P-0644 (Possible duplicate: …)", record numbers only, never an admin's name) and as a refusal
  in the problems list (errors/), one record a reason. On 25 Dec none of the owner's 20 red rows was in errors/.
- **After a batch, one tidy line** ("18 accepted · 7 not done") with a fold that lists each row not done and its reason. A reason that is
  expected and harmless (already done, waiting for a second admin, the suggestion is gone) is neutral, not red.
- **A repeat is refused with who did it**, everywhere a step waits for a second admin: a proposal or an undo suggestion ("Q-0001 was
  already accepted by Thandi: waiting for a second admin to confirm it"), a top-up ("already asked by Thandi, waiting for a second admin
  to confirm or reject it"), every fix asked of a second admin ("asked by you"), and a tie whose bank line or payment is already in a
  tie that waits (refused, and shown in Bank vs app with no tick box).
- **"Done · waiting for a second admin" where an action waits for someone else**: Payments smaller than their bank line (no Top up
  button while one waits), Bank vs app's likely ties, early help suggestions (no Mark while a mark waits), a death claim's first
  approval (no Approve for the admin who gave it), the fixes and cellphone changes an admin asked for, and a family payout an admin
  approved.
- **The Doubles page and Claude's queue apply the top-up rule**: they now read each payment's top-up fields, so a top-up and its own
  payment are no longer shown as a possible double (`rules.topUpPair`), and two top-ups from two bank lines neither.

### Security review
The review of #343, fixed before merging:
- **Admin names and emails never reach Claude, emails never reach a page** (MEDIUM). "Payments smaller than their bank line" and a
  payment's Top up facts sent who asked a waiting top-up, with their email, to every caller, Claude included. Now a person gets the name
  and "asked by you" worked out on the server (`topup.openByFor`, `openByYou`); Claude gets neither, and the "already asked by" stop
  in its preview says "an admin". Early help suggestions send "you" (true or false), never the asker's email.
- **The log line and errors/ never keep a name** (LOW). Whatever follows "by" or "for" up to the next "(", ",", ":" or ")" is "an admin",
  in any case or script, emails too, unless it is an amount, a record number, a date or a plain word such as "hand" (`approvals.noNames`);
  then it is scrubbed as errors/ is (`errlog.scrub`).
- **The stamp of kept reads names the documents** (LOW). `doc_stamp` also returns the sum of the paths' hashes and an XOR of each
  path's hash with its version (migration `20261225120000_doc_stamp_paths.sql`), so a record deleted and another created can never leave
  the same stamp. The old keys stay; the hold check runs in full once after the change.
- A refusal is kept only on a row whose record exists, and the list of keys is capped before anything is read.

## [2.88.1] - 2026-12-25

**More by-hand fixes as Claude's proposals** (the owner's decision of 25 Dec 2026: "build the missing kinds"). Three more kinds of Claude's
proposals and a cash fee on a move. Each kind is off until a super admin switches it on; a full admin accepts (A) and a different full
admin opens the evidence and confirms (B: never A, never the admin Claude works for except with the 2.85.2 reason and tick, never who
recorded the payment, never their own membership); the save checks everything again; one proposal waits per payment or bank line; the
log carries numbers only; it can be put back within 30 days. No rule is weaker.

### Added
- **Undo a payment whose money is inside another payment** (`undoInsideCopy`; asked for as "undoPartCopy", but "part" is a word Claude
  may never use in a kind's name, and that list stays closed). A confirmed payment P whose money is already inside a confirmed payment Q
  of the same member: P is on Q's bank line (and no other) or has Q's slip, the amounts differ, and Q's line holds exactly Q's amount, so
  there is no room for P (a R75 whose slip is another payment's R300 on the same line). Made with the normal undo (its ledger entry,
  money paid ahead taken off, anything it paid owed again), the member reading "counted twice"; the other payment, the line and both
  payments' bank records are read again in the same save. Refused for a top-up, a payment that gives help to a family, a member on hold,
  and anything it paid that is past the member's due time, a hold that would start again or a family already paid (it would put the
  member on hold). Counts in the R500 and the R2,000 a day. B opens the bank line (and P's slip). Put back: P waits for a check again
  and counts only when a different admin confirms it.
- **Take a payment off its second bank line** (`untieSecondLine`; asked for as "untieExtraLine", "extra" is on the same list). A
  confirmed payment on exactly two bank lines is taken off one; the line it keeps must be its amount and its alone, so it is never left
  with no line and the only line of its amount is never the one freed. The freed line is marked so the app never ties it back by itself.
  B opens both lines. Records only. Put back: the records come back as they were, unless the line was recorded or tied since.
- **Set a paid date to its bank line's or slip's date** (`setPaidDate`). The payment's one bank line (tied to it alone), or its slip's
  date when it has no bank line and every read of the slip agrees; 7 days or less. Records only: an R0 correction entry in the ledger,
  as a super admin's paid-date fix (entries are never changed). Holds and arrears count from when a payment reached the app, not its
  paid date, but a paid date decides which month and statement it is read against: a change across a month, or across the day a
  contribution opened or was due, is refused (a super admin fixes it by hand) rather than counted as money, which would still make it.
  Refused for a top-up, help to a family, or a payment with no time it reached the app. Put back: the old date, with its own entry.
- `tools/money/robot.mjs candidates insides|unties|dates` (numbers only) and `propose` with `date`. This week counts each kind. The
  Approvals inbox groups them as "undo money counted inside another", "untie a second line" and "set the paid date".

### Changed
- **A move to a cash deposit line may be up to R10 more** (`moveToLine`, `linemove.MOVE_CASH_EXTRA`; the owner's decision of 25 Dec
  2026, "allow R10 on moves to cash lines", given by him directly). Only when the new line's words say cash or ATM (not "Payment Received"); the extra is the cash deposit fee, kept by the
  society, kept on the line's record (`keptFee`) and shown on the card and in the log. Bank vs app reads it as the fee kept, not a
  difference. An EFT line must still be the payment's amount, and top-ups still wait for R5 more (`topup.CASH_FEE` unchanged).
- `admindoubles.undoPayment` takes a `guard` that checks what the undo would do in its own save (used by undoInsideCopy only).

### Security review
The review of #341 (fixed in the same pull request; each has a test):
1. **undoInsideCopy** is refused when P may be real money of its own: it has its own slip (not Q's) that a read shows at P's amount; a
   free saved line fits P (its amount, or a cash line up to R10 more) within 3 days of its paid or slip date; or, linked by Q's slip, P's
   paid date is more than 3 days from the line. Claude's hints skip the same.
2. **untieSecondLine** never frees a line of the payment's amount: when both lines are its amount a person decides. A freed line is held
   like a line a payment was moved off (`untiedFrom`, as `movedOff`): it cannot be recorded as new money or booked while the untie can
   be put back (30 days), and after that the admin who checks a payment recorded from it is told.
3. **Top-ups** on a line a move kept a fee on (`keptFee`) take that fee (at least R5) off, so the R10 is never topped up again
   (`topup.lineFee`, in `topUpPlan` and in "Payments smaller than their bank line").
4. **setPaidDate** from a slip needs the phone's read of one date; Claude's read alone is not enough (when it has one, it must agree).
5. A paid date moved to **the day a contribution was due** counts as crossing it (that day up to the later date, not after).
6. The hold rule of **undoInsideCopy** reads every waiting payment, every request of the member and every request of the open
   contributions again inside the undo's save (there was a limit of 5 a contribution).
7. Who recorded or added **the other payment (Q)** is never B either.

## [2.88.0] - 2026-12-25

**Claude proposes the by-hand fixes** (the owner's decision of 25 Dec 2026: Claude proposes every by-hand money fix, admins only approve).
Two more kinds of Claude's proposals. Each is off until a super admin switches that kind on; a full admin accepts (A) and a different full
admin opens the evidence and confirms (B: never A, never the admin Claude works for except with the 2.85.2 reason and tick, never who
recorded the payment, never their own membership); the save checks everything again; one proposal waits per payment or bank line; it can
be put back within 30 days. No rule is weaker.

### Added
- **Turn down a payment waiting for its check** (`declinePending`; asked for as "rejectWaiting", but "reject" and "waiting" are words
  Claude may never use in a kind's name, and that list stays closed). Claude sends one fixed code: `test` (a bank test under R5),
  `copy` (the same bank line or slip as a confirmed payment of the same member), `bank` (no money in the bank: statements saved with their lines hold
  3 days before to 7 days after it, and no money-in line of its amount or naming the member) or `someone` (its bank line names one
  other member alone). Confirming rejects it as Payments does; the member reads the fixed reason from the list, translated. Refused for
  a top-up, a payment that gives help to a family, one decided before, a slip less than 3 days old (unless `copy` or `test`), and
  whenever it could put the member on hold or make a mourning family owe more. B opens the bank line, the slip, and for `bank` the
  bank statement of those days (new "Open the bank statement" button). Counts as records: no rand limit. Put back: it waits for a check
  again, unless its bank line is another payment's now.
- **Book a bank line that is no member's money** (`bookBankLine`): bank interest (money in, in the bank's own wording, at most R100) or
  bank charges (money out with its fee, in the bank's own fee or charge wording), booked as other money for exactly the line's amount, confirmed, with its
  ledger entry, and the line tied to it in the same save (Bank vs app shows them together). Refused when the line names a member, is
  tied, recorded, suggested, parked, booked with book-out, may be money sent to a family, or other money or a payment with no bank line of
  the same amount is 3 days or less away. Counts in the R500 and the R2,000 a day. Put back: the same money the other way (its own
  record and entry), and Claude's note on the line as it was.
- A new reason the member can read: "This small amount was a bank test, so it does not count as a payment." (zu, xh, st, tn). Admins can choose it when they reject a payment too.
- `tools/money/robot.mjs candidates declines|bookings` (numbers only) and `propose` with `code` and `reasonCode`. This week counts
  waiting payments turned down and bank lines booked. Approvals groups them as "turn down a waiting payment" and "book a bank line".
- Skill bank-statement-check step 6o.

### Security review (of #340, before merging)
- **"No money in the bank" needs saved lines**: only a statement whose lines were saved in Bank vs app counts (its record with the number
  of lines and their keys); dates saved without lines prove nothing. Every day from 3 days before to 7 days after must be on such a
  statement, or it is refused. B sees which saved statements hold those days and how many lines each has, on the card and in To do; a
  statement whose lines are gone by the time B opens it is not opened, and B cannot confirm.
- **A copy is the same amount**: the payment it copies must be the same amount, not part of a bigger one.
- **"Someone" checks the payer**: the line is read with the payer register and the payer memory; refused when they link the payer to this
  member too, or when the member the line names has no payment of that amount. The proposal names both members, so neither can confirm it.
- **Its days are its evidence**: "no money in the bank" is out of date when the paid date or the arrival changed after Claude proposed it;
  every proposal's snapshot now holds both (older snapshots do not compare them).
- **Turned down and put back is decided before**: Claude never proposes it again, and the hints skip it.
- **The bank's own wording only**: interest only when the whole description is the bank's interest line ("Interest", "Interest Received",
  "Credit Interest", "Interest Earned"), and at most R100 a line; charges only on a fee or charge description of letters and spaces (no
  reference or number). Money given back to members who left, near the line and of its amount, stops a booking as other money does.
- **Other money is read again in the save**: every other money record up to the counter, so one recorded while B confirms is seen.
- **A put-back is dated the day it is made**, not the booked day (the ledger never goes back in time).
- Translations of the bank test reason (zu, xh, st, tn) replaced with the reviewed ones.

### Not in this release (2.88.1)
- The money check's other by-hand fixes: undoing a payment whose money is inside a bigger payment on the same line or slip
  (P-0316 in P-0318), taking a payment off the second of two bank lines (P-0602), a cash deposit fee of up to R5 on a move (P-0777), and
  setting a paid date to its bank line's date.

## [2.87.2] - 2026-12-25

**Approvals inbox: review follow-ups** (the security review of 2.87.0). Admin site and server only; nothing changes for members, and no
rule is weaker.

### Fixed
- **Open counts only when something was shown.** When a slip that should show could not be loaded, or a row that changes money shows
  neither a slip nor a saved bank line, Open fails, nothing is kept as opened and nothing is logged. The row says "Could not load the
  slip of P-…; try again." (A slip moved to Google Drive still opens there.)
- **Opened is for the version you saw.** What is kept when an admin opens a row now says which version it was (Claude's undo suggestion:
  the copy it names and when it was suggested; the others: their number and when they were made, suggested or accepted). If Claude
  suggests it again or it changes, Confirm says "P-… changed since you opened it. Open it again", and the row shows as not opened.
- **The inbox confirms and turns down only its own fixes**: a tie or the bank line repairs asked from Approvals. Any other F- number is
  refused there ("was not asked from Approvals. Decide it in To do.") and opens nowhere in the inbox.
- **Undoing Claude's undo suggestion**: the admin who recorded the copy or added its proof is also recognised by `recordedByEmail`, and
  by name (any capitals or spaces) when the record keeps a name, so they never confirm it.
- **Turn-down notes** never hold a cellphone, ID or account number (9 or more digits, also with spaces, dots or dashes), the same check
  as an ask's note. Nothing is turned down when the note has one.

### Changed
- **To do's Approvals count is cheaper.** The whole inbox was read on every To do load. The count is now kept for 2 minutes for each
  admin and read again at once after anything is decided in the inbox. Decisions made on the older pages (a proposal's card, To do)
  show in the count within the 2 minutes. The Approvals page itself is always read fresh.

## [2.87.1] - 2026-12-25

**Method fixes don't fill the proposal limits** (the owner's decisions of 25 Dec 2026). The 100 waiting were full, mostly with method
fixes, so the money fixes could not be proposed. Nothing changes for members.

### Changed
- **Setting how a cash payment came** (setMethod) is no longer counted in the 100 waiting and 100 made a day. It has its own limits:
  **300 waiting and 300 made a day**. It moves no money (since 2.85.5 it is not counted in the R500 or the R2,000 either). There is
  still one proposal a payment, and it still needs two different admins.
- The other kinds (set an amount, top-up, remove a copy, tie money added by hand, move to its own line) keep 100 waiting and 100 made
  a day, R500 a proposal and R2,000 confirmed a day.
- Claude's proposals page shows the method limits on their own line, and lists every proposal that waits (not only the newest 200),
  so the approvals inbox (2.87.0) shows them all too. Accepting or confirming several at once in the inbox works as before: the limits
  are checked when Claude proposes, the R2,000 a day when each is confirmed.

### Added
- **Clean-up limits** (the owner: "the increase should be high now because of the fixes and balancing; when done we can put it back
  to normal"). A super admin switches them on next to the switch on Claude's proposals page, for 1 to 30 days (30 unless fewer are
  chosen). While on: 300 waiting and 300 made a day for the other kinds, 500 and 500 for setting a method. **R500 a proposal and
  R2,000 a day do not change.** The page shows "Clean-up limits on until {date}". They go back to the normal limits by themselves at
  that date (never more than 30 days), or at once with "Back to the normal limits now". Switching them is logged. Claude can never
  switch them, and nothing switches them on by itself. The limits are checked in the same save that makes each proposal.

## [2.87.0] - 2026-12-25

**One approvals inbox** (the owner, 25 Dec 2026: "I'm just trying to minimize the manual stuff. Seems like Claude can handle most of it ...
everything just needs to go through an approval system"). Admin site and server only; nothing changes for members, and no rule is weaker.

### Added
- **To do > Approvals** (full admins; a row at the top of To do with the count and what waits for you, replacing 2.85.4's "Claude's
  proposals" row, whose proposals it counts). Everything Claude left for a person, grouped by kind with counts: Claude's proposals (each
  kind), its top-up suggestions, the top-ups from it waiting for a second admin, its bank line tie suggestions (not the money check's
  matches), its bank line repairs, its undo suggestions (payments recorded twice), its flags, and its answers when it could not fix what it
  was asked. One line each: what, the BP and P numbers, the rands and why.
- **Open a line in place**: its slip (a 10-minute link, or Google Drive) and its bank line's facts show under it, for that admin only. The
  server keeps that this admin opened it (`approvalOpens`, for 12 hours) and logs "Opened in Approvals"; for a proposal it is also kept on
  the proposal ("Opened for Claude's proposal"), exactly as on its card.
- **Several at once**: Accept ticked, or "Accept all" of one kind (step A); Confirm ticked (step B: only lines this admin opened; at most 10
  that change money in one tap, 25 in all); Turn down ticked with one reason (Wrong record, Already fixed, Not sure). Each line is sent to
  the route that already decides it, with every rule checked there again for each: A is never B, the recorder is never B, the admin Claude
  works for is never B (a super admin's 2.85.4 override stays one at a time, on the proposal's own card), never one's own membership, the
  caps, the switch. The answer lists which went through and why the others did not, and the activity log keeps one line for the tap.
- **Claude's undo suggestions through two admins** in the inbox: accept, then a different full admin (never the one who accepted, the admin
  Claude works for, or who recorded the copy) confirms, and it is undone with the normal undo. Stricter than undoing by hand, which stays
  one full admin as since 2.34.0.
- **Claude's tie suggestions through the inbox**: accepting asks the tie as a fix (as Bank vs app's "Tie N ticked"), confirmed by a
  different full admin in the inbox or To do; turning one down takes the suggestion off its lines (kept as dismissed, logged). New: the
  admin Claude works for does not confirm a tie or repair asked from the inbox.
- **Ask Claude to fix this** (full admins) on a payment in To do, on a member's payment (super admins) and on a line in Bank vs app. Kept as
  an ask (`claudeAsks/A-…`, never read from a browser; one open ask a payment or line, at most 50, a short note with no 9-digit numbers,
  never about one's own membership). Claude reads the asks at the start of every run (`robot.mjs asks`, the only new robot call:
  `adminClaudeAsks`) and answers each with a proposal or a flag it made after the ask about the same thing (the server checks), or why it
  cannot, in fixed words shown in the inbox until an admin has looked. Answering accepts, confirms or changes nothing.

### Changed
- Fix the money: "Approvals" first, then "Claude's proposals" (one card each, the switch, decided ones). On a payment card and a member's
  page, withdrawing or fixing by hand is folded under "Do it by hand instead"; nothing was taken away.
- The bank-statement-check skill and the money-checker agent check the ask queue first on every run (step 6n). How-to: Approvals.
- 2.86.0's moves to a payment's own bank line show as "Proposals: move to its own line"; opening one in Approvals opens both bank
  lines (the one it is on and its own), as on its card, so B's Confirm works there too. The robot's ask steps are skill section 6n.

## [2.86.0] - 2026-12-25

**Move a payment to its own bank line** (the owner, 25 December 2026: "build the move repair"). The money check of 24 December found
confirmed payments tied to the wrong bank line while their own line sat free (one on a line that was really money an admin added by
hand that day, its own line four days later free). The bank line repair of 2.40.0 only gives a line to a payment that has none; nothing
moved a payment off its wrong line. No rule, amount, hold or waiting period changes; no money moves; members see nothing new.

### Added
- **A fourth bank-line tool, "Move a payment to its own bank line"** (`moveToLine`, Fix the money > Claude's proposals). Claude proposes
  moving a confirmed payment from the bank line it is on to a free bank line that is its real money. It changes records only, so two
  different full admins approve: A accepts; B opens **both bank lines** (the old one and the new one) and the slip when there is one,
  then confirms. Never Claude, never who recorded the payment, never anyone about their own membership; the admin Claude works for
  only as a super admin with a reason, held responsible (2.85.4). It shows in To do with the other proposals. **Off until a super admin switches it on.** It can be put back within 30 days by the same two steps (the new line's
  record goes, the old line's records come back as they were). Allowed only when:
  - the payment is on that one bank line alone (its only bank record), tied to it or recorded from it; never a split line, a cash
    batch, a deposit added by hand, a line held for a top-up, a top-up or a payment with one;
  - the new line is the same member's and exactly the payment's amount, names that member alone (their BP number and no other, or a
    name that fits only them), and is within 3 days of the payment's paid date or a date read on its slip;
  - the new line is free: nothing recorded, tied, parked, noted, tied to money added by hand, suggested for another payment, or held by
    a deposit or a payment waiting for a check. A waiting copy on it is named: "remove or reject P-… first" (admins reject the copy
    first; the move is refused until then);
  - no other payment of that member and money without a bank line could be the new line's money.
  Everything is checked again when A accepts, and again inside the save when B confirms. After the move the old line holds nothing of
  the payment (never counted twice) and the app never ties it to that payment by itself again. When the old line fits money that member's
  admin added by hand, the same save ties it to that money (see "Security review"); otherwise it cannot be recorded for 30 days.
- **Candidates** for Claude (read only, numbers only): `node tools/money/robot.mjs candidates moves`, and `propose` takes
  `{ "kind": "moveToLine", "payNo", "fromKey", "lineKey", "reason" }` (bank-statement-check step 6m).
- **This week**: "N payments moved to their own bank lines" with the other bank-line tools (counts only).

### Rules
- The caps hold with the payment's amount (R500 a proposal, R2,000 confirmed a day with the other kinds, 100 waiting, 100 made a day). One
  waits at a time for the payment, the new line and the old line.
- Why a proposal and not a bank line repair row: the proposals already have the put-back, a switch per kind, the caps, the R2,000 a day
  and "B opens the lines"; a repair row has none of those and needs a super admin to ask for every row.

### Security review
The review of the pull request (#335) asked for these before it is merged; each attack has a unit test.
- **A put-back could count the old line twice** (high): if the old line was recorded (from the statement, or as a deposit added or
  linked by hand) or tied after the move, putting the move back brought the payment's old records back beside the new ones. The put-back
  now reads, in its save, the old line's statement record and every deposit that may be it (the ones the move took off, the deposit a
  recording from the line gets, and those Bank vs app reads as it by line key or by date and amount), and is refused when any is recorded,
  open or set aside, or the line is tied: "bank line … was recorded or tied since the move (…): put that back first". A tie to money
  added by hand that the move itself made is taken off by the put-back.
- **The old line was freed while it was still money added by hand** (medium): when it fits money that member's admin added by hand and
  the rule of "Tie a bank line to money paid ahead added by hand" holds (checked in the same save: the ledger entry, take-offs, other
  lines and payments that could be that money), the move ties it there in the same save; no separate proposal is needed, and the done card
  says so. Otherwise the line keeps a mark, and for 30 days (while the move can be put back) recording it from the statement, or adding or
  linking a deposit of it, is refused: "This line had P-… moved off it (Q-…): tie it to the right money, or put the move back." Two
  admins can still tie it to the right money. After the 30 days the mark only warns the admin who checks a payment recorded from it.

## [2.85.5] - 2026-12-25

**Higher caps for Claude's proposals** (the owner's decision of 25 Dec 2026, "we can increase"), so Claude can propose more of the
money fixes in one pass and the admins do fewer by hand. Nothing changes for members.

### Changed
- **At most 100 proposals waiting and 100 made a day** (were 30 and 50). The two-admin steps are the same for each one.
- **The money limits stay** for kinds that move or hide money: at most R500 a proposal and R2,000 of confirmed changes a day
  (setAmount, topUp, removing a waiting copy, tying a bank line to money added by hand).
- **Setting how a cash payment came** (setMethod) is no longer counted in the R500 a proposal or the R2,000 a day: it changes only the
  method on a payment already confirmed and moves no money. It still counts in the 100 waiting and 100 made a day, and still needs two
  different admins.

## [2.85.4] - 2026-12-25

**Claude's proposals in To do**, and **a super admin may be the second admin for Claude** (the owner's decision of 25 Dec 2026, with a
third admin off sick). The owner accepted Q-0001 and could not see where the second admin confirms it; another admin opened the slip and
the bank line on it and then got no Confirm. Nothing changes for members.

### Changed (a two-admin rule, the owner's decision of 25 Dec 2026)
- **A super admin may be B although Claude works for them**, and is held responsible. It lifts only the rule "the admin Claude works for is
  never B", and only for super admins. Everything else stays: B is never A, never who recorded, proved or made the pay link of what it
  corrects, never about their own membership; B still opens the slip and the bank line first; the caps, the switch and 10 at once hold.
  B types why (at least 10 letters) and ticks "I confirm this myself and am responsible for it". It is kept on the proposal and in the
  activity log as "Confirmed by super admin {name} as second admin (held responsible)", shown on the card, and counted in This week.
  The same for a top-up Claude suggested for them, confirmed in To do ("Confirm as super admin (you are responsible)"). Such a confirm is
  one at a time, never ticked with others. A full admin who is not a super admin is refused as before.

### Added
- **To do: Claude's proposals that wait for you** (full admins): a row "Claude's proposals" with the count, split into "to accept" and
  "to confirm" (read out as "Claude's proposals: N wait for you"), opening the proposals page. It counts only what this admin may do (the
  server's own rules); admins who can act on none see nothing. One small read, kept 2 minutes.
- **How-to videos** (full admins): two lines on how Claude's proposals work: A accepts; B opens the bank line and the slip, then confirms.

### Fixed
- **No Open buttons for an admin who could never confirm it**: an admin who accepted it, recorded what it corrects, or whose own
  membership it is about now reads at the top of the card "Waiting for a second admin: another full admin opens the slip and the bank line
  on their own phone and taps Confirm. You can't confirm this one because …" (the server's reason), instead of opening both and then
  finding a grey line and no Confirm.

## [2.85.3] - 2026-12-25

**Narrow the taken-off rule** (the owner's decision of 25 December 2026). No amount, hold or waiting period changes, and nothing
changes for members. Claude's bank-line proposals stay two-admin and off until a super admin switches each kind on.

### Changed
- **Money added by hand that was later taken off** (the security review of 2.85.0): "Remove a waiting copy" (for money added by hand)
  and "Tie a bank line to money added by hand" were refused after **any** take-off from that member's money paid ahead. On live data that
  stopped real copies for unrelated events: a Help to finish gift (R15), the undo of another payment (R75), and a take-off put back the
  next day. Now they are refused only when the money taken off could be this money:
  - Left out: the app's own lines, "Used for" a contribution, Help to finish and early help gifts, and a take-off that comes from
    undoing (or correcting) a different payment, which names that payment. A credit change an admin made (Take credit off) always
    counts, whatever its words say.
  - A take-off put back (a later admin line or credit change of the same amount that names it, or comes within 7 days) nets out.
    Within the 7 days only a credit change, or a line that is not itself money added by hand, puts it back (the review of #333): a
    separate, real hand entry of the same amount is new money, so it never makes the earlier entry whole again (else both could be
    tied to bank lines and a real R150 hidden). To put back with a hand line, name the take-off's credit change (K-…) in it.
  - Anything left still stops it, and the reason now says which take-off: "an admin took R75 of money paid ahead off on 2026-12-10
    (K-0004) after it was added by hand, and it was not put back: it could be this money", so an admin can judge. Still checked again
    in the save.
- **A bank line for money added by hand comes first** (found on live data: a hand entry of 24 Nov was offered a line of 28 Nov): money
  is added by hand once an admin has seen it, so "Tie a bank line to money added by hand" and its candidates now need the line from 7
  days before the hand entry to 1 day after it (before: 7 days either way). Removing a copy of money added by hand already needed the
  same day.

## [2.85.1] - 2026-12-25

**A removed copy stays removed** (a money fix from the review of 2.85.0). No rule, amount, hold or waiting period changes, and nothing
changes for members.

### Fixed
- **"Untie from money added by hand" could bring back a removed copy**: when two admins remove a copy of money added by hand (Claude's
  proposal "Remove a waiting copy"), its bank line is tied to that money. Untying that line freed it while the copy stayed withdrawn, so
  recording the line again would have counted the copy two admins removed. Now, while that proposal can still be put back (30 days),
  asking to untie the line is refused: "This line holds a removed copy (P-…): put back Q-… instead." (a put-back unties the line and the
  copy waits for a check again, in one save). It is checked again when the second admin approves. After the 30 days, the summary the
  approving admin reads names the copy and warns that it stays withdrawn and that the line can be recorded again; the activity log says so too.
- **A line that still holds a removed copy is never free**: a deposit tied to that line is not linked again and not listed as free under
  Bank deposits, even when its payment was rejected, undone or withdrawn: "This bank line holds P-…, a copy two admins removed (Q-…): its
  money is counted already."

## [2.85.0] - 2026-12-25

**Bank-line tools** (the owner's decisions of 24 and 25 December 2026: Claude proposes, two different human admins approve). The money
check of 24 December found three kinds of record that are wrong in the app but move no money, which admins fixed one by one by hand.
Claude can now propose each as one of Claude's proposals. No rule, amount, hold or waiting period changes; no money moves; members see
nothing new (a removed copy was never counted and is hidden from them, as a withdrawn recording is).

### Added
- **Three kinds of Claude's proposals** (Fix the money > Claude's proposals). Each changes records, so each needs two different full
  admins: A accepts, B opens the bank line (and the slip when there is one) and confirms. Never Claude, never the admin Claude works for
  as B, never who recorded or added what it corrects (for money added by hand, by the name kept on it too), never anyone about their own
  membership. **Each kind is off until a super admin switches it on** (switching Claude's proposals on is not enough). Each can be put
  back within 30 days, by the same two steps.
  - **Remove a waiting copy of money already counted** (`removeCopy`): a payment waiting for its first check, never decided, whose one
    bank line already backs a confirmed payment of the same member that counts the whole line, or that is the money an admin added by
    hand on the line's day (the same amount, the line holding nothing else). Confirming withdraws it quietly, as "Withdraw my recording"
    does: nothing counts it, the member never sees it, and its own bank record is taken off (a deposit added by hand is set aside, never
    opened to be linked again). Refused for cash or a slip with no bank line, a payment in a cash batch, a top-up, anything else on the
    line, when another free bank line of the same money is 3 days or less away (it may be real money), and when taking it away could put
    the member on hold for days already past or make a member who may not owe more now owe more.
  - **Tie a bank line to money paid ahead added by hand** (`tieHandMoney`): money an admin added by hand ("Added by an admin") and the
    free bank line it came from: the same amount, 7 days or less apart, the line naming that member alone (their BP number and no other,
    or a name that fits only them). Confirming ties them: Bank vs app shows them as one (no more "added by hand, not in the bank" and "in
    the bank, not recorded"), and the line can never be recorded, tied, split, parked, chosen for a top-up or flagged again. Refused when a
    payment of that money has no bank line (it may be that line's money), or the money is already held by another line. ("Credit" is a
    word Claude may never propose, so the kind says "money".)
  - **Set how a cash payment came, from its bank line** (`setMethod`): a confirmed "Cash to an admin" payment whose one bank line is
    tied to it alone: "Payment Received" sets EFT; a cash or ATM deposit sets Cash deposit (the line's amount, or up to R5 more on a cash
    deposit). Never one in a cash batch. Kept with who, when and what it was. **Two admins**, not one: the method is not only a note; it
    decides the R5 cash deposit fee on a later top-up, whether a payment counts as banked before a family is paid, how a cash deposit is
    matched to its line, and cash batches.
- **Candidates** for Claude (read only, numbers only): `node tools/money/robot.mjs candidates copies|ties|methods` lists the records
  that look like each kind, for Claude to check against the statement and the slip before it proposes (bank-statement-check step 6l).
- **This week**: "Bank-line tools: N copies removed, N bank lines tied to money added by hand, N methods set" (counts only). A removed
  copy is not listed under "Recordings withdrawn".

### Rules
- The caps hold for these kinds with the money each is about: at most R500 a proposal and R2,000 confirmed a day (with the other kinds),
  30 waiting, 50 made a day. One waits at a time for each payment, bank line and hand entry. A kind switches itself off as the others
  do (too many put back or turned down as wrong).

### Fixed
- **Claude's flags counted one bank line twice** (2.84.2): a deposit recorded before 2.56.0 (no line key) and the statement line record
  of the same line were two lines, so a "Possible doubles" flag (P-0904 and P-0916) was refused with "The bank shows 2 lines". Flags now
  read each saved bank line once, as top-ups (2.84.1) and Bank vs app do ("May have paid" too).

### Security review
The security review of the pull request (#331) asked for these before it is merged; each attack has a unit test.
- **Money added by hand that was later taken off still counted** (high): a copy of it could be removed, or a bank line tied to it, after
  an admin took some or all of it off. Both are now refused when an admin took money paid ahead off that member after it was added
  (a credit line by an admin, not "Used for" a contribution, or a credit change), checked again in the save.
- **A removed copy of money added by hand left its line free** (high): the line could be recorded again and the hand entry used for
  another copy or tie, so the money counted twice. Now the line is tied to that money in the same save (as "Tie a bank line to money
  added by hand" does); a put-back unties both; a put-back is refused when the line is tied by anything else; a hand entry is used once.
  The line must name that member alone (their BP number, or a name that fits only them), as for a tie.
- **No date check on removing a copy** (medium-high): refused when the copy's paid date, or a date read on its slip, is more than 3 days
  from its bank line, or after the end of the newest saved statement (its own money may be in the next one).
- **A hand-tied line could still be recorded as a deposit** (medium): adding or linking a deposit is refused when its date and amount fit
  exactly one saved bank line and that line is tied to money added by hand (checked again in the save), and a deposit is never matched
  to such a line by date and amount.
- **"Untie from money added by hand"** (medium-low): a two-admin fix in Bank vs app. A super admin asks, a different full admin approves
  in To do; no 30-day limit (a put-back has one). No money moves: the line is free again and the money added by hand stays.
- **Read again in the save** (low): removing a copy reads the member's waiting payments, the hand entries other lines hold and the bank
  lines nearby again in its save; a tie reads the payments with no bank line and the deposits added by hand that fit the line again.
- **Cash method hints counted a payment without its top-ups** (low): they now count what it counts with its confirmed top-ups, as the
  check that makes the change does.

## [2.84.2] - 2026-12-25

**Claude flags for admins** (the owner's decision of 24 December 2026: Claude only suggests and flags; people decide). Claude can now
leave warnings for the admins on the cards they are about. A flag stops nothing, changes nothing and decides nothing. No rule, amount,
hold or waiting period changes, and nothing changes for members: they never see Claude or a flag.

### Added
- **Flagged by Claude** (full admins). Each flag shows "Flagged by Claude", what it is about and a reason in numbers only (BP, P, L and C
  numbers, dates and rands; never a name, a cellphone, any digits of an ID number or a date of birth). The server writes the reason from the records; Claude sends no
  words. Where they show: To do > Support requests (death certificates, family additions, family payment proof), To do > Possible
  doubles, the member's page (every open flag about that member), and Fix the money (every open flag, and those dismissed in the last 30
  days).
- **Five kinds**, each checked against the records before it is kept (a flag the records do not show is refused, with why):
  - **Death certificate**: on a death report still being checked, the date of death Claude read is not the report's; the ID number read
    does not match the one on file (the member record, or the family list where a person's ID is kept); Claude could not read it well; or the same file is on another case. Names
    that do not match are not a flag: they already put the request on a name hold.
  - **May have paid**: a member on hold or owing, a line of a saved bank statement with their BP number alone, or a name that fits only
    them (the owner's rule), and nothing recorded from it (no tie, no deposit, no payment waiting or for about the same amount near that day).
  - **Family addition**: added 60 days or less before the death report about that person; the same ID number on another member's record
    or list (compared by the stored hashes only); or listed as a parent or older relative but under 12 by the date of birth on the list
    (a date that is not a real YYYY-MM-DD day gives no flag). Until family entries keep an ID hash, "the same ID number" and a family
    person's certificate ID cannot fire (only after a death or an ID typed in).
  - **Possible doubles** needs a BP number on the pair or its payments; a pair with none is refused.
  - **Family payment proof**: a family payment, or a part, recorded as paid with no proof from the bank after 2 days.
  - **Possible doubles**: a pair kept as "both real" while the bank shows one line for the two: a second look.
- **Dismiss** (full admins, people only): with a reason, kept on the flag. Never Claude, never a limited admin, never an admin whose
  own membership is any of the flag's (both payments of a doubles pair, every member with the same ID number). Claude never reads the
  reason.
- **This week > Claude this month** (full admins only): flags raised and dismissed (each kind), top-ups and undos of copies Claude suggested and how many
  admins took up (with the rands), and Claude's proposals made, confirmed (rands), put back and turned down. Counts and rands only.
- `node tools/money/robot.mjs flag flags.json` and `flags [YYYY-MM]` for Claude (skill step 6k).

### Rules
- **Caps**: at most 50 flags made by Claude in a South African day; never a second open flag for the same thing (both checked in the
  save, `private/claudeFlags`). After a flag is dismissed the same thing is not flagged again for 30 days. At most 200 refused flags a
  day (a refusal reads records too); one call reads all members, or all statement lines, at most once.
- **Who**: Claude may only add flags and read them (`adminFlagAdd`, `adminClaudeFlags`); a person cannot add one. A full admin dismisses.
- **Never readable from a browser** (`claudeFlags/F-…`): only the server serves them, to full admins and Claude. Nothing else in the app
  reads a flag (a unit test checks).
- Every flag and every dismissal writes a line to the activity log with the flag's number, kind and numbers only ("F-0003 Death
  certificate C-0004 BP-0001"): the reason and why it was dismissed stay on the flag, since limited admins and Claude read the log.
  Every Claude call is kept in robotCalls (kinds only).
- Not built (the app keeps no read of a family payment's proof): a proof whose amount, date or account holder does not match the payment.

## [2.84.1] - 2026-12-24

**Top-ups count each bank line once** (a money fix; found by the money check of 24 December 2026). No amount, hold rule or waiting
period changes, and nothing changes for members.

### Fixed
- **"Payments smaller than their bank line" listed payments that were not smaller** (about 65 of 106 rows). A deposit recorded from a
  statement before 2.56.0 has no bank line key. When the same line was tied again as a statement line, the two records were counted as
  two monies, so a R75 line looked like R150 and an admin could have asked for a top-up of money already counted. Now each record is
  matched to its saved bank line the same way Bank vs app does it, and each line counts once, at what the bank shows.
- **No top-up without a real bank line**: a payment with a bank record that is not a line of a saved bank statement (a leftover record
  under an old key, or a deposit whose line cannot be found) is not listed, and a top-up of it is refused, from its line, a line chosen
  for it or its slip: "P-… has a bank record that is not a line of a saved bank statement … A top-up needs a real bank line: save that
  statement in Bank vs app, or put the record right, first."
- **The same count everywhere a top-up adds up a line**: asking (an admin, or Claude accepting a proposal), Claude's suggestions, the
  free lines offered on the Top up form, and the confirm in To do, which reads the bank line again in its save. On confirm the top-up is
  tied to one record per bank line (the statement line when there is one).
- **A top-up waiting for a check that was worked out from a line counted twice cannot be confirmed**: "This top-up was worked out from
  R150, but the bank line of P-… holds R75: the same bank money was counted twice (an old deposit record and its statement line are one
  bank line). Reject this top-up." It is rejected as usual.
- Claude's "set to its real amount" proposals count bank lines the same way, and are fixed by hand when a record is not a saved line.

## [2.84.0] - 2026-12-24

**Claude proposes, two admins approve** (the owner's decisions, 24 December 2026). Claude may now propose a few kinds of money fix; a full admin accepts it and a different full admin confirms it. Claude can never accept, confirm, turn down, put back or switch anything. No rule, amount, hold or waiting period changes.

### Added
- **Claude's proposals** (admin, Fix the money > Claude's proposals; full admins). Each card shows the payment, the member's BP number, the amount from and to, the bank line, what the slip was read as, and Claude's reason (numbers and plain words only, never a name). **Accept** (any full admin, the owner too); then a **different** full admin taps **Open the slip** and **Open the bank line** (the server keeps that they opened them) and **Confirm**, or ticks up to 10 and confirms them together. **Not right** turns it down with one tap (Wrong record, Already fixed, Not sure) and an optional note. A confirmed change can be **put back** within 30 days, by the same two steps.
- **The first kind: set a confirmed payment to its real amount.** Only when the bank line, the slip read and the proposal all agree, the line is tied to that payment alone, and the payment was captured for MORE than the bank shows. The difference comes off the money paid ahead that payment added (what was more than due first); the first ledger entry is never changed: a correction entry (`pay-P-…-set1`) is added on the payment's own day, so Bank vs app and the ledger check add up. Captured for less is a top-up (2.83.0), never a proposal.
- **The second kind: top up a confirmed payment to its bank line** (2.83.0 merged in). When the bank line shows MORE than a payment counts, Claude proposes a top-up. A full admin taps **Accept: ask for the top-up**: the top-up is asked as that admin through 2.83.0's own Top up, with every guard there (the bank line held, the slip read, at most R1,000 a payment in all, the R5 cash deposit fee, one open top-up a payment) and marked suggested by Claude, so a different full admin confirms it in **To do**, never the asker and never the admin Claude works for. Only from a bank line: the payment's one line, or a free line of the member Claude chose; never from a slip alone, and never when money paid ahead was added by hand that day for the same difference. The proposal reads "Top-up asked"; it has no put-back of its own (the top-up is undone as a payment). Counted in the R2,000 a day when it is asked.
- **This week**: Claude's proposals made, confirmed (with the rands), asked as top-ups, turned down, put back and expired (counts and rands only; also in the WhatsApp summary).
- `node tools/money/robot.mjs propose fixes.json` and `proposals` for Claude (skill step 6j).

### Rules
- **Who**: Claude only proposes. A is any full admin, never Claude. B is never A, never the admin Claude works for (the owner, decision 1), never the admin who recorded the payment or added its proof, never anyone about their own membership. A limited admin, and a view as a member, can do none of it.
- **Caps** (decision 2): at most R500 a proposal, R2,000 of changes confirmed a South African day, 30 waiting at once, 50 made a day. Over a cap, a plain refusal: an admin fixes it by hand.
- **Notes-only kinds** (decision 3): a kind that changes only notes (no money, no member record) may need one full admin (still never Claude, logged, counted). A kind that changes money or member records always needs two; the server refuses to register it otherwise. The first kind needs two.
- **No hold for days already past** (decision 4): a change that would make a member owe a contribution again is refused when that contribution is past its due time, when a hold that ended would start again, while the family has an open support request or in the 30 days after a death, in the first 7 days on hold, or when the family of that contribution was already paid. A put-back only adds money back.
- **Never**: family payouts, death decisions, name holds, holds on/lift/extend, family list changes, marking left, refunds, next of kin, cellphones, codes, sign-in, pay or buddy links, roles, settings, switches, Help to finish and the pot, messages, and anything about the membership of the admin Claude works for. These kinds are refused by name.
- **Checked again** at accept and at confirm; a proposal whose payment changed is marked "Out of date" and nothing changes. A proposal waits 7 days, then expires.
- **Switch**: off until a super admin switches Claude's proposals on; switching off needs a reason and freezes the waiting ones. Each kind can be switched off on its own, and switches itself off when, in 30 days, 2 of its changes were put back or more than 20% of those decided were turned down as wrong.
- **Members** never see Claude or a proposal: only the new amount, "The amount was corrected to match the bank." on the payment, and "Payment P-… was corrected" under money paid ahead (zu, xh, st, tn drafts, to be checked by the translator). Proposals and the switch are never readable from a browser.
- Every step writes a line to the activity log; every Claude call is kept in robotCalls (numbers only).

### Security review (of #327, before merging)
- **One bank line, alone, for exactly that amount**: a payment is set to its real amount only when every bank record naming it (statement lines and deposits) is that one line, tied to it alone, for exactly the new amount. A payment split over two lines (R100 and R50) is never "set" to one of them: fix it by hand. The records are read again in the save.
- **A second Confirm changes nothing**: the status is checked first; a proposal is marked out of date or expired only in a save and only while it still waits, so a confirmed or turned-down one is never turned into "out of date" (its put-back and the switch's count stay right). A confirm gives back only its own claim.
- **The slip read is not Claude's alone**: when the slip was also read on a phone, that read must agree too; a slip nobody read means fix it by hand. A payment without a slip is allowed only with the one-line rule above (the bank line is the evidence Claude did not make).
- **Its own ledger entry**: a payment whose ledger entry is missing, or does not match it, is fixed by hand.
- **The caps hold in the save**: the 30 waiting and one proposal a payment are checked in the same save that makes it (`private/proposalsOpen`), so two calls at once never make 31 or two for one payment.
- **The switch**: changed in a save, only what was asked (one kind, or the main switch). A kind only ever switches itself OFF; it never turns on what a super admin turned off.
- **The list** reads every waiting proposal and those of the last 37 days, newest first (no longer the oldest 500).
- **Put-backs**: not counted in the R2,000 a day; the 30 days are checked again when it is confirmed; still possible while Claude's proposals are switched off (off freezes new changes, never undoing one). Claude never reads a put-back's reason (a person's own words). Claude may not propose a payment again once a change of it was put back.
- **Reasons** may not hold 9 or more digits in a row (a cellphone, ID or account number), dots and commas ignored; bank line keys are fine.
- **A confirm that stopped** (the re-review): a proposal left "being made" for more than 2 minutes, because the server stopped, is put right in a save the next time anyone opens the list, opens it or decides it. A top-up already asked for it: it reads "Top-up asked". A change already made: it reads confirmed, nothing is made twice. Nothing made: it waits again as before, and today's count is given back. A give-back that cannot be saved goes to the activity log.
- **B of a top-up Claude proposed, in To do** (the re-review): never an admin who recorded the first payment, added its proof or made its pay link; never while Claude's proposals or top-up proposals are switched off ("decide this after they are back on, or reject it"); and only after opening the bank line, and the slip when there is one, on the To do card (**Open the bank line**, **Open the slip**; the server keeps who opened them). A super admin's "confirm anyway" never passes these.
- **Turned down in To do**: a top-up Claude proposed that is rejected in To do makes the proposal read turned down (counted as wrong for the switch) and gives back today's count. A top-up asked counts as decided for the switch.
- **Smaller fixes** (the re-review): a top-up proposal whose records cannot be read waits and is tried again (never "out of date"); a slip kept in Google Drive is a slip: it must be opened (it opens in Drive) and counted as opened; numbers spaced out ("071 234 5678") are refused in a reason; the list is newest first by number.
- **2.83.0 together**: a top-up asked or made after Claude proposed makes the proposal out of date; a payment that has a top-up, or is one, is never set to an amount (fix it by hand); top-up ledger ids (`pay-P-…`) never clash with `-setN`; the kinds are frozen once registered.

## [2.83.0] - 2026-12-24

**Top up a payment** (the owner, 24 December 2026: payments confirmed for less than the money in the bank, R90 in the bank and R75 in the app, left the difference "never accounted for"; and "give Claude more permission but two admins approve"). No amount, hold rule or waiting period changes, and no change to who may confirm.

### Added
- **"Top up this payment"** (admin, a member's payments, and Money > Fix the money > "Payments smaller than their bank line"): a full admin gives the real amount of a confirmed payment: the bank line tied to it, a free bank line of the same member (or a payer known as theirs) within 7 days, or the slip's amount with a reason (at least 10 letters, with the amount). It makes a **top-up payment for the difference** (its own P-number, "Top-up of P-…", the same method, waiting for a check), and a **different full admin confirms it** as any payment in To do; the admin who asked cannot ("You asked for this top-up. A different admin must confirm it."), and Claude never can. At most R1,000 more; one open top-up per payment.
- **Where the difference goes**: once confirmed it pays what the member owes now in the usual order (joining fee, then contributions oldest first) and the rest becomes money paid ahead. It counts **from when it is confirmed**, never earlier: it never ends a hold, or makes a contribution "on time", back in time, and a top-up waiting for a check never keeps a member off hold. The first payment is never rewritten.
- **One bank line for both**: on confirm the top-up is tied to its first payment's bank line (their total is never more than the line). Bank vs app, the nightly check and the money check treat the two as one line: no "not seen in the bank" or "waiting payment" for the top-up, and a payment and its top-up are never "possible doubles".
- **Claude may suggest top-ups** (robot `adminTopUpSuggest`, `tools/money/robot.mjs topups` and `topup-suggest`; it reads numbers only): a suggestion shows "Suggested by Claude" in Fix the money; a full admin asks for it (the top-up then says "suggested by Claude") or dismisses it with why, and a different full admin confirms it. Claude can never ask for, dismiss or confirm a top-up.
- **What the member reads** under the top-up, once confirmed: "R15 added to your money paid ahead (your R90 payment on 1 Dec 2026).", or "R15 paid what you owed (…)", or both ("…paid what you owed, and the rest was added to your money paid ahead (…)"). Translations in isiZulu, isiXhosa, Sesotho and Setswana are drafts for a first-language reader. A top-up waiting or not accepted is the admins' own check and is not shown to the member.
- Activity log: "Top-up asked", "Top-up suggested by Claude", "Top-up suggestion dismissed", and "Payment confirmed … · top-up of P-…, counted from now".

### Guards
- **The cash deposit fee** (the owner's decision of 24 Dec 2026): R5 or less more on a cash or ATM deposit (R80 for R75, R70 for R65) is the cash deposit fee, kept by the society: no top-up ("R5 more on a cash deposit is the cash deposit fee (R5, kept by the society). There is no top-up for R5 or less on a cash or ATM deposit."), and such payments are not listed. Bank vs app and the tie suggestions now say "the cash deposit fee (R5, kept by the society)", not "the bank's fee".
- Refused: a bank line tied to another member's payment too (named), a line with a note only, a waiting copy of the same bank line (the admin who recorded it withdraws it, or it is rejected, first; the P-number is named), the admin's own membership, and a payment that is not confirmed or is itself a top-up.
- A warning before asking when money paid ahead was added by hand the day the payment was confirmed for the same difference ("If that was this money, do not top up"); the admin must say it is not the same money, and the top-up keeps the warning.
- The confirm is checked again in the same save: the first payment still confirmed, no other member's payment on the line, and the total not more than the line.

### The review of this release (24 December 2026), fixed before release
- **A free bank line chosen for a top-up is held from the moment it is asked for**: its record names the first payment and the waiting top-up, so nobody records it from the statement, ties it in Bank vs app or has the app tie it meanwhile ("already tied to P-… and P-…"). A rejected top-up gives the line back as it was. The confirm reads every bank record of the first payment again in its save: a record made from the chosen line, a line tied to the first payment meanwhile ("ask again from that line"), or a tie that no longer names it, stops the confirm.
- **A payment with a top-up that counts or waits is never undone or re-opened on its own** ("P-… has a top-up (P-…). Undo or reject it first"); a top-up's amount is never changed (reject it and ask again), and a top-up is not "undone and checked again". A rejected top-up re-opened by a super admin is its payment's open top-up again (never one whose chosen line was given back).
- **From a slip only when a read of the slip shows the amount** (the phone's, or Claude's when it was sure), once per payment; otherwise tie the bank line first. **At most R1,000 in top-ups per payment in all.** Never on a parked bank line.
- **The cash deposit fee once per cash line** (the owner): when a cash or ATM line holds more than R5 extra, R5 is still taken off (R155 in cash captured as R75: a R75 top-up).
- **The owner's decision: when Claude suggested a top-up, the admin Claude works for may ask for it, never confirm it** ("Claude suggested this top-up for you, so a different admin must confirm it."). The admins who recorded or confirmed the first payment may confirm its top-up.
- **A held line is never moved, and a reject gives back only what the hold added** (the re-review): moving a bank line to another payment, or a bank repair, refuses a line held for a waiting top-up ("held for top-up P-…; decide it first"); a rejected top-up takes only itself (and the first payment, unless the line named it before) off the line, so a tie made meanwhile stays. A top-up on a chosen line is never re-opened, and a top-up is never restored (ask for a new one).
- **The confirm card** shows what the top-up is of, the real amount and how it is known, the first payment's slip ("View the slip of P-…") and what was read on it, the cash deposit fee taken off, and, highlighted, credit added by hand that day for the same difference: the admin who confirms says "It is not the same money" too.

## [2.82.0] - 2026-12-24

**Withdraw my recording** (the owner, 24 December 2026). No rule, amount, hold or waiting period changes, and the two-admin rule is untouched: withdrawing confirms nothing.

### Added
- **"Withdraw my recording"** (admin, on the payment in To do > Payments and on the member's page). The admin who recorded a payment from the bank (a statement line, Record all, lines recorded as one payment, or a deposit on the bank list; a payment Claude recorded for an admin counts as that admin's) can withdraw it while it still waits for its first check. They say why (at least 10 letters) and confirm. It is for a recording made by mistake: before, the only way was a reject by another admin, and the member then saw "Payment P-… was not accepted. This money was already counted in another payment." on Home for 7 days, for a mistake that was ours.
- **A withdrawn payment is gone for the member**: not on Home, Pay, the payments list or a receipt, and it is never counted: not in the money figures, the money check, Bank vs app, possible doubles, the same slip, This week or the reminders. Its bank line is free again: the record made from the statement line is taken away (one added by hand goes back to "not linked to a member"), the tie of lines recorded as one payment goes, and a suggestion naming it is dropped. A copy of each is kept on the payment.
- **The other admins see it**: on the member's page ("Withdrawn by …, date: why. The member does not see it.", grey), on This week ("Recordings withdrawn", with who and why; the WhatsApp summary has the count only), and in the activity log ("Payment withdrawn": the payment, BP number, amount, who recorded it and why).

### Rules
- Only the admin who recorded it, and only a full admin. Never another admin, a limited or view-only admin, Claude, or a super admin viewing as a member.
- Only while it waits for its first check: never once confirmed, rejected, undone, re-opened or restored, nor when money from it was counted or early help is marked on it, nor while another admin has it open to decide.
- **Only a recording from the bank** (the review of #324): never cash given to an admin or a slip sent to an admin, nor a payment a different admin added a proof to. Those read "Cash and slips must be rejected by a different admin.": the member's proof or cash must never vanish quietly, and cash has no bank line to show up again.
- A deposit added by hand goes back on the list as it was before it was linked (who linked it and when are cleared; the copy on the payment keeps them). The bank records are read again in the save itself, so a line tied meanwhile stops it.
- Not when its bank line is split with other members' payments, tied by the app or by two admins, in a cash batch, or named by a fix waiting for a second admin: then a different admin rejects it, as before.

## [2.81.2] - 2026-12-24
### Fixed
- **One thank-you per family after giving help** (member Home): "Use R… of my money paid ahead" showed "Thank you. R… went to help the family." on top of that family's own "You gave R… to help finish for the late …. Thank you.", so each family had two. Now the family's own line is the only one (read out to screen readers once).

## [2.81.1] - 2026-12-24
### Changed
- **The bead cloth on every open contribution** (admin, Money): when two or more contributions are open, each one now shows its own bead cloth with its collected total, not only the first (the others had the plain bar). A stopped contribution still shows no progress.

## [2.81.0] - 2026-12-24

**Each member's own pay link** (the owner said yes on 24 December 2026). No rule, amount, hold or waiting period changes, and no change to who may confirm: a different admin still checks every payment.

### Added
- **A private pay page for one member, with no code.** A full admin makes it when they WhatsApp a member (To do > On hold: "Add their own pay link"; To do > Remind today: "+ Pay link"; or the member's page, More > Their own pay link) and the WhatsApp message carries it. The app never sends it: the admin does. The page shows the member's first name, "You owe R…", our bank details with their BP number as the reference (with Copy), and where to send the proof (amount, date, photo or PDF). "I will pay on…" and "I need help" open WhatsApp to the society's help number with the member's words. Nothing about the family, no leaving, no change of details, and it never signs anybody in.
- **One proof for each link, as the member's own payment**: it goes through every check of a payment sent in the app (the same slip, possible doubles, the slip's date), waits for an admin's check as always, pays the oldest first, and never ends a hold before it is checked. Then the link stops working. It never uses up the one buddy help in 6 months.
- **The link works 14 days**, a new link stops the one before, and "Stop their link" on the member's page stops it at once. Making, stopping and each proof are in the activity log (the BP number only, never the link). Only full admins make or stop a link; never a limited admin, a member or Claude.

### Security
- The link is 32 letters and digits (about 158 bits) from the system's secure random numbers; only a scrambled copy with the server's secret is kept. The 14 days are checked on the server. A made-up, old, replaced, stopped, used or expired link, or one for a member who left, all read "This link does not work any more. Please ask an admin for a new one." One internet address gets 60 looks a day. The page is told only the first name, BP number, amount, bank details and the end date.
- The link leaves the address bar as soon as the page opens (the browser may still keep the visit in its own history, so the link works 14 days and for one proof only); the member site sends no referrer (`Referrer-Policy: no-referrer` and a meta tag), and a page opened with something in its address is not kept in the saved copy on the phone (both sites). The server's answers are never cached (`Cache-Control: no-store`).

### Security review (24 December 2026), fixed before release
- **The admin who makes a member's pay link never confirms a payment sent with it.** The link keeps who made it, the payment says so ("made by …" in its checks), and the two-admin rule stops that admin, also as a super admin with a reason ("You made this member's pay link, so a different admin must confirm the payment sent with it."). For 30 days they do not confirm any payment sent from that member's account either, as after sending a sign-in link.
- **Stopping or replacing a link while its proof is being saved now holds.** The link is claimed while the proof is saved and deleted only once it is saved; a save that fails gives it back only if it was not stopped or replaced meanwhile, and a link made during a save is not forgotten (Stop and status still see it). The buddy link works the same way now. The amount, date and file are checked before the link is touched.
- An uploaded file must really be a photo or a PDF (JPEG, PNG, WebP, HEIC/HEIF, PDF), judged by its first bytes, for every upload. A photo whose name does not match what it is (a WebP or PNG named .jpg) is still taken, and kept as what it really is.
- No pay link for a family dealing with a death or a member who asked to leave (as the buddy link); limited admins no longer see the pay-link buttons.
- A look with no internet address shares one daily count instead of having none, and a link for a society that does not exist writes nothing.
- After the re-review: a link stays claimed for 7 minutes (longer than a save can ever run), and a saved proof always uses its link up, so one link never gives two payments. Many pay links from one admin no longer push out another admin's sign-in or cellphone block: the same admin doing the same thing again replaces their earlier entry, and every entry of the last 30 days is kept.
- The page is given only the four bank details (bank, account name, account number, branch code). Expired pay and buddy link records are deleted every night.

## [2.80.0] - 2026-12-24

**Bead icons everywhere and seven more bead screens** (the owner's choice B and yes on 24 December 2026). No rule, amount, hold or waiting period changes.

### Added
- **Bead icons** (drawn in code): on the five Home tiles (a coin, a house for My family, a candle for Report a death, a chat bubble, a person) and on the admin To do rows. Support requests have the soft candle. Line icons stay for moving around, forms, money lists, errors and warnings.
- **Your payments**: the newest payment shows as beads. Being checked: an hourglass, "Payment sent", "You do not need to send it again". Confirmed (for 7 days): a green tick, with the amount, who it was for, anything still to pay and the day it was checked. A payment not accepted keeps its card with the reason, and a family dealing with a death sees no tick.
- **Welcome after joining**: the bead diamond and "Welcome to Busizwe Phuthuma", once, with a reminder to add the family list while it is empty.
- **Support is back**: for 7 days after a hold ends, Home shows a bead calendar, "Your family is supported again", with the day.
- **Help** has a bead band at the top.
- Admin, **Bank vs app**: when nothing is apart and nothing is left to fix, the bead diamond and "Bank and app agree, R0.00 apart".

### Changed
- **The loading picture** is the bead diamond filling up (societies that chose another loading picture keep it).
- **The after-death picture** for WhatsApp is now calm: the soft candle, "What we did together", "For the late …", the amount and the day it was given to the family. No heart and no cheer.
- After sending a payment the picture is the hourglass; after reporting a death it is the soft bead candle, also on the quiet Home.
- **The shield is gone** from the app.
- No confetti after sending a payment: it is received, not yet confirmed.
- "Supported again" waits while a payment is being checked, or was not accepted or undone in the last 7 days.
- Admin, Bank vs app: nothing apart but groups still to fix reads "R0.00 apart, 2 to fix", not "agree".
- The after-death picture says "last paid on" when the family was paid in parts.
- On the quiet Home a late own contribution reads "Your own R75 is still to pay. It was due …".
- Translations of the new member text are drafts for a first-language reader.

## [2.79.0] - 2026-12-24

**Quiet Home and the bead work** (the owner said yes on 24 December 2026). No rule, amount, hold or waiting period changes.

### Added
- **A quiet Home for a family dealing with a death**: "We are sorry for your loss", a beadwork candle, "For the late …", "Lala ngoxolo", and each support request in calm words for where it is (being checked, names being checked, waiting its turn, members paying, part sent, paid, checked again, not approved) with its request number, steps and days. No "All paid", no Help to finish, pay-ahead or BP number tips, and no notice from the admins there. The family's own contribution is still said, quietly, with a Pay button when it is owed; holds, a paused membership and a payment that was not accepted are still shown. The hold line there does not say "the start page says when" (it is the start page). It lasts while a request is open; after payment until 30 days after the death; after "not approved" until 30 days after the report.
- **"Your own beads"**: one bead for each family the member helped, seen only by that member; tap a bead for the name. It takes the place of "… in a row paid on time". Never gaps or scores, and never their own family's contribution.
- **Bead work** (drawn in code, no image files): the motto and a bead band on both sign-in pages; a bead mark on "All paid" and "Payment sent"; the joining steps as beads that fill; a bead cloth on the open contribution under Money (one bead is one contribution, full at R15,000); a bead mark on "All done" when To do is empty.

### Changed
- **"Names being checked"** is now part of the quiet Home (it was a gold line under the money card).
- **The progress picture for WhatsApp is the bead cloth**: "Every R75 adds a bead", the amount collected, "Please pay by" with the day, and "Together we filled it" when it is full. It says to use your BP number, then to send your proof in the app (Pay) or to an admin, with the member page's address. No names or counts of who paid.
- **Pictures write amounts as the app does** ("R8,550", no longer "R8 550").
- On the quiet Home, a request on hold reads "We are checking this request. An admin will contact you."
- **After a death is reported there is no green tick or confetti**, also for a grieving family's own payment: a candle and plain words.
- Admin: a slip opened from a member's page is dropped from memory when the large view closes ("Open in new tab" uses the server's own link, so it still works after that); the "wait for a different admin" card says "you recorded or changed".
- Translations of the new member text are drafts for a first-language reader.

## [2.78.0] - 2026-12-24

**The admins' day** (the owner said yes on 24 December 2026). No rule, amount, hold or waiting period changes, and no change to who may confirm: a different admin still confirms every payment an admin recorded.

### Added
- **"Ask an admin on WhatsApp"**: after an admin records payments (Record a payment, the member page, Check the bank statement, Bank vs app), and on To do > Payments to check, a card says "6 payments (R450) you recorded wait for a different admin to check." Its one button opens WhatsApp with "6 payments (R450) wait for a different admin to check. Please open To do:" and the link, for the admin to send by hand. Counts and the total only: never a name, a BP number or a payment number. It counts the payments this admin may not confirm themselves, with the same two-admin rule the server uses.

### Changed
- **Confirming a payment answers at once.** Everything about the money (the payment, what the member owes, holds, money paid ahead, the ledger, help to finish, the activity log) is saved before the answer, as before. Only learning who paid for whom (the payer register and the payer memory) runs after it. If that fails, it is kept on the Problems page and the nightly run does it ("Payer learning caught up"); no money changes then.
- **To do opens in two waves**: what waits shows first, then the possible doubles and the rest; one opening never asks the same thing twice. Measured with invented data: the first card after about 0.3 s instead of 5.6 s on a slow connection, and fewer server and database calls (sign-in and To do 17 to 15 calls, 60 to 56 reads; Payments to check 17 to 12 calls, 52 to 34 reads).
- **The held amount's dates** on a family's payment are worked out from the member summary, not by reading every member. The money paid out still uses the full count.
- **The WhatsApp reminder to a member on hold** no longer ends with "Tip: you can pay ahead for up to 6 contributions…" (the owner, 24 December 2026): what is late comes first. Members not on hold still get the tip.
- **One slip, one download**: a payment's slip is asked for once and downloaded once; the picture, the large view and the reading all use the same copy. It is kept in the page's memory only (never saved on the phone), at most 30 slips, and dropped when the payment is decided or the page closes. A link is never used after it ends (10 minutes); a new one is asked then. "Opened document" is still logged for each link.

## [2.77.0] - 2026-12-24

**The way back, for families on hold** (the owner said yes on 24 December 2026). No rule, amount, hold or waiting period changes.

### Added
- **Home while on hold shows the way back**: each late contribution, the Pay buttons, the admin's check, the 72-hour gap, and a gold step with the day support is back, worked out with the same rule the server uses: "If you pay R150 today, support is back from Mon, 28 Dec", always with "The proof must reach us today too, and an admin must check it before that day" and "A death before support is back cannot be supported". A part paid, a payment being checked, a payment confirmed (the 72 hours running), money paid ahead and extra time each show the right step. No day is said while something is unclear (the joining fee is owed, a payment is being checked for being the same money, money paid ahead is about to pay it, or the closed contributions could not be read); a contribution the page does not know counts as late, so the day is never earlier than the server's; a contribution that falls due before that day is asked for too, on Home, Pay and My family. Money paid ahead that is enough for what is late: "Please do not pay again now: the app uses it within the hour" while a contribution is open, otherwise "it pays what is late when the next contribution opens".
- **One contribution first**: owing more than one, Home has "Pay R150 now" and "Pay R75 first", and Pay offers "One contribution R75" before "Everything R150", with "Support is back only when everything late is paid and checked." Nothing ahead is offered while something is late. Pay also says: "Paying cash at a bank or ATM? Use BP-… as the reference and take a photo of the slip."
- **The three choices** (I am staying, I need help, I want to leave) are three rows with a line each; the one tapped opens.
- **To do > On hold, "Just answer with a number"**: the WhatsApp to a member who chose nothing asks them to answer 1 (a day to pay, in the next 14 days), 2 (I need help) or 3 (I want to leave, "you must also ask in the app"), with the thank-you for the families they helped, "You can pay R75 at a time", when support is back and their BP number. Those who owe one contribution come first, then two, then the rest; a member who never paid a contribution is marked "Phone them". One full admin saves the answer: **1** their day (at most 14 days away, as in the app; "Agree on a day" stays at 28), **2** needs help (as if they chose it in the app), **3** only a note: they ask to leave in the app themselves, with 7 days to change their mind. Never for the admin's own membership, never during an open support request or within 30 days of a death. An answer never ends a hold, and a day that passed stays on record, so the member still cannot choose a new day themselves within 60 days.
- **Remind today** also lists the last day before a hold (with extra time, the day before it ends) and **days 1 and 3 of a new hold**, with the message that says when support is back. At most three reminders for each contribution (a second tap on the same day is not another one); a member drops off once they pay or a payment waits for a check, and a member on hold who chose something, was contacted, or whose family is dealing with a death is not listed. A line on top: "12 reminded, 7 paid (last 7 days)".

### Changed
- **Help**: "You get a reminder first" now reads "An admin may send you a reminder first, but please do not wait for it."
- Translations of the new member text are drafts for a first-language reader.

## [2.76.0] - 2026-12-24

**A wrongly approved death request can be stopped before the first money is paid to the family** (the owner's decision of 23 December 2026). Before, once its contribution had opened, nobody could stop it.

### Added
- **"Approved by mistake?"** on an approved request (Families to pay). One full admin asks and says what went wrong; a different full admin approves (To do, Needs your approval), never for their own family. Both see how many members paid and how much moves. Everything is checked again when it is approved.
- **Every rand goes back to the member who paid it, as money paid ahead**: from a payment, a part payment or money paid ahead, to the cent, once only. Help to finish goes back to the members who gave it (when one payment helped several families, only this family's part), and help from the boost pot goes back to the pot. Money paid ahead then pays what a member still owes, as always. A round-up of R5 or less that was already confirmed stays with the fund or the pot. If the server stops half way, the app goes on by itself, and nothing is given twice.
- **Nobody owes it any more, and nobody is on hold for it.** A hold only for this contribution counts as if it never was; a hold for another late contribution stays. A payment for it that still waits for a check becomes money paid ahead when it is confirmed.
- **A hold for the next contribution can count as if it never happened too** (the owner, 24 December 2026). A member who paid for the stopped contribution, then was late for the next one and went on hold: if that money, had there been no mistake, would have paid the next one on time, that hold is void. The day the payment reached the app decides, not the day an admin confirmed it. Only when it would have paid everything that was late then, and never when it would hide another late payment's 72 hours. The activity log says which holds.
- **The request needs more checks again**: reject it with a reason, or approve it again. A new approval runs every check again and opens a new contribution. The next request in line opens as usual.
- **A text for the members' group** to send on WhatsApp, with no name and no reason. A member who paid sees once on Home that the contribution was stopped and that what they paid is money paid ahead. The family reads that their request is being checked again. Members never see why, or which admins.
- **The nightly money check** has one more check: nothing is left on a stopped contribution. A stop that cannot go on is also on the Problems page as a fault.
- **The stopped contribution's card** (Money, Closed contributions) shows how many members got how much back, and the help to finish given back, worked out again from each member's record every time the app goes on with it, so it is right also after the server stopped half way.
- **The bank stays as it is.** A bank line stays tied to its payment, so Bank vs app says the same before and after a stop. A payment for a stopped contribution can still be tied, moved, undone or restored.

### Changed
- **Death certificates: 6 months** (the owner, 24 December 2026). The owner's setting (More > Admins > Death certificates) now also counts for a request that was not accepted, from the day it was not accepted; before, only from the day a family was paid, so those certificates stayed for good. A certificate of an open request is never deleted. Nothing is deleted until the owner sets it.
- **Privacy notice:** says that Claude (made by Anthropic) may read slips, certificates, bank papers and member records to help the admins, that it can hold a request until an admin has checked it, and that admins always decide about payments and support; that admins write on WhatsApp (Meta); that backup copies and older slips are kept in a private Google Drive; and that death certificates are deleted after 6 months. Translations are drafts.

### Not possible
- After any part was paid to the family, or while a payment to the family is filled in (cancel that one first), or when the next of kin took over because of this death (put that back first). It also stops, with the BP numbers, when what one member paid cannot be worked out for certain, so nothing is ever guessed. The same when a refund to a member who left is filled in and not paid yet.
- Help to finish a second time for the same death: it stays once per death, also after a new approval.

## [2.75.0] - 2026-12-24

**Cash deposit slips: members say how they paid, and cash deposits find their bank lines.** The owner's idea of 24 Dec 2026: a
cash deposit slip has a date, a time, and often a reference or a name that the bank line shows too. A tie is only a note that a bank
line is a payment's money: it never confirms a payment and never moves money.

### Added
- **Members, Pay:** nothing is ticked any more under "How did you pay?". The member chooses **EFT / app**, **Cash deposit at the
  bank or ATM** or **Cash to an admin** ("Please choose how you paid." until they do). If they chose EFT and took a photo of the
  proof with the phone's camera, Send first asks **"Is this a cash deposit slip?"** with **Yes, cash deposit** and **No, EFT**.
  The answer ticks that choice and sends the proof once. It is asked again if they change the choice, the file or go back a step.
  Not asked for a PDF, a screenshot or a proof shared from the banking app. Members' phones do not read the slip (no extra data).
  Translations are drafts.
- **Reading a deposit slip** (admins' "Read the proof", and Claude's read): the time (14:32, 2:32 PM, 14h32), the ATM or branch,
  the depositor's name and the reference typed on the slip. The payment card shows "Deposit slip: paid at 14:32 · ATM S1234 ·
  ref "…" · depositor "…"". "Send Cash", "Cash Send", eWallet and "Cash sent" proofs are never taken for a deposit slip.
- **Admins (full), To do:** when a payment sent as EFT has a slip that reads as a cash deposit slip, the card asks "This looks
  like a cash deposit slip. Is it? The member chose EFT." **Yes, cash deposit** / **No, EFT** sets the payment's method (never by
  Claude, never for the admin's own membership; the money does not change; logged as "Payment method set").
- **Cash deposits tie to their bank lines** (Bank vs app, on save and at night), only for payments whose method is "Cash deposit":
  - **By the app:** the bank line has exactly the slip's amount, is on the slip's day or one day either side, and shows the
    member's BP number or every word of the reference typed on the slip. Only when nothing else could be that line or that payment.
    Shown as "Cash deposit: BP number or the slip reference" in "N tied by the app", with Put back.
  - **Likely, for two admins:** the depositor's or the member's name is in the line; or several cash deposits of the same amount
    on the same day are paired by their slip times, in the order the bank lists that day's lines (from the running balance).
  - Never a line that names another member. One rule decides each line: when the BP number rules (t0, t1) tie a line, the cash
    deposit rules leave it alone. "Tie certain lines automatically" switched off: these wait for two admins like the rest.
  - Each tie keeps its rule (`cd-ref`, `cd-name`, `cd-time`), the rules version (now 3) and its facts as numbers only.
- **"Cash deposit" label** on payments to check and in Bank vs app, and the money check says "cash deposit, confirmed but not seen
  in the bank (look on the slip's date for a cash line of this amount)".

### Not changed
- "Bank deposit" stays as it is. It is what the app saves for a payment recorded from a statement line, mostly EFTs with a BP
  number, so it is never treated as a cash deposit. The BP reference reminder (2.70.0) works as before.
- On live data (24 Dec, read only): 32 confirmed cash deposits, 8 with no bank line. Re-matched from scratch, 3 would be tied by
  the app (all 3 as the admins tied them) and none as likely. None of the 8 untied would be tied: their slips have no reference
  or name the line shows. New slips will be read for the time and place, so this grows.

## [2.74.0] - 2026-12-24

**Ask a buddy before a hold.** The owner's decision of 24 Dec 2026: the "Ask someone you trust to help" link is no longer only for
members on hold, so someone can help before a hold starts.

### Changed
- **Home, for a member who owes but is not on hold:** "Ask someone you trust to help" is folded right under the money card. It
  makes the same private link as before (works 14 days, for one payment). The WhatsApp message reads "Hi. I need help with my
  burial society contribution (R75). Can you help me? This is my private link: …". It is not shown when nothing is owed (a payment
  waiting for a check counts, as on the money card), while viewing as a member, or while the family is dealing with a death.
- **The buddy page** for that member says "Jabu asked you to help with R75." (never "late"). The person sees the same as before:
  the first name, the BP number, the amount and our bank details. Their proof pays the oldest contribution first and an admin
  checks it as always.
- **The server checks it all again:** a link only when the member owes something now (what Home's money card counts); never while
  the family is dealing with a death (an open support request, or a death in the last 30 days, now also checked by the server for
  members on hold), never once the member asked to leave; once in 6 months. On hold, nothing changes: the link asks for what is
  late, under "I need help".
- New member text in isiZulu, isiXhosa, Sesotho and Setswana (drafts for first-language review).

## [2.72.3] - 2026-12-24

**Claude's "seen in the bank" marks wait for a person** (the owner's decision of 24 Dec 2026). No rule for members changes.

### Changed
- **A payment Claude marked as seen on a bank statement no longer counts as money in the bank** until a full admin checks it.
  Until then it does not count towards what a family can be paid (the payout cap), and it stays on the nightly money check's
  "Confirmed payments seen in the bank" list as "Claude saw it on the statement; a person must confirm it".
- **Money check page:** a new card, "Claude saw these in the bank", lists each of Claude's marks (payment number, BP number,
  amount, the statement's dates). Find it on the statement and tap **Yes, seen in the bank** (it counts from then on) or
  **Not seen** (Claude's mark is taken off, and Claude does not mark that payment again; an admin still can). Any full admin
  can decide; Claude cannot. A payment still waiting for a check shows the same two buttons on its card in To do.
- Both answers are written in the activity log.
- **Marks Claude made before this version wait too.** On 24 Dec there were 97 on confirmed payments: 67 also have a bank line
  tied, so they count anyway; **30 (R2,525) count only once an admin confirms them**. Admins: please go through the card.
- Unchanged: a mark an admin makes (the money check's "Save this check") counts at once, as before, and replaces Claude's.
  Claude's recording from the statement (`adminRecordFromStatement`) still links the bank line to the new payment it records,
  which a different admin confirms.

## [2.72.2] - 2026-12-24

**Fixes from a hands-on test of the money screens and the BP reference card.** No rule, tier or matching change.

### Fixed
- **Money check, "Record all" recorded lines just marked "Dealt with…"** (money safety). After "Dealt with N ticked…" (or one line's
  "Dealt with…", or "Yes, this is it"), the filled "Record all 3 (R300)" was still there and recorded all of them. Now Record all
  leaves those lines out, its count and amount follow, and it goes once fewer than 2 lines are left. The page also sends each line's
  key, so the server refuses by itself a line that has a note or is already tied to a payment ("This bank line already has a note…",
  "…already tied to P-…"), names it, and records the rest. A line put back on the list can be recorded again.
- **Bank vs app: ticked lines for different members were offered "as one payment"** (its sheet says "One member paid in parts"). When
  the ticked lines show different members' BP numbers, "Record each for its member" is the filled button, first, and "as one payment"
  is off with "Lines for different members". Lines of one member, or with no BP number, work as before.
- **Member Home: the "Please use BP-… as the reference" card came late** (6 to 9 seconds on slow data) above the admins' notice and the
  tiles, and pushed them about 190 px down, so a member reaching for Pay could tap Copy. The card is now under the tiles, so nothing
  moves when it comes. Same words.
- **The "Reminders" bar** of "Remind N one after another" stayed on screen after opening another screen. It now ends when another
  screen opens.
- **A "None ticked · Tick all" bar** stayed over a money check group after every line in it was done. It is hidden now.

## [2.72.1] - 2026-12-24

**Claude only suggests bank line ties** (the owner: "make claude suggest only", 24 Dec 2026). No rule for members changes.

### Changed
- **Claude never ties a bank line to a payment.** When Claude runs the money check (`settle`), a line with a payment is now
  kept as its suggestion in Bank vs app's likely list, marked "Suggested by Claude" with its reason. One admin ticks it and a
  different full admin approves, as with every other likely tie. Before, Claude's line was tied straight away.
- Claude's suggestion is only for a line on a statement an admin saved in Bank vs app, and it never replaces a match an admin
  sent from the money check. Its reason may hold only numbers and plain words, never a name or a cellphone number.
- Claude may not name a payment on an app payment's line (that would count the payment as seen in the bank).
- Each time, the activity log says "Claude suggests bank line ties" with the counts.
- Unchanged: the app still ties certain lines itself (the BP number or a linked payer, and the same member in date order);
  Claude's notes on lines with no payment (bank charges and the like, from the fixed list) are saved as before and listed in
  the nightly money check; and admins' own money check works as in 2.72.0.

## [2.72.0] - 2026-12-24

**More bank lines tie themselves, only when the app is certain; and cash batches.** Options 1 and 4 of the auto-linking review.
A tie is only a note that a bank line is a payment's money: it never confirms a payment and never moves money.

### Added
- **The app ties one more kind of certain line:** the same member paid the same amount more than once in a few days, and the
  lines (each naming only that member's BP number) and the payments pair up in date order, each pair at most 3 days apart, with
  nothing else that could fit (another member, a payment waiting for a check, a line further away). It never ties a line to
  another member. On invented data shaped like the live statement this adds about 7 in 100 lines to the 35 the app already
  tied, with no line tied to another member.
- **Every tie the app makes keeps its rule** ("BP number, the only pair", "same member, same amount, in date order", or a cash
  batch), the rules version and the numbers it used (days apart, the bank and app amounts, whether the BP number was in the
  reference). Never a line's words.
- **Bank vs app:** "N tied by the app (R…)" under the headline, with **See them**: each line, its rule, and **Put back**.
- **Put back** now also tells the app never to tie that line to those payments again, and unlearns the payer it learned.
- **More > Society settings > Tie certain lines automatically** (super admins; on). Switched off (with a reason, kept in the
  log), the app ties nothing by itself and every tie goes to two admins.
- **The nightly money check** says how many bank lines the app tied that night (or that tying is switched off).
- **Ties to look at** (Bank vs app, super admins, read only): old one-tap ties from the money check where another line of the
  paid date names the member's own BP number. Nothing is changed by the app. On the live data, 10 to look at (24 Dec).
- **Cash batches** (Bank vs app, full admins). Steps for an admin who pays members' cash in at the bank:
  1. Before you go to the bank, open Bank vs app, **Cash batches**, and tap **Make a cash batch**.
  2. Tick the cash payments you are paying in (cash handed to an admin, confirmed or waiting for a check) and the day.
  3. The app gives a code, like **CB-1001**, and the total. Pay in exactly that total and type **CB1001** as the reference.
  4. When the statement is saved, the app ties the line with that code and total to all the batch's payments.
  5. Forgot the code? A line of exactly the total within 3 days (and only one) shows in the card: tap **Ask to tie**, and a
     different full admin approves. Wrong payments ticked? **Change** or **Delete** the batch, with a reason, until it is tied.
  A batch code never starts with 0, so it is never read as a BP number. Claude cannot make, change or delete a batch.

### Changed
- **Money check, Save this check:** the matches it found are no longer tied with one tap. A certain one is tied by the app;
  every other one waits in Bank vs app's likely list, marked "From the money check", for two admins (one asks, a different
  full admin approves). "Yes, this is it" works the same way.

## [2.71.0] - 2026-12-24

**Cleaner money screens, and ticking many at once.** The owner asked for "cleaner ui on the buttons and money fixes" and "bulk select
available in money fixes?". Admins only. No rule changed: everything ticked goes through the same steps and the same approvals as
when it is done one by one (never fewer admins). How lines are matched is not changed.

### Added
- **Tick all / Untick all** above the likely ties (Bank vs app) and above Payments recorded twice (To do). A line says how many are
  ticked, and the button says what one tap does: "Tie 12 ticked", "Undo 3 ticked".
- **"Dealt with…" on several lines at once** in the bank statement check: tick lines in a group (or Tick all), tap "Dealt with 4
  ticked…", write one note. The note is saved on each line and logged for each line, as when it is done one by one.
- **"Record each for its member"** in Bank vs app, beside the button for the ticked lines, when every ticked line in the "In the bank"
  groups shows a BP number: each line becomes its own payment for that member (what they owe first, oldest first, the rest paid
  ahead), waiting for a different admin to confirm it, as "Record all" in the bank statement check. A line the app stops (it looks
  like a payment already in the app, or it is tied already) is skipped and named, to record by hand.

### Changed
- **Bank vs app, the bank statement check and Payments recorded twice:** each line shows its date and member on the left and the
  amount on the right; numbers such as P-0503 and BP-0101 no longer break over two lines. A line's own actions (Record, Add a note,
  Park it, Put back, Reject, Correct, Dealt with…) are quiet links instead of a wall of buttons. Each group has one filled button;
  the button for ticked lines appears once a line is ticked, with the count ("Record 2 ticked as one payment").
- Long explanations are folded under "How this works" (ticking, Record all, saving the check, money-out lines, Payments recorded
  twice). "Record all" is at the top of its group, and "Save this check" comes before "Download the work list".
- The bank statement check: each group's count sits under its name (as on Bank vs app), and shorter names fit a small phone:
  "In the bank, waiting for a check", "In the bank, member known, not recorded" (the same words as Bank vs app), "The claim and the advance".
- To do: a slip's short line ("Slip: R75 · Wed, 25 Nov") wraps between its parts on a small phone, never inside one.
- Bank vs app: "Or its CSV file" is a link under the upload button; what Bank and App mean moved into "How this works".
- Payers: Forget and Take off are small buttons beside the member instead of full-width ones. Fix the money: the buttons of a money-out
  line keep their own width.

## [2.70.0] - 2026-12-24

**A kind reminder to use the BP number as the bank reference.** Only 60% of bank lines carry a BP number, and the share did not
rise in 7 weeks. With the BP number, a payment is found in the bank straight away (right 99.1% of the time). Nothing about money
or support changes.

### Added
- **Members, Home:** a member whose last payment reached the bank without their BP number in the reference sees "Please use
  BP-0123 as the reference when you pay. It lets us find your payment in the bank straight away." with a big **Copy BP-0123**
  button and **Got it** (hides it until a newer payment comes in without the BP number). Not shown for cash, a buddy's payment,
  one bank line for several members, a payment whose bank line is not tied yet, or a payment older than 120 days. The server
  decides from the member's own tied bank line and sends only yes or no: never the words of the bank line, a payer's name or an
  account number. The phone asks only after a bank payment and keeps the answer for 12 hours. Translations are drafts.
- **Admins (full), Money > Reference reminders:** "BP in reference: N% this month (was M% last month)", and the members whose bank
  payments of the last 3 months came in without their BP number, with counts ("2 of 3 payments without the BP number"), a
  WhatsApp button each and "Remind N members one after another" (members whose last payment already had it are left out of that).
  The message is warm and short and names only the member's own BP number.
- Pay is unchanged: it already shows the reference first in the bank details, large, with Copy.

## [2.68.0] - 2026-12-24

**Sending a slip keeps working as the payments grow.** Each slip a member sent made the server read every payment waiting for a
check or confirmed, whole (917 payments, 1.05 MB on 24 Dec), only to compare the slip pictures. One read stops at 5,000 rows, so
from about August 2027 (about 500 payments a month) every slip would have failed. Members and admins see no change.

### Changed
- **Sending a slip** reads only the payments that have a slip picture fingerprint, and only the six facts the check uses: 116 rows
  and 30 KB instead of 917 rows and 1.05 MB (live data, 24 Dec). The same look-alike slips are flagged as before.
- **Possible doubles** (To do and the Doubles page) still looks at every payment, but reads only the facts the pairs need:
  about 0.57 MB instead of 1.14 MB. The robot's queue reads the whole payment for the pairs it sends only.
- **How the app is doing** and **Insights** read five facts of each payment instead of all of it.
- **Saving a bank statement and tying bank lines** read only the facts of a payment the matching uses (0.26 MB instead of
  1.05 MB each time; saving a statement reads them twice). The payments a statement shows arrived are read together (one read
  for up to 300) instead of one by one before each is marked "in the bank". The same ties and marks as before.
- **No read stops at 5,000 rows any more.** A read of a whole list goes on page by page, in the same order, each row once (up
  to 200,000 rows, then it fails loudly as before). Three checks that refused at 5,000 rows are gone.
- The database read (`doc_query`, migration `20261224160000_doc_query_fields.sql`) can return only some fields and go on after a
  given row. The old call still works the same, so the server and the database can be released in either order: a server newer
  than the database reads the old way until the database catches up.

## [2.67.0] - 2026-12-24

**The app uses less data and opens faster on slow phones.** Nothing members or admins do changes, and no rule changes.

### Changed
- **A new version downloads only what changed.** After an update the phone downloads only the files that changed (often one
  small file, about 4 KB), not all of them again (up to 120 KB on the member site and 310 KB on the admin site). The first visit
  no longer downloads every file twice. "New version ready" works as before, the app still opens without signal, and a version is
  never a mix of old and new files: each file is checked against the new version's list before it is kept.
- **Slip photos use much less data.** Photos and screenshots over 250 KB are made smaller on the phone before they are sent (at
  most 1280 px on the long side): a large screenshot is sent as about 70 KB instead of up to 800 KB, a camera photo as about
  30-80 KB. PDFs and small pictures are sent as they are. Checked first on invented sample slips: "Read the proof" and Claude read
  the same amount, date, reference and account number as before. Photos admins add with "Record a payment" are made smaller the
  same way.
- **Both sites open faster on slow data:** the phone asks for all the start files at once, and on the admin site Bank check, Bank
  vs app, Fix the money, the pictures, This week and Errors and slow calls load the first time they are opened. In a slow-3G test the admin sign-in page
  was ready in 7.7 s instead of 9.1 s, and the member page in 3.3 s instead of 3.9 s.
- **Files that never change are kept on the phone longer:** the proof-reading libraries for a year (their folders now carry their
  version), the how-to videos and the icons for a week. The pages, the code and the version are still checked every time.
- **App icons are about 70% smaller** (the same pictures and sizes).

## [2.66.1] - 2026-12-24

**Why the nightly backup stopped, shown in the app.** Since 2.29.0 (19 Dec) the app accepts a backup only from the owner's own
backup script, named by its Google client id in the Supabase secret `BACKUP_CLIENT_IDS`. That secret was never set, so every
night since 20 Dec the script ran and the app refused it ("403"); the last backup is 19 Dec.

### Added
- When the owner's script is refused only because the app does not know its Google client yet, the app keeps that client id (it
  is not secret) and **Storage and backups** (More > Super admin) says so in red with the id to put in `BACKUP_CLIENT_IDS`. It
  disappears once a backup works. Calls from anyone who is not an owner keep nothing.

## [2.66.0] - 2026-12-24

**Payment slips move to Google Drive after 4 months, so members can keep sending slips.** The app's free file storage is 1 GB.
Slips take about 168 MB today and about 150 MB more each month, so it would be full around May 2027, and then members could not
send a slip. The owner decided on 24 Dec 2026: the app deletes its own copy of a payment slip 4 months after the payment was
settled, once the copy in the owner's Google Drive has been checked. Death certificates and other family documents are always kept.
Members see no change.

### Changed
- **The app's copy of a payment slip is deleted 4 months (120 days) after the payment was confirmed or rejected**, only when all
  of these are true:
  - the owner's backup script copied it to Google Drive (it still does that 90 days after the payment was settled) and the copy
    was the same size;
  - on the night of the delete, the script opened the Drive copy and found it there, not in the bin, and the same size as the
    app's file. The app refuses a delete without this check, so an older script can never cause one;
  - it is the slip that came with the payment, as the member or an admin sent it: never a bank statement picture, a cash receipt,
    a proof added or replaced later, an undo or pair proof, a death certificate, an ID copy, a bank letter or any other file;
  - nothing is open on the payment: not undone, held or waiting for a check, no fix waiting for a second admin (an undo, a bank
    line tie, a refund…), not in an open pair of possible doubles, on the "not seen in the bank" list, or with a refund of credit
    waiting for the member, and Claude was not asked to read it. If in doubt, it is kept.
  One owner is enough now (since 2.29.0 a second owner's script had to agree, so nothing was ever deleted). The log says
  "Deleted slips kept in Google Drive" with how many and which payments.
- **The payment keeps everything else**: its record, amount, who checked it and what was read from the slip. Admins see
  **Slip in Google Drive** and **View (Google Drive)** instead of the picture: on the member's payments, on a pair of possible
  doubles, and when an older link (a possible double, a payment's history) is opened. Only people the Drive folder is shared
  with can open it. When Claude reads slips, a deleted one is skipped and marked as in Google Drive.

### Added
- **Storage and backups** (super admins, More > Super admin, next to Errors and slow calls): storage used of the free 1 GB, the society's files,
  slips waiting to be copied, copied to Google Drive, deleted from the app, to be deleted in the next 30 days and kept for good,
  the last backup, the last slip copy and the last delete.
- **The backup's health.** "Last backup: 5 days ago" in red there, and a red **Backup** row at the top of To do for super admins
  when the last nightly backup is more than 2 days old. (The last backup the app knows of is 19 Dec 2026 at 00:14 UTC; the owner
  will check the script in Google.)

### For the owner: paste the new backup script (once)
The app keeps working with the old script (backups and copies to Drive go on), but it deletes nothing until the new one is in.
1. On a computer, open script.google.com and the project **Society app backup**.
2. Open **Code.gs**, select everything in it and delete it.
3. Paste the whole of `tools/backup/backup.gs` from this release (main branch), then tap **Save** (the disk icon).
4. Choose **backupNow** at the top and tap **Run**. If Google asks for permission again, allow it.
5. Tap **Executions** on the left: the run should say Completed, and the log "Saved busizwe-phuthuma-… records".
6. Nothing else changes: the same nightly time, the same Google client. While you are there, look at the last runs: the app
   has had no backup since 19 Dec. If a run failed, its error says why (Google also emails it to you).
7. Check in the app: More > Super admin > Storage and backups shows today as the last backup.
Do not delete or move the "Society app backups/Payment slips" folder in Drive: after 4 months it is the only copy of a slip.

## [2.65.0] - 2026-12-24

**Saves no longer wait for each other, and the 15-minute hold check does far less work.** Nothing members or admins see changes:
no rule, hold, amount or screen is different. The server just stops rewriting records that did not change.

### Changed
- **A save writes only what changed.** Every save of a member (a payment confirmed, a hold, a family change, even a check that
  changed nothing) used to rewrite the member, the whole member list admins read (88 KB) and the society record. Two saves at the
  same moment then waited for each other or had to try again ("The system is busy"). Now a member is written only when something on
  it changed, the member list only when that member's line in it changed, and the society's totals only when the numbers change.
  The member list and the totals stay exactly what rebuilding them from the members gives (tested after every kind of change).
- **The hold check every 15 minutes** (it took 6.6 s on average, up to 15 s, and failed three times on 23 Dec):
  - It reads the members, the payments waiting for a check, the contributions and the society once a run (it read them two or three
    times, and once more for each member with money paid ahead).
  - It opens a save only for a member it will change. Before, every member with money paid ahead and a contribution kept owing got a
    save on every run, even when the money was too little to pay anything.
  - It skips a run when nothing it reads has changed since the last one and nothing has fallen due: it then reads one small record
    and a short summary from the database. It still runs in full at every pay-by time, at the end of extra time, when the next
    contribution in line can open, whenever a record changes, and at least once an hour. Holds start and end at the same times as before.
- On an invented society about today's size (400 members, 1,000 payments, 78 with money paid ahead, 34 kept owing), a run with nothing
  due went from 217 reads (5.6 MB), 68 saves and 205 records written (5.3 MB) to 6 reads (143 KB), no save and one small note; a run
  with nothing changed since is 1 read and the summary.

### Technical
- `adminauth.withMember`/`withTwoMembers` save the member only when `same.canon` differs from when it was read (or credit lines were
  added); `roster.put(tx, sid, rosterData, ...members)` writes the roster only when an entry is new or different (also heals an
  out-of-date entry) and `counts` (with `at`) only when they change. New `lib/same.js` (`canon`, `same`, `copy`).
- `admincalls.applyCredit` tries `creditStep` on a copy first and opens a transaction only when it changes the member; takes the hold
  check's `facts`. `callline.openNext(sid, now, facts)`.
- `adminmembers`: `holdFacts`/`readPeople` read once, `holdWith` puts saved members back into the facts, `runHoldCheck`, `nextHoldTime`,
  `holdStamp`, `holdSkip`, `HOLD_FULL_EVERY` (1 hour). `private/holdcheck` keeps `{ at, full, stamp, next }`.
- Migration `20261224120000_doc_stamp.sql`: `doc_stamp(parents, paths)` returns `{ n, v, at }` (count, sum of versions, latest
  `updated_at`), server key only; 8.5 ms on the live data. Without it (before the migration is applied) every run is in full.
- Tests: `unit/hotrows`, `unit/holdskip` (a copy that may skip and one that always runs in full, every 15 minutes for 80 hours, stay
  the same), `unit/holdcost` (`unit/countdb.mjs` counts reads and writes), `int/serverwrites`; `int/helpers.versionsOf`.

## [2.64.0] - 2026-12-24

**Better error records and a fuller activity log, so problems are caught early.** For admins only; members see nothing new, and no rule changes.

### Added
- **Errors and slow calls** (More > Super admin, for super admins and the owner): what went wrong in the app in the last 7 days, faults first. At the top: faults, slow calls, network trouble and refusals, each counted for today and the last 7 days. Faults are grouped by what the app was doing (the busiest first) and fold open to each time it happened: when, the request number, the screen, who was calling (a member, an admin, Claude or nobody signed in), how long it took, and the version. A fault the page saw and the server's own record of the same reply are one row. "Page loads with more than one fault" shows screens where several things broke at once. Slow calls show how many, the slowest and the typical time. Refusals (a normal "no", such as a wrong code or a slip sent twice) are hidden until "Show refusals" is ticked.
- **Every error record now says** its level (fault, refusal, slow or network), the version of the app, what the app was doing, how long it took, a short request number, the kind of caller, the screen, and for a database problem the database's own code (57014 is a timeout) in plain words.
- **Slow calls are kept** even when they work: anything over 3 seconds, so timeouts are seen coming.
- **The pages report more:** script errors, page files that did not load (also when the whole page failed to open: it is reported the next time the app opens), sending while offline (kept on the phone and reported once it is back online), and the network giving up. Each with the screen, the version, the kind of phone in a few words ("Android 13 Chrome 120") and whether it was online. The same problem is sent at most once a minute, and only a few a minute.
- **An admin's failed read is kept now** (it went to no society's list before, so a To do read that timed out was never seen there).
- **Nightly jobs that fail** (holds, Help to finish, early help, bank ties, the money check and its reads, flags, certificates) are kept as faults too, not only in the server's own log.
- **Activity log filters:** by who (an admin, a member themselves, the system or Claude), by kind (payments and credit; Help to finish and the pot; holds and reminders; members and families; deaths, contributions and payouts; bank and money checks; settings, admins and sign-in; members' own actions; system and Claude) and by BP number, and "Show older" for the lines before the latest 400.
- **More in the activity log:** what members do themselves is now written as "Member BP-…": a payment sent (and a buddy's payment, without the buddy's name), a death reported (the request number only), a bank letter added, the ID number saved (never the number), a person asked for, the privacy notice accepted, and a buddy link made. Choosing on hold, giving help, saving a first family list and changing the secret code were logged already. For admins, Remind ("Reminded a member"), a slip read on the phone and "Check unpaid now" are logged now too. A test lists every action that changes something and fails if one does not write a log line.

### Changed
- **No personal details in error records:** names are taken out of the messages kept (only the app's own words stay), as are cellphone, ID and account numbers and emails. An admin is named by first name, no longer by email; a member by BP number, as before. A cellphone number typed into the BP box at sign-in is no longer kept.
- **The problems list does not grow for ever:** each night refusals, slow calls and network trouble older than 30 days and faults older than 180 days are removed, and the nightly money check's line in the activity log says how many. The activity log itself is never trimmed (it cannot be changed or deleted).
- The Insights page counts the page's own errors as errors (they were counted as refusals).

## [2.63.1] - 2026-12-24

**To do keeps its reminders and warnings when the database is busy.** On 23 Dec the first To do screen sometimes left out Remind
today, On hold, the warnings and the possible doubles: it asked the server four big questions at the same moment, and the database
stopped them after 8 seconds. Nothing members see changes, and no list, count or rule changes.

### Fixed
- **To do asks one question at a time.** It reads its lists (with the possible doubles) first, then everything else in one call:
  Remind today, extra time, payer links, On hold, main members who died, the same person twice, families paid without proof,
  certificates due and people listed twice. The member list is read once for all of these (it was read four times), and the payments
  waiting for a check once (twice before). A page still open from before 2.63.1 keeps working.
- **The warning counts on Payments to check** read only the payments, credit lines and bank lines of those members and slips, not
  every payment and credit line the society has. The counts are the same.
- **To do's refresh every minute** no longer reads every payment each time: it keeps the possible doubles it read in the last 5
  minutes. Opening To do or a list, or saving anything, still reads them again at once, and confirming a payment is checked on
  the server as before.
- **Database indexes that the app uses.** A large index the app never used (9.6 MB, not used once since 13 Nov) is removed, and two
  small ones are added for what To do and the member pages ask most: a list's status (payments to check, active members, approvals
  waiting) and a member's BP number.
- On invented data three times today's size, with three admins opening To do together, the server read 29% fewer rows and less
  than half the data (18 MB instead of 41 MB), and the slowest call took 0.6 s instead of 1.7 s.

## [2.63.0] - 2026-12-23

**Three more looks and three more loading pictures.** They are added beside the ones there are; nothing that is there today changes, and nothing changes for anybody until they choose one.

### Added
- **Three new looks** in the colour pickers (members: My details > Colours and writing size; admins: More > Colours and writing), so there are six:
  - **Shweshwe indigo**: indigo with the white shweshwe print in the header and a gold zig-zag strip under it. Light, like Shweshwe navy.
  - **Night ember**: a second dark look beside Night sky. Near-black instead of blue, gold buttons with dark words, warm headings, no shadows.
  - **Big and clear**: for older members and bright sunlight. Black words on white, bigger writing, thicker lines round cards, taller buttons (58 px), underlined links, no patterns. It is a look, not the "Bigger writing" setting: a phone can have both.
  Each member can still choose their own look on their phone. A full admin can make any of the six the society's colours; Shweshwe navy stays the default, and a phone in dark mode still gets Night sky unless it chose a look. Every look's words pass the readability check.
- **Three new loading pictures** (More > Colours and writing > Loading picture, super admins only), so there are nine:
  - **Community circle**: eight small people arrive one by one round the logo, then a gold line joins their hands.
  - **Gathering gold**: gold specks drift in from every side and settle into a ring round the logo.
  - **Motto ring**: "Izandla Ziyagezana · Busizwe Phuthuma" turns slowly round the logo between two thin gold lines. Screen readers still read "Loading…". Its preview in the picker is a little bigger, so the words can be read.
  All three stay well inside the white card on a 320 px phone (at least 33 px from its sides), use the look's colours (so they also suit the dark looks) and stand still on a phone set to less motion.

### Fixed
- In Big and clear on a small phone, the "Family list · Not registered yet" line puts its words under the label instead of squeezing them, and the payment steps keep "Confirmed" in one piece.
- The names of the three new looks in isiZulu, isiXhosa, Sesotho and Setswana are drafts for a first-language speaker to read.

## [2.62.0] - 2026-12-23

**Help to finish: one payment can help several families, and paying for it is clearer.** No rule changes: each family's ask and limits (at most R30 a time, R50 asked in 30 days) stay as they are, and a payment still has to cover everything owed plus all the help.

### Added
- **Pay with two families asking** shows a tick box for each ("Add R20 to help finish for the late …", "Add R15 …"). The total adds up the ticked ones. The family tapped on Home is ticked; Pay opened by itself ticks none.
- **Home, owing nothing, with two or more families asking:** under the families' own lines, one button "Give R35 to both families" (or "Give R… to all 3 families") opens Pay with all of them ticked.
- **"Is this for Help to finish?"** When a member types an amount that is exactly what they owe plus the help of the open families (one way only) and ticked nothing, Pay asks once: "Yes, it is for Help to finish" ticks those families; "No, it is a normal payment" keeps it as before. It is a question, never a stop, and only when a family is asking this member.
- **Admins:** a payment shows one line for each family it helps ("R35 of this is to help finish: R20 for C-… and R15 for C-…"), and when it is confirmed each family gets its own gift, so each family's progress (help given) adds up as before. Payments sent before this version (one family) are read as before.
- **Payments that look like early help** now also lists a payment that carries help and still leaves money over, with a note such as "R20 already goes to help for L-0004; R20 more may be for another family". Only the money left over can be marked; the help on it is never counted twice.
- **Undo of a payment that gave help:** while nothing of the gift can have reached the family or come back (help still open, nothing paid to the family since, nothing given back), the undo first takes each family's gift back into the member's money paid ahead, then undoes the payment as usual, with the same two full admins. Otherwise it is still refused: undo it by hand.

### Fixed
- **Help counted while the member owed.** A payment of R40 with R20 of help, from a member who owed nothing, showed the admins "R20 paid, R75 due: R55 short". Nothing was owed: the other R20 is money paid ahead, and the note now says "R20 paid, nothing owed: all of it is money paid ahead". There was also a real gap behind it: help was only checked when the payment was sent. If the member owed again by the time an admin confirmed it (another waiting payment rejected, or a new contribution opened), the help was still given. Now help is checked again when the payment is confirmed: if the member owes, the help is not given, the money pays what is owed first, and the activity log says "Help to finish not given".
- The new isiZulu, isiXhosa, Sesotho and Setswana lines are drafts for a first-language speaker to read.

## [2.61.1] - 2026-12-23

**The loading pictures stay inside their white card.** Both sites; looks only.

### Fixed
- Some of the new loading pictures (2.60.0) went past the edge of the white card: Heartbeat ripple most, Comet orbit and Three hands at the edge. The card is now a little wider (208 px on the member site, 196 px on the admin site) and the ripple grows less far before it fades, so every style stays inside the card with room to spare. Bead ring and the rest look the same.

## [2.61.0] - 2026-12-23

**Help to finish shows how far the family is, with a progress picture to share.** Admin site only; no rule changes and nothing new for members to read in the app.

### Added
- **On an approved request with Help to finish started** (Families to pay, or To do > Support requests, under Pay the family), the Help to finish box now starts like the contribution card: "R13,490 of R15,000 for the family", a bar (gold for what members contributed, navy for the help given) and "Help given R1,240 · still missing R1,510 · open until Wed, 30 Dec". How many members helped stays in the rows below it, for admins only.
- **Make a progress picture** (under the bar, the same as on the contribution card): a WhatsApp picture in the same style as the contribution progress picture. It says "Help to finish · L-…", "Help the family reach R15 000", "For the family of the late …", what the family has so far with the bar, "Help given so far", "Still missing: about R…", "Open until {day and date}", "Your choice: tap Give R20 on Home. Still owe a contribution? Pay that first." (the amount is what members are asked) and "Thank you to everyone who helped." Once help to finish has closed, the picture only thanks everyone. It shows amounts and the late person's name only: never how many members helped or were asked, and never more than R15,000. No picture while help to finish waits to open or is switched off.
- The server sends the admins what was collected for that contribution, so the bar and the picture use the same figures as the rest of the box.

## [2.60.0] - 2026-12-23

**A super admin can choose the loading picture**, the moving logo members and admins see while a page loads. Nothing changes until one is chosen.

### Added
- **More > Colours and writing > Loading picture** (super admins only, under the group's colours): six choices, each with a small moving preview of the logo: Bead ring (today), Comet orbit, Drawing ring, Heartbeat ripple, Three hands, and Shine and bar. One tap saves it for the whole society, on the member and admin sites, and writes a line in the activity log ("Set the loading picture"). The server refuses everybody else.
- **Phones remember the choice** like the colours, so after the first sign-in it is already used at the next loading, before signing in too.
- All six use the logo's colours and follow the look (gold on navy in Night sky). "Loading…" stays under the logo, except Shine and bar, which shows a slim gold bar instead (screen readers still read the words). On a phone set to less motion, the five new pictures stand still.
- Bead ring stays the default, so members see the same loader as before until a super admin picks another.

## [2.59.4] - 2026-12-23

**Home thanks a member who gave to help finish.** No rule changes.

### Fixed
- Right after a member gave to help finish, Home said "You gave R20 to help finish for the late …. Given back so far: R0." Members read R0 as a mistake. Now, while nothing has been given back, it says "You gave R20 to help finish for the late …. Thank you." Once some money comes back, it says "Given back so far: R…" as before. The lines for a closed help and for money given back are the same.
- The new isiZulu, isiXhosa, Sesotho and Setswana line is a draft for a first-language speaker to read before the language picker goes on.

## [2.59.3] - 2026-12-23

**Members read correctly when support is back after a hold.** No rule changes: the app already worked this way.

### Fixed
- **Support is back once everything late is paid and checked**, the day after the 72 hours end, counted from when the payment reached us. Some texts left out the check, or said "72 hours after the payment reaches us" without the day after. Now they all say it the same way:
  - Home, on hold and not paid yet: "Your family’s support is on hold until everything late is paid and checked. There is a 72-hour gap: if your payment reaches us on a Monday, support is back from Friday." (It said "on hold until you pay".) Pay and My family say "on hold until everything late is paid and checked" too.
  - Home, "I am staying" and the day promised: "Your support stays on hold until everything late is paid and checked. Support is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, support is back from Friday."
  - Help, "What if I miss a contribution?": the same words (it said "on hold until it is paid, and for 72 hours after the payment reaches us").
  - The WhatsApp reminder admins send to a member on hold: "Once everything late is paid and checked, it is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, it is back from Friday." The day to pay by and the pay-ahead tip stay.
- The new isiZulu, isiXhosa, Sesotho and Setswana lines are drafts for a first-language speaker to read before the language picker goes on.
- The facts the writing helpers use say the same, so posts and messages do too.

## [2.59.2] - 2026-12-23

**Two admins' videos say correctly when support is back.** No rule changes.

### Fixed
- **"A member leaves or comes back"** (about 96 seconds) and **"When a buddy pays for a member"** (about 90 seconds) said support is back 72 hours after everything is paid. Now they say what the app does: once everything late is paid and an admin has checked it, support is back the day after the 72 hours end, counted from when the last proof reached the app. The rest of both videos is the same.

## [2.59.1] - 2026-12-23

**The members' video "Your support is on hold: choose one", made again on today's app.** No rule changes.

### Changed
- **The video now walks through the whole choice** (Help, how-to videos; about 86 seconds): why support is on hold, and that it is back the day after the 72 hours end, once everything late is paid and the proof is checked (proof sent on Monday, back on Friday); choose one, under what you owe (only our admins see the answer); I am staying: choose a day, at most 14 days away, then Home shows the day you promised; the hold stays until everything late is paid, and if the day passes there is no fine and you are not removed for missing it; I need help (an admin contacts you privately, or ask someone you trust to pay, once in 6 months); I want to leave (7 days to change your mind); and paying with your BP number as the reference. The date box shows the day first (30/12/2026). The old one (50 seconds, made for 2.55.4) showed only the three choices, on the Home of that day.

## [2.59.0] - 2026-12-23

**Bank vs app: the app learns who pays, and the CSV from Capitec** (the money plan, release 3). Fewer bank lines to tie by hand. A tie still never moves money, and every new suggestion is only "likely": two admins decide, as before.

### Added
- **The statement can be the CSV file from Capitec**, beside the PDF ("Or the CSV file from Capitec" in Bank vs app). It is checked the same way: every row must be read, and each balance must follow from the one before it to the cent. If one does not, nothing is kept and the page says which row of the file to look at ("Row 12 (5 Dec 2026) does not add up…").
- **The app remembers payers from ties you approved.** When the app ties a line itself, two admins approve a tie, or a different admin confirms a payment recorded from a bank line (one line, a split or a group of lines), the app remembers the payer's name on that line and the member it paid for. The next line from that payer shows in "bank line likely", ticked, with "this payer paid for this member before". On its own it never ties anything. Someone who paid once as a buddy is never remembered.
- **Wrong payer? Forget it.** On a likely tie the memory made, and in More, Payers, "Learned from bank ties": one full admin taps Forget, and the app never learns it again from those bank lines. Ties already made stay. Put back also takes a line out of the memory.
- **A member's cellphone number in the reference** (082 123 4567, 27821234567, +27 82 123 4567) points to that member: "likely", for two admins. The number is never shown in a reason or written in the log, and it is never read as a BP number any more.
- **What was read from the slip** (the amount and date, by the phone or by Claude) finds its bank line when the amount is the same and the dates are at most 3 days apart. It is ticked only when no other slip or line fits; otherwise it is shown unticked.
- **Claude's suggestions in the same list**, marked "Suggested by Claude" with its reason (numbers and plain words only, never a name). An admin ticks them and taps "Tie the ticked ones"; a different full admin approves, as for every likely tie. Claude can never tie, ask, approve or confirm.

### Changed
- **"Tie the ticked ones" leaves out a tie to your own membership's payment** and says why: a different admin sends that one.
- **"In the bank, member known"** says how the member is known: the BP number, a linked payer, their cellphone number, the payer memory or their name.
- The nightly money check matches lines with the members' cellphone numbers and the payer memory too, so it agrees with Bank vs app.

## [2.58.1] - 2026-12-23

**Nine more how-to videos, and three small fixes.** No rule changes.

### Added
- **Eight videos for admins** (More, How-to videos): Approve a death report, Names that do not match, A member leaves or comes back, When the main member dies, The boost pot, Remind members who still owe, Mark a payment as early help, When a buddy pays for a member.
- **One video for members: The boost pot.** It shows only while the boost pot is switched on.

### Fixed
- **Remind today** now says the day to pay by in the WhatsApp message.
- **A buddy who paid once** is no longer suggested, or linked, as the member's payer. Links made before this stay until an admin takes them off.
- **Buttons that ask for a second tap** show their own words again after it ("Send sign-in link" kept saying "Tap again").

## [2.58.0] - 2026-12-23

**Bank vs app: fix it in the group** (the money plan, release 2). Every group now has its own buttons, so admins do not leave the screen. A tie or a park never moves money; the two-admin rules are the same as before or stricter.

### Added
- **One bank line for several members.** Tick the line, choose "Several members: split it" and type a BP number and an amount for each (2 to 8). The amounts must add up to the bank line exactly. Each member gets a payment waiting for a different admin to confirm it.
- **2 to 4 bank lines as one payment**, when one member paid in parts: tick the lines and give the BP number. The lines must add up exactly. Or tie them to a payment that is already confirmed: a different full admin approves the tie.
- **Park an unknown payer** with a note: who it might be and who was asked. It moves to Explained ("Parked") until someone unparks it. No member is chosen and no money moves. The note is for admins only.
- **Money out in the app, not in the bank: Reject or Correct.** Recorded twice: Reject takes it off money out. The wrong amount: Correct sets it to the amount of a bank line. One full admin asks, a different full admin approves, and a new entry is added to the ledger; the first entry is never changed.
- **Restore** (undone, but its money is in the bank) and **Use bank date** (paid date far from the bank date) right in the group, for a super admin, with the same rules as on the member page.
- **Bank line keys on old deposits**, once, for a super admin, at the end of Bank vs app: a check that only counts, then the button.

### Changed
- **Possible doubles:** two payments that each have their own bank line are never undone as a copy. The card says why and shows "Both are real" first; the server refuses it too.
- The Money ledger shows a corrected money out as "Money out corrected".
- **Amounts in the bank and money-out messages and the activity log** read as on every page ("R1,500", "R12.50"): possible doubles, restore, money in and out, Fix the money's checks, the nightly money check, statement balances and Claude's suggestions. They said "R1500" and "R12.5".

## [2.57.2] - 2026-12-23

**Small fixes from the open list.** The two-admin rules, holds, the R15,000 limit and who sees what do not change.

### Fixed
- **A payment saved without signal says when its help did not go.** When a payment with help to finish was saved on the phone and sent later, after the help stopped counting (help to finish closed, or a new contribution opened in between), "Your saved payment was sent: P-…" now adds, for example, "R20 did not go to help: it now pays what you owe first." (or "it is kept as your money paid ahead"). The new member texts are translated (isiZulu, isiXhosa, Sesotho, Setswana): drafts, for first-language review.
- **Support stays on hold while another contribution is late, also when the hold check lifts a hold.** When the check lifted a hold for a contribution a member did not owe (they joined after it was due), support showed as back until the next check, even when they were late with another one. Now that hold starts in the same save, from its own due time.
- **Giving back credit keeps back what a member who left still owes.** What they owed on the day they left (contributions kept owing, and those opened by then and not paid) stays as their money paid ahead, and only the rest is given back; if they come back on their old BP number, it pays what they owe. The card says how much is kept back, and nothing is filled in when they owe as much as their credit or more. This is the careful choice until the owner decides otherwise. A refund already filled in is paid as it was.
- **Amounts in admin messages and the activity log read as on every page:** "R1,500" and "R75.50" (they said "R1500" and "R75.5"). The money check and the bank pages keep their own wording for now.

### Changed
- **"Collected when the family was paid"** is shown next to "Family received" on a paid contribution (Money) and on a finished request (full admins). It is the figure kept at that moment; members who paid later are in the live figure above it.

## [2.57.1] - 2026-12-23

**A wrong "Mark as left" can be undone** (the owner's decision of 23 December 2026: when it was our mistake, the family does not lose 30 days of support).

### Added
- **"Marked as left by mistake?"** on the member page, while the member is marked as left and also after Bring back was used for the same mistake. One full admin asks and says what went wrong; a different full admin approves (To do, Needs your approval), never for their own family. It then counts as if the member never left: no new 30 days, and a death in between is treated like any other. The request card says that it was undone, when and by whom.
- **What they owed stays owed.** For a contribution they could not pay because of the mistake, they get the normal 5 days from the day they are back, and are not on hold for it before that. What was already late before the mistake stays late.

### Changed
- **Bring back** is for a member who really left (the whole family waits 30 days again), so "Marked as left by mistake" is no longer one of its reasons.

## [2.57.0] - 2026-12-23

**The next of kin takes over when the main member dies, and clear rules for leaving and coming back** (the owner's decisions of 23 December 2026, after the full review). No change to money already booked, or to requests that are already approved.

### Added
- **The next of kin takes over.** When the main member's death is approved and its contribution has opened, a full admin speaks to the family and asks, and a different full admin approves (the member page, or To do, "Main member passed away"). The BP number, the joining date, the family list, what is owed and money paid ahead stay the same, and there is no new R65. The old secret code and sign-ins end; the next of kin gets a sign-in link on their own cellphone. If the wrong person was chosen, two full admins can put it back. The card says what to do first when there is no next of kin, no cellphone number, or the person has their own BP number.
- **Correct relationship or birth date**, and **Put back** a person removed from a family list by mistake (they keep their date). A different full admin approves both.
- **A death certificate with a passport or permit number, or with no ID number**, can be approved, always by two different full admins.

### Changed: deaths and support
- **The admin who reported a death for a member never approves it.** A different full admin does.
- **A death while the member had left is never supported**, also after they come back. Where an old record has no leaving date, admins get a warning.
- **When a member comes back, the whole family waits 30 days again**, not only the main member. Members who came back before today keep their dates.
- **Someone who left owing money comes back on their old BP number** and pays it. Add member and Join say so, and nobody is added twice.
- When the main member died, Home no longer greets them or asks them to pay, no reminder is sent in their name, the message to the group reads right, and the family is not asked "stay or leave" for 30 days. A member with an open support request cannot be marked as left.

### Changed: for admins
- **Your own family:** an admin never changes their own family list, names or cellphone number, and never decides a support request or a payment for their own family. A different admin does.
- **Another first name for the main member needs two full admins**, and small spelling fixes one after the other can no longer turn one person into another.
- The card for a new person says when they are also on another member's list (that listing waits 30 days, also for a baby), or have the same name as the member.
- The new member texts are translated (isiZulu, isiXhosa, Sesotho, Setswana): drafts, for first-language review.

## [2.56.1] - 2026-12-23

**The admin site, easier to use** (a hands-on review of every admin screen; the owner asked for all of it in one release). Admins notice plainer buttons and words, forms that say what is missing before anything is sent, and Back that closes a question instead of changing the page. The two-admin rules, holds, the R15,000 limit and who sees what do not change. Members see nothing new, except the day to pay by in a reminder.

### Changed
- **Needs your approval counts the family payments waiting for you.** When you are one of the people who approve payouts, a payment filled in by another admin is listed there, with a button to it. On Families to pay, each approved request says where it stands, closed: "Fill in", "Waiting for 2 approvals (1 of 2): you", "Ready to pay" or "Add the bank's proof".
- **A death report has buttons, not a Status list:** "Approve this request" (tap twice), "Reject" (choose why, then "Reject this request", tap twice), "Something is wrong (dispute)", "Back to pending" for a disputed one, and "Save note". Disputed now says what it means: more checks needed.
- **"Tap again" keeps the button's words:** "Tap again: I approve this payout" (it was "Tap again to i approve this payout").
- **Forms say what is missing before anything is sent,** in red under the box, until you type in it: adding a member (names and a 10-digit cellphone), Edit details, Mark as left (the reason, before the button asks for the second tap), Extra time, filling in a family payment, and the bank reference.
- **Adding a member asks once more:** "Add Thandi Mokoena, 072 123 4560?", then "Yes: add them". The sign-in link goes to that number.
- **Paying a family:** while a payment waits, what to do now (approve, or pay at the bank) is at the top; the request's details and the figures are folded under it.
- **Rejecting a family change asks why** (a short list, or type it). The reason is kept in the activity log, and the admin who keyed the change in sees it on To do, under "Family changes you keyed in", until they tap OK.
- **A family change that would make the list longer than 14** says "Too many people: reject, or remove someone first." instead of "Slide to approve", and the member's "Approve all" is not offered.
- **A request on a name hold shows once** on Support requests, under Names do not match, with what to say, WhatsApp and the family's answers ("They will send a new certificate" and the others) in step 1. It is no longer also under Phone the family.
- **The Undo question fits a phone:** the screenshot and "What is the difference?" are folded, so "Undo it" shows without scrolling.
- **Record a payment from a slip:** "Close this slip" is now a quiet link under the form, "Not a payment: skip this slip".
- **On hold: talk to them** says "3 answered, 10 not contacted yet".
- **One word for turning something down: Reject** (it was "Not accepted" on cellphone changes, fixes, money paid ahead and other money). "Reported from a cellphone that is not the member's" instead of "Claimant cellphone differs from login cellphone". Admins and PINs says "Full admin" or "Limited admin". "Boost planning" on Money is now "How much is short (estimate)".
- **Amounts are written one way: R2,500** (the limits when filling in a part, the boost pot line, fix summaries).
- **The reminder message says the day to pay by:** "Please pay by Mon, 21 Dec." (or "It was due on …: please pay as soon as you can."). The pay-ahead tip stays.
- **How-to videos fit the screen,** show the logo until they play, open in view, and "Help to finish" says "not switched on yet" while it is off.

### Fixed
- **The phone's Back button closes an open question** (Reject, Undo, a reason) and stays on the page; before, it changed the page under the question, and its button then did nothing. A question whose item is gone in the meantime says "Not saved: open … again." instead of doing nothing, and To do is not read again while a question is open.
- **Dates:** "Family payment proof" and the calm money check row on To do say "Mon, 21 Dec", not 2026-12-21.
- **"⚠ 2 warnings"** on a payment is 44 px tall, easy to tap.
- **Old closed contributions** that removed members say "(before 23 Dec 2026)", next to "Closing does not remove anyone".
- **Admins and PINs, and Privacy and rules, are the owner's:** another admin who opens them by name is sent to More. The server already refused their changes; a test now checks it for each one.

## [2.56.0] - 2026-12-23

**Bank vs app at a glance, and tie many at once** (the owner: "tying payments to bank lines one by one... the bank vs app thing is still hard to understand and follow or fix"). Admins only; members see nothing new.

### Added
- **Money > Bank vs app.** One line at the top: "Bank R36,238.82 · App R34,894.52 · R1,344.30 to explain", green ("Bank and app agree (R0.00 apart)") when they match, with a bar that fills as groups are explained. Under it, the difference is split into groups in plain words, each with one button: in the bank and waiting for your check (Confirm them in To do), bank line found (Tie them now), bank line likely (tick and Tie the ticked ones), member known but not recorded (Record), payer not known (Record, or Add a note), in the app but not seen in the bank, undone but its money is in the bank, money out not in the ledger (Book them in Fix the money), money out not in the bank (Money ledger), amounts that differ, dates far apart, and lines not saved (Upload the statement). Explained groups (tied by the app, dates in the next statement, a few rand more on a deposit, bank fees, notes) are listed apart. The groups always add up to the difference, to the cent, and the nightly money check uses the same sums.
- **Every line of a statement is kept** (for admins only) when it is saved, here or with "Save this check". A statement whose lines do not add up from the opening to the closing balance is not kept, and says which line is wrong. The warning that a statement does not carry on from the last one stays.
- **The app ties the certain lines itself**, when it saves a statement and every night: only when the amount, the BP number (or a payer the admins linked) and the dates (3 days or less) agree and nothing else fits, on either side. A cash deposit R5 more than the payment counts. The activity log says "Bank lines tied by the app". **Put back** takes a tie off; the app then never ties that line by itself again.
- **Likely ties at once:** tick them and tap Tie the ticked ones; a different full admin approves them all in one tap in To do, Needs your approval. Likely means the name on the line, the reference on the slip, a family member's BP number, up to 7 days apart, one line for 2 to 4 members, or 2 to 4 lines for one payment. Claude can only suggest ties (shown as Claude's), never tie, ask or approve.
- **"Bpoo42"** (the letter o for zero) is read as BP-0042 in the bank statement check too.
- **How-to video** "Bank vs app: fix the gap" in More, How-to videos.

### Changed
- **The money check row on To do is calm**: drawn like the other rows, with a small amber number and one plain line ("2 things to look at", or "Bank vs app: R1,344.30 to explain" when that is the only thing, which opens Bank vs app). A small red number only when a family was paid more than was collected, or the ledger or a member's credit does not add up. No more red block.
- **The bank statement check** shows a "See Bank vs app" button; its "Money in: bank against the app" totals are folded away. The nightly check "Books and bank differ" is now "Bank vs app: a gap to explain" and opens Bank vs app.
- **One key for each bank line everywhere.** Recording from Bank vs app keeps the line's key on the deposit, and a line already tied to a payment is not recorded again. Old deposits keep their own numbers; Bank vs app reads both.

## [2.55.14] - 2026-12-23

**The member page, easier to use** (a hands-on review of every member screen; the owner asked for all of it in one release). Members notice clearer amounts and names, forms that say what is missing before anything is sent, and Back that goes one step at a time. The money rules do not change. New sentences have isiZulu, isiXhosa, Sesotho and Setswana drafts for a first-language read-through; the language choice stays off for now.

### Changed
- **Report a death goes one step at a time, like Pay.** Back (at the top, and the phone's Back button) goes to the step before, with the person, the date, the tick and the certificate still there; then to Your requests; then Home. The second "Back" link at the bottom of the form is gone. What was filled in stays while the member looks at another screen, and starts empty again after the request is sent or the member signs out. While the form is open, Your requests are hidden, so each step starts at the top of the screen.
- **After "Payment received" or "Request received", the phone's Back button goes Home**, not back to the steps that were just sent.
- **Pay says the amount big in every case.** With help to finish or the R5 ticked while something is owed, the big line is "Pay R100", with each part under it (the contribution, "Help to finish for the late …", "The boost pot"). Owing nothing and only helping, it is "Help R20". On Home, the help button says "Give R20" when the member owes nothing (it still says "Add it to a payment" while they owe).
- **Help to finish on Home is shorter:** "Help the family of the late Mavis N.: R20", one line ("Your choice. It helps the family reach R15,000.") and when it is open until; how it works is said once, folded, under all the families.
- **Names instead of contribution numbers.** The payment received screen says "R75 for the late Mavis N.", and Your payments and the money plan on Pay say "For the late Mavis N." with the number (L-0007) small and grey after it.
- **Several things owed:** a row already late says "was due …" too (Home and Pay), not only the one due next.
- **A very large amount is asked about once.** More than 7 contributions, and more than is owed, asks "You typed R5,000. Is that right?" with "Yes, R5,000 is right". It is a question, never a stop. An amount typed as "1,500" is read as R1,500.
- **Amounts are written with a comma: R15,000** (it was "R15 000" in places), on both sites and in the server's messages.
- **"Is this your own phone?"** After signing in without the "This is my own phone" box ticked, one question at the top of the next screen. Yes keeps the member signed in for 6 months, as the box does; No changes nothing. Never asked while an admin views a member's page.
- **The first family list:** the surname starts empty, with "Same surname as me" to fill it in one tap; the label says "First names (all, as on the ID)"; each box is on its own line. A missing first name or surname is named before saving.
- **My details is easier to find:** the button at the top has a person icon and is read out as "My details, BP-…". The tile says "Secret code, writing size, sign out".
- **The society's words:** "joining fee" (not "registration fee") in the privacy notice, and "society" (not "group") on the Join page, the privacy notice, the family list tick and the colours. The rules box members accepted is unchanged.

### Fixed
- **A proof is checked when it is chosen.** A file that is not a photo or a PDF, or a PDF larger than the server takes (3 MB for a slip, 8 MB for a certificate or bank letter), is refused at once in the server's own words, before anything is sent. Choosing a good file clears the old message. On Pay, Report a death, the bank letter (now or later) and the buddy page.
- **Empty boxes are named on the phone** on Sign in, Find my BP number, Check a request and Forgot your code ("Please type your BP number."), instead of the server answering "could not match".
- **In isiZulu and the other languages:** Home's owing card is drawn once the language has loaded (parts were in English), only "R75" is big (not "u-R75"), dates use the day and month names from the language files ("Son, 27 Dis"), and "Request … for …", "Other", "Hide", "Close" and the colour names are translated.
- **The request steps** are one under the other on a phone, so each label is whole in any language; the "!" on a held step is larger with more contrast.
- **How-to videos** open with the video in view.
- **Tap sizes and landmarks:** the "Show" button in the secret code box is 44 px high, short links are at least 44 px wide, and the page has a main landmark for screen readers.
- **Videos recorded again** (Help, and the share copy of Help to finish) because their screens changed: Join the society, Pay and send proof, Add your family (now with "Same surname as me"), Report a death, and Help to finish (now "Give R20").

## [2.55.13] - 2026-12-23

**Fixes from the money review of 23 December** (the owner asked for all of them in one release). An independent review of 2.55.11 found ten places where money or a hold could come out wrong in unusual timing. Members see nothing new; admins see a few new warnings and two new nightly checks.

### Fixed
- **Early help never takes money a payment was sent to pay a contribution with.** Only what a waiting payment leaves over, after everything it pays, can be kept for Help to finish: when it is marked ("P-… pays L-… first: only R40 of it is left over"), when its amount is changed (the mark is cut, or taken off when nothing is left over, and the check note says so), and when it is confirmed (a mark made before this release is cut to what is left over, and the activity log says so). Before, a mark on a R75 payment for a R75 contribution left the contribution part-paid.
- **Early help is kept once.** When the payment is confirmed its mark is taken off it (kept as a record of what was kept), so a payment undone and checked again, or one whose early help was given back or removed, is not kept again.
- **Confirming, undoing and closing at the same moment.** Confirming and undoing a payment now read the contributions again while they save, so a contribution closed at that moment is seen as closed (an undo is then refused: undo it by hand). Closing is saved only if nobody closed it first, and the members are looked at once more after it closes: a member who owed it again in between (an undo) is kept owing too.
- **A family paid more than was collected.** The undo check now warns when the family for a contribution that would be owed again was already paid ("The family for L-… (C-…) was already paid R…. After this undo R… is collected for it: R… more than that was paid out."). A new nightly check, "No family was paid more than was collected", compares what each family received with what its contribution has collected now (with help to finish and the pot), and with R15,000.
- **Part payments are checked every night.** A new nightly check, "Part payments match confirmed payments", counts each member's part payments again from their confirmed payments (the same rule as Other tools, Part payments) and flags a part kept for a contribution that is paid. The money check now has 13 checks.
- **Help to finish gives back only late money.** After the family's last payment, what goes back to the helpers is at most the money for contributions paid after that payment. Before, money members paid in time that the bank showed only later was given back as if someone had paid late. That money now stays in the fund (the family's payment was already made).
- **Refunds:** an admin can no longer fill in or pay the refund for their own membership, as for every other money step.
- **A two-admin change that stopped half way is never made twice.** If the server stopped while a change was being made, the change waits in To do as "This stopped while it was being made". Approve no longer makes it again: the admin looks at the activity log and the records, then taps Run again (two taps) or Not accepted. Taking credit off, undoing a payment and the early help steps keep a record that they were made, so Run again after one that was made changes nothing and says "It had already been made".
- **A late payment confirmed before the 15-minute hold check ran** now gives the same hold as when the check ran first: on hold from the member's due time until the payment reached the app, so the 72 hours count the same for two members who paid equally late. A payment that reached the app in time still never makes a hold (2.55.6).
- **A hold ended by money paid ahead ends when that money reached the app.** When a contribution is finished with money paid ahead from an earlier payment, the hold now ends when that money was there too, not when the last payment arrived (which could be earlier, or even before the hold began, so the hold showed as void).

## [2.55.12] - 2026-12-23

**Pay for Help to finish is only about the help** (the owner, 23 December 2026). A member who owes nothing and taps "Add it to a payment" on Home now sees only the help on Pay, not the prompts to pay ahead.

### Changed
- **On Pay opened from "Add it to a payment", for a member who owes nothing,** the line "You are up to date. Pay ahead so you do not have to pay each time someone passes away." and the quick amounts on step 2 ("1 ahead R75" and more) are hidden. The amount is still filled in with the help alone, and the help line ("R20 to help finish for the late …") shows as before. A member who unticks the help sees them again (and ticking it again hides them); Pay opened by itself, and Pay for a member who owes something, are as before. The rules and the server do not change, and no new words.
- **The video "Help to finish" is recorded again** (in Help, and the copy to share on WhatsApp), because Pay looks different: the same steps and words, about 78 seconds.

## [2.55.11] - 2026-12-23

**The member video for Help to finish now shows help only, for members who are all paid; all how-to videos play on more phones** (the owner, 23 December 2026). The video goes mainly to members who are already all paid, and help mixed with a contribution or money paid ahead might confuse them.

### Changed
- **The video "Help to finish" is recorded again** (in Help, and the copy to share on WhatsApp), about 80 seconds instead of about 115. The sample member owes nothing ("All paid"). Home asks R20 for one family, Add it to a payment, Pay with only the R20 help ticked, paying just the R20 in the bank app with the BP number as the reference, sending the slip in the app (a slip sent to an admin does not count as help), and Home after an admin checks it. It ends with how money paid late goes to the family first and then back to helpers as money paid ahead, up to what they gave, and that it may not all come back. No R75 owed, no total, no two families and no using money paid ahead. Members still see the video only while Help to finish is switched on.
- **All how-to videos play on more phones** (members' and admins'). They are now in a form more phones can play (H.264 Main profile, and sound at 44.1 kHz in stereo); the owner's phone did not play the earlier form, and a test copy in the new form played. The other videos were converted from their files as they were (not recorded again), so they show and say the same; each is a little larger (about 370 KB to 1.3 MB). The sizes in Help are updated.

## [2.55.10] - 2026-12-23

**Pay says when nothing goes to Help to finish** (the owner, 23 December 2026). Help added to a payment counts only when the payment covers everything the member owes plus the help. Before, Pay still showed the help line when a member typed less, so the member thought they had helped when they had not.

### Changed
- **On Pay, with the help ticked and an amount below the total**, there is no help line. One plain line takes its place, for example "R75 is less than R95, so nothing goes to help this time. It pays what you owe first." (owing nothing: "It is kept as your money paid ahead."), with a button "I paid R95" (for a member who really paid the total) that puts the whole amount in the box and keeps the help ticked. Where the money goes is shown as the server will do it: what is owed first, then paid ahead. With the whole amount or more, the help line shows as before.
- **The same rule on the phone and on the server** (one function, helpCounts): it counts money paid ahead, part payments and payments still being checked, so a member who owes less sees the smaller total. A test checks that the two always agree.
- **The help is sent only when it counts.** "Payment received" names the help only when the server counted it, and a payment saved on the phone without signal names it only when it counts then. Home's "being checked" line already followed the server.
- **For admins:** a payment where the member ticked help that did not count says so in its checks ("Help to finish for C-… not counted: R75 is less than R95 …"), in case the member asks. Nothing else changes for admins: their payment cards already show only help that counted.
- A payment that is only the help (owing nothing) no longer says "1 contribution in advance" on "Payment received".
- New member text in isiZulu, isiXhosa, Sesotho and Setswana (drafts for a first-language check).

## [2.55.9] - 2026-12-23

**A clearer member video for Help to finish** (the owner, 23 December 2026). The old video's sample member owed nothing, so it never showed how to pay.

### Changed
- **The video "Help to finish" is recorded again** (in Help, and the copy to share on WhatsApp). It now shows the whole way: Home asks R20 for one family, Add it to a payment, Pay with the help ticked and R95 in total (the R75 owed and the R20 help), paying in the bank app with the BP number as the reference, sending the slip in the app, and Home after an admin checks it. It also shows two families with a button each, using money paid ahead when nothing is owed, and how money paid late goes to the family first and then back to helpers, up to what they gave. It says plainly that paying less than the total counts as the member's own payment, and that a slip sent to an admin does not count as help. Members still see the video only while Help to finish is switched on.
- "Payment received" no longer shows two full stops after the family's name ("for the late Mavis N.. Membership").

## [2.55.8] - 2026-12-23

**Early help: money members paid for Help to finish before it was switched on** (the owner, 23 December 2026). Some members paid an extra R40 after the vote, meant for the families whose contribution came in short. A super admin can now mark that money as early help, and it is used for those families when Help to finish starts.

### Added
- **Mark a payment as early help** (More, Society settings, Early help; super admins). Choose the payment, the amount (R40 by default, at most R50 and never more than the payment), the families it is for (empty: any family) and why. Check shows what would change and saves nothing; Send for approval, and a different full admin approves it in To do. Two admins, as for every other move of a member's money paid ahead (2.34.0, 2.55.1). A payment still waiting for a check can be marked too: the amount is kept when it is confirmed.
- **The money is kept apart.** Marked money leaves money paid ahead with its own line in the credit history, so it never pays a contribution by itself (2.55.1 pays what is owed from money paid ahead). The member sees "R40 kept for Help to finish" on Home and in their credit history; full admins see it on the member's page, in the Money ledger and on Money paid ahead.
- **It is used when Help to finish starts.** For each family it is for, the member's ask is paid from it at once, oldest mark first, with the usual gift line "Help to finish L-… (C-…)". The same limits apply: never more than the family still needs, R50 asked in 30 days, R15,000 at most, never the family's own member. A member on hold gives from it too (giving changes no hold). A full admin can also tap "Use early help money now" on the family's Help to finish card, and it is tried again every night.
- **What is not needed goes back to money paid ahead by itself**, and the member is told on Home for 30 days: once every family it was for had its help (or cannot get it), or 30 days after Help to finish was switched on; never while a family it can help is still asking, and never while Help to finish is off. A member who leaves gets it back before the refund is worked out.
- **The member can choose:** "Use it for my own payments instead" makes it money paid ahead again at once. Two admins can give it back too (Give back); a mark nothing was used from is simply removed.
- **Payments that look like early help** (R40, or a contribution and R40, since 21 December) are listed for the super admin as a suggestion only. Claude may read this list (adminEarlySuggest) but never marks or approves.
- A nightly check, "Early help adds up": what is kept matches the marks and the credit history.

### Changed
- Undoing a payment whose early help is still kept asks to give it back first; one whose early help already went to a family is undone by hand (as for gifts, 2.55.1).
- The thank-you message after a confirmed payment says how much is kept for Help to finish.
- Admins see only totals of early help and each member's own page; there is never a list of who gave.

## [2.55.7] - 2026-12-23

**Common reasons to choose from** (the owner, 23 December 2026). Where an admin has to say why, a short list opens with the reasons that come up most, and "Other: type it" for anything else.

### Added
- **A list of common reasons in about 30 places:** remove a person, mark as left, bring back, extra time, undo or re-open a payment, both are real, set a deposit aside, not accepted, a new certificate, stop or restart payments to a family, and more. The words chosen are kept in the activity log as before.

### Changed
- **Typing stays where the words are the check:** a super admin's confirm, an amount that differs, a death approved with warnings, paying more than the bank has shown, how members voted, and what one bank line is.
- What members read when a payment is not accepted or undone is still the separate, fixed list. An admin's own words never reach a member.
- Why a person was taken off a family list, and by which admin, is no longer sent to the member's phone. The page never showed it.
- Two questions that opened the browser's own pop-up (a cellphone change and credit not accepted) now open inside the app. A long question scrolls on a small phone.
- The videos "Undo a payment recorded twice", "Fix the money: bank lines", "Give a member extra time" and "Restore a payment undone by mistake" are recorded again.

## [2.55.6] - 2026-12-23

**The serious gaps found in the full review of every feature are closed, and Help to finish is ready to switch on** (the owner, 23 December 2026). Eleven checks went through each part of the app, for members and for admins.

### Changed: what members see
- **What is still to pay is right while a payment waits for a check.** A payment counts for what it really pays, not for everything it names. R75 sent by someone who owes R150 leaves R75 to pay, on Home, on Pay and in what admins see. "R75 sent, being checked" is shown next to it.
- **The time a contribution is due is shown**, for example "due today at 09:08", because support goes on hold from that time and not at the end of the day.
- **The day support is back is said in plain words:** support is back the day after the 72 hours end: paid on Monday, back on Friday.
- **A payment that was not accepted or was undone gives a reason**, one short sentence from a fixed list, in the member's language. What an admin types is for admins only, and other members' BP numbers never reach a member's phone.
- **Payments saved on the phone without signal are all kept.** One replaced the other before, and one could get lost when the sign-in had ended. They are sent when the app is opened again, each only once.
- "Check a request with its number" says when an approved request waits its turn and when members are paying.

### Changed: deaths and support
- **An approved request with a contribution stays approved.** Nobody can turn it back or reject it by mistake. A rejection needs a reason (for admins only), goes to Phone the family, and frees the person, so the death can be reported again with the right certificate.
- **Closing a contribution never removes anyone.** "Remove" and "Remove all" are gone: everyone who has not paid is kept owing. To end a membership, a full admin uses Mark as left.
- **A hold ends when the last payment that cleared what was late reached the app**, whatever order admins confirm payments in.
- **No hold at closing for a member whose payment reached the app in time** and still waits for a check. If it is not accepted, the hold starts from their own due time. A closed contribution that is owed again after an undo now also starts a hold, from that day.

### Changed: Help to finish and paying a family
- The thank-you says the money went to help the family (it said it was kept as credit). A gift that waits for a check is shown and not asked again, and help does not end while one waits. One gift to each of two families is no longer a possible double.
- **Admins see why help cannot start yet**, and are told to start it before the R500 held back is paid. A family cannot be finished while help is still open.
- **"Take this payment back"**: a payment to a family that was filled in, and that nobody has approved yet, can be taken back.

### Changed: for admins
- Reminders ask only for what is still to pay, and leave out members whose payment waits for a check.
- **Extend the deadline** (the joining fee) gives members who are already late the days from today.
- **Bank lines:** a payment restored after an undo is not suggested as a copy again, one bank line can pay only one payment, money given back is known in Money out, and the bank line of a rejected payment is free again.
- No BP number in the group message about a death or on the death notice picture.
- Limited admins do not see the number of the person who reported a death. Account numbers are shortened in the activity log, easy PINs are refused, and a sign-in link no longer gives a hint of the member's number.
- "Undo a payment recorded twice" is recorded again with the new reason to choose.
- The new member texts are translated (isiZulu, isiXhosa, Sesotho, Setswana): drafts, for first-language review.

## [2.55.5] - 2026-12-23

**New members can enter their own family list, once** (the owner, 23 December 2026). Since family lists closed on 23 November the page refused every member, also those who never had a list, although Join told them to add their family.

### Changed
- **A member who never had a family list fills in and saves their first list themselves.** The page says above the form that it can be saved only once. The Save button asks first: it shows how many people will be saved and that only an admin can add anyone after that, and the second tap saves. If anything changes between the two taps, it asks again. If the answer gets lost on a weak signal, the page looks again and shows the saved list.
- **After that the list is closed to the member**, also when the only person on it passed away or was removed. My family says "Your family list is saved" with the WhatsApp an admin button. The other checks stay: 14 people, one next of kin, nobody twice, the tick, and support 30 days after a person is added. Two saves at the same moment give one list.
- **Admins: "Allow 7 days" is gone from the member page while lists are closed**, because it opened nothing but still sent the member a WhatsApp saying they could add people. One line says who adds people now, and the server refuses it too.
- Help, "Who can be on my family list?", says the member enters the first list once and an admin adds or changes people after that (it said an admin checks each person).
- The videos "Add your family" (a new member fills in and saves the list) and "Join the society" (open your account to pay the joining fee and add your family) are recorded again.
- The new texts are translated (isiZulu, isiXhosa, Sesotho, Setswana): drafts, for first-language review.

## [2.55.4] - 2026-12-23

**How-to videos for the newest features, and the older ones brought up to date.** All with a voice and captions, and made-up people and amounts.

### Added
- **Four member videos in Help:** "One contribution at a time", "Your support is on hold: choose one", "Ask someone you trust to help" and "Help to finish". Help to finish is listed only while a super admin has it switched on, so members do not see it before that.
- **Three admin videos** (More > How-to videos): "Fix the money: bank lines" (check the suggested rows, send them, and a different full admin approves), "Give a member extra time" and "Restore a payment undone by mistake".
- A unit test keeps the lists and the files the same: every listed video exists and every file is listed, the seconds and the size are right, each has sound, the member titles are translated, and Help to finish is hidden while it is off.

### Changed
- **"Members on hold: talk to them" is recorded again** with the list of 2.55.3: No choice yet, the search box, Agree on a day and Change the day.
- **"Pay a family" is recorded again and shows the whole way:** what can be paid now, the R500 held back, two approvers, a different full admin who pays, and the bank's proof.
- **Words that were out of date are corrected.** Undo a payment recorded twice: a different full admin approves it (it said one admin is enough). Send a member a sign-in link (it was "a new code"): admins send a link, never a code. Add your family: family lists are closed, so a member asks an admin on WhatsApp, and a different admin approves it. Report a death: the names must match, the boxes to tick and the letter from the bank. Pay: 5 days to pay. Record a payment: the joining fee is paid first, and type the name when someone else paid. Check a payment: read the yellow box first. Approve a family change: the 30 days. Find a member, or add one: a new member gets a sign-in link, not a code.
- Join says to WhatsApp an admin to add family. Sign in, the two proof videos and the bank statement are recorded again with today's screens. "Help to finish a family" for admins now says to tap Start help to finish, and "One contribution at a time" for admins was still right.
- The new member titles are translated (isiZulu, isiXhosa, Sesotho, Setswana): drafts, for first-language review.

## [2.55.3] - 2026-12-23

**Everyone on hold is on the admins' list now** (the owner, 22 December 2026), so full admins can save the days they agree on with members during the catch-up.

### Changed
- **To do > On hold: talk to them shows members who have not chosen yet from the first day of their hold.** Before, they came on the list only after 14 days (not before 6 January). An admin can save a day agreed with them, at most 28 days away. As before: only full admins see it, the support stays on hold until everything late is paid, and it leaves out a member whose payment for everything late waits to be checked, and a family with an open support request or a death in the last 30 days.
- **The list is made for about 100 members.** "No choice yet" (it was "No answer yet") shows each member as one short row that opens to the card, with a search box (name, BP number or cellphone). Members already contacted say "Contacted" and come last. What an admin opened stays open after saving.
- **An admin can change a saved day** (Promised a day > Change the day), for example when a wrong day was typed. Before, that was possible only after the day passed.
- To do says how many have no choice yet and were not contacted. Together they still count as 1 on the To do button, so it does not hide other work.

### Fixed
- **A day cannot be agreed on while the family mourns**, also when the admin's list was opened before the death was reported: the server now checks for an open support request or a death in the last 30 days, as it already did for leaving.
- The On hold row on To do has its picture again.
- `tools/money/proof.py`: a contribution paid from money paid ahead says "paid from money paid ahead" on the proof picture, not "not paid yet".

## [2.55.2] - 2026-12-23

**Small fixes from the review of contributions and payouts, and Help to finish.** The first list is for what is live now. Members voted yes to Help to finish on 21 December; it stays off until a super admin switches it on.

### Fixed (live now)
- **Support stays on hold while another open contribution is late.** When a payment, credit or a restored payment paid the contribution a hold was for, the hold ended even when a newer open contribution was late too, until the next hold check (up to 30 minutes). Now that hold starts in the same save, from its own due time (`rules.js` `holdAgain`).
- **Finishing a request counts what was collected again inside its own save.** A payment confirmed while two admins finish it can no longer be missed: there is money to pay, so it is not finished.
- **A hold after a late joining fee starts when it is put on.** A member owes contributions only once their joining fee is paid. When the fee was paid after a contribution was due, the hold was dated back to that due time, before they owed it. Holds already dated back are not changed.
- **A reminder says everything a member owes, and when support is really back.** Contributions kept owing from closed ones are now in the list and the total (Money > Still to pay, and To do > Remind today). A member on hold reads "Your family's support is on hold. It is back 72 hours after everything late is paid.", also with one contribution; before, it said "until" the oldest one is paid.
- **The same death certificate number is stopped with or without its letter.** B1234567 and 1234567 now count as one certificate, with the same stop as before. Two different letters are two certificates, and stored numbers are not changed.
- **The robot's queue saves a family's bank letter again** (`C-0003-letter`): its file name was refused, so no letter could be read.

### Fixed (Help to finish, before it is switched on)
- **With two families open at once, Pay shows the family the member chose.** Before, tapping "Add it to a payment" for the second family on Home opened Pay with the first family, not ticked. Now Pay shows the one they chose, ticked, with its own amount, and the payment is sent for that family. If that family closed in the meantime, or Pay was opened by itself, the first family still open is shown and never ticked: money never goes to a family the member did not choose (`boostpick.js`).

### Added
- **Giving back credit when a member left: both admins see what the member was kept owing** when contributions closed. It is only shown: the amount given back is the same as before.
- **How-to video for admins: Help to finish a family** (More > How-to videos, 75 seconds, with a voice and captions, made-up people and amounts).

### Changed
- **Help to finish: any contribution that ended below R15,000 qualifies** (the owner, 22 December 2026, for now). Before, R1,500 or more had to be missing (`BOOST_SHORT` in `boost.js`, the one place to put a minimum back). Every other limit is the same: collection has ended, once per death, rounded up to R5, at most R30, at most R50 in any 30 days, never more given than is missing, no payment filled in and waiting, never with the boost pot, and off until a super admin switches it on. "At most" on the check card is never more than what is missing.
- The two Help to finish videos say so, with a new made-up example, and say the 2.55.1 rules: what late members pay goes to the family first; once the family has R15,000, or has had its last payment, it goes back to the members who helped, up to what they gave. The admin video also says that no payment to the family may be filled in and waiting when it starts.
- The stored "collected" figure of a contribution or request is from when the family was last paid, not today's total. No screen shows it; the code and `docs/DATA_MODEL.md` now say so.
- Constitution (draft 2): the society fund no longer tops up a family when less than R15,000 is collected (4.2, 4.3 and the table in 4.5).

## [2.55.1] - 2026-12-23

**A fix release after a review of contributions and payouts.** The first three fixes are for what is live now. The rest are for Help to finish, which is still switched off in the app: they apply before a super admin switches it on.

### Fixed (live now)
- **An admin can no longer approve the payment to their own family** (`payout.js`). Filling it in and marking it paid already refused this; approving it, and Finish, now refuse too: "BP-… is your own membership, so you cannot confirm or approve a payment to its family. A different admin must do it."
- **Money paid ahead now pays a contribution kept owing.** Before, it paid only open contributions, so a member with money paid ahead and an old contribution kept owing stayed on hold. Now it pays what is owed oldest first (kept owing first, then open ones), whenever credit is used: when a payment is confirmed, when a contribution opens, at the hold check, when a payment is restored, and when Help to finish gives money back. Support comes back as it does after a payment: once everything late is paid, 72 hours after the money reached the app (for credit on its own, from when the credit paid it; it is never back-dated). Home and the record form show credit less than an old contribution as counting towards it, as they already did for open ones.
- **Taking credit off a member needs a second full admin again.** Money paid ahead is members' money, and one admin could take off up to R1,000 of it. Now: Check (what it changes), then Send for approval with why; a different full admin approves it in To do > Needs your approval, and only then does it come off. Adding credit is still refused (money that came in is recorded as a payment).

### Fixed (Help to finish, before it is switched on)
- **What members give always has a payment to reach the family.** It cannot start while a payment to the family is filled in and not yet paid (as the boost pot), nor once the release of the held amount is filled in or paid. An early part already paid is fine: what members give goes to the family in a later part or with the release. The release is checked again when it is marked paid, not only when it is filled in. Once the family can no longer be paid (paid, payments stopped, or the held amount released), nothing more is asked or taken: the money stays the member's.
- **Late money now matches the words.** Late contributions for that death go to the family first, while it can still be paid, until it has R15,000. Once the family has R15,000, or has had its last payment, what late members pay is given back to the helpers, in proportion, up to what each gave. Before, only money above R15,000 was given back, so late money could stay in the fund while helpers were owed. Members now read: "Your choice. It helps the family reach R15,000. What late members pay goes to the family first. Once the family has R15,000, or has had its last payment, what late members pay is given back to you, up to what you gave." (isiZulu, isiXhosa, Sesotho and Setswana are drafts for first-language review.)
- A payment for a closed contribution that also gave to Help to finish is undone by hand, as other payments that gave already were.
- A payment whose money was already given back to helpers cannot be undone in the app (the helpers keep that money, so the undo would give back money that was never paid). It is undone by hand.
- The R50 limit counts every Help to finish opening within 30 days of another, not by calendar month (one on the 28th and one on the 2nd could ask R30 + R30).

## [2.55.0] - 2026-12-23

**Help to finish, a trial switched off until members vote** (the owner, 22 December 2026). It is not the boost pot (2.54.0, unchanged): the pot is members' extra money kept for any family and never paid back; help to finish is asked for one family and is given back as far as late members pay.

### Added
- **Help to finish** (`boost.js`): when a contribution's collection has ended and R1,500 or more is missing, a full admin can ask members to help that family reach R15,000. On the support request: Check help to finish (the app works out every figure), then Start. Once per death, never for the admin's own family, and never for a family that had help from the boost pot.
- **The amount:** what is missing shared by the active members not on hold, rounded up to R5, at most R30, and at most R50 asked of members in one calendar month. It opens beside what members already pay (or with the next contribution when one waits in line), so there is never a new day of asking. It closes after 7 days, as soon as the family can receive R15,000, or when a full admin stops it.
- **Members** (active, not on hold, not the family's own member, not one who already helped) see a gentle line on Home and a box on Pay: "Help finish for the late Mavis N.: R20". It is their choice: never owed, never a hold, never a reason for support. They add it to a payment (every usual check, and an admin confirms it; the gift is taken when it is confirmed), or use money paid ahead in one tap when they owe nothing. Never more than is still missing: the rest stays money paid ahead.
- **The family** receives what was collected and what members gave, never above R15,000, through the usual payout steps (2 approvers, a different admin pays), and only as far as it was seen in the bank. The release of the held amount waits until help to finish closes.
- **Given back:** late contributions for that death go back to the helpers as money paid ahead, in proportion to what each gave, every night, only as far as late members paid and the money was seen in the bank. After 90 days the rest is written off, and each helper sees it plainly on Home. It is never promised in full.
- **Admins:** the support request and the Money ledger show what was asked, given, given back and written off (full admins). The nightly money check has a new check, "Help to finish adds up". Paid ahead (Money) shows gifts and money given back on their own lines.
- **Off by default.** Only a super admin can switch it on (Society settings), and must write down when and how the members voted.

### Changed
- A payment that gave to help finish cannot be undone by the app (the money went to a family): it is undone by hand.

## [2.54.0] - 2026-12-23

**The boost pot, switched off until members vote** (the owner, 22 December 2026).

### Added
- **Boost pot** (`pot.js`): members' own extra money, set aside for a family whose support falls short of R15,000. It starts at R0 and never uses the society fund or joining fees. It fills with contributions above what a family receives, from the day it is switched on, and with R5 a member chooses to add when paying. Nobody is paid back.
- **Help for one family:** once collection has ended, a full admin can add from the pot on the support request: the smallest of what is missing, R1,000 and half the pot, and only while the pot holds R1,000 or more. Late contributions repay the pot first, then go to the family, up to R15,000. The payment goes through the usual approvals, and the bank check counts pot money only once it was seen in the bank.
- **Off by default.** Only a super admin can switch it on (Society settings), and must write down when and how the members voted. The amounts are on the Money ledger for full admins; members never see them.
- Members, while it is on: Pay has a box, "Add R5 to the boost pot", never ticked by itself. It never affects holds or support.

## [2.53.0] - 2026-12-23

**Faster and calmer** (the owner, 22 December 2026).

### Changed
- **Both sites open from the copy saved on the phone**, instead of asking for every file again. When there is a new version, a bar says "New version ready. Tap to update."; otherwise it is used the next time the app is opened. The publishing step gives each version its own fingerprint (`tools/stamp.mjs`), so the saved copies are always renewed and never mixed.
- **Home (members) and To do (admins) ask the server for everything at the same time**, not one after the other. Payout figures are read when a list is opened.
- **The server runs next to the database** (Ireland). The logs showed members' requests running in Paris, with every read going to Ireland and back.
- The place of the Home card is kept while it loads, so the page does not jump.
- Demo videos: isiZulu words (Izandla Ziyagezana, Siyabonga, Busizwe Phuthuma) are read by an isiZulu voice.

### Fixed
- Reporting a death ended with the same confetti and buzz as a payment. It now shows only the tick. A payment that is saved without signal also gets only the tick: the confetti comes when a payment reached us.

## [2.52.0] - 2026-12-23

**Ask someone you trust to help** (the owner, 22 December 2026): the buddy link.

### Added
- **A private link for a member whose support is on hold.** Under I need help on Home, the member makes their own link and sends it to someone they choose. That person sees the member's first name, the reference (their BP number), what is late and our bank details, and adds the proof, without signing in. The payment is the member's own: it pays the oldest contribution first, goes through every check, and an admin confirms it as always. The admin sees who paid.

### Rules
- Nobody is ever shown a list of who owes. The link works for 14 days and for one payment; a new link replaces the old one; one buddy payment in 6 months.
- The page says plainly that the two settle it between themselves and that the society cannot give the money back. The 72 hours before support is back count as for every payment.

## [2.51.0] - 2026-12-23

**I am staying, I need help, I want to leave** (the owner, 22 December 2026).

### Added
- **Three choices on Home for a member whose support is on hold**, side by side. *I am staying*: they promise a day to pay everything that is late, at most 14 days away. *I need help*: an admin contacts them privately. *I want to leave*: they have 7 days to change their mind, then a full admin confirms it. Only full admins see the answer. The choices are not shown while the family has an open support request, or for 30 days after a death on their list.
- **On hold: talk to them**, a new list in To do for full admins: who wants to leave, who asked for help, whose day has passed, and who has not answered after 2 weeks. Each has a private WhatsApp message ready. An admin can agree on a day, at most 28 days away.

### Changed
- **Support comes back only when everything late is paid.** Until now, paying the one contribution a hold was for could end it while an older, closed contribution was still owed.

### Rules
- A promise never ends a hold, and what is owed does not change. If the day passes there is no fine and nobody is removed; for 60 days after that, a new day goes through an admin.
- Leaving is never automatic. Money paid ahead is given back with the refund on the member's page (two admins), as before.

## [2.50.0] - 2026-12-22

**One contribution at a time** (the owner, 22 December 2026: "bring in the pending or approved one at a time from now on").

### Changed
- **Approved deaths wait in line.** When a death is approved while members still have time to pay another contribution, it waits its turn. Its contribution opens by itself once the one before it has had its 5 days, in the order the deaths were approved. Members never get two new contributions to pay in the same 5 days. The due time, reminders, holds and the 7 days of collection count from the day it opens, as before.
- **Admins** see "Waits its turn, opens about {date}" on the request, and Next in line on Money. Share the contribution with the group when it opens.
- **The family** sees on Your requests when members start paying.
- Contributions that are open already are not changed. A later family waits longer for the first money: a fourth one up to 15 days.
- One new member text, in all four languages.
- A new how-to video for admins: One contribution at a time.

## [2.49.0] - 2026-12-22

**Shorter pages for members and admins, and clearer money problems** (the owner, 22 December 2026: "importantly clearly show BPs affected and drop down the details").

### Changed
- **Fix the money and the nightly check** say how many members a problem affects, with their BP numbers (tap one to open the member). Each thing found is one line that opens to what is wrong and its facts: the payment, the dates, the bank line and the credit. The lists a fix shows before it is sent open the same way. No names are kept with a check.
- **Members, My details:** four short rows to tap: secret code, ID number, colours and writing size, and how we use your information.
- **Members, Pay:** what you owe, the bank details and "I have paid". Past payments are one row, with where the newest one is; its steps are on the page it opens.
- **Members, Help:** WhatsApp an admin, then the questions, then the videos in one row.
- **Members, every page:** one Back button, at the top, and no title said twice.
- **To do:** the money check shows only when something is wrong. Confirm with one tap is in More only, with its count on the More button.
- **Money:** each open contribution has one main button, Remind today. Sharing, who still owes, Excel, the picture and closing are under More.
- **Record a payment, Bank statement, This week and Society settings:** what you do comes first; the explanations are under "How this works".
- **A member's page:** a gap between the WhatsApp button and the details under it.
- No rule changed. One new member text, in all four languages.

## [2.48.0] - 2026-12-22

**Money fixes** (the owner, 22 December 2026: wrong amounts were confirmed, and money that was paid did not look balanced).

### Added
- **The amount is checked before a payment is confirmed.** When the slip or the bank line shows another amount, the app says so. The admin corrects the amount, or says why it is right (kept in the log). "Confirm the N on the statement" leaves these out.
- **Credit added by hand before members could pay ahead** is put together with its bank line again: a R150 line that was recorded as a R75 payment and R75 of credit counts as seen in the bank, also for the limit on what a family can be paid.
- **The nightly check says more.** A confirmed payment not seen in the bank is listed with the bank line that probably holds its money, and the difference between the books and the bank says how much of it is already known. Nothing is changed by itself.

### Fixed
- **One bank line can no longer prove more money than it holds.** A line tied to payments worth more than the bank shows is not saved and is listed. A payment that came in on two lines still works.
- **A bank line is free again** when its payment was rejected or undone, so the right member's payment can be recorded from it. Not when it was the same money as another payment: then the line is that payment's.
- **The last payment to a family** is everything left up to R15,000. Before, it was at most the R500 held back, and money that members paid late stayed in the fund.

### Removed
- **"Closed payment: undo to credit"**: it made credit with no money behind it. "Undo & re-open for correction" does the job: correct the amount, and the admin who approved it confirms the payment again.

No member-facing text changed, so there are no new translations.

## [2.47.0] - 2026-12-22

**Simpler admin screens** (the owner, 22 December 2026: contributions showed in two places, Fix the money was too long and unclear, and approvals felt far away).

### Changed
- **To do:** what waits for your approval is one row at the top, **Needs your approval**, shown only when something waits for you, and counted on the To do button. It was in More > Other tasks > Needs a second admin. On its page, what you asked for yourself is apart, under **Waiting for another admin**. Who may approve what did not change.
- **Fix the money** is a short list, one line per problem. Tap one to see What is wrong, What to do and What happens. Fixes already sent are approved in To do only, so there is one place to approve.
- **Money** is the only page with the open contributions. Boost planning moved there from This week, and no longer counts members on hold.
- **More:** Other tasks is now **Confirm with one tap**, which opens the list directly. The tools used once in a while (rebuild member list, check unpaid now, part payments, credit history) moved from the end of Fix the money to **Other tools**, for super admins.
- Messages that said "More, Other tasks" name the new places. Old links still work.
- No member-facing text changed, so there are no new translations.

## [2.46.0] - 2026-12-22

### Added
- A super admin can confirm a waiting payment that both admins at work are stopped from confirming: one re-opened it and the other set its amount (the owner's decision while one of the three admins is away). The card shows **Confirm as super admin** on those payments only, and a written reason of at least 10 letters is required. The activity log names the other admin who handled the payment and keeps the reason.
- Everything else still needs a different admin: cash or a payment the super admin recorded, one Claude recorded or added the proof for, one where the same admin both re-opened it and set its amount, a payment for the super admin's own membership, and one held on the Doubles page. Undoing payments and paying families are not changed.
- No member-facing text changed, so there are no new translations.

## [2.45.0] - 2026-12-21

### Added
- Full admins can see a boost-planning estimate on **This week**: the outstanding gap for each open contribution and an equal share per fully active member, assuming everyone participates. This is a planning estimate only; it does not collect money, allocate advances or create member credit.
- The WhatsApp summary no longer includes contribution totals, progress or contributor counts, so it is safe to share with members.
- No member-facing text changed, so there are no new translations.

## [2.44.0] - 2026-12-21

### Added
- Super admins can undo and re-open a confirmed payment to correct its amount from the slip, including payments against closed contributions. When earlier part amounts cannot be inferred safely, the admin must enter verified amounts that reconcile with the recorded allocation. The preview and second-admin approval show and retain those amounts. Reopened payments return to Payments to check without duplicating the closed-contribution share as member credit; the existing amount correction flow is then used before a different admin confirms it.
- The super-admin payment controls offer a separate, previewed “Undo & re-open to correct amount” action. The existing closed-payment undo-to-credit action remains available.
- No member-facing text changed, so there are no new translations.

## [2.43.0] - 2026-12-21

### Added
- Super admins can undo a confirmed payment that paid one or more closed contributions. The server previews the exact ledger, credit and arrears changes. A different full admin must approve it. The closed contribution is removed from the member's paid list and kept as owed again; the payment's share is returned to member credit. The ledger keeps both the original payment entry and a negative undo entry.

- No member-facing text changed, so there are no new translations.

## [2.42.1] - 2026-12-21

**Money out: bank lines already in the ledger as one entry are no longer shown as missing.** Since 2.41.0, Fix the money > Money out and the nightly check said "7 money-out bank lines (R14000) not in the ledger yet". Those 7 lines were already in the ledger. Before 2.41.0, an admin recorded them by hand (More > Record other money) as two entries: M-0004, R11,000 on 23 Nov (four transfers of R2,500, R2,500, R1,000 and R5,000 that day), and M-0005, R3,000 on 26 Nov (three transfers of R1,000). The app only matched one bank line to one entry of the same amount, so lines that together make up one entry looked unbooked. Someone could have booked them again as costs, and the R14,000 would have been counted twice. Now bank lines whose amounts add up exactly (to the cent) to one confirmed "other" money-out entry within 3 days count as already in the ledger. A bank line belongs to one entry only. One line that matches one entry works as before. Two admins, the log (only ever added to), holds, the 72-hour gap, the R15,000 limit, POPIA and what members see are the same. Nothing in the ledger changes, so no second admin is needed.

- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **More > Fix the money** (super admins): **All clear** has a line that names the entries: "Already in the ledger: M-0004 R11,000 (4 bank lines), M-0005 R3,000 (3 bank lines)". Money out itself is under All clear too when nothing else is left to book. Those lines are no longer under **Not suggested yet**, so there is no **Society cost…** button for them.
- **Suggesting** such a line as a cost (or its money out as bank charges) is refused, for a super admin and for Claude (`robot.mjs book-out`): "Already in the ledger as M-0004 (R11,000, 4 bank lines): bank line L… (2026-11-23, R2,500) is one of them, so it is never booked again." A booking suggested before this release for one of these lines is shown under **Gone** when checked, and it is never booked. A line's fee column is the bank's charge, not part of the entry, so it can still be booked as bank charges.
- **The nightly money check** ("The ledger matches the last bank statement") counts these lines as other money already recorded, not as "not in the ledger yet", and its note names the entries ("Already in the ledger as one entry each: M-0004 R11000 (4 bank lines), M-0005 R3000 (3 bank lines)"). The check still compares the bank with the ledger as before.
- Everything else is the same: real bookings still need a second admin, each part of a bank line is booked once, a payment to a family is in the ledger when it is marked paid, a bank fee is at most R250, and Claude's limits do not change.

### Notes
- Server: `lib/moneyout.js` (new `inLedger`, `sumTo`, `alreadyIn`, `inLedgerWords`, `GROUP_MAX` 8, `GROUP_POOL` 24, `GROUP_STEPS` 20,000: the lines not booked and not a payout, one line to one entry; single matches first, as in 2.41.0; then each other confirmed money-out entry, oldest first, takes the first set of 2 to 8 lines within 3 days that adds up to it in whole cents, nearest days first; `rowCheck` returns gone for such a line; `outState` counts them as other money and returns `groups`), `lib/adminmoneyout.js` (`adminBookOutSuggest` refuses them; the check and each booking read every saved line; the check's counts have `inLedger`), `lib/nightcheck.js` (the note), `lib/fixmoney.js` (`inLedgerLine`, `overview` returns `clearNotes`).
- Admin site: `fixmoney.js` (All clear shows `clearNotes`). The admin site's saved copy is renewed (admin v66). The member site changes only its version number. docs/DATA_MODEL.md, the `bank-statement-check` skill and the `robot.mjs` notes updated.
- Tests: tests/unit/outgroups.test.mjs (new, invented data only: 4 lines that make one entry and 3 lines that make another are matched; a sum off by R1 or by 1 cent is not; lines more than 3 days away, booked, or a payout are not used; one line is never used by two entries; a single line matching one entry works as before; the search is bounded and always the same; a matched line is refused when suggested by a super admin and by Claude, gone at the check and never booked; the nightly statement check does not count it; Fix the money's All clear line); tests/int/moneyout.test.mjs (two lines that make one entry: refused for the robot and a super admin, and the All clear line).

## [2.42.0] - 2026-12-21

**Paying a family: 2 of the approvers are enough** (the owner, 21 December 2026: "pay out to families can be two admins", any 2 of the 3). Before, every approver on the list had to approve a payment to a family, so one admin who was away held the family up. Now a payout in one go, each part and the release of the held amount can be paid once **any 2 different approvers** on the list have approved that exact version. With only 2 on the list, both still approve.

- Everything else stays: changing the payment clears its approvals; a changed bank account stays locked until an admin who did not fill it in has phoned the claimant; the admin who filled it in may still approve it (one of the 2); a full admin other than the one who filled it in pays at the bank; the cap at the money seen in the bank, the R500 held back, the bank letter checks, never for an admin's own membership, and the 48-hour wait on changes to the approver list.
- No member-facing text changed, so there are no new translations.
- The draft constitution is not changed here: that is a separate decision for the owner.

### Members
- Nothing changes for members.

### Admins
- **Money > Families to pay > a request > Pay the family**: the card says "2 of the 3 approvers must approve this exact payment." (or "Both approvers…" when there are 2). Once 2 have approved, the others' rows say **Not needed** and their **I approve this payout** button is gone; the card says "2 of the 3 approvers approved." with the usual next step (pay at the bank, or a different full admin does it). Before that: "Money is sent only after 2 of the 3 approvers have approved (1 so far)."
- After an approval that makes 2: "Approved. 2 of the 3 approvers have approved: it can be paid."
- **More > Admins and PINs > Who approves payouts** (owners): "Tick 2 to 5 full admins. Any 2 of the people ticked must approve a payout to a family before the money is sent (both, when 2 are ticked). A change to this list waits 48 hours, unless a second owner confirms it."
- A payment waiting now keeps the approvals it already has: one with 2 approvals from people on the list can be paid as soon as this is live.

### Notes
- Server: `lib/parts.js` (`APPROVALS_NEEDED`, `approvalsNeeded`, `approvalOf`, `approvedBy`, `enoughApproved`, `approversWords`; the same file on the admin site), `lib/payout.js` (`enoughApproved` replaces `allApproved`: at least 2 on the list, and `parts.enoughApproved`; each new approval keeps its `version`, and an approval of another version never counts; `agreedAt` is when it first had enough; "Not enough approvers have approved this payout yet: 2 of the 3 approvers must approve it."), `lib/admincalls.js` and `lib/member.js` (words only).
- Admin site: `payouts.js`, `calls.js`, `todo.js` (comment), `parts.js` (copy). The admin site's saved copy is renewed (admin v65). The member site changes only its version number. docs/DATA_MODEL.md (payout approvals), README.md and the `society-facts` skill updated.
- Tests: tests/unit/twoapprovers.test.mjs (new, invented data only: 2 of 3 is enough, 1 of 3 is not, the same person twice counts once, approvals of another version never count, a list of 2 needs both, someone taken off the list no longer counts, the words; server and admin copies); tests/int/payout.test.mjs (2 of 3 approve, the one who filled it in among them; the approver list change).

## [2.41.0] - 2026-12-21

**Fix the money: one page for every money repair, and money out from the bank statement booked in the ledger** (the owner, 21 December 2026: "was hoping you would record and balance out everything", and "the repair sections needs to be architected properly into a cool, simple and easy to understand section"). Repair tools is now **More > Tasks > Fix the money**. It shows only what is wrong now, grouped as an admin sees it (Bank lines, Payments, Credit, Support holds, Money out): the nightly money checks that found something, each repair with something to fix (a count and one line in plain words), and the fixes waiting for a second admin, which can be approved there. Repairs with nothing to fix are folded into **All clear**. Every repair works the same way: **Check** (nothing is saved), **Send for approval** with why, then a **different full admin approves**. New in it: **Money out**. The nightly check "The ledger matches the last bank statement" was R10,729.18 apart because money that left the bank was never booked: society costs paid by transfer, the bank's charges, and the bank fee on a payment to a family. Now the statement's money-out lines are saved, Claude or a super admin suggests what each one is, and a different full admin approves; each line is booked once, for its exact amount. A payment to a family is never booked as other money: it is in the ledger when it is marked paid, and only its bank fee is booked here, against that payout. **Also in this release:** the "Used for" repair also finds a contribution put back to unpaid by a correction with no "Used for" line (one member's kind), and the paid-ahead card no longer counts a use of credit that was taken back as credit added by admins (the "difference of R600"). Two admins, the log (only ever added to), holds, the 72-hour gap, the R15,000 limit, POPIA and what members see are the same. Claude can save lines and suggest bookings; it can never check, ask, approve or book.

**For the owner, after this is live:**
1. Save the money-out lines of the last statement: **Money > Bank statement check**, choose the statement PDF (3 Nov to 20 Dec), then **Save the money-out lines** (under "Since cover started"). Or ask Claude (the `money-checker`): `node tools/money/robot.mjs book-out rows.json` saves the lines and suggests the bookings in one go (try `--dry-run` first).
2. Open **More > Fix the money**. Under **Money out**, tap **Check**. Nothing is saved. Each booking is checked again: **OK**, **By hand** (with why), **Waiting for the payout to be marked paid**, or **Gone**. Lines nobody has suggested yet are listed under **Not suggested yet**, with **Suggest these charges** (a month's bank charges), **Bank fee on C-… (R…)** and **Society cost…** (say what it was). A wrong booking can be dropped (**Drop**, with why).
3. Write **Why** (for example "Bank statement 3 Nov to 20 Dec") and tap **Send for approval** (tap twice).
4. A **different** full admin approves it, in Fix the money or in **More > Other tasks > Needs a second admin**, and not one who suggested a booking in it (Claude counts as the super admin it works for). Then tap **Run the money check now**.
5. The 11 Dec R9,200 is part 1 of C-0005 (R9,150 to the family through an admin, and R50 more). Mark that part paid as usual (Money > Families to pay). Its R50 bank fee can then be booked from Fix the money. A payout counts on the day it is marked paid, so if that is after 20 Dec, the statement check stays apart by about that much until the next statement.
6. Under **Credit**, tap **Check** for the missing "Used for" line (BP-0006's L-0001), send it for approval, and a different full admin approves.
- The R10,729.18: the three transfers of 3 Dec (R1,100), the bank charges (R175.40), the R50 fee on C-0003, and C-0005 part 1 (R9,150 once marked paid, plus its R50 fee) come to R10,525.40. About R203.78 is still not explained by these lines; the money check shows what is left after booking.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **Fix the money** (More > Tasks; the old Repair tools links open it). Any full admin opens it and can approve what waits; only a super admin can check and send. The one-off tools (Rebuild member list, Check unpaid now, Part payments, Credit history) are under **Other tools** at the end. The money check page has a **Fix the money** button when a check found something. Its "What to do" lines now point at Fix the money where it has the fix.
- **Money out, the rules.** A **society cost** is one line's money out. **Bank charges** are one month's fee column and fee lines, added up. A **bank fee on a payment to a family** is what the bank sent less what the family received for that part (C-…, part n; part 0 for a family paid in one go), at most R250, booked only once that part is marked paid (between 3 days before and 30 days after the bank line), against the payout, like C-0002's "Bank fees" line. Every amount must be exactly the bank line's. A line's money out and its fee are each booked once. A cost that may already be in the ledger (other money of the same amount within 3 days, a payout of that amount, or an approved payout not marked paid yet) is by hand, never booked twice. The asker's own family's fee is by hand (a different super admin asks).
- **When approved**, everything is checked again; if the OK bookings are not exactly the ones asked, nothing changes ("The records changed since this was asked…"). Each booking is then made in its own step: one ledger entry (money out, dated the bank line's date, so the statement check counts it), the line marked booked, the booking marked done, and a log line. Payments, members and payouts never change.
- **The "Used for" repair** (Fix the money > Credit) also adds the missing line when a correction put a contribution back to unpaid ("put back to unpaid; it had been paid from credit…") and no "Used for" line was ever written. The line is dated just before the correction (when credit ended a hold for it, else just after the credit it came from, else when the contribution opened). Nobody's credit changes. Two such contributions on one member are by hand.
- **The paid-ahead card** (Money): lines that take a use of credit back ("L-… owed again: …", and the "put back to unpaid … paid from credit" correction) are no longer counted as credit added by admins, so the card adds up with what each member holds.

### Notes
- Server: `lib/moneyout.js` (new, pure rules: `cleanLine`, `cleanRow`, `cleanReason`, `rowId`, `rowKey`, `entryId`, `paidPart`, `payoutsOf`, `payoutFor`, `otherFor`, `waitingFor`, `rowCheck`, `planRows`, `rowWords`, `summaryOf`, `bookEntry`, `outState`, `KIND`, `LABEL`), `lib/adminmoneyout.js` (new: `adminSaveOutLines` for full admins and Claude; `adminBookOutSuggest` for super admins and Claude, at most 50 a call, never overwritten; `adminBookOutDrop`, people only; `adminBookOut`, super admins only, with `dryRun`; the second-admin fix `bookOut`, made with `makeBookings`), `lib/fixmoney.js` and `lib/adminfixmoney.js` (new: `adminFixMoney`, full admins, reads only), `lib/ledger.js` (`ledgerCheck` takes `bookings`: one `bank-…` entry for each done booking, none extra), `lib/money.js` (the ledger page passes them), `lib/nightcheck.js` (the statement check says how many money-out lines are saved, booked, paid to families and not in the ledger yet; the credit check takes put-back corrections as given back), `lib/advance.js` (`USE_BACK`, `useBackOf`; `advanceFigures` skips them), `lib/usedline.js` (`putBackGaps`; `memberPlan` fixes one put-back gap), `lib/adminusedline.js`, `lib/adminbankrepair.js` and `lib/adminholdchain.js` (each dry run as its own function for Fix the money), `lib/robot.js` (`adminSaveOutLines` and `adminBookOutSuggest` in `ROBOT_ACTIONS`), `lib/fixes.js` (`bookOut` in `TWO_ADMIN_FIXES`), `lib/admin.js`, `lib/app.js`.
- Admin site: `fixmoney.js` (new: the page, with one shared Check list and Send for approval step for every repair) and `fixtext.js` (new: its words), `app.js` (More > Tasks > Fix the money), `adminnav.js` (`tools` opens `fixmoney`; `TWO_ADMIN_FIXES`), `moneycheck.js` (Save the money-out lines; Save this check saves them too), `nightcheck.js` (What to do, the Fix the money button), `todoitems.js` (what an approved booking did; Run the money check now after it), `bankrepair.js`, `holdchain.js` and `usedline.js` (their words only; the page parts moved to Fix the money), `pictures.js` (Repair tools taken out), `more.js`. The admin site's saved copy is renewed (admin v64). The member site changes only its version number. docs/DATA_MODEL.md updated (`bankOut`, `outBookings`, fix kind `bookOut`, the `bank-…` ledger entries, Fix the money, the robot's new actions).
- Claude: `tools/money/robot.mjs` (`book-out rows.json [--dry-run]`), `.claude/agents/money-checker.md` and `.claude/skills/bank-statement-check/SKILL.md` (step 6g).
- Tests: tests/unit/moneyout.test.mjs (new, invented data only: lines and bookings cleaned; every amount exactly the line's; a cost that may be other money, a payout or an approved payout is by hand; charges in one month; a payout fee waits until marked paid; clashes; the asker's own family; save, suggest, Claude refused the rest; dry run, ask, the asker and the suggester refused, approval; booked once; the ledger and statement checks; Fix the money's overview, groups and words, the same fixes on both sites); tests/int/moneyout.test.mjs (new, end to end); advance.test.mjs (a use taken back: an undone payment that paid ahead, a use made twice, a put-back correction); usedline.test.mjs (a put-back correction, the rules and end to end); adminnav, secondadmin, robot, controls and colours tests updated; the screens check opens Fix the money (old name `tools`), its Other tools fold and Money out's Check.

## [2.40.0] - 2026-12-20

**Bank lines: move and undo, in bulk, checked again** (the owner, 20 December 2026). The nightly money check lists confirmed payments not seen in the bank. Many are only a bank line saved against the wrong payment, or a payment that is the same money as another payment or as credit an admin added by hand before the payment was captured. Putting each right meant Move a bank line or Undo, one at a time, each with a second admin. Now Claude suggests the rows, a super admin checks them all again in one go and asks once, and a different full admin approves once. Each row is still made the way Move and Undo make it, in its own step. Two admins, the log (only ever added to), holds, the 72-hour gap, the R15,000 limit, POPIA and what members see are the same. Claude can suggest rows and read slips; it can never check, ask, approve, move a line or undo a payment. **Also in this release:** Claude can read the slips of confirmed payments on the nightly "Confirmed payments seen in the bank" list, and only those, so it can tie their bank lines itself when it is 100% sure.

**For the owner, after this is live:**
1. Ask Claude (the `money-checker`) to check the statement. After `settle` it reads the slips of the confirmed payments not seen in the bank (`node tools/money/robot.mjs queue --bank`), ties only the lines it can prove (the same amount and date, plus a reference, time, branch or transaction number), and suggests the rest as repairs (`node tools/money/robot.mjs repair-suggest rows.json`). Nothing changes in the app yet.
2. Open **More > Repair tools**, then the **Advanced** fold, and tap **Check bank line repairs** (under "Bank lines: move and undo (checked again)", below "Support holds after a restore, checked again"). Nothing is saved. Each row is checked again now: **OK**, **By hand** (with why), or **Gone** (dropped, or the records changed). A row that is wrong can be dropped (**Drop**, with why).
3. Write **Why** (for example "Nightly bank check: lines tied to the wrong payment, copies") and tap **Send for approval** (tap twice).
4. A different full admin approves it in **More > Other tasks > Needs a second admin** ("Bank lines: move and undo (checked again)": **Approve**, tap twice). Nothing changes until then. If any row changed meanwhile, approving changes nothing: choose **Not accepted** and check again.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members. An undo works as Undo on one payment does: a contribution the payment paid is owed again, and the member sees that as before.

### Admins
- **A move** (a bank line tied to the wrong payment) is OK when the saved line is tied to the payment it comes from, and the payment it goes to is confirmed with no line of its own. With "shared" the line stays on the first payment too, and its amount must cover both. The row says when the first payment is then **not seen in the bank** (it has no other line), so it shows in the nightly check until its own line is found. A line that is less than the payments it would pay is by hand.
- **An undo** (a payment that is the same money as another confirmed payment of the same member and amount, or as credit added by hand that day of that amount) uses the normal undo's plan exactly: what the member owes again, the credit taken off, holds. When that plan refuses (for example the credit is already used), the row says **by hand** with the plan's reason.
- Rows that cannot both be right (the same payment, the same line, or a payment undone that another row uses) are by hand. The super admin's own membership is never in what they ask, and the approver cannot approve for their own membership. At most 100 rows and 100 members per approval: the rest are listed as "more OK rows after these are approved".
- **When approved**, the plan is worked out again; if the OK rows are not exactly the ones asked, nothing changes ("The records changed since this was asked…"). Otherwise each row is made in its own step: a move changes that one bank line (its payments, BP number and moved history, marked with the row), an undo is the normal undo with the reason "Same money as P-… (bank line repair …)". The log gets the normal line for each row and one "Repair: bank lines moved and undone" line; Needs a second admin says what was moved and undone, which first payments are now not seen in the bank, and anything not done.

### Notes
- Server: `lib/bankrepair.js` (new, pure rules: `cleanRow`, `cleanEvidence`, `rowId`, `rowKey`, `moveCheck`, `undoFirst`, `undoCheck`, `planRows`, `rowWords`, `summaryOf`, `undoReason`, `KIND`, `LABEL`), `lib/adminbankrepair.js` (new: `adminBankRepairSuggest` for full admins and Claude, at most 50 rows a call, a row already there never overwritten; `adminBankRepairDrop`, people only; `adminBankRepair`, super admins only, with `dryRun`; the second-admin fix `bankRepair`, made with `makeBankRepairs`), `lib/nightcheck.js` (`notSeenInBank`: the "Confirmed payments seen in the bank" rule as one function, the check unchanged), `lib/adminrobot.js` (`adminRobotBankQueue`: only payments on that list right now, with 10-minute slip links and the stored reads; `adminRobotSuggest` saves only `robotRead` on such a confirmed payment and refuses any other confirmed payment), `lib/robot.js` (`adminBankRepairSuggest` and `adminRobotBankQueue` in `ROBOT_ACTIONS`), `lib/fixes.js` (`bankRepair` in `TWO_ADMIN_FIXES`), `lib/admin.js`, `lib/app.js`. `lib/holdchain.js`: the 2.39.1 repair's mark is fixed as `hold-after-restore-2.39.1` (it was made from the version number, so it would have changed with this release).
- Admin site: `bankrepair.js` (new: the Repair tools part), `pictures.js` (Repair tools), `todoitems.js` (what an approved repair did; Check again on its card), `adminnav.js` (`TWO_ADMIN_FIXES`). The admin site's saved copy is renewed (admin v63). The member site changes only its version number. docs/DATA_MODEL.md updated (`bankRepairs`, fix kind `bankRepair`, the robot's new actions, `robotRead` on confirmed payments).
- Claude: `tools/money/robot.mjs` (`queue --bank [folder]`, `repair-suggest rows.json`), `.claude/agents/money-checker.md` and `.claude/skills/bank-statement-check/SKILL.md` (steps 6e and 6f).
- Tests: tests/unit/bankrepair.test.mjs (new, invented data only: the rows and evidence without names; a move OK, shared, gone; an undo OK and refused by the plan, so by hand; rows that clash; the asker's own membership; the bank list rule; Claude suggests and is refused the rest; dry run, ask, the asker refused, records changed, a later row left out, approval; the bank queue, a read on a confirmed payment changing nothing else, a confirmed payment not on the list refused); tests/int/bankrepair.test.mjs (new, end to end: the bank queue and its refusal, Claude's suggestions and refusals, dry run, ask, the asker refused, records changed, approval by a different full admin); adminnav, secondadmin, robot, controls, robotread and holdchain tests updated.

## [2.39.1] - 2026-12-20

**A restore now checks every later hold of the member again, with all her payments** (the owner, 20 December 2026). The 2.37.0 restore put right only the holds that the restored payment's own money paid, one R75 for one R75 hold. It did not follow the chain: with that money back, a later payment of hers would have paid a contribution earlier, so a later hold may never have been deserved. And when two contributions were due at the same time (the app keeps one hold, for the older one), it could make a hold void although the member was still a contribution short. Now the restore checks every hold that began after the restored payment reached the app, and a one-time repair does the same for members restored before. Two admins, the log (only ever added to), the 72-hour gap, the R15,000 limit and what members see are the same. Money, credit and contributions never change: only hold records. Claude cannot ask for it or approve it.

**For the owner, after this is live:**
1. Open **More > Repair tools**, then the **Advanced** fold, and tap **Check holds after a restore** (under "Support holds after a restore, checked again", below "Check missing "Used for" lines"). Nothing is saved. It lists each hold it would change (BP number, contribution, from when, void or put back, what it was, and why) and the later holds it leaves as they are, with why.
2. Write **Why** (for example "Holds after the restore of P-…") and tap **Send for approval** (tap twice).
3. A different full admin approves it in **More > Other tasks > Needs a second admin** ("Support holds after a restore, checked again": **Approve**, tap twice). Nothing changes until then. If any hold changed meanwhile, approving changes nothing: choose **Not accepted** and check again.
- Run again, it finds nothing to change. No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members. A hold that was not deserved no longer stops a death; a hold that was wrongly made void stops one again.

### Admins
- **The rule** (the same for a restore and the repair). The member's money is what each confirmed payment put towards contributions and money paid ahead (never the joining fee or a round-up), from the time it reached the app, less credit taken off by hand (a refund, an admin's minus; credit added by hand is not counted). What she owed is each contribution she owes, from her own due time for it (with any extra time). She was short when the money that had reached the app was less than what was due. A past hold that began after the restored payment reached the app is then:
  - **void (paid in time)** when she was not short when it began, and every time she was short in the run-up to it (from its own due time, or the 72 hours before it began if that is earlier) is shown by another hold that is kept. So the 72-hour gap after paying late is never lost;
  - **put back** as it was, when a restore made it void although she was short when it began (the restore kept what it was), so a death in that time is stopped again;
  - otherwise left as it is. Holds before the restored payment, holds the app lifted itself, and the current hold are never changed by it.
- **A restore** (member page, Super admin, **Restore: undone by mistake**): the box before sending, the card in Needs a second admin and the log show these holds too ("put back, ends …", or "void (paid in time)" with "checked with all the member's payments: …"). A hold that began while she was still a contribution short is no longer made void by the restore.
- **The repair** (Repair tools > Advanced, super admins): only members with a restored payment are looked at. Each changed hold keeps what it was (`chain.was`), why, who asked and who approved, and is marked `repair: hold-after-restore-2.39.1`. The log gets "Support hold put right after a restore" for each hold and one "Repair: support holds after a restore, checked again" line. Open support requests of those members are checked against the holds again: a Hold clash is added ("Hold clash after a restore") or cleared, as after a restore. The super admin's own membership is listed as not changed (a different super admin asks); the approver cannot approve it for their own membership.

### Notes
- Server: `lib/holdchain.js` (new, pure rules: `contribMoney`, `moneyIn`, `dueFor`, `owedCalls`, `shortTimes`, `chainPlan`, `applyChain`, `changeKey`, `changeWords`, `REPAIR`, `KIND`, `LABEL`), `lib/adminholdchain.js` (new: `adminHoldChainRepair`, super admins only, with `dryRun`; the second-admin fix `changeHolds`, at most 100 members per approval; `restoredMembers`, `holdChainPlan`), `lib/restore.js` (`holdsCovered` stops at a hold that began while she was short; `restorePlan` takes the member's payments and runs the chain; `howWords`), `lib/adminrestore.js` (reads the member's payments; `recheckRequests` exported), `lib/fixes.js` (`holdChain` in `TWO_ADMIN_FIXES`), `lib/admin.js`, `lib/app.js`.
- Admin site: `holdchain.js` (new: the Repair tools part), `pictures.js` (Repair tools), `super.js` (the restore box), `todoitems.js` (what an approved repair did), `adminnav.js` (`TWO_ADMIN_FIXES`). The admin site's saved copy is renewed (admin v62). The member site changes only its version number. docs/DATA_MODEL.md updated (`holds[].chain`, `holds[].repair`, fix kind `holdChain`).
- Tests: tests/unit/holdchain.test.mjs (new, invented data only: two R75 on day 1, one undone, a later payment paid the next contribution, restored, both later holds void; the money really short, the holds stay; two contributions due at once; paid late with no other hold keeps the gap; money taken off by hand; the joining fee; the repair's rules, dry run, asking, the asker refused, approval, the open requests, a second run, records changed meanwhile); tests/int/holdchain.test.mjs (new, the repair end to end: dry run, approval, the asker refused); adminnav and secondadmin updated for the new fix kind.

## [2.39.0] - 2026-12-20

**Payments to check fold out, with the member's payment history and a robot button** (the owner, 20 December 2026: "for each payment, when an admin sees the list in accordions ... let's add maybe history, just to show previous contributions. So we can also be able to see if there has been a recent contribution of this amount", and "use the robot button"). On a phone, each payment in **To do > Payments to check** is now a row that opens, like Support requests. Inside is the same payment card as before (2.35.0: the slip first, Reject and Slide to confirm at the bottom, Details folded), and under it the member's **Payment history**, with warnings at the top when the money may already be in the app. A **Robot, read this** button puts a slip first in Claude's list for the next robot run. Who may confirm what, every two-admin rule, the Doubles page holds, Slide to confirm and Reject, holds, the 72-hour gap, every amount (R75 exactly), the R15,000 limit and what members see are the same. Warnings only advise: they never stop a confirm.

**For the owner, after this is live:**
- **Nothing has to be run.** Admins see the fold-outs the next time they open Payments to check.
- **How the robot button works:** an admin taps **Robot, read this** on a slip Claude has not read. Nothing is read in the app (there is no AI service in the app and no key for one). The next time you ask Claude in a session to "read today's slips" (the `money-checker`), the slips the admins asked for come first in its list; once Claude has read one, the card shows what it read and the button's "Waiting for the robot" line goes away. If a slip is urgent, ask Claude to read the slips after pressing it.
- The oldest payment's row is open at first; the others are closed until tapped. A closed row loads no picture, so the list uses less data.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **Payments to check, closed row:** the P number, BP number and amount, the paid date, and badges: **⚠ 2** (warnings in the history), **Held** (decide on the Doubles page first), **Check the payer**, **Claude: check** (what Claude read differs), **In the bank**, another admin checking it, and **Robot asked**. What you open or close is remembered while the site is open, as with Support requests.
- **Open row:** everything the card had (the slip, the reading, Claude's notes, the warnings, Reject and Slide to confirm, Details with the amount fix and Add proof), unchanged in what it can do. After the BP number, "⚠ 2 warnings" when there are any (tap it to go to Payment history). The slip is a little shorter than before, so with the row over it Reject and Slide to confirm still sit just over the menu bar.
- **Payment history** (read only when the row is opened): the warnings first, then what the member owes now (before this payment is confirmed) and their credit now, their payments newest first (the last 10, **Show all** for the rest): number, status (confirmed, waiting, undone, rejected, restored), amount, paid date, when it reached the app and what it paid (L-…, joining fee, credit), with this payment marked "this one"; then their credit history (the last 10, **Show all**): amount, reason, date.
- **Warnings** (worked out on the server, advice only): another payment of the member of the **same amount** with a paid date within **7 days** either way, in any status apart from rejected ("R150 confirmed, paid 3 days before (P-0760)"); the **same slip** (the same file or picture) on another payment, of any member; **credit of the same amount added by hand** (not from a payment) within 7 days; and a **bank line** of this payment that is also tied to another payment, when the payment's line is known (a deposit or a saved statement line within 7 days). Rejected payments never count.
- **Robot, read this** (full admins, once per payment, on a slip with no reading by Claude yet), at the top of Payment history (so the card stays one screen): it says "Waiting for the robot (asked by …, at …)" until Claude reads it, then the card shows Claude's reading as before (amount, date, reference, who paid, how sure), in red where it differs from what was captured, or "Claude's reading matches the payment", and who asked for it.
- On a laptop the list on the left shows the warning badge; the payment on the right has its Payment history under the buttons.

### Notes
- Server: `lib/payhistory.js` (new, pure rules: `payWarnings`, `tiedLines`, `byHand`, `historyOf`, `statusWord`, `nearWords`, `robotAskBlock`, `robotQueueOrder`, `afterRead`, `NEAR_DAYS` 7, `HISTORY_SHOWN` 10), `lib/adminhistory.js` (new: `adminPayHistory` { no, all } for one payment's fold-out and { nos } (up to 60) for the warning counts, and `adminRobotAsk`; full admins only, never Claude; the history sends numbers, dates, amounts and statuses only, never a name, cellphone, file, email or what Claude read), `lib/adminrobot.js` (`adminRobotQueue` lists asked slips first, marked `asked { by, at }`; `adminRobotSuggest` on a payment clears `robotAsk` and keeps it on the read as `robotRead.asked`), `lib/reads.js` (members never read `robotAsk`), `lib/admin.js`, `lib/app.js`.
- Admin site: `payhist.js` (new, no page access: the closed row, the history, the warning badge and line, the robot line), `todo.js` (`payFold`, `payBadges`, `wirePayFolds`; the laptop list's badge), `todoitems.js` (`payCard` has the robot line, the warning line and the history; `loadHist`, `paintHist`, `loadPayWarns`, `paintWarnChips`, `robotAsk`; pictures and the page's own slip reading only for open rows), `app.js`, `style.css`. The admin site's saved copy is renewed (admin v61). The member site changes only its version number.
- Claude: `.claude/agents/money-checker.md` and `.claude/skills/bank-statement-check/SKILL.md` (step 6c: the asked slips first), `tools/money/robot.mjs` (says how many were asked for). docs/DATA_MODEL.md: `payments.robotAsk`, `robotRead.asked`.
- Tests: tests/unit/payhistory.test.mjs (new, invented data only: the same amount within 7 days in any status but rejected, 8 days and another amount not; the same slip by file or hash, of another member, rejected ignored; credit added by hand and not credit from a payment or the app; a bank line tied twice and a rejected other payment ignored; the history newest first, 10 and Show all, no private fields; the ask once, asked first in the queue, cleared after a read; full admins only, not limited admins or Claude; the closed row, the history and the robot line); tests/int/payhistory.test.mjs (new: the history, the warnings and their counts, the permissions, and the robot button end to end with the robot's list and its read).

## [2.38.0] - 2026-12-20

**Repair: credit used for a contribution, missing from the history** (the owner, 20 December 2026). The money check of 20 December found members whose credit is R75 less than their credit history adds up to, with L-0001 marked "paid from credit" but no "Used for L-0001" line, and L-0001 R75 short for each of them. When credit paid that first contribution, the app took the R75 off the member's credit but wrote no line (it was before the full credit history of 2.30.0). The balances are right; only the line is missing. Now a super admin can check, then ask for a one-time repair that adds the missing line, and a different full admin approves it. Nobody's credit, contributions, payments or money ledger change. Two admins, the log (only ever added to), holds, the R15,000 limit and what members see are the same. Claude cannot ask for it or approve it.

**For the owner, after this is live:**
1. Open **More > Repair tools**, then the **Advanced** fold, and tap **Check missing "Used for" lines** (under "Credit used for a contribution, missing from the history"). Nothing is saved. It lists each member it would fix (BP number, contribution, amount and the date the line gets) and, under **Not fixed, check by hand**, every other member whose credit history does not add up, with the reason.
2. One member is expected under **Not fixed, check by hand**: their L-0001 is marked paid by a payment, not from credit, so their R75 gap has another cause (a correction that may have added R75 twice). The repair never touches it. Look at that member's credit history by hand, and put it right with a credit change if the correction was added twice.
3. Write **Why** (for example "Money check of 20 Dec: L-0001 paid from credit, no line") and tap **Send for approval** (tap twice).
4. A different full admin approves it in **More > Other tasks > Needs a second admin** ("Credit used for a contribution, missing from the history": **Approve**, tap twice). Nothing changes until then. If anything changed meanwhile, approving says who and changes nothing: choose **Not accepted** and check again.
5. Then tap **Run the money check now** (on the approved card, or in Repair tools after **Check missing "Used for" lines** finds nothing). "Each member's credit adds up", "Contributions marked paid have the money behind them" and "What each contribution collected matches the money for it" should pass for those members; the member left for a hand check still shows under "credit" until it is put right.
- Run again, it finds nothing to fix. No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members. A member who was fixed sees "Used for contribution L-0001" in their money paid ahead list, and the contribution paid from credit now shows its date.

### Admins
- **Repair tools > Advanced** (super admins): **Check missing "Used for" lines**, then **Why** and **Send for approval**. Only BP and contribution numbers are shown.
- **A member is fixed only when all of these hold:** the contribution is marked "credit" (paid from credit) in the member's contributions; the whole credit history has no "Used for" line for it (less any "owed again" line, as the money check counts it); the history adds up to exactly the credit plus the contribution's amount (its own amount, or the society's R75); the contribution exists; and it is the only contribution of that member missing its line. Any contribution, not only L-0001.
- **Not fixed, check by hand** (with the reason): a contribution marked paid by a payment (every contribution paid from credit has its line, so the gap has another cause); a gap that is not the contribution's amount (also when part was paid before credit paid the rest); a "Used for" line already there; two or more contributions missing their line (one gap cannot tell which is which); a contribution that does not exist or has no amount; no date known; the super admin's own membership (a different super admin asks for it). The approver cannot approve it when one of the members is their own membership.
- **What it adds:** one credit history line per member, R75 (the amount) taken off, "Used for L-…" (so the money check sees it), by "The app", marked with the repair's name, who asked and who approved. It is **dated when the credit paid the contribution when that is known** (a support hold for it that the credit ended), **otherwise when the contribution opened** (marked approx: the app pays from credit when a contribution opens, but the time was not kept). member.credit, the contributions, payments and the money ledger are not changed. The activity log gets "Credit history line added" for each member and one "Repair: credit used for a contribution, missing from the history" line.
- **Approving checks everything again:** the plan is worked out again from the records; if any member asked for no longer meets every rule (or was fixed meanwhile), nothing is changed and the card says who. Each member is checked once more in their own save.
- The approved card in Needs a second admin says how many lines were added and offers **Run the money check now**, which opens the Money check page and runs it.

### Notes
- Server: `lib/usedline.js` (new, pure rules: `memberPlan`, `usedLinePlan`, `creditUsedAt`, `repairLine`, `fixKey`, `summaryOf`, `REPAIR`, `KIND`, `LABEL`), `lib/adminusedline.js` (new: `adminUsedLineRepair`, super admins only, with `dryRun`; the second-admin fix `addUsedLines`, at most 100 members per approval), `lib/nightcheck.js` (`creditUsed` exported, so the repair counts as the check does), `lib/credits.js` (`lineDoc` keeps the repair's marks), `lib/fixes.js` (`usedLine` in `TWO_ADMIN_FIXES`), `lib/admin.js`, `lib/app.js`.
- Admin site: `usedline.js` (new: the Repair tools part and the **Run the money check now** button), `pictures.js` (Repair tools), `todoitems.js` (what an approved repair did), `nightcheck.js` (runs once when opened from that button), `app.js`, `adminnav.js` (`TWO_ADMIN_FIXES`). The admin site's saved copy is renewed (admin v60). The member site changes only its version number. docs/DATA_MODEL.md updated (the repair's marks on credit lines, fix kind `usedLine`).
- Tests: tests/unit/usedline.test.mjs (new, invented data only: the rules, fixed and refused (marked paid, the gap not the amount, the line already there, part-paid first, two missing, no contribution, own membership), super admins only, the dry run saves nothing, the asker cannot approve, one line each with nothing else changed, one log line each and a summary, the records changed before approval, the approver's own membership, the money check's credit, calls and collected passing after, and a second run finding nothing); tests/int/usedline.test.mjs (new, end to end with invented members); adminnav and secondadmin updated for the new fix kind.

## [2.37.0] - 2026-12-19

**Restore a payment undone by mistake** (the owner, 19 December 2026). One R150 slip can be recorded as two R75 payments; when the second was undone as "the same money" as the first by mistake, it could not be re-opened (it is not a copy, so Re-open refuses it), undoing the first could be refused (its credit already paid a contribution that is now closed), and a new payment would get today's time, so the member's holds would stay wrong. Now a super admin asks to restore it, with a reason, and a different full admin approves it. The payment is confirmed again **with the time it reached the app and its paid date**, its money is applied as of now as a confirmation applies it, and the holds that money would have prevented are put right. Two admins, the money ledger and log (only ever added to), the 2.30.0 bank line rule (a bank line backs its own money only once), R75 exactly, the 72-hour gap, the R15,000 limit and what members see are the same. Claude cannot ask or approve a restore.

**For the owner, after this is live (how to restore a payment):**
1. Open the member's page and the **Super admin** fold. Under **Fix a payment**, choose the payment that was undone (it shows "Undone").
2. Write **Why** (for example "One R150 slip on 6 Dec, both R75 are real").
3. If the app cannot see the money of both (no bank line of R150 or more, and the slip was not read as R150), tick **The slip shows the full amount** and write the slip's amount in Why ("Slip shows R150"). Only tick it after you have looked at the slip or the bank statement yourself.
4. Tap **Restore: undone by mistake**. A box shows what it pays, what goes to credit, which holds become void or end (or stay) and the proof. Tap **Send for approval**.
5. A different full admin approves it in **More > Other tasks > Needs a second admin** ("Restore a payment undone by mistake": **Approve**, tap twice). Nothing changes until then.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members. A member whose payment is restored sees it as paid again, and a hold it would have prevented is gone (or ends earlier).

### Admins
- **Restore: undone by mistake** in the member page's Super admin fold (super admins only), with **The slip shows the full amount**. It is on only for a payment undone as a copy of another one and never restored before.
- Refused: a payment undone for any other reason ("use Re-open: back to To do"), one whose pair is no longer confirmed, the pair belonging to another member, a payment already restored once (even if undone again later), a bank line that would back more money than it shows ("cannot also hold … One bank line backs its own money only once"), a line that already has 5 payments, your own membership, and no proof of both amounts without the tick and the amount in the reason.
- What it does: the payment is confirmed again (a new round) with its own time and paid date; its money pays what is owed now, oldest first, and the rest goes to credit ("Paid R75 in advance (restored P-…)"); a new money ledger entry is added, dated the day of the restore (the first entry and the undo stay as they were); the bank line of the pair is tied to it too, so the money check and the bank figures count it once; the pair on the Doubles page becomes "both are real" (what it said before is kept); the activity log gets "Restored a payment undone by mistake" and one "Support hold put right after a restore" for each hold it changed; open support requests of the member are checked again against the holds.
- **Holds, current and past.** The money counts as there from the time it reached the app. Going from the oldest hold that began after that time, each hold it can pay in full is put right, and each rand is counted once: R75 puts right at most one R75 hold, and the first hold it cannot pay stops the list (later holds stay as they are). A hold put right is **void (paid in time)** when the money reached the app before the member's own due time for that contribution: it never stops a death. A hold from before 2.30.0 that was put on by the check after the due time, when the money came after the due time, is not void: it ends when it began (the 72-hour gap still counts from there). A current hold that began before the money reached the app is not void; if the money pays it, it ends at the time the money reached the app, as a confirmation would. A current hold the money could not cover (because it was counted for an older one) ends now, if paying now ends it.
- **What changes in hold history and what does not:** only the hold records the money covers are changed, and each keeps what it said before (`restored.was`). Holds before the time the money reached the app, holds already void, holds the money does not cover, and the activity log lines of the time are not changed. Approved, paid or closed support requests are never touched.

### Notes
- Server: `lib/restore.js` (new, pure rules: `restoreBlock`, `pairLines`, `restoreProof`, `slipAmounts`, `amountIn`, `holdsCovered`, `currentEnd`, `rightPastHolds`, `restorePlan`, `proofWords`, `holdWords`), `lib/adminrestore.js` (new: `adminRestorePayment`, super admins only, with `dryRun`; the second-admin fix `restorePayment`, which reads and checks everything again in the member's transaction; `recheckRequests`), `lib/fixes.js` (`restorePayment` in `TWO_ADMIN_FIXES`), `lib/ledger.js` (`restoredEntry`), `lib/banked.js` (`bankLineNos` counts `deposits.alsoPays`), `lib/admin.js`, `lib/app.js`.
- Admin site: `super.js` (the button, the tick and the box before sending), `todoitems.js` (what an approved restore did), `adminnav.js` (`TWO_ADMIN_FIXES`). The admin site's saved copy is renewed (admin v59). The member site changes only its version number. docs/DATA_MODEL.md updated (`payments.restored`, `holds[].restored`, `deposits.alsoPays` and `tied`, `doubleChecks.was`, fix kind `restorePayment`).
- Tests: tests/unit/restore.test.mjs (new, invented data only: super admins only, the dry run saves nothing, the asker cannot approve, the time and paid date kept, the ledger entry and ledger check, the bank line tie, the hold voided and no stop after, never restored twice, every refusal, the bank line cap, the slip read and the tick, past holds and each rand once, the open request cleared); tests/int/restore.test.mjs (new, end to end with invented members); adminnav and secondadmin updated for the new fix kind.

## [2.36.0] - 2026-12-19

**A much shorter payer list** (the owner, 19 December 2026: "far too loose … we wouldn't have such a long list"). **Who pays for whom** no longer takes a reference ("BP0907", "Ref payment"), a bank or a way of paying ("Capitec", "Immediate payment", "PayShap", a money transfer at a shop, a cash deposit) or the society's own name for a payer, treats one person written several ways ("T Mokoena", "T. Mokoena", "Mokoena Thandi") as one payer, and asks the admins only about a payer who paid for **two or more BP numbers** (one card for all of them, checked once) or whose name is **not the member's**. Before this release about 150 suggestions were waiting (one per payer and BP number); by the same rules about 20 payers are left to check. A payer whose name is the member's and who pays for no other member needs no check. The register still learns only from payments a second admin confirmed, never from the BP number in the reference, and Claude still never confirms. Who may approve what (2.34.0), every amount (R75 exactly, nothing short counts as paid), holds, the R15,000 limit and the money ledger and log (only ever added to) are the same.

**For the owner, after this is live:**
- **One tap, once:** in **More > Other tasks > Confirm with one tap > Who pays for whom**, the **No check needed** card says how many payers pay only for their own BP number and how many old suggestions have no payer in them (only a reference, a bank or one word). **Link and close them** (tap twice) links each of those payers to their own BP number and closes the others (kept as closed, with the reason). It is done by the admin who taps, and each link is in the activity log. It does at most 60 at a time: if it says some are left, tap again. Nothing is changed until someone taps.
- **This is a choice to make:** from now on, when a payment is confirmed and the name on its bank line is the member's own (the surname, and a first name or its first letter) and that person pays for no other member, the app links the payer to that member itself ("Own name (the app)" in the register and the activity log), with no question. If that payment is later undone or rejected, the link is taken off again. Say if you would rather keep a tap for these too.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **Who pays for whom** shows one card per payer. A payer of several members: "Paid for **3 members**. Check once that this person pays for each of them.", each BP number with the member's name and the payments (or "Already linked in the register"), the other ways the name was written, **Yes, pays for all 3**, and **Not this one** on each BP number (asks why). A name that is not the member's: **Confirm** or **Not this member**. Payers with the most BP numbers come first. Each BP number has an **Open** button for the member's page.
- The count on More and on Confirm with one tap counts payers to check (one each), and one for the No check needed card while it is there. The Payers page and a member's page say "{n} payers wait to be checked".
- Adding or changing a payer by hand needs a person's name (an initial or first name, and the surname) or the bank with the last digits of the account: "A reference, a bank or a word like "Payment" is not a payer."
- **The money check** (and Bank statement): when a bank line's reference names a BP number ("Bp-0126", "Bp0007", "BP Number 0104", "Bp 181", "0027", a reference that is only "294"), that member wins. The name on the bank statement (typed on a payment) ties a line to another member only when its reference names no BP number. Before, one payer who pays for two members could have a line tied to the wrong one of them.

### Notes
- Server: `lib/payers.js` `cleanName` (what is left of a person's name: no BP, P-, L- or C- numbers, digits, account digits, banks, money-transfer shops, "Payment", "PayShap", the society's words, titles or family words; at least two parts, one a word of 3 letters or more), `samePerson` (the same surname and the same first name, or the same first letter of the first name or initial, in any order; different initials, different first names or a surname alone are two people), `nameIsMember`, `payerReview` (junk, quiet, and one item per payer: `many` or `other`, most BP numbers first; an initial that fits two different full names is not joined to either); `lineFacts` uses `cleanName`; `canRecognise` is a person's name or the bank with the account digits (a bank with a reference no longer counts); `fits` matches the same person and never a reference alone; `BP_RE` reads "BP Number 0104". `lib/adminpayers.js`: `decideOne`, `adminPayerDecide` takes `keys` (one payer, several BP numbers), `adminPayerTidy` (new: full admins, never Claude; `dryRun`), `payerLearn` links an own-name payer of no other member (`OWN_NAME`), `payerUnlearn` takes such a link off when its payment is undone or rejected, `adminPayers` returns `items` (no members' names), `reviewNow`, `memberNames`. `lib/adminweek.js` `adminTodoMore`: `payerLinks` are the items, `payerTidy` the counts. `lib/reconcile.js` (and the admin copy): a BP number in the reference wins over the name typed on a payment; `bpIn` reads a reference that is only a number. Stored suggestions and payers are not rewritten: junk is left out when read, and closed only by the tidy.
- Admin site: `flags.js` (`payerItemCard`, `tidyCard`, `payerWaiting`; `linkCard` is gone), `todomore.js`, `todo.js`, `adminnav.js` (the count), `payers.js`, `reconcile.js`. The admin site's saved copy is renewed (admin v58). docs/DATA_MODEL.md updated.
- Tests: tests/unit/payers236.test.mjs (new, invented names only: the cleaner, the same person, the member's own name, the list, the careful joining, To do and the robot's view, one tap for several BP numbers, the tidy, own-name links from a confirmed payment and their undo, the society's name and a cash deposit making no payer, the money check's BP number winning, the card and the count); robot (the tidy is not Claude's) and secondadmin (adminTodoMore's keys) updated.

## [2.35.0] - 2026-12-19

**The owner's layouts** (four screens chosen from the mockups on 19 December 2026). Admin **To do** shows one next thing to do, the **payment card** puts the slip first and the buttons at the bottom, member **Home** says what is owed in one big card, and member **Pay** is one step per screen. Only the layout and a few words change. Who may approve what, every second-admin rule of 2.34.0, Slide to confirm and Reject, holds, the 72-hour gap, the waiting period, every amount (R75 exactly, nothing short counts as paid), the R15,000 limit and the bank warning are the same.

**For the owner, after this is live:**
- **Nothing has to be run.** Members and admins see the new pages the next time they open the app.
- isiZulu, isiXhosa, Sesotho and Setswana for the two new member lines ("Open your bank app, then come back here." and "I have paid. Next") are drafts for a first-language speaker to read (the `translator` agent can prepare them for review).
- **Needs a second admin** and **Confirm with one tap** are now under **More > Other tasks** (More shows how many are waiting). The server's messages to admins say so ("… waiting in More, Other tasks …").

### Members
- **Home, something owed:** one big card: "You owe **R75**" (the amount big), what it is for and when it is due, and a big **Pay R75 now** button. The Pay tile is not shown as well; My family, Report a death, Help and My details are smaller tiles under the card. The hold is still explained in full on Home, as in 2.33.0.
- **Home, nothing owed:** a calm card, "All paid. Your family is supported." in big words (with the on-time line when there is one), and the Pay tile back at the top for Your payments and paying ahead.
- **Pay, one step per screen** with a bar and "Step 1 of 3":
  1. The amount, big and once, what it is for, then our bank account with Copy, "Open your bank app, then come back here." and **Our bank account never changes.** Button: **I have paid. Next**. Your payments stays under this step.
  2. How much you paid (the quick amounts and the box, and where the money goes), the date (folded under **Paid today. Change**), and how you paid (EFT / app, Cash deposit, Cash to an admin). **Next** checks the amount, the date and how you paid first.
  3. The proof (Take a photo, Choose from phone) and **Send proof of payment**, which checks everything again, as before.
- **Back** (at the top, and the phone's Back button) goes to the step before, with what was typed kept; from step 1 it leaves Pay. The "Total to pay" bar is gone: the big amount at the top is the total.

### Admins
- **To do:** the money check line on top, then one **Next thing to do** card: the most urgent group (Payments to check first), how many are waiting ("The oldest is first."), the oldest one (for a payment: the member, BP number, amount and when it was sent) and one big **Start with the next one** button. Under it, **Also waiting**: one short row for each other group with something in it, and the open contribution lines. Last, one **Other tasks (n)** row when something waits there.
- **More > Other tasks** (new page, first in More, with a count on the More button): **Needs a second admin** and **Confirm with one tap**, each opening its list as before. Back goes to Other tasks, then More. The next-list button at the end of a list stays within To do's groups or within Other tasks.
- **Payment card:** under the name and amount (and a short line with the BP number and how they paid), the slip picture comes first and fills the space on a phone, then the slip reading and Claude's notes, and Reject and Slide to confirm sit at the bottom, within one thumb's reach. Details stays folded under it. Every action is the same (no new buttons), and so are all the second-admin rules: undoing a confirmed payment, paying more than banked, the day a person was asked, the start of the waiting period, moving a bank line and cellphone changes.

### Notes
- Admin site: `adminnav.js` (`OTHER_TASKS`, `isOther`, `mainRows`, `otherRows`; `nextList` stays within the same set; `othertasks` is under More), `todo.js` (`paintRows` with the next card and Also waiting, `nextPreview`, `otherTasksView`, `otherCount`), `todoitems.js` (`payCard`: `.pmain` with the picture, `.pact` with the buttons), `app.js` (More > Tasks > Other tasks), `shell.js` and `index.html` (the count on More), `style.css`, and the words in `super.js`, `todomore.js` and `payers.js`. The admin site's saved copy is renewed (admin v57).
- Server: only the words of admin messages in `lib/fixes.js`, `admindoubles.js`, `admincells.js` and `extratime.js` (To do → More, Other tasks), and comments in `adminsuper.js` and `payout.js`. No rule changes. docs/DATA_MODEL.md updated.
- Member site: `app.js` (`oweBig`, `homeCard`, `renderAcct` hides the Pay tile only while the card's Pay button is there, `renderPay`, `payGo` with a history entry per step and `popstate`, `payStep2Problem`), `index.html` (`#pay-s1`…`#pay-s3`, `#pay-bar`, `#pay-step`, `#pay-big`), `style.css`, and the four language files. The member site's saved copy is renewed (member v56).
- Tests: tests/unit/layouts235.test.mjs (new: the three Pay steps and what is on each, Back between steps, step 2 checks what Send checks, SHORT_OK 0, the Home card and the Pay tile, the translations); adminnav (Other tasks, the next card, the payment card keeps every action), membercleanup, extratime, robotundo and secondadmin updated; integration fixes, waiting and asked updated for the new message words. Screens: a To do check (one next card, Other tasks as one row), a-othertasks, m-pay-2 and m-pay-3 added, m-pay-date on step 2, and the Home checks (no Pay tile while owing). The Back check covers Pay steps 3 → 2 → 1 → Home and More > Other tasks. The walk-throughs and the how-to video scripts tap through the Pay steps.

## [2.34.0] - 2026-12-19

**Fewer second-admin steps** (the owner's trim of 19 December 2026: "tedious and not really necessary" for a small team). A second full admin is now needed only where money leaves or a sign-in can be taken over: undoing a confirmed payment, paying a family more than the bank has shown, a cellphone change (member or next of kin), back-dating the day a person was asked for, changing the start of the waiting period, and moving a bank line to another payment. Everything else is done by one full admin with a reason, kept in the activity log as before. **Check these** is gone from To do. Two admins confirming a payment, the payout approvers, the nightly money check, the money ledger and log that are only ever added to, tap twice on destructive buttons, holds, the waiting period, the R15,000 limit and what members see are the same.

**For the owner, after this is live:**
- **Nothing has to be run.**
- **This changes your rule of 19 December 2026 for extra time.** Extra time is no longer asked and then given by a different full admin: one full admin gives it, with the reason, and it is given at once. The limits stay: at most the number of days set in Society settings (3 unless changed), once per contribution per member, and only before it is due.
- Anything already waiting that no longer needs a second admin is under **To do > Confirm with one tap**. Any full admin approves it with one tap, the one who asked included. Nothing is approved by itself.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **To do > Needs a second admin** (was Second admin needed) has only the five kinds above and cellphone changes. It is hidden when empty. What you asked yourself is not counted for you, and you still cannot approve it ("You asked for this yourself. A different full admin must approve it.").
- **To do > Confirm with one tap** (new): who pays for whom (one tap, still only from confirmed payments), and fixes, money paid ahead and extra days asked before this update.
- **Check these is gone from To do**, and its count with it. Family payment proof is back under **Support requests**. Claude's warnings are still on the member's page, to read only ("A warning stops nothing and decides nothing."). The warning on a support request card when a death comes soon after a hold is the same.
- **Done at once by one full admin, with a reason:** undoing Claude's copies (Payments recorded twice), correcting a paid date (still a correction entry in the money ledger, never an edit), adding or replacing a payment's proof, extra time, taking credit off a member (Money paid ahead), marking a member as left (still tap twice) and closing a contribution with removals (still tap twice). Never for your own membership, as before. Claude cannot do any of them.
- If one of these was already asked before this update and is still waiting, the button says so and points at it in To do (for example "This was already asked before and is waiting in To do (F-0003)."), so it is never done twice.

### Notes
- Server: `lib/fixes.js` `TWO_ADMIN_FIXES` (`undoPayment`, `overBanked`, `moveLine`, `askedDay`, `waitFrom`) and `needsSecond`; `askFix` refuses the other kinds; `approveBlock` keeps the asker out only for those; `waitingFix`/`noWaitingFix`. The other kinds stay registered, so fixes asked before 2.34.0 can still be approved (7 days, never for the approver's own membership). `admindoubles.js`: `adminUndoRobotCopies` undoes at once (each item checked for the admin's own membership), `adminAddCredit` makes the change at once (`oneAdmin: true`), `adminCreditDecide` and `adminCloseCall` one admin. `adminmembers.js` `markLeft`; `adminsuper.js` `adminFixPaidDate` and `adminFixProof` at once. `adminextra.js`/`extratime.js`: extra time is given when asked (`status: 'given'`, `oneAdmin: true`); old asks can still be given or refused. `adminweek.adminTodoMore` no longer returns warnings (the nightly warning work in `daily.js` and `adminFlags` for the member page are unchanged). Cellphone changes (`admincells.js`), payment confirming, payouts and the payout cap are unchanged.
- Admin site: `adminnav.js` (`TODO_ROWS`: requests with family payment proof, **Needs a second admin**, **Confirm with one tap**; no **Check these**; `TWO_ADMIN_FIXES`, `needsSecond`, `tapTwice`), `todo.js`, `todoitems.js`, `todomore.js`, `flags.js` (`flagSaidRead`), and the words in `members.js`, `pictures.js`, `copies.js`, `super.js`, `payers.js` and `nightcheck.js`. The admin site's saved copy is renewed (admin v56). docs/DATA_MODEL.md updated.
- Tests: tests/unit/secondadmin.test.mjs (new: each of the five kinds and a cellphone change still needs a different full admin and the asker is refused; the one-admin kinds are not asked; old waiting fixes approved by their asker; marking as left, credit and paid date at once; no warnings in To do); adminnav, extratime and robotundo updated. Integration: fixes (the start of the waiting period as the two-admin example; marking as left at once, and one asked before approved by its asker), closecall, credit, release226, robotundo and superadmin (paid date and proof at once; moving a bank line still refused to the admin who asked) updated. Through the api, the five kinds and cellphone changes stay covered in undo, payoutcap, superadmin, asked, fixes and familymany. The screens and Back checks use the **Confirm with one tap** tab instead of Check these.

## [2.33.0] - 2026-12-19

**The member site cleanup** (the member half of the cleanup plan of 19 December 2026; 2.32.0 was the admin half). The member pages are shorter and say each thing once: Home says each amount once, the hold is explained in full on Home and in one short line elsewhere, "joining fee" replaces "registration fee", and Help starts with WhatsApp an admin. Only the layout and the words change. The rules box and the privacy notice, the name check and its tick, the hold, the 72-hour gap, the waiting period, extra time, every amount (R75 exactly, part payments, money paid ahead) and the WhatsApp messages are the same. No server change.

**For the owner, after this is live:**
- **Nothing has to be run.** Members see the new pages the next time they open the app.
- isiZulu, isiXhosa, Sesotho and Setswana for the new and changed member lines are drafts for a first-language speaker to read (the `translator` agent can prepare them for review).
- The privacy notice still says "registration fee" (it is not changed in this release), and a few messages from the server still say "registration fee" until the next server release.
- Possible follow-up, not in this release: on This week, **More numbers** is still for the owner only, because the server's numbers for it (adminInsights) are owner-only.

### Members
- **Home, money card:** the big "You owe R75" and the "Pay R75 now" button. One thing owed is one line with its date and no amount again, for example "For the late Sipho M. · due Mon, 21 Dec (2 days left)", "· due today" or "· was due …". Several things owed are each "R75 · for the late …" (or "R65 · Joining fee"), and only the one due next has its date. A part payment still says "(R70 already paid)" and money paid ahead "(R70 from your money paid ahead)", once. Extra time still says "You have until Thu, 24 Dec, 15:00 for the late …". The vague "Pay by the date so your family's support stays on" line is gone.
- **The hold, once:** Home explains it: "Your family's support is on hold until you pay. There is a 72-hour gap: if your payment reaches us on a Monday, support is back from Friday." Once paid: "… back from {date}, after the 72-hour gap. A death before then cannot be supported." Pay and My family say it in one short line ("… on hold until you pay. The start page says when it is back.", or the day it is back).
- **A paused membership** is one line: "Your membership is paused until your joining fee is paid and checked." The joining fee row under the card is gone (the card says it); the Family list row stays.
- **Add this app to your home screen:** under the tiles, and once closed it stays closed (it came back after 30 days); My details still has the button.
- **Signed out, Home:** Join and Sign in, then one row of three links: Help, Find my BP number, Check a request. The second Join tile and the questions (they are in Help) are gone. "How we use your information" stays.
- **Pay:** no "BP · name" line, no "Already paid" or "Waiting for an admin to check" notes (Your payments shows each payment's step). "Total to pay" only when there is more than one thing; the quick amount buttons only when there is a choice; "where the money goes" only when the amount typed is not exactly what is owed. The date is folded under **Paid today. Change**. The reference and Copy, "Our bank account never changes", how you paid and the proof buttons are the same.
- **My family:** no "BP · name" line, the hold in one short line, no footer about the 30 days (each person still shows "Supported from …"), and **Report a death** is a text link at the bottom.
- **Report a death:** a member who already reported a death sees **Your requests** first and opens the form with **Report another death**. Step 3: your name and cellphone, then the bank letter folded under **Add a bank confirmation letter (optional)**, then the tick and Send. Every step, the name check and its tick, and the waiting-period stop are the same.
- **Help:** **WhatsApp an admin** first, then the videos, then each question as a fold. "How much does the family receive?" now says "up to R15,000" (it said "up to the most shown above", which Help never showed).
- **"Joining fee"** instead of "registration fee" on Home, Pay, Your payments and Report a death, in all five languages.

### Admins
- Nothing changes for admins.

### Notes
- Member site only (`web/member`) and its four language files; the server, admin pages, rules box (RULES_HASH) and privacy notice are unchanged. `app.js`: `homeCard` (one line per thing owed, `dueWords`, one dated item, the extra-time sentence kept), `holdLine(payments, short)`, `checklist` (family list only), `renderPay` (no who line or notes, total and quick amounts only with a choice, `payShow` hidden for the exact amount, `payDateSum`), `renderFamily`, `renderReport`/`repFormShown`/`rep-another`, `instClosed`. `index.html`: signed-out Home `.linkrow`, Help order and folds, `#pay-datebox`, `#bank-fold`, `#rep-another`. `style.css`: the new parts.
- Removed member text needs no translation; the replaced keys are taken out of the language files. "Support is only open … registration fee" and "Once-off registration fee" stay, because the server still sends them.
- The member site's saved copy is renewed (member v55).
- Tests: tests/unit/membercleanup.test.mjs (new); remind and rulesversion updated. Screens: m-report-another, m-report-3-letter, m-help-question and m-pay-date added, with checks for "Report another death", Help's order and folds, and one line for one thing owed. The walk-through and the Back check look for the Join button on the front instead of the old tile; the how-to video script taps "Report another death".

## [2.32.0] - 2026-12-19

**The admin site cleanup** (approved by the owner on 19 December 2026). The admin site has fewer screens and shorter pages: To do has 8 groups instead of 15 rows, the families to pay are at the top of Money, a payment card shows what is needed to decide it first, a member's page starts with what they owe, and This week, Insights and the workload of each admin are one page. Only the layout, grouping and words change. Every two-admin step, every tap-twice button, Slide to confirm, the rules, holds, the waiting period, the R15,000 limit and the WhatsApp messages are the same. No server change.

**For the owner, after this is live:**
- **Nothing has to be run.** Old links, notifications and the phone's Back button open the new place of each screen.
- **Three one-off buttons are gone** (each ran once, as the activity log shows): **Past holds**, **Payer register backfill** and **Money added as credit**. Their server actions stay for one more release, then go. **Add the earlier money to the ledger** stays in More > Money ledger.
- **Credit history** (from 2.30.0) is now in More > Repair tools > **Advanced**. If it has not been run yet, run it there once.
- **This week** is for every full admin (it was Insights, the owner's page). The extra numbers from Insights (sign-ins, members, screens, problems on the site) are under **More numbers** at the bottom of This week, for the owner only, as before.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **To do: 8 groups.** Payments to check (with **Payments recorded twice**, Claude's copies, at the end), Family changes, Support requests (with **Phone the family** first), **Second admin needed** (fixes and undos, money paid ahead, cellphone changes, extra days to confirm, who pays for whom; each part says who asked), Possible doubles, **Check these** (warnings from Claude and family payment proof, with a button to the payer register), **Sign-in links to send** and Remind today. Empty groups are not shown. What one admin asked is not counted for them: a different full admin decides it.
- **The first screen** starts with the money check line and one line about the open contribution, for example "R75 · L-0007 · 12 still owe · Remind today ›". The button reads "Start with the next one (7 waiting)".
- **Support requests** has only the ones to check: pending, disputed and names that do not match. Approved requests are now **Families to pay**, the first row on **Money**, with its number on the Money button. The last paid and rejected ones are in a **Finished** fold at the bottom of Families to pay.
- **A payment card, in phone order:** who and how much, the proof, one line from Claude (with red lines where it differs), warnings only when there are any, then Reject and Slide to confirm. The payment number, when it was sent, from whom, the plan, the slip readout, Fix the amount and Add proof are in **Details** under the buttons.
- **A member's page** starts with what they owe: "Owes R75 now (L-0007, due Tue, 26 Nov)", "Owes R140 now (joining fee, L-0007)" or "All paid", with "· R75 waiting for a check" when a payment is not checked yet (full admins). Then the WhatsApp button, the facts, Record a payment, Payments, the family list (Add people now also offers to let the member add them), support requests and holds. The rest is in one **More** fold: credit history, credit, ID, edit details, **Help them sign in** (**Send sign-in link**), the privacy record, report a death, removed people, Mark as left (still tap twice) and Bring back. The super admin fold stays last.
- **Money:** Families to pay, then the open contributions. Each shows **Remind today ›** and **Share with the members' group**; **See who still owes** keeps the remind links; Download for Excel, the progress picture and **Close this contribution** (still tap twice) are under **More**. Closed contributions are in one fold at the bottom.
- **This week** (More > Super admin, full admins): the summary first, with **Share on WhatsApp** and **Copy**, then money in, open contributions, Claude's warnings and the admins' work.
- **Society settings** (super admins): the start of the waiting period and extra time on one page (was More > Waiting period, and extra time in Repair tools).
- **More** has four groups: Help and records; My settings (with **Open Admin in Chrome** on Samsung phones); For members; Super admin (Admins and PINs, Privacy and rules, Society settings, This week, Repair tools). **Repair tools** keeps Rebuild the member list, Check unpaid now and Part payments, with Credit history under Advanced.
- **New words:** Claude (never "the robot"), super admin, joining fee, Who pays for whom, Check these, Paid late twice (60 days), Support was on hold (was Hold clash), Names do not match (was Name hold), Money paid ahead (was Credit changes), Extra days to confirm, Contribution (was contribution call), Payments recorded twice (was Undo the robot's copies).

### Notes
- Admin site only (`web/admin`); no server, rule or money change. `adminnav.js`: `TODO_ROWS` is 8 groups, `TODO_PARTS` the old lists as parts of a group, `partsOf`, `todoTab` (an old list name opens its group at that part), `toPayCount`; `moved()` takes the asked tab and sends week, errors, usage and thisweek to This week (full admins) and waiting to Society settings (super admins). The support-request count is the union of open and phone requests by number. Money paid ahead asked by this admin is not counted for them (as cells and fixes already were).
- `todo.js`: group pages (`#todopre`, `#todolist`, `#todopost`, a part per heading `#part-…`), `toPayView` (Families to pay, nav group Money), `reopenRequests`, the open-contribution line (`loadOpenCalls`, cached 2 minutes). `todoitems.js`: payment card order, `slipLineHtml`. `owes.js` (new): `owesLine` from `adminOwed`. `super.js`: `societyView`; `payers.js`: `extraTimeHtml`/`extraTimeWire`, the backfill UI removed. `more.js`: `moreNumbersHtml` (was `usageView`), the "Money added as credit" fold removed. `pictures.js`: Past holds and extra time removed, Credit history under Advanced. `week.js`: the summary first, More numbers for the owner (adminInsights stays owner-only on the server).
- Server-shared files (`reconcile.js`, `parts.js`, `money.js` and the others kept identical to the server) are unchanged, so a few server messages still say "registration fee"; they change with the next server release.
- The admin site's saved copy is renewed (admin v55).
- Tests: tests/unit/owes.test.mjs (new); adminnav and robotread updated. Screens: topay, thisweek and society added, the member page's More fold, This week's More numbers; nav.cjs uses the new group and part names. The admin walk-through opens This week instead of Insights.

## [2.31.0] - 2026-12-19

**The checks and controls release** (approved by the owner on 19 December 2026). Every night the app now checks that its money records agree with each other and tells full admins what does not. The money ledger and the activity log can only ever be added to, by a rule in the database itself. The final payment to a family is never more than the money seen in the bank. Risky fixes and undos need a second full admin. Claude must give a reason from a fixed list for a bank line it saves without a payment. Who is supported, holds, the waiting period, the R15,000 limit and what members see are the same.

**For the owner, after this is live:**
- **Nothing has to be run first.** The database update in this release adds the rule that keeps the ledger and the log from being changed or deleted.
- **The first money check** runs tonight (or tap **Money check** on To do, then **Run it now**). It may find old mismatches from before this release. Each one shows its record numbers (never names) and what to do. Nothing is changed by the check itself.
- **Undos and fixes now wait for a second full admin** in To do > **Second admin**: undoing a payment or Claude's copies, marking a member as left, closing a contribution with removals, a paid date, a payment's proof, moving a bank line, the start of the waiting period and the day a person was asked. With only you and one other full admin, the other one approves what you ask, and you approve what they ask. A fix not approved within 7 days has to be asked again.
- **Before paying a family's final part** (or the held amount, or a payment in one go), upload the newest bank statement in the bank statement check and link its lines. Cash counts once its bank deposit is linked.
- **Claude's bank statement routine** (the bank-statement-check skill) is updated: a line without a payment needs a reason from the list.
- No member-facing text changed, so there are no new translations.

### Members
- Nothing changes for members.

### Admins
- **Money check (full admins).** To do starts with one line: "All 9 checks passed (2026-12-20)." or, in red, "2 checks found something. Open to see the numbers." The page lists each check that found something, with the payment, contribution, request and BP numbers (at most 50 each) and what to do. **Run it now** runs it again (at most every 5 minutes). The checks: the ledger matches payments, payouts, other money and refunds; each member's credit adds up; contributions marked paid have the money behind them; joining fees marked paid have a confirmed payment; what each contribution collected matches its money; the ledger matches the last bank statement (within R50); confirmed payments (not cash) paid 3 days ago or more are seen in the bank; one contribution per support request; and bank lines Claude saved without a payment. A check that cannot run shows "Could not check" and the others still run.
- **The ledger and the log are never changed.** A corrected paid date is now a new correction entry (R0) in the ledger; the ledger shows the payment on its new day with "(corrected, was …)". Totals do not change.
- **Second admin.** The actions above now say "Sent to a second admin: a different full admin approves it in To do, Second admin (F-0001). Nothing has changed yet." A different full admin opens To do > **Second admin**, reads what was asked and why, and taps **Approve** or **Not accepted** (with why). The one who asked never approves it ("You asked for this yourself. A different full admin must approve it."), nobody approves it for their own membership, and Claude cannot approve anything. The record then shows both names, for example "Undone by Admin B, approved by Admin A". If it cannot be done when approved (for example the member was already marked as left), it stays in the list with the reason. **More > Waiting period** now asks why.
- **Paying a family: capped at the bank.** The final part, the release of the held amount and a payment in one go are never more in all than the money of that contribution seen in the bank. The card shows "R3,000 of the R4,000 collected has been seen in the bank; R1,000 is still to be seen there." When it would pay more, it says **Do not pay this at the bank yet**, how much can be paid now, which payments are not seen yet, and what to do. Earlier parts are never stopped by this. To pay more anyway, type why and tap **Pay more than banked: ask a second admin**; a different full admin approves it in Second admin, and it holds for that payout only. Recording it as paid is refused otherwise ("This would pay the family R… in all, but only R… of the R… collected has been seen in the bank …").
- **Claude's bank lines.** Claude can no longer save a bank line without a payment with only a note: it must pick a reason (bank charges, interest, a payout, a refund, other money, a reversal, a transfer between the society's own accounts). Each such line stays in the money check until a person saves the line themselves. Claude can do nothing more than in 2.30.0.

### Notes
- `lib/nightcheck.js` (new): `CHECKS` (I1 ledger, I2 credit, I3 calls and fee, I4 collected, I5 statement, I6 bank, twoOpen, robotLines), `moneyChecks` (pure; one check that throws is `unchecked`), `runMoneyCheck` (reads every record page by page, `ledger.allData`; saves `stats/moneyCheck`; one log line), `nightMoneyCheck` from `daily.dailyCheck` (once a day per society, as System), `adminMoneyCheck` (full admins; `run: true` at most every 5 minutes; not for Claude). Only record and BP numbers are kept, never names or bank line text.
- Migration `20261219200000_append_only.sql`: trigger `docs_append_only` refuses UPDATE and DELETE of `societies/*/ledger/*` and `societies/*/log/*` rows (errcode U0A01, "append-only: … cannot be changed or deleted"); inserts are allowed. `doc_commit` set or merge on an existing row of those is an update, so the whole commit is refused. `adminFixPaidDate` adds `ledger.paidDateCorrection` (`fix-{P-no}-{ms}`) and never edits an entry; `withCorrections` shows the corrected day; `ledgerTotals` leaves corrections out (also of `count`). `ledgerCheck` takes `{ others, members }`: confirmed other money and refunds have their entries, and corrections point at a real entry for R0. The integration tests' `wipe()` leaves ledger and log rows (use `supabase db reset` locally).
- `lib/banked.js` (new): `bankEvidence`, `bankedFor`, `bankedWith`, `creditUse`, `bankLineNos`, `overBankedText`. A non-cash confirmed payment counts as banked with a linked deposit or statement line or a `seenOnStatement` mark (Claude's too); cash only with a linked deposit or statement line. Credit counts as the payments it came from (oldest first). `payout.js`: the cap in `adminPayoutPaid` for `capped(p)` (no part, final or release), read in the transaction; `adminPayoutBanked`, `adminPayoutBankedAsk` and fix kind `overBanked` (`payout.bankedOk` for one version); the part keeps `banked`.
- `lib/fixes.js` (new): `fixes/{F-0001}`, `askFix`, `adminFixDecide`, `registerFix`. Kinds: `undoPayment`, `undoCopies`, `closeRemove`, `memberLeft`, `paidDate`, `moveLine`, `fixProof`, `waitFrom`, `askedDay`, `overBanked`. One waiting fix per thing (`key`); 7 days to approve; the run happens as "Asker, approved by Approver" with the asker's email; a failed run goes back to `to-check` with `lastTry`. `adminUndoRobotCopies` now asks too (it was one admin since 2.22.1). Closing asks only when someone is removed; credit still pays the contribution for members who have enough when it is asked (as before), and again when it is approved.
- `lib/robotlines.js` (new): `ROBOT_LINE_REASONS` (frozen) and `robotLineReason`; `adminSettleLines` refuses Claude's line without `payNos` and without a valid `reason`, and keeps `reasonCode`. `ROBOT_ACTIONS` is unchanged (a unit test keeps it to the 2.30.0 list). `tools/money/robot.mjs settle` usage and the bank-statement-check skill updated.
- Admin site: `nightcheck.js` (new; the To do line and the page), To do row **Second admin** (`adminnav.js`, full admins, not counting your own asks), `todoitems.fixCard`/`decideFix`, `shell.sentToSecond`, the banked figures on the payout card (`payouts.bankedFor`), correction entries on the ledger page. The admin and member sites' saved copies are renewed (admin v54, member v54). docs/DATA_MODEL.md describes `fixes`, `stats/moneyCheck`, correction entries, `reasonCode` and the payout cap.
- Tests: tests/unit/controls.test.mjs (every check passing on made-up data, each broken once, unchecked, banked figures, corrections, reason codes, `ROBOT_ACTIONS`); adminnav, holdgap, partundo and robotundo updated. Integration: appendonly, fixes, payoutcap and nightcheck (new); payout, parts, heldback, bankletter, ledger and admin seed bank lines (`helpers.bankIt`); robot, asked, waiting, superadmin, undo, reopen, robotundo, partcredit and closecall go through a second admin (`helpers.approved`).

## [2.30.0] - 2026-12-19

**The money safety release** (approved by the owner on 19 December 2026). The app now never makes up money and never shows a total built from only some of the records. One bank line is one payment, even when two admins record it at the same moment. Credit is exactly the money paid ahead. Amounts keep their cents. Every change to a member's credit is kept. A money page that cannot read every record says so instead of showing a total. Holds start at the member's own due time, and the hold check runs every 15 minutes. Who is supported, the 72-hour gap, the waiting period, the two-admin rules and the R15,000 limit are the same.

**For the owner, after this is live:**
- **Nothing has to be run first.** Existing records keep working as they are: old ledger entries in whole rands, the 20 credit lines each member has now, and existing credit balances. No balance changes.
- **Credit history (once, optional, super admins):** More > Repair tools > **Check credit history** shows how many members' lines would be copied into the new full history (counts only, no names). Then **Save credit history** (tap twice). A read-only count of the live data on 19 December found 118 members with credit lines to copy and none with lines already lost (nobody had reached 20), so nothing needs to be rebuilt. Until this is run, the money pages still read the lines on each member, so nothing is missing in the meantime.
- **The 15-minute hold check** is set up by the database update in this release. It uses the key from 2.29.0, so there is nothing to copy. To check that it is there: Supabase > Integrations > Cron should list **hold-check** next to **daily-deadline-check**.
- **Things that now work differently** (see Members and Admins below): R70 for a R75 contribution leaves R5 owed, so a member can go on hold over R5; and a hold now counts from the due time, so a death between the due time and the check is stopped.
- isiZulu, isiXhosa, Sesotho and Setswana for the two new member lines are drafts for a first-language speaker to read.

### Members
- **Paying less than a contribution leaves the rest owed.** Before, R70 (or anything up to R5 short) counted as paying R75 in full. Now the contribution is paid only when the money covers all of it, to the cent. Home and Pay show what is still owed ("R5 · for the late …", "R70 already paid"). Paying up to R5 too much is still a round-up kept by the group; more than that is still kept as money paid ahead.
- **Money paid ahead is exactly what was paid.** R70 sent for one contribution ahead is R70 paid ahead, not R75. Money paid ahead that is less than a contribution now counts towards the oldest one owed, and the member is asked only for the rest: "R5 · for the late … (R70 from your money paid ahead)". When the rest is paid, the two together pay it. This waits until the registration fee is paid, as before.
- **Holds start at your own due time** (the contribution's due time, or the end of extra time an admin gave), not when the app happened to check. A member whose payment reached the app before that time is not put on hold while an admin checks it; if a hold was put on anyway, the payment ends it as if there had been no hold, so it never stops support.
- **Sending a payment or request twice at the same moment** (two taps, or a slow network) saves it once. The second gets the first one's answer, or "This was already sent and is still being saved. Please wait a moment, then look under My payments or Your requests."

### Admins
- **One bank line is one payment.** Recording a payment from the bank statement, or linking an unlinked deposit, now saves the line and the payment together. When two admins (or an admin and Claude) record the same line at the same moment, one payment is made and the other is told "This statement line was already recorded as P-…." Linking a deposit that was dealt with meanwhile says "That deposit has already been dealt with (recorded as P-…)."
- **Cents are kept.** A bank line of R75.50 is recorded as R75.50 (before: R76), and the ledger keeps it to the cent. **Record other money** (More > Money ledger) takes rands and cents, for example bank charges of R7.25 ("Type the amount in rands and cents, from R0.01 to R100,000."). A payment recorded with no date now gets today's South African date (before, between midnight and 02:00 it got yesterday's).
- **The confirm card says short is short:** "R70 paid, R75 due: R5 short, so what it does not cover stays owed (money paid ahead: R70 credit)".
- **Every credit change is kept.** Each line (money paid ahead, used for a contribution, undone, changed by two admins, given back) is now saved for good, as well as the last 20 on the member. The money figures, money paid ahead and the ledger's "Money added as credit" read the whole history.
- **No total from part of the records.** The money ledger, money figures, deposits, the doubles list, payouts, flags and the payer register now read every record, page by page past the database's limit of 5,000 at a time. If any record cannot be read, the page shows "Only … of … could be read. Nothing was shown, so no total is wrong. Ask a developer." in red, instead of a smaller total.
- **Holds:** the hold check runs every 15 minutes on its own (and at night), not only when someone opens the app. The activity log says when each hold starts: "… not paid in 5 days (on hold from …)". A hold that a payment sent in time ended is shown as "(lifted by the app)" and never stops a death.
- **Payouts:** the last check before a payout is marked paid now reads the contributors again inside the same save, so a payment undone at that moment is counted.
- **Closing a contribution** no longer lists a member twice when the save had to be tried again.

### Notes
- `rules.allocate`: an item is paid only when `need - take <= rules.CENT` (half a cent); `part` and `short` to the cent; an advance gives the money left as credit (`credit = left` when short; a round-up only when over by up to `ROUND`). The R5 tolerance stays only in `oldPlan`/`partBefore` for payments confirmed before 2.30.0. `amountNote` rewritten. `owedItems` ends with `creditTowards` (credit less than the oldest open contribution is shown as `{ amount: rest, credit }`); `planFor` plans `part + credit` as already paid (both site copies, `web/*/money.js`, identical; member `app.js owedNow` mirrors it).
- **The short allowance is one switch:** `rules.SHORT_OK` (with the same constant in `web/member/money.js` and `web/admin/money.js`; a unit test keeps the three the same). 0 = strict, as now. 5 brings back "up to R5 short counts as paid" for contributions only (never the registration fee or money paid ahead), and the confirm card then says so.
- Payment numbers: `adminauth.takeNo`/`nextNo` (and the member's own) skip a number that already has a payment (a counter behind the records), so a payment is never written over. Before 2.30.0 a payment with a used number replaced the older one; the integration tests' made-up data showed it.
- `lib/credits.js` (new): `credits/{bp-ms-hash}` documents written by `saveCreditMoves` in `adminauth.withMember`/`withTwoMembers` from the lines `rules.creditNote` adds (`creditMoves`, `creditBefore`: not stored on the member). The first change after 2.30.0 copies the member's existing lines (`member.creditKept`). `readCredits`, `withFullCredit`, `mergeHistory`; `repairPlan` and the action `adminCreditHistory` (super admins, `dryRun`, logged "Credit history kept"). All five places that cut `creditLog` to 20 use `creditNote`.
- `ledger.readAll`/`allData`: one read as before when it is under 5,000 rows; past that, counted, then pages of 1,000 ordered by a key (`id`, `no`, `bp`, `key`), failing loudly when fewer come back than were counted. `store.js`: `READ_CAP`, `Query.page()`, a non-paged read that comes back with 5,000 rows throws `StoreError` (returned with its message), `Transaction.getAll`. A live count on 19 December: every money record has its key, and the largest collection has under 1,000 rows.
- Cents: `ledger.cents`; payment, payout, fee, other and undo entries carry `cents: true`; an undo takes exactly the original entry's amount; `ledgerCheck` accepts an old whole-rand entry for a payment with cents (`entryMatches`). `adminRecordFromStatement`, `adminDepositAdd/Assign`, `filePayment` and `submitPayment` keep cents; `adminOtherAdd` takes R0.01 to R100,000.
- One line, one payment: `filePayment` takes a `claim` ({ refs, check, write }): the deposit documents are read in the transaction that takes the payment number (`adminauth.takeNo`) and creates the payment, and the deposit is created there (`tx.create`). `adminDepositAssign` links and sets aside in a transaction.
- Holds: `rules.holdStart` (`since` = `memberDue`, never later than now, `fromDue: true`), `rules.paidInTime` (a to-check payment that reached the app before the due time and whose plan pays the contribution) used by `holdsDue`; `endHold` turns `payment` into `paid-in-time` (void) for a `fromDue` hold ended by a payment received before `since`. `extraArrearsHolds` starts at `extraUntil`. `applyHolds` reads nothing more when no contribution is open or closed in the last 10 days. `daily.holdCheck` (all societies, at most every 14 minutes each) at `{ fn: 'holdCheck' }` with the cron key; migration `20261219180000_hold_check.sql` schedules it every 15 minutes; `dailyCheck` runs `maybeApplyHolds` too. `holdFrom`, `holdWindow`, `holdStops` and the 72-hour gap are unchanged.
- `member.js once()`: the claim is created (`create`), so two at once save once; an unfinished claim older than 2 minutes may be tried again. `payout.collectedFor(sid, callId, tx)` re-reads the counted members in the transaction. `admindoubles` closing pushes kept/removed members after the transaction. `adminLedger` returns `complete: true` (was `full`); the ledger screen shows the error.
- Both sites' saved copies are renewed (admin v53, member v53). docs/DATA_MODEL.md describes `credits/{id}`, `deposits/{id}`, `onHold.fromDue` and `paid-in-time`.
- Tests: tests/unit/money230.test.mjs (R70 ahead is R70; paid only when covered; round-up; amountNote; credit towards the oldest contribution; cents and old whole-rand entries; the credit history past 20 lines and its repair; paged reads that fail loudly; holds from the due time, paid in time, the 72-hour window), rules, partundo and robotundo updated; tests/int/money230.test.mjs (the same bank line by two admins at once; R70 ahead; cents; credit history past 20; holds from the due time and extra time; 5,001 ledger entries read whole and a missing one refused), oddamounts, dupgaps and ledger updated.

## [2.29.0] - 2026-12-19

**The security release** (approved by the owner on 19 December 2026). Sign-in, secret codes, PINs, cellphone numbers and the two-admin rules are tightened. The biggest change members and admins notice: **admins no longer see members' secret codes.** When a member needs a new code, an admin sends a sign-in link on WhatsApp and the member chooses their own code with it. Holds, the 72-hour gap, the waiting period, the R15,000 limit and who is supported are the same.

**For the owner, after this is live:**
- **Backups:** the nightly backup and the slip archive now accept only the owner's own backup script. Open the backup script (script.google.com), paste the new `tools/backup/backup.gs`, run **showClientId()** and set the id it shows as the Supabase secret **BACKUP_CLIENT_IDS** (Project settings > Edge Functions > Secrets; several ids separated by commas). Until it is set, the backup stops with an error that names the same id. Client ids are not secret.
- **Payment slips** copied to Google Drive are now deleted from the app only when a second owner's backup script agrees. With one owner, the app keeps its copy (the Drive copy is there too).
- **Admins who are also members:** on More > Admins and PINs, add each such admin's own BP number ("Add or change an admin"), so they are never the one to confirm or approve anything for their own membership.
- The old app's import is switched off. Nothing to do (the switch-over is finished). The midnight check now sends a key from the database's own vault: the database update in this release sets it up by itself.

### Members
- **You choose your own secret code.** A sign-in link from an admin (an invite, or after "Forgot your secret code?") now asks for the last 4 digits of your cellphone number and then a secret code you choose: 6 digits that only you know, typed twice. The link works once, for 48 hours, and a newer link replaces an older one. Your old code keeps working until you choose the new one; then every other phone signed in with the old code is signed out.
- **New codes have 6 digits.** Codes you already have (4 digits) keep working, and so do your sign-ins. Changing your code on My details now needs 6 digits. A code that is too easy to guess (one digit repeated, 123456, your cellphone number) is still refused.
- **Every sign-in ends when your code changes,** also the 12-hour ones (before, only "This is my own phone" sign-ins ended). A sign-in from before this release lasts its 12 hours.
- **Fewer wrong tries are possible.** Besides the 5 wrong codes an hour for one BP number, one phone or network may try 20 wrong codes an hour in all, and when very many wrong codes come in at once, signing in with a code waits until the hour is over (a sign-in link still works). The messages say what to do: "Too many wrong tries from this phone or network. Please wait an hour, or ask an admin for help." and "Too many wrong tries right now. Please wait an hour, or ask an admin for a sign-in link."
- **Joining online:** at most 10 people a day from one phone or network ("Too many people joined from this phone or network today. Please try again tomorrow, or speak to an admin."). The secret code shown on the join page now has 6 digits.
- **Admins' email addresses** are no longer sent to the member page, in any record.
- The sign-in page, the sign-in link page, "Ask for a new secret code", My details and the help questions say how it works now. isiZulu, isiXhosa, Sesotho and Setswana for every new or changed line: drafts for a first-language speaker to read. The old lines and their translations are removed.

### Admins
- **"Send sign-in link" replaces "Give a new secret code"** on the member page, on To do > Code requests and when adding a member. You get a message to send on WhatsApp (or copy); it never has a code in it. Limited admins do not send links.
- **PINs:** you make a new PIN only for yourself, and only when signed in with Google. The owner resets another admin's PIN with **Reset PIN** (More > Admins and PINs): their old PIN stops working at once, their phones are signed out, and the owner gets a one-time link (48 hours) to send them. They open it, choose a new PIN and are signed in. The owner never sees it, and the log shows it was reset. An owner who forgets their own PIN signs in with Google and makes a new one.
- **Cellphone numbers** (a member's own, or their next of kin's) change only when a different full admin confirms the change in the new **To do > Cellphone changes**. After confirming, a button opens WhatsApp to the **old** number with a short notice, so the member hears about it if they did not ask for it. The name is still saved at once.
- **Your own membership:** an admin linked to a BP number (above) cannot confirm or approve that member's payments, support request, credit, family changes, cellphone changes or extra time, or fill in or mark paid its payout.
- **After a reset:** an admin who sent a member a sign-in link, or asked to change their cellphone number, does not confirm payments sent from that member's own account for 30 days. A different admin does.
- **Support requests:** two full admins giving the final approval at the same moment open one contribution between them. A request set back to Pending and approved again keeps the contribution it had: one request never opens a second one. Only full admins change a request's status (limited admins could set an approved request back to Pending).
- **Limited admins** no longer see the bank account a family is paid into, or the cellphone numbers of the person who reported a death; the WhatsApp work lists are for full admins only.
- **ID numbers** on support requests and what Claude read from a certificate are kept as a hash with the server's secret, as members' own ID numbers already were. Requests approved before keep their older hash, and both are compared. An ID typed on the approve form is compared with Claude's read by its last 4 digits.

### Notes
- `lib/throttle.js` (new): every sign-in, link and PIN try is counted in a transaction before it is checked and given back when right (`takeTry`, `giveBack`); per internet address `codes.LIMITS.ipPerHour` = 20 (a peppered hash of the address is kept, never the address); `societyBusy` at `LIMITS.societyPerHour` = 600 wrong codes; `dailyIpTry` for `joinSociety` (`JOIN_PER_IP` = 10). `codes.NEW_CODE_DIGITS` = 6; `memberSignIn` still accepts 4 to 6 digits.
- `lib/loginlink.js`: links are made with `set: true`; `useLoginLink` runs in a transaction and answers `{ needCode }` while no code was chosen (the link is kept). `memberLinkSignIn` takes `newCode`, checks it with `weakCode` before using the link, saves it (`cv` + 1) and answers `{ token, codeSet }`. `adminMember` ops `link` and `code` (the older name), `adminAddMember` and `adminSendInvite` return `{ wa, link, text }` and never a code; `adminSendInvite` and `adminSendList` need a full admin.
- `app.js memberStillValid`: every member token (12-hour, own phone, view as member) is checked against the member's `cv` and status; tokens from before 2.29.0 without `cv` keep their 12 hours. `adminsuper` view tokens carry `cv`.
- `adminNewPin`: oneself (Google sign-in) returns `{ pin }`; another admin (owner only) returns `{ link, name, hours }` from `adminpin.pinResetLink`; the new action `adminPinLinkSet` sets the PIN with it. `admins.pinLink` is never sent to a browser. The admin site opens `?s=…&pin=…` on a "Choose a new PIN" screen (`admin.setPinWithLink` in both backend.js copies).
- `lib/admincells.js` (new): `askCellChange` (from `adminMember` op `details` and `adminFamily` op `cell`) and the action `adminCellDecide`; records in `cellChanges/{N-0001}` (counter `nextCellChange`), readable by full admins.
- `lib/resets.js` (new): `members.resets` and `resetBlock` (30 days, payments without `recordedBy`). `adminauth.notOwnBp` with `admins.bp` (set with `adminSetAdmin`, through the guard as before).
- `admincalls.approveOnce`: the final approval in one transaction, reusing `requests.callId`, with `private/calls/requests/{no}` created once; `applyCredit` only for a new contribution. Limited admins change no status. `requests.idPep` (and `robotRead.idPep`) = `adminmembers.idKey`; `claimClashes` compares `idPep` and the older `idHash`.
- `reads.js`: `noEmails` on everything a member reads (and `recordedBy` becomes `true`, `resets`, `pendingChange`, `recentChange`, `payoutApprovers` are left out); `noAccounts` on requests for limited admins.
- `migrate.js`: `/migrate` is off unless the Supabase secret `MIGRATE_ON=yes` (then only for `MIGRATE_CLIENT_IDS`); `/backup` and `/archive` check the token's `aud`/`azp` against `BACKUP_CLIENT_IDS` (`audienceOk`); no client id was in the repository, so it is a setting. Archive `done` keeps the app's file (`archived.pendingDelete`); the new step `delete` removes only copies made by a different owner (`slipsToDelete`). `tools/backup/backup.gs` has `showClientId()` and calls `delete`.
- `dailyCheck` needs `x-cron-key` (the vault secret `cron_key`, added to `server_secret`); migration `20261219120000_cron_key.sql` reschedules the midnight job with it.
- Both sites' saved copies are renewed (admin v52, member v52). docs/DATA_MODEL.md describes the new fields and records. No stored data needs changing.
- Tests: tests/unit/security229.test.mjs (wrong-try limits, per address, joining; sign-in links and the chosen code; sessions ended by `cv`; resets and own BP; cellphone changes; PIN resets; what members and limited admins read; the backup client and the import switch; the midnight key), robotread, savedsignin, codes, adminnav and i18n updated; tests/int/approveonce.test.mjs (two final approvals at once; approved, Pending, approved again), and linksignin, codereq, adminpin, admin, features, familymany, mycode, daily and reads updated.

## [2.28.0] - 2026-12-19

**The rules members accept are the rules box the owner checked on 19 December 2026.** It says how holds and the 72-hour gap work and sets out the waiting period line by line, and it no longer mentions a final notice, removal or contributing for 24 months (the owner's decision: those are not how the app works). Nothing about who is supported changes: holds, the 72-hour gap, the waiting period, the two-admin rules and the R15,000 limit are the same.

**For the owner, after this is live:** open More > Privacy and rules and check that the "Updated rules" card says "Waiting period starts Mon, 30 Nov" (30 November 2026, the day the rules name; if it shows a warning instead, fix More > Waiting period first). Then tap **Ask members to accept the updated rules** once (tap twice to confirm), ideally when no contribution is open, so members are not stopped from paying while they read the rules.

### Members
- **The rules box** ("Our updated rules", on the privacy and rules screen) now reads "From 19 December 2026." and has 13 short lines: what the group is; R75 within 5 days and up to R15,000; money left over stays in the group's bank account and is recorded (it no longer says "is used to run the group"); the report after every death; on hold when a contribution is not paid within 5 days; no support for a death while on hold or before support is back; when the hold ends and the 72-hour gap ("If it reaches us on a Monday, support is back from Friday."); new people on the family list wait 30 days, for every cause of death, with no exception for accidents; new members wait 30 days, and so does someone who comes back after leaving; the same person on another member's list waits 30 days from its own date; at most 2 new people in any 12 months after the first family list ("To add more, please speak to an admin."); a parent's own baby added within 60 days of birth with the birth certificate does not wait; all this from 30 November 2026, and people who joined or were added before then do not wait. The line "If a contribution is not paid, you get a reminder, then a final notice, then removal. If your family was helped, keep contributing for 24 months." is gone.
- **What is new:** a member asked to accept the rules again sees one line at the top: "New: the waiting period, holds and the 72-hour gap are now in the rules."
- **The refusal says what to accept.** A member who still has to accept the rules (and not the privacy notice) was told "Please accept the privacy notice first." They are now told "Please accept the updated rules first." (or "Please accept the updated rules and the privacy notice first." when both are missing).
- **Members are recorded against the rules they read.** A member who accepts before a super admin asks everyone again is now recorded against the rules the page showed them (2026-12-19), not the older version the society still asks for, and is not asked again when the super admin taps the button. A page left open with older rules than the ones asked for is told "The rules have been updated. Please close the app, open it again and read the new rules." and nothing is recorded.
- isiZulu, isiXhosa, Sesotho and Setswana for every new or changed line, reusing the hold, 72-hour gap and waiting-period wording already in the app (Friday is ngoLwesihlanu, Labohlano, Labotlhano as in 2.24.0). Drafts for a first-language speaker to read. The old lines and their translations are removed.

### Admins
- **More > Privacy and rules, "Updated rules"** (super admins): what is new in the rules now comes from the server with the rules version, so it no longer disappears when the version changes (it was written into the page for 2026-12-17 only). The card also shows the waiting period start date (More > Waiting period) next to the date the rules name, with a warning if they differ. It says members who accept now are not asked again, and that it is best to tap when no contribution is open.
- After the tap, only members who have not accepted these rules (or newer ones) are asked: the toast and the log line say so. The member page's "Rules and privacy" card shows which rules a member accepted ("· rules of 2026-12-19").
- Recording an acceptance made outside the app (WhatsApp, a call, in person) is unchanged: it records the rules the society asks for.

### Notes
- `rules.RULES_VERSIONS = ['2026-11-27', '2026-12-17', '2026-12-19']` (every rules box the member page has shown, oldest first); `RULES_VERSION` is the last. The box carries it as `data-version`. `rules.RULES_HASH` is a hash of the box text in English and the four languages: `tests/unit/rulesversion.test.mjs` fails when the box changes without a new version. `rules.RULES_NEW` (what is new, for the super admin) and `rules.RULES_WAIT_FROM` (`2026-11-30`, the date the box names) are returned by `adminPopiaStats` as `latestNew` and `rulesWaitFrom`, with the society's `waitFrom`.
- `rules.rulesAccepted(member, society)`: the society's version or a newer one counts as accepted (it was the exact version only). `popiaOk`, `adminPopiaStats` and the admin member page use it; the member and admin sites have the same small rule.
- `acceptPopia` takes `rulesVersion` (the box the page showed). `rules.rulesSeen` keeps it only when it is a version the member page has shown and not older than the society's; a page from before 2.28.0 sends none and the society's version is recorded, as before. The reply has `rulesVersion`.
- `member.load` refuses with "Please accept the updated rules first." / "Please accept the updated rules and the privacy notice first." / "Please accept the privacy notice first.".
- Both sites' saved copies are renewed (admin v51, member v51). docs/DATA_MODEL.md describes the recorded version. No stored data needs changing.
- Tests: rulesversion.test.mjs (the 13 lines, the guard hash, the "From" date and data-version, the old lines gone, numbers 72, 2, 30, 60 and 2026 and Friday kept in every language, the "New" line, the admin card has no hard-coded date, `rulesSeen` and `rulesAccepted`, the refusal names the rules); tests/int/rulesversion.test.mjs (a member accepting before the super admin taps is recorded against 2026-12-19 and is not asked again; a page with old rules is refused; the refusal names the rules).

## [2.27.2] - 2026-12-19

Bug fixes in what 2.25.0 and 2.26.0 added, after a read-only review the owner approved. No new features. The two-admin rules, holds, the 72-hour gap, extra time (at most 3 days, two admins) and the R15,000 limit are the same.

### Members
- **Home, extra time:** "You have until Thu, 24 Dec, 15:00 for the late …" now says the time too. The extra time ends at the contribution's due time plus the extra days, not at midnight. isiZulu, isiXhosa, Sesotho and Setswana keep the wording checked in 2.27.1 with the time added: drafts for a first-language speaker to read.
- **Home, the money card** no longer says the due date twice: the line for the contribution the countdown is about ("R75 for the late … is due in 2 days (Mon, 21 Dec).", or the extra time) leaves out its own "pay by …" (and never shows an earlier "pay by" or "was due" than the extra time).
- **"Paid on time" now really checks the time.** "4 in a row paid on time" counted every paid contribution as on time. It now counts one only when a confirmed payment that paid it reached us by the member's due time (with extra time, the end of it), or it was paid from credit, and the member was never on hold for it. The due time is worked out as the server does (5 days after it opened, never earlier than the due time saved on it).

### Admins
- **Payer register: no more false warnings from account digits.** A bank line like "ABSA ****0123 N PRETEND" or "ABSA acc 0456 …" was read as naming BP-0123 or BP-0456, and the payment card warned "Reference says BP-0123 but this account pays for …". The account and masked digits are now taken out before the line is read for BP numbers, and the account's last digits are never read as a BP number. The warning when the reference really names another member stays.
- **Payer register: it learns only from confirmed payments.** A payment recorded from the bank statement, or a slip Claude read, no longer suggests "this payer pays for …" while it is still waiting for a check (that used the member the payment was recorded for, often the BP number in the reference). The suggestion is made when an admin confirms the payment, for the member it was confirmed for, and goes to To do > Payer links to confirm as before. If that payment is later undone or rejected, a suggestion still waiting that came only from it is withdrawn (logged as "Payer link withdrawn"). The red warning for a known payer whose reference names another member is unchanged. The To do text and each suggestion ("bank line … (P-…, confirmed)") say so.
- **Claude's payer suggestions** (`adminPayerSuggest`) must name the confirmed payment they come from (a P-number), confirmed for that same member. Anything else is refused with a clear message.
- **Closing a contribution during a member's extra time:** the member is no longer put on hold, and cannot be marked as left for it, while the extra time two admins gave them lasts ("BP-… has extra time to pay L-… (until …): keep them owing."). Kept owing, they go on hold at the first hold check after the extra time ends if it is still not paid ("… not paid by the end of the extra time"). Before, closing used the contribution's own due time and put them on hold at once.
- **"Is checking":** a payment you cannot confirm (for example the owner on a payment Claude recorded for them, or one whose amount you changed) is no longer held for you just because it is shown on the right on a laptop or touched on a phone, so another admin can confirm it. Its card says why instead of the slide. Rejecting it still holds it first.
- **"Is checking" wording:** an admin whose own claim had ended, and whose payment another admin then held and also left, was told "… took this payment over". Nobody holds it then, so it is simply theirs again. The owner's take-over message and its log line no longer say "before the 10 minutes are up" (a claim with heartbeats ends 3 minutes after the last one): they say "while another admin is still checking it".
- **The heartbeat starts again after a long phone lock:** coming back to the page counts as the admin being there, so a payment open on screen is not given up 10 minutes after the last touch when the admin has just unlocked the phone.
- **Flags:** a "Watch" flag (on hold 2 or more times in 60 days) marked "Looked at: fine" no longer opens again when the number of holds changes (3 holds becoming 2). A new kind of reason still opens it. A flag record is never written over by a sync that overlaps an admin's review, so "Looked at: fine" is not lost.
- **This week** counts every reminder ticked as sent. A member reminded on day 3 and again on day 4 counted once (only the latest was kept); the earlier ones are now kept with it.

### Notes
- `payers.lineFacts` and `refBps` take out the account digits first (`acc …`, `a/c no …`, `****…`, `...…`), and `refBps(text, skip)` never reads the line's last digits as a bare BP number.
- `adminpayers.payerNote` only reads the register now. `payerLearn` (called after `adminDecidePayment` confirms, from the payment's statement line in `deposits` and its slip read, as the backfill does) saves suggestions; `payerUnlearn` (after an undo in `admindoubles.undoPayment`, and after a rejection) withdraws a waiting suggestion that came only from that payment (`status: 'withdrawn'`, with `withdrawnAt`, `withdrawnBy`, `withdrawnWhy`); a withdrawn one may be suggested again. Confirmed links in the register are not changed: taking a member off a payer stays an admin's choice.
- `adminPayerSuggest` needs `from.pay`, a confirmed payment whose `bp` is the suggested member.
- `adminCloseCall` uses `rules.memberDue`; a member kept owing inside extra time gets `arrears[callId].extraUntil` and no hold. `rules.extraArrearsDue` and the hold check put them on hold once that time has passed.
- `web/member/streak.js` has `callDue` (the server's rule, `PAY_DAYS = 5`, a test checks they agree); `onTimeStreak` reads the member's own confirmed payments (`applied.paid`, or `items` for older ones), as `member.calls` keeps only 'paid' or 'credit'. The member page already reads its own payments: nothing new is sent.
- `claim.js` (the same file on the server and the admin site): `CLAIM_MIN` is split into `LEGACY_CLAIM_MIN` (how long a claim with no heartbeat lasts) and `TOUCH_IDLE_MIN` (how long after the last touch the admin site keeps sending heartbeats), both 10 minutes; `confirmBlock` (the two-admin rule for confirming) moved there from rules.js so the admin site uses the same rule. A heartbeat to a lapsed claim of another admin answers `{ free: true }`.
- `flags.whyKey` leaves out the number of holds (stored 2.26.0 keys compare the same way); `syncFlags` writes a new flag record in a transaction only when there is none.
- `calls.reminded[bp]` keeps the earlier reminders in `before: [{ at, by }]` (the last 12); `week.weekNumbers` counts them.
- Both sites' saved copies are renewed (admin v50, member v50). docs/DATA_MODEL.md describes the withdrawn suggestions and the flag key. No stored data needs changing.
- Tests: payers.test.mjs (account digits, confirmed payments only, withdraw on undo and reject), extratime.test.mjs (closing during extra time, the hold after it), remind.test.mjs (the real 'paid'/'credit' values, late payments, the server's due time, the reminder history), activecheck.test.mjs (the lapsed heartbeat, the split constants, not holding a payment you cannot confirm), flags.test.mjs (the count, the overlapping sync), week.test.mjs (reminders counted twice). tests/int/onedecision.test.mjs has the new log wording.

## [2.27.1] - 2026-12-19

Translations of the 2.26.0 lines checked (Zulu, Xhosa, Sesotho, Setswana). Still drafts for a first-language speaker to read.

### Members
- "You have until {date}" now uses the same way of writing the date as "was due {date}" in Zulu and Xhosa.
- Sesotho and Setswana "Your last contribution was paid on time" now use "kabelo", the word used for contributions everywhere else in the app.

## [2.27.0] - 2026-12-19

**The rules members accept now include the 30-day waiting period, and the app no longer says support starts once the joining fee is confirmed.** The waiting period was agreed on 30 November 2026 and the app has enforced it since 2.21.0; only the rules box and a few answers still said the old thing. Nothing about who is supported changes: the waiting-period rules, holds, the two-admin rules and the R15,000 limit are the same.

### Members
- **The rules box** ("Our updated rules", on the privacy and rules screen) has one new line: "New people on your family list are supported 30 days after they are added, and a new member 30 days after joining. Your own baby, added within 60 days of birth with the birth certificate, is supported straight away. This applies from 30 November 2026; people added before then do not wait."
- **"When does support start?"** (the front page and Help) now says: "30 days after you join, once an admin has confirmed your joining fee. People on your family list are supported 30 days after they are added. Your own baby, added within 60 days of birth with the birth certificate, does not wait." It used to say "Once your joining fee is confirmed by an admin."
- **Join:** the rules on the Join screen add "Support starts 30 days after you join. People you add to your family list are supported 30 days after they are added." The steps after joining end with "Support starts after 30 days", and the line under them says "Support starts 30 days after you join, once an admin confirms your joining fee. People you add to your family list are supported 30 days after they are added. Open your account to pay the fee and add your family."
- **Home**, for a new member still in their 30 days: with the registration fee unpaid, "Support starts once an admin confirms your registration fee, and not before {date}."; all paid, "All paid. You are supported from {date}. New members are supported 30 days after they join." (it said "All paid. Your family is supported."). Members who joined before 30 November see the same as before.
- isiZulu, isiXhosa, Sesotho and Setswana for every new or changed line. Drafts for a first-language speaker to read.

### Admins
- **More > Privacy and rules** (super admins): a new card, "Updated rules", with **Ask members to accept the updated rules** (tap twice). It saves the rules version the member page shows now (2026-12-17). Every active member then sees the rules and privacy screen at their next visit and ticks the rules again before paying, changing the family list or reporting a death, as the app has done for rules since 1.23.0. Nothing is sent to members. Until a super admin taps it, members are not asked again. Open the member page first and check that the rules show the waiting period. The page then counts who has accepted, with the Remind button as before.

### Notes
- `rules.RULES_VERSION = '2026-12-17'`: the version of the rules box the member page shows. `adminSetRulesVersion` (super admin only, Claude cannot use it) saves exactly that as `society.rulesVersion`, with `society.rulesSet { by, email, at, was }` and a log line; members never receive `rulesSet`. `adminPopiaStats` also returns `latestRules` and `rulesSet`. No stored data changes with this release.
- The button is on the admin site, which is published together with the member site, so members cannot be asked to accept the new rules before the member page shows them.
- Both sites' saved copies are renewed (admin v49, member v48). docs/DATA_MODEL.md describes the new setting. The member how-to video "Join the society" still ends with the old caption until it is recorded again (tests/demos/record.cjs has the new one).
- Tests: tests/unit/rulesversion.test.mjs (the new rules line and answers, the old answer gone, a member who accepted the old rules is asked again only once the new version is saved, the translations keep 30, 60 and 2026) and tests/int/rulesversion.test.mjs (only a super admin saves it, only the current version, saving again changes nothing, members never see who saved it, a member must accept the new rules before paying).

## [2.26.0] - 2026-12-19

**Five things in one release, all asked for by the owner on 19 December 2026: a register of who pays for which member, flags for admins to look at, reminders on day 3 and 4, extra time on one contribution (a rule change), and a weekly summary.** Throughout, Claude (the robot) only suggests: it never confirms or rejects a payment, never changes a member and never decides. An admin confirms each suggestion. The two-admin rules, the holds, the 72-hour gap and the R15,000 limit do not change.

### Payer register (who pays for which member)
- **New: More > Payers** (full admins). Each payer is a bank account as the statement or the slip shows it: the bank, the last 3 or 4 digits of the account when shown, the name the bank or slip shows and the references it uses, and the members it pays for. Each link keeps who suggested it, who confirmed it, when, and where it came from (a bank line or a slip). Search by BP number, name, reference or last digits. An admin can add a payer, change how it is recognised, add a member to it, or take a member off (tap twice, with a reason; the old link is kept).
- **Claude fills it, an admin confirms.** More > Repair tools > **Payer register** (super admin only, once, after this release): **Check payer register** shows counts only (confirmed payments looked at, bank lines and slips, links to suggest, already in the register, could not be recognised, references that name another member); **Save the suggestions** (tap twice) puts each one in To do > **Payer links to confirm**. One full admin confirms or rejects each. Nothing is linked until then; a rejected suggestion is never made again. It only uses confirmed payments, and the member each payment was confirmed for, never the reference: for example an ABSA line with the reference "Bp0907" whose money was confirmed for BP-0939 becomes "this ABSA payer pays for BP-0939".
- **A warning when the reference and the register disagree.** When a payment is recorded from the bank statement, or Claude reads a slip, and the payer is in the register: if the reference names one member but the payer pays for another, the payment card says in red "Payer: Reference says BP-0907 but this account pays for BP-0939. Check which member the money is for before confirming." The app never picks the member: the admin does. This is what made one payment count twice on 16 Dec. An unknown payer is suggested as a new register entry.
- **The member page** (full admins) shows **Paid by**: the payer, the members it pays for and its last payments.
- Claude may read the register (`adminPayers`) and suggest a link (`adminPayerSuggest`); it cannot confirm, reject, change the register or run the backfill.

### Flags (Claude fills, admins look)
- **New: To do > Flags to look at**, and the flags on the member page. Admins only: members never see them. An admin taps **Looked at: fine** (with a short note) or **Keep it to watch**; both are logged and kept with the flag. A flag marked fine comes back only if a new reason appears.
- **Linked accounts**: two members who share a payer, sent the same slip file, have the same cellphone (the member's or a family member's), the same ID number (where the app keeps one), the same person (exact name) on both family lists, or joined within 30 minutes of each other: "BP-0101 and BP-0102 linked, because same cellphone (ending 4567)".
- **Repeat late payer**: on hold 2 or more times in the last 60 days (holds the app lifted itself do not count): "Watch".
- **Death soon after catching up**: a death within 14 days after the member's last hold ended (past the 72-hour stop): the request card says "Hold ended 4 Dec, death 6 days later: second look". A warning, not a stop: Approved still works.
- Flags are worked out every night (with the daily check) and again when the list is opened.

### Reminders (day 3 and day 4)
- **New: To do > Remind today** (full admins): members who still owe an open contribution on day 3 and day 4 after it opened (the day it opened is day 0), not on hold and not on extra time for it. Each has a WhatsApp button with the usual reminder message, and **Remind all** sends them one by one, as on the contribution page. Ticked as reminded for today. The app cannot send WhatsApp messages itself: the admin sends each one.
- **Member Home**, while a contribution is unpaid and not yet due: "R75 for the late Sipho M. is due in 2 days (Mon, 21 Dec)." (or "due in 1 day", "due today"). When everything is paid: "4 in a row paid on time. Thank you!" (or "Your last contribution was paid on time. Thank you!"). On time means the payment reached us before the due time (or the extra time), or it was paid from credit, and the member was never on hold for it.
- The isiZulu, isiXhosa, Sesotho and Setswana lines are drafts for the translator (and a first-language speaker) to check.

### Extra time on one contribution (rule change)
- **The owner's decision of 19 December 2026:** a full admin can give a member extra days to pay one open contribution, **at most 3 extra days, once per contribution per member, asked before the due time, with a reason, and a different full admin confirms it**. During the extra days the member is not put on hold for that contribution; after the new time the normal hold applies. Everything is logged ("Extra time asked", "Extra time given", "Extra time refused").
- On the member page: **Extra time** (choose the contribution, the days and why); the second admin confirms or refuses it in To do > **Extra time to confirm**. The confirmation must also come before the due time. The member's Home says "You have until Thu, 24 Dec for the late Sipho M."
- Super admins can switch extra time off, or change the most days (1 to 7), in More > Repair tools > **Extra time**. The defaults are the owner's decision: on, at most 3 days.

### This week (summary and workload)
- **New: More > This week** (full admins): money in over the last 7 days (confirmed payments by day), the open contributions with what is collected against R15,000 and the days left, how many are on hold now and new holds this week, payments waiting and the oldest wait, flags opened and looked at, and reminders sent.
- **Copy for WhatsApp** (and Share on WhatsApp): the same in a few lines for the owner. Counts and contribution numbers only, never a member's name.
- **Admins' work** over 7 and 30 days: payments decided, the middle time from sent to decided, take-overs and reminders sent.

### Notes
- New collections: `payers`, `payerLinks`, `flags`, `extraTime`. New fields: `members.extra`, `payments.payerCheck`, `societies.extraTime`. All read through admin actions only (members see their own `extra` as `{ until, days }` only); docs/DATA_MODEL.md has them.
- `rules.holdsDue` uses `rules.memberDue` (the member's own due time with extra time); `rules.requestReview` adds the death-soon warning (`rules.deathSoonAfterHold`, 14 days, never when a hold already stops it).
- New server actions: `adminPayers`, `adminPayerSuggest` (Claude may use both), `adminPayerBackfill`, `adminPayerDecide`, `adminPayerSave`, `adminFlags`, `adminFlagReview`, `adminExtraTime`, `adminSetExtraTime`, `adminTodoMore`, `adminThisWeek` (Claude cannot use these). The weekly numbers are worked out when the page opens; the flags every night in the daily check.
- Both sites' saved copies are renewed (admin v48, member v47).
- Tests: tests/unit/payers.test.mjs, flags.test.mjs, remind.test.mjs, extratime.test.mjs, week.test.mjs, and robot.test.mjs (Claude refused the new actions it may not use).

## [2.25.0] - 2026-12-19

**"Is checking" now shows whether the admin is really checking, or opened the payment and left.** The owner asked for this on 19 December 2026. Until now an admin who opened a payment to decide it held it for 10 minutes, even after closing the app or locking the phone, and the others could not tell whether that admin was working or gone. Now the admin site says "still checking" once a minute while the payment is open on a screen that is showing, and the claim ends 3 minutes after the last time it did. The two-admin rules, the holds, the R15,000 limit and the owner's take-over (with a reason) do not change, and the server still decides who may confirm or reject, with its own clock.

### Admins
- **What the others see**, on the To do row (laptop) and on the payment card:
  - Checking now: "Ntombi is checking now (active 20 s ago)". Confirm and Reject stay hidden, as before.
  - Opened but not active: "Ntombi opened this 6 min ago but has not been active for 2 min. Free in 1 min."
  - Free: nothing is shown, and opening it (or Reject and the slide) just works, as before.
  - A payment opened on an admin site from before this release (not reloaded yet) still reads "… is checking this (opened 3 min ago). You can take it over in 7 min." and lasts 10 minutes.
- These words are brought up to date every 30 seconds while To do is open.
- **When a claim ends.** The admin site sends "still checking" once a minute while that admin has the payment open and the page is showing. It stops when the admin moves to another payment, leaves Payments to check, decides it, or the page is hidden (the app closed, the phone locked, another tab). Moving on or leaving gives the payment back at once, as before; otherwise it is free 3 minutes after the last "still checking". It also stops 10 minutes after the admin last touched, typed or scrolled, so a laptop left open on a payment does not hold it for ever.
- **Coming back.** An admin who comes back after their claim ended and another admin took it is told "Admin B is checking this now. Pick a different one." Their site never takes it back.
- Confirm and Reject refused by the server say the same: "Ntombi is checking this payment now (active 20 s ago). Ask them, or pick a different one." or "Ntombi opened this payment 6 min ago but has not been active for 2 min. Wait 1 min: then you can take it over."
- **Activity log:** taking a payment whose admin was not active reads "P-0601 BP-0103 from Ntombi (the other admin was not active)". A claim with no "still checking" (an older admin site) reads "(their 10 minutes had run out)", as before. "Still checking" itself is never logged. The owner's early take-over reads as before.

### Notes
- Only payments have a claim: support requests and Possible doubles do not use it, so they did not change.
- New `claim.js`, the same file on the server and the admin site (tests/unit/copies.test.mjs): `CLAIM_MIN = 10` (a claim with no heartbeat, and how long after the last touch heartbeats go on), `CLAIM_IDLE_MIN = 3` (free this long after the last heartbeat), `CLAIM_ACTIVE_SEC = 120` ("checking now" while the last heartbeat is less than 2 minutes old), `claimEnd` / `claimState` (use `seen` when there is one), `claimLook` (the words) and `claimBlock`. rules.js takes them from there.
- `payments.checking` gains `seen` (the server's time of the last heartbeat); `until` is seen + 3 minutes. `adminChecking` takes `live: true` (this admin site sends heartbeats: the claim starts with `seen`) and `beat: true` (only the holder's counts; it never makes or takes a claim: `{ free: true }` when nobody holds it, `{ by, …, lost: true, text }` when another admin does).
- One heartbeat a minute for the one open card. Between the once-a-minute reads of To do, only the payments to check are read again, and only when another admin holds one of them.
- The admin site's saved copy is renewed (admin v47). docs/DATA_MODEL.md: `payments.checking.seen`.
- Tests: tests/unit/activecheck.test.mjs (a heartbeat extends the claim; none for 3 minutes frees it; a claim without `seen` lasts 10 minutes; the active, idle, free and older words; only the holder's heartbeat counts; after an idle take-over the first admin's heartbeat does not take it back and says who is checking it; the log lines) and tests/int/onedecision.test.mjs (the heartbeat, the idle take-over and its log line, through the real server).

## [2.24.0] - 2026-12-16

**The gap after a hold is now 72 hours, not 48.** The owner's decision of 16 December 2026: 48 hours was decided first (2.23.0), then changed to 72 hours the same day. A death from the day a hold began until 72 hours after the payment reached the app can never be approved. On hold 12 Dec at 20:21 and the payment reached the app on 16 Dec at 09:08 now means deaths on 12 to 19 Dec are stopped and 20 Dec is fine (it was 12 to 18 Dec). Everything else in 2.23.0 stays the same: a hold ends when the payment reached the app, it counts from the day the member was put on hold, holds the app lifted itself never count, and the two-admin rules and the R15,000 limit do not change.

### Members
- The hold text says 72 hours, and the example moves one day: "Your family’s support is on hold because a contribution is not paid yet. Pay it to switch your support back on. There is a 72-hour gap: if your payment reaches us on a Monday, support is back from Friday." The other hold lines say "There is a 72-hour gap after a payment reaches us." and the day support is back is one day later (paid on Monday: back from Friday). The FAQ says the same.
- The isiZulu, isiXhosa, Sesotho and Setswana lines from 2.23.1 change only in the number (72) and the weekday (Friday: ngoLwesihlanu, ngoLwesihlanu, Labohlano, Labotlhano). Still drafts for a first-language speaker to read.

### Admins
- "Hold clash", the request card, the member page's "Support holds" and More > Repair tools > Past holds all say 72 hours. The server refuses Approved for a death up to 72 hours after a hold ended.
- **The past-hold rebuild does not need running again.** A hold keeps only when it began and when it ended; the 72 hours are worked out from those each time, so every kept hold (also the ones the rebuild added) now stops deaths up to 72 hours after it ended. A request reported before this release with a death in the extra day has no red "Hold clash" label yet, but Approved is still refused for it (the server checks again when you save, and then adds the label). To see such requests now, a super admin can tap **Check past holds** (it saves nothing) and, if it says open requests would get a Hold clash, **Save past holds**: nothing is added twice.

### Notes
- `rules.HOLD_GAP_HOURS = 72` (the one place the number is set, with the owner's decision) and `web/member/holdtext.js` `HOLD_GAP_HOURS = 72` (a unit test checks they agree). Nothing stored changes: `member.holds` has `since` and `until` only, and `requests.holdClash` is set again at approval.
- Both sites' saved copies are renewed (admin v46, member v46). docs/DATA_MODEL.md and the society facts say 72 hours.
- Tests: tests/unit/holdgap.test.mjs (the 12 to 19 Dec example; just inside: paid 16 Dec 00:00, a death on 19 Dec is stopped; just outside: paid 15 Dec 23:59, a death on 19 Dec is fine; on hold Saturday, paid Monday 09:00, Thursday stopped and Friday supported; the member page from the fourth day; the translated lines say 72 and Friday) and tests/int/holdgap.test.mjs (a death 3 days after a hold ended is a Hold clash and refused; the day after is not).

## [2.23.1] - 2026-12-16

Translations of the hold lines checked (Zulu, Xhosa, Sesotho, Setswana). Still drafts for a first-language speaker to read.

### Members
- A few words changed so the hold lines read more naturally and use the same words as the rest of the app (Sesotho and Setswana thank-you lines, Setswana "support is back from", Xhosa "checked").

## [2.23.0] - 2026-12-16

**A death while support was on hold, or less than 48 hours after the hold ended, can never be approved, and every hold is now kept.** The owner's decision of 16 December 2026. Until now the app deleted a hold when the payment was confirmed, so a death reported later could not be checked against it. Now every hold is kept, it ends when the payment reached the app (not when an admin confirmed it, and not the date on the slip, which can be typed earlier), and a death from the day the hold began until 48 hours after it ended is a hard stop: on hold 12 Dec at 20:21 and the payment reached the app on 16 Dec at 09:08 means deaths on 12 to 18 Dec are stopped and 19 Dec is fine. The two-admin rules, the R15,000 limit and when a hold starts (5 days after a contribution opens, at the first hold check after that) do not change.

**Changed from before:** a hold now counts only from the day the member was put on hold. Before, a hold put on by noon the next day also stopped a death on the day before. In the owner's words: "as long as the member is fully active, it's fine; the death is blocked from the minute a person is placed on hold". A death dated on the day the hold began is stopped; the day before is not, even while the hold is still on.

### Admins
- **Hold clash.** A death reported during a hold, or less than 48 hours after it ended, is marked at once: a red "Hold clash" on the request card (the reason first in the checks: "SUPPORT WAS ON HOLD on the date of death or less than 48 hours before it ended (L-0003: on hold 12 Dec to 16 Dec 09:08)"), on To do > Support requests ("Hold clash (n)"), and in the activity log ("Hold clash at reporting"). **Approved** is refused for it; the server checks again when you save, whatever the card says.
- **Past holds** are shown, short: on the death request card ("Support holds": "On hold 12 Dec to 16 Dec 09:08 for L-0003") and on the member page (a fold, "Support holds (n)"). Holds the app lifted itself (the member joined after the contribution was due, or the 5-day change) say "(lifted by the app)" and never stop a death.
- **Undo** of a confirmed payment that ended a hold puts the hold back on from when it began ("Support on hold again" in the log), so the history never says the hold ended at money that was taken back. If the member is already on hold for another contribution, it is one hold from the earlier start, and it ends when both are paid. Rejecting a payment that waits for a check changes nothing: it never ended a hold.
- **More > Repair tools > Past holds** (super admin only, once, right after this release): **Check past holds** shows counts only (holds found in the activity log, already kept, still on hold, to add, lifted by the app, no end found, open requests that would get a Hold clash); **Save past holds** (tap twice) adds them and marks open support requests. Running it again adds nothing twice. Holds with no end found are not added: check those members by hand. Claude cannot use it.

### Members
- The hold text no longer says support "switches back on when an admin confirms your payment". It now says there is a 48-hour gap: "Your family’s support is on hold because a contribution is not paid yet. Pay it to switch your support back on. There is a 48-hour gap: if your payment reaches us on a Monday, support is back from Thursday." Once a payment is sent, Home, My family and Pay show the day support is back ("Your family’s support is still on hold. We have your payment. Once it is checked, support is back from {date}. …"), and after the hold ended, until that day: "Thank you for paying. Your family’s support is back from {date}. …". The FAQ says the same.
- Reporting a death works as before: the member sees the usual "Received". Nothing about a Hold clash is shown to members.
- New member text, with isiZulu, isiXhosa, Sesotho and Setswana translations (drafts for a first-language speaker to read; the translator should check them).

### Notes
- `rules.HOLD_GAP_HOURS = 48` (one place, naming the owner's decision). `rules.endHold(member, why, at, ref)` is the only place a hold ends: it pushes `{ callId, since, until, endedBy, ref, also?, again?, void? }` onto `member.holds` (`until` never before `since`) and removes `onHold`. Used by `adminDecidePayment` (at = the payment's `receivedAt`, also when its money paid from credit through `payOpenFromCredit`), `payFromCredit` (credit: when it was applied, `adminCreditDecide` and `applyCredit`), and `applyHolds` (`joined-late`, `not-due`: `void: true`).
- `rules.holdWindow` / `holdFrom`: from the SA day of `since` (no noon slack any more) to the SA day of `until` + 48 hours; open-ended for the current hold. `rules.holdStops` gives the lines; `requestReview` returns them as `hold` and adds them to `stop`. `fileDeathRequest` (member and admin reports) saves `holdClash { lines, at }` and `holds` (`rules.holdsShown`) on the request and logs "Hold clash at reporting" as "System (hold check)". `adminUpdateRequest` marks a clash found only at approval and clears a mark that no longer applies.
- `rules.holdBack` (in `undoPayment`): takes the hold's record out of `member.holds` and puts `onHold` back from its start (`again` lists the undone payments; `also` when merged). The undo dry run returns `holdsBack`.
- New `lib/holds.js` (pure) and `adminRebuildHolds` (adminsuper.js, super admins only, not on Claude's list): starts from 'Support on hold' log lines, ends at the first of a 'Support hold lifted' line (void), the first confirmed payment that paid that contribution (until = its `receivedAt`), or credit used for it (creditLog). A start that is the current hold is left; one already kept is skipped. Open requests (pending, disputed) get `holdClash` set or cleared; approved ones are only counted (`approvedClash`). Reads refuse to run on a cut-off list (5,000 rows).
- Member page: new `web/member/holdtext.js` (`holdState`, `backFrom`: the SA day after the 48 hours). Admin: new `web/admin/holds.js`. Both sites' saved copies are renewed (admin v45, member v44). docs/DATA_MODEL.md: `member.holds`, `onHold.also`/`again`, `requests.holdClash`/`holds`.
- Tests: tests/unit/holdgap.test.mjs (the 12 to 18 Dec example; the day before the hold began passes and the same day is stopped, current or ended; current and void holds; late confirmation and a backdated slip; credit ends; undo putting the hold back; the rebuild from invented log lines, run twice; reporting with the Hold clash, the log and nothing new for the member; approval refused; the member and admin words) and tests/int/holdgap.test.mjs (confirm, report, approval refused, the rebuild).

## [2.22.5] - 2026-12-14

**A saved sign-in that no longer works now signs the member out, and an invite link is never ignored.** On 14 December an admin gave a member a new secret code. That ends every "This is my own phone" sign-in made with the old code, but her phones kept it: Home showed the signed-in tiles with no account card, the top button said "My details" instead of her BP number, My details said "You do not have access to that", and both the invite link and the sign-in link opened that same Home, because the phone counted as signed in. The two-admin rules, the holds, the R15,000 limit and how sign-ins end on the server do not change.

### Members
- When the server refuses the sign-in saved on the phone (a new secret code was given, the invite was sent again, the code was changed on another phone, or the membership ended) or the member record is not there, the phone signs out and shows the normal signed-out Home, or the sign-in when a tile (My details, Pay, My family, Report a death) was tapped. A line says why: "Your secret code was changed, so this phone was signed out. Please sign in with your new secret code." (a "This is my own phone" sign-in), or "Your sign-in on this phone has ended. Please sign in again."
- No connection (or a problem on our side) while loading the account: the member stays signed in and Home says "Could not load your account. Check your connection and try again." with **Try again**. A tile says the same instead of "You do not have access to that".
- An invite link (/?bp=…) or the sign-in link (/?bp=…&k=…) opened on a phone that is already signed in is checked with the server first. A sign-in that no longer works is signed out and the link opens as on any phone: the sign-in with the link's BP number filled in, or "Confirm it is you" for the sign-in link. A working sign-in for the same member opens Home, as before. A working sign-in for another member asks: "This phone is signed in as BP-…. The link is for BP-…." with **Sign out and use BP-…** and **Stay as BP-…**.
- New member text, with isiZulu, isiXhosa, Sesotho and Setswana translations (drafts for a first-language speaker to read).

### Admins
- Nothing changes on the admin site. After giving a new secret code or sending the invite again, the member's phones that stayed signed in now go to the sign-in on their own; no need to tell the member to clear anything.
- A super admin viewing a member's page sees it as before (never signed out by this; a link is left alone).

### Notes
- What the page receives for a refused saved sign-in: app.js `caller` treats a kept sign-in whose `cv` no longer matches (or a member who left) as not signed in, so a read is refused with `permission-denied` "Missing or insufficient permissions.", which backend.js shows as "You do not have access to that…". backend.js signs out only on `unauthenticated`, so the token stayed. Both are unchanged; the page now decides.
- New `web/member/saved.js` (plain functions): `meTrouble` ('out' for no record, `permission-denied`, `unauthenticated`, `not-found`; 'retry' for `e.network` and anything else), `outReason` (which line), `linkPlan` (what an invite link does), `sameBp`, `tokenClaims`. app.js: `meState` loads the member once for Home, `needMember` (every signed-in tile) and the links, and signs out a refused sign-in (`dropSignIn`, never while viewing as a member); `loadMe` shares a read already on its way; `openInvite`, `inviteWhenSignedIn`, `askOther`.
- Member page files changed (and saved.js added), so the member site's saved copy is renewed (v43).
- Tests: tests/unit/savedsignin.test.mjs runs the real api in memory with the page's backend.js: a kept sign-in refused after a new code (permission-denied, the "no access" message, signed out, "Your secret code was changed"), a member who left, another society, a 12-hour sign-in, no record, no connection and a 503 (kept, Try again); every invite-link case; and the page wiring (Home, My details and the tiles, both links). The screens check opens a refused kept sign-in (My details tapped on the way, Home, the invite link and the sign-in link of the same member) and another member's link (asked, then signed out with the BP filled in).

## [2.22.4] - 2026-12-14

**An undo no longer loses an earlier part payment, and credit finishes a part-paid contribution.** On 13 December a payment undone as a copy had finished a contribution that an earlier payment had already part-paid (R55 of R75). The undo made the whole R75 owed again and the R55 no longer counted. Separately, a member with R15 paid towards a contribution and R65 credit stayed owing and on hold: credit paid a contribution only when it covered the full R75, not the R60 still to pay. The two-admin rules, the holds and the R15,000 limit do not change.

### Admins
- **Undo** (on one payment, and Undo the robot's copies): when the payment finished a contribution that was part-paid before, only this payment's own share is owed again; the earlier part payment still counts. The undo question says so ("R55 paid before still counts towards L-…"), and so does the activity log. If how much was paid before cannot be worked out for certain, the undo is refused ("Undo it by hand") instead of losing the money.
- **Credit** now pays what is still to pay on a part-paid open contribution (its amount less the part), at the usual times: when a payment or a credit change is confirmed, when a contribution opens, and at the check every 30 minutes (or **Check unpaid now** in Repair tools). The contribution shows as paid from credit, the part is cleared, the hold ends, and the credit goes down by the rest only.
- **More > Repair tools > Part payments** (full admins): type a member number and press **Check part payments**. It counts the member's part payments again from their confirmed payments and shows what would change; **Save these part payments** (tap twice) saves exactly that. Only part payments change, never contributions, credit or holds. Anything it cannot be sure of is shown and left for you to check by hand. It is logged ("Part payments counted again"). Claude cannot use it.
- Money ahead (Contributions page) counts the credit really used: R60, not R75, for a contribution finished from credit after a R15 part payment. A member's page shows the credit used for each contribution from the latest credit line.

### Members
- A member who part-paid a contribution and has enough credit for the rest is paid up and taken off hold by the app. Your payments shows the credit used (for example R60). No new member text, so no new translations.

### Notes
- `rules.undoPlan` returns the member's `part` and `partBeforeCredit` as they become (and `kept`, `backAmount`); `rules.partBefore` gives what was paid before on each contribution the payment finished: `applied.partBefore`, kept from now on by `adminDecidePayment`, or, for payments confirmed before 2.22.4, the latest confirmed payment before it that left the contribution short, checked against `applied.parts.contrib` (R5 either way for each). Without that certainty it is by hand.
- `rules.creditNeed` / `rules.payFromCredit` (used by `applyCredit` and `payOpenFromCredit`): credit pays the amount less `member.part`; the part moves to `member.partBeforeCredit`, so an undo of the money that gave the credit gives back only what credit paid and the part counts again. `applyCredit` now reads members with any credit and skips, before writing, those whose credit does not cover what is still to pay. `advance.js` takes `partBeforeCredit` off the credit used.
- New `adminRecountParts` (`rules.partsFromPayments`), full admins only, not on Claude's list: dry run first; saving sends what was shown and is refused if anything changed. Contributions marked paid or paid from credit and the joining fee are never touched; a part payment that is no longer confirmed, or a part no confirmed payment shows, is listed as unsure and left.
- Admin and member page files changed, so both sites' saved copies are renewed (admin v44, member v42).
- Tests: tests/unit/partundo.test.mjs (undo keeping the earlier part, with and without `partBefore`, by hand when unsure; credit finishing a part-paid contribution; undoing the credit; the money ahead figures; the recount and its route; the admin words) and tests/int/partcredit.test.mjs (the hold check, confirm and undo, the recount).

## [2.22.3] - 2026-12-13

**Possible doubles: reject the waiting copy on the card, and the Undo of a confirmed payment no longer looks like the way.** On 13 December an admin who wanted to remove the waiting copies of three payments saw only the red **Undo** on the confirmed ones (the waiting one only said "reject it in Payments") and undid three real confirmed payments. The two-admin rules, the holds and the R15,000 limit do not change.

### Admins
- **To do > Possible doubles > Money recorded twice:** a payment still waiting for a check now has its own **Reject P-…** button. You are asked first (what rejecting does, and why, filled in as "Same money as P-…", which you can change), then it is rejected exactly as Reject in Payments to check: full admins only, not while another admin is checking it. The pair leaves the list and the other payment can be confirmed. Why is kept in the activity log.
- While the other payment of the pair is still waiting, a confirmed payment's **Undo** is plain (no longer red), under the warning "P-… is still waiting. If they are the same money, reject P-… instead. Undo P-… only if it is itself wrong." The undo question repeats it. When both are confirmed, Undo is as before.
- The words above the list now say: reject the waiting one; undo a confirmed one only when both are confirmed.

### Members
- Nothing changes. A payment rejected here shows as "Not accepted", as any rejected payment. No new member text, so no new translations.

### Notes
- `adminDecidePayment` takes an optional `note` when rejecting (cleaned, at most 120 letters), added to the "Payment rejected" log line only, never kept on the payment (members can read their payments). Nothing else in it changes: the claim, the two-admin rule for confirming, and the Doubles stop on confirming are as before. Payments to check sends no note, so its log lines read as before.
- The pair's card moved to `web/admin/doubles.js` (no page access, so the unit tests check it); `todoitems.js` keeps the actions (`dblReject` new, `dblUndo`/`askUndo` with the warning). Admin page file added, so the admin site's saved copy is renewed (v43).
- Unit tests (tests/unit/dblreject.test.mjs): the card with one waiting (Reject on it, warning and plain Undo on the confirmed one, either way round), both confirmed (unchanged), both waiting; the words; the wiring to `adminDecidePayment`; and on the server, rejecting the waiting payment with why in the log only, the pair leaving the list, confirming still refused while the pair is open, limited admins refused, refused while another admin holds it, a confirmed payment never rejected. The screens check has a pair with one waiting and opens the reject question.

## [2.22.2] - 2026-12-13

**A payment whose money ran out before the last contribution it was for can be undone.** For example, R70 recorded for two contributions: the first counts as paid (R5 either way), the second got nothing. Undo refused it ("paid part of …. Undo it by hand.") although nothing of it went to the second contribution, so neither Undo on one payment nor Undo the robot's copies could undo it. The two-admin rules, the holds and the R15,000 limit do not change.

### Admins
- **Undo** (on one payment, and Undo the robot's copies) now undoes such a payment: the contribution it paid is owed again, and the contribution it put nothing towards stays exactly as it is (still owed, still on hold, or paid since by another payment). The money record and the credit change as before.
- Still undone by hand only: a payment that really paid part of a contribution (some of its money is kept towards it), one that paid the joining fee, one that paid a closed contribution, and one whose credit is no longer there.

### Members
- Nothing changes. No new member text, so no new translations.

### Notes
- `rules.undoPlan` now refuses only for `rules.partPaid(applied, …)`: the items in `applied.short` that this payment put money towards. `applied` keeps what was still to pay (`short`), not what each item took, so a contribution still short by its full amount (its amount is set when it opens and never changes) had nothing from this payment and is ignored. The joining fee, a contribution not found or without an amount, and one short by less than its full amount (money from this payment or an earlier part payment) are still refused. Payments confirmed before `applied` was kept (`oldPlan`) are unchanged: they never have a `short`, and anything uncertain stays by hand.
- Unit tests (tests/unit/rules.test.mjs, tests/unit/robotundo.test.mjs): R70 for two contributions is undone with `undoPlan`, `adminUndoPayment` and `adminUndoRobotCopies` (dry run and undo), the first contribution owed again and the second, with its hold, untouched; a real part payment (R100 for two, R25 kept towards the second) is still refused in each, with nothing changed.

## [2.22.1] - 2026-12-13

**The owner can approve Claude's undo suggestions themselves** (the owner's decision of 13 December, reversing the two-admin rule added in 2.22.0). Undo the robot's copies now needs one full admin, the same as Undo on one payment. Claude still cannot confirm, reject or undo anything. The undo itself, the copy checks, the two-admin rules for confirming, the holds and the R15,000 limit do not change.

### Admins
- **To do > Undo the robot's copies** works the same for every full admin, the owner Claude works for too: every copy is ticked, you see what each member will owe again, and **Undo the N ticked** undoes them, by you, with Claude's reason. The "Claude suggested these on your behalf. A different admin approves them." message and the read-only list are gone.
- A full admin who sends a suggestion themselves can also undo it, as with Undo on one payment.

### Members
- Nothing changes. No new member text, so no new translations.

### Notes
- `adminUndoRobotCopies` no longer refuses the admin a suggestion was made for, in the dry run or the undo (the check inside the undo's transaction is gone too). `robotread.approveBlock`, `FOR_YOU` and `suggestedBy` are removed, `adminDoubles` no longer returns `byEmail` or `robot` with each copy, and the admin page's `copyForYou` is removed. `robotUndo.byEmail` is still kept on the payment, for the record.
- Still refused: Claude (the robot) for `adminUndoRobotCopies`, `adminRobotUndoDismiss` and `adminUndoPayment`; limited admins; and every copy check (`copyBlock`), checked again in the same step.
- `robot.mjs` usage, the money-checker agent and the bank statement check skill (step 6d) say any full admin approves, the owner too.
- Unit tests (tests/unit/robotundo.test.mjs): the owner approves Claude's suggestions in the dry run and the undo, as the actor; an older suggestion without `byEmail` too; a full admin approves one they sent; the robot is refused from the list and one at a time with nothing changed. Integration test: the owner's dry run and undo. The admin site's saved copy is renewed.

## [2.22.0] - 2026-12-13

**Undo the robot's copies in one tap** (the owner's choice: "the robot prepares, a person approves in one tap"). On 13 December an admin confirmed 14 payments that Claude had said were copies of payments already confirmed (the same member, the same bank line), and undoing them one by one was slow. Now Claude can say which confirmed payments are copies, and a full admin undoes the ones they tick with one button. **That admin is never the one Claude works for** (the owner's decision: the same two-admin rule as confirming). Claude still cannot confirm, reject or undo anything. The undo itself, the two-admin rules, the holds and the R15,000 limit do not change.

### Admins
- **To do > Undo the robot's copies** (full admins only, the same people who can undo a payment). Each payment Claude says is a copy shows its number, the BP number, the amount, the payment it copies, the bank line (date, amount, balance after) and Claude's reason. All are ticked. Untick any that is not a copy and press **Undo the N ticked**.
- **Two admins.** Claude's suggestions count as made for the admin it works for (the owner), so that admin cannot approve them: they see the list read only, with "Claude suggested these on your behalf. A different admin approves them." and no Undo button (they can still dismiss one that is not a copy). A different full admin approves them. A full admin who sends a suggestion themselves cannot approve it either. Plain Undo on one payment does not change.
- **Before anything is saved** you see, for each payment, what changes: the money that comes out, the credit that goes down and what the member will owe again (the same check as Undo on one payment; two copies of one member are counted together). Then press **Undo N**.
- **Each payment is undone with the normal undo**, by you, with Claude's reason, as a double of the payment it copies: the credit, what is owed again, the money record, the log and the Done list in Possible doubles are exactly as when you undo one payment. One that cannot be undone (for example one that paid the joining fee, which is undone by hand) is shown with the reason, and the others are still undone. The page then says which were undone and which were not.
- **Not a copy: dismiss** takes a suggestion off the list without undoing anything (why, if you like). It is kept on the payment and in the log, and Claude cannot suggest that payment again.
- A copy is never undone once the payment it copies is no longer confirmed (checked again at the moment of the undo), so the real money is never taken out with the copy.

### Members
- Nothing changes. Members never see Claude's suggestion on their payments. No new member text, so no new translations.

### Notes
- New robot action `adminRobotSuggestUndo` (in `ROBOT_ACTIONS`): `{ no, copyOf, line: { date, amount, bal }, reason }`, checked in robotread.js (`cleanUndo`, `copyBlock`) and kept as `robotUndo` on the payment. Only for a confirmed payment that is not undone, a copy of a confirmed payment of the same member, a bank line of the copy's amount (R5 either way), not dismissed, and not a copy of a payment that is itself suggested as a copy. Nothing else on the payment, the member or the ledger is written. `node tools/money/robot.mjs suggest-undo undo.json` sends them.
- New full-admin actions `adminUndoRobotCopies` (`{ nos, dryRun }`, at most 50 at a time) and `adminRobotUndoDismiss` (`{ no, note }`). Both refuse the robot and limited admins. `adminUndoRobotCopies` refuses, for each payment and in the dry run too, the admin the suggestion was made for (`robotUndo.byEmail`, the admin Claude acts for; for a suggestion without it, the admin it works for now): robotread.js `approveBlock`, checked again inside the undo's transaction. `adminUndoPayment` now calls the same `undoDry` and `undoPayment` the list uses; what it does is unchanged. `adminDoubles` also returns `copies`. The robot is still refused `adminUndoPayment`.
- The money-checker agent and the bank statement check skill (step 6d) say when to use `suggest-undo`: confirmed copies only; a copy still waiting for a check is for an admin to reject.
- Unit tests (tests/unit/robotundo.test.mjs): the checks on what Claude sends, refusals for payments that are not confirmed or already undone, nothing about the money changing, the list using the same undo as one payment (the same payment, member, ledger and log), the dry run counting two copies together, one failure not stopping the others, a copy of a payment undone meanwhile, full admins only, dismissing, and the two-admin rule (the owner Claude acts for refused in the dry run and the undo with nothing changed, a different full admin allowed, a full admin who sent a suggestion refused). Integration test (tests/int/robotundo.test.mjs). Both saved copies of the sites are renewed.

## [2.21.1] - 2026-12-13

Two changes the owner asked for on 13 December. **A death on the same day a person was put on the list is now a stop**, and **the waiting period can count from the day the member asked** for a person, once a super admin has checked the proof. The holds, the two-admin rules and the R15,000 limit do not change.

### Admins
- **A same-day death is a stop.** If the date of death is on or before the day the person was added (South African date), the request shows "Date of death is on or before the day this person was listed (2026-12-12)" and no admin can approve it. Until now only an earlier day was a stop; the same day was a ✗ two admins could approve past. Support starts the day after a person is added. The main member and the go-live rule do not change.
- **When did the member ask?** Adding people in the family editor now asks "When did the member ask?" (today unless you change it) and "How?" (WhatsApp, phone call, in person, other). If the day is before today, it also asks for the proof (what shows they asked that day, at least 10 letters). The approving admin sees all of it on the family-change card, with a note that an earlier day counts only after a super admin checks the proof.
- **Super admin > "Fix the date a person was asked for"** (on the member's page, super admins only). Choose the person, the day the member asked, how, the proof note and, if there is one, a picture of the proof. It is saved as verified. The waiting period then counts from that day when it is earlier than the day the person was added, and a day before the start of the waiting period (30 November) means no wait. The day can never be after the day the person was added or before the member joined. The old values are kept on the person, the log has before and after, and open support requests are checked again at once. It works for anyone already on a list.
- **"Counted from"** shows what the waiting period counts from, in the family editor and on the request card: "Counted from: asked on 25 Nov (verified by super admin)" or "Counted from: approved on 5 Dec". A day asked that is not verified yet is shown ("asked on …, not verified") but not counted. If the day was verified only after the death, the request card shows a ✗, so a second full admin looks at it.
- The limit of 2 new people in 12 months still counts the day a person was added, not the day asked.

### Members
- No new text. A member's "Supported from" date uses the verified day asked, the same date the server checks. Members never see the proof, the old values or which admin verified it.

### Notes
- waiting.js `countedDay(p)`: the earlier of the day added and a verified `askedOn`, never later than the day added. `supportedFrom`, `waitStop`, the newborn rule and the request checks use it, so the request card, the family editor and the member's page agree. A same-day death is still compared with the day added (`listedOn`), as the owner asked.
- Stored on a person: `askedOn`, `askedHow`, `askedProof` ({ note, file }), `askedVerified` ({ by, email, at }) and `askedWas` (the old values). Entries without them work exactly as before. New call: `adminFixAsked`.
- Unit tests: the same-day and next-day boundaries (tests/unit/listedday.test.mjs, updated with rules.test.mjs and twice.test.mjs), and tests/unit/asked.test.mjs (a verified earlier day lifting the wait before the start date, an unverified day ignored, never later than the day added, verified after the death, old entries unchanged, the limit on the day added, what an admin may key in). Integration tests (tests/int/asked.test.mjs): super admins only, the checks on the day, the log entry with before and after, the old values, the open request checked again, what members can read, and the day keyed in with an addition.
- No new member text, so no new translations. Both saved copies of the sites are renewed.

## [2.21.0] - 2026-12-12

**A waiting period for new people on family lists** (the owner's decisions of 12 December). A person added to a family list on or after the start date is supported **30 days after the day they were added**, whatever the cause of death, with no exemptions. **A new main member waits too**: 30 days after joining (or after coming back after leaving), when that is on or after the start date. A death before that day cannot be sent or approved. People added before the start date are never affected. **Nothing changes when this release goes live**: the start date is a society setting that only a super admin saves (the owner's date is 30 November 2026). Until it is saved, nothing waits and nothing is counted. The holds, the two-admin rules and the R15,000 limit do not change.

### Admins
- **More > Waiting period (super admins only).** Shows whether the waiting period is on, from which date, and who last changed it and when. The date box suggests 30 November 2026 but saves nothing until you press Save. A past date is allowed (not before the group went live). "Switch off" clears it (two taps). Every change is kept in the log with who did it and the date before.
- **When the date is saved, open support requests are checked again.** A request still waiting for a check or disputed, never approved, whose date of death is in the person's waiting period, is marked and shows a stop at the top of the card: "Waiting period: added on …, supported from … (30 days)". It cannot be approved, the same as a new request. Admins decide what to do with it. **Requests that were approved, paid or closed are never reopened, blocked or changed**, and one approved before and later set to Disputed is not blocked by the waiting period either.
- **The request card** shows the waiting period among the checks: a stop when the death is in it, or a ✓ that says why there was none (listed before the start date, the waiting period passed, a parent's newborn, moved from another list). If the ID number's date of birth differs from the one on the family list, the wait is worked out again with the ID's date.
- **The family editor** shows "Supported from 14 Jan (waiting period)" next to a person who still waits, and a note under the list.
- **New main members wait too** (the owner's answer of 13 December). A main member who joined on or after the start date is supported 30 days after their joining date; one who came back after leaving on or after it, 30 days after coming back. A request for their own death before that shows "Waiting period: the main member joined on …, supported from … (30 days)" and cannot be approved. Members who joined before the start date are not touched. The family editor's note shows the main member's own date while they wait.
- **The same person on a second member's list** (the owner's answer of 13 December) is allowed, but that listing waits 30 days from its own date, even when the person has been on the other member's list since before the start date. Support through the earlier list does not change, and a baby listed a second time gets no newborn exemption (moving the baby is the way to a parent's list). People are matched as in 2.19.0: the same name and surname in any order, and the same date of birth when both lists have one. The family editor shows "Supported from … (waiting period: also on another member's list since …, this listing waits 30 days)", and the request card adds "Also on another member's list (since …): this listing waits 30 days from its own date". The other list is under To do, Possible doubles, as before; "These are different people" there takes the mark away. People added since the start date are marked when the date is saved.
- **Newborns.** When you add a baby, type the date of birth and tick "I saw the birth certificate". A parent or step-parent (relationship Child, Son, Daughter or Stepchild) who adds their own baby within 60 days of birth: no waiting period. A grandparent, aunt or anyone else adding a baby: the 30 days, like everyone.
- **Move a baby to a parent's list.** On a baby listed by a grandparent (or anyone), "Move to a parent's list" (full admins): the parent's BP number, Child or Stepchild, the date of birth and the birth certificate tick. A different full admin approves it in To do, Family changes. In one step the baby leaves the first list (kept under "Removed from the list") and joins the parent's list. Support never starts later than it would have on the first list. **The move gives the first member's place back**: the moved baby no longer counts in their limit of 2 (the owner's answer of 13 December). The first list says "Moved to a parent's family list", without the parent's BP number.
- **At most 2 new people per member in 12 months**, counted from the start date. Not counted: a member's first family list (it still waits), a parent's baby with no wait, a moved baby, spelling fixes and merges. Removing someone does not give a place back. A 3rd person or more: only a full admin can send it, with a written reason (kept with the change), and a different full admin approves it.
- **"Fix spelling" is for spelling only.** With the waiting period on, a change that keeps none of the first names ("Thandi Mokoena" to "Sipho Mokoena") is a different person. It is sent for approval as a new person in the other one's place: a full admin sends it with a reason, a different admin approves, the new person gets a new date (so the 30 days start again) and counts in the limit of 2. Spelling fixes, short forms (Thandi to Thandiwe), a changed surname and the same words in another order stay one-admin fixes, as before.

### Members
- **The family list shows "Supported from 14 Jan"** next to a person who is still in the waiting period, with a short line explaining that new people are supported 30 days after they are added. A new main member sees their own "Supported from" line too. A person who is also on another member's list shows "Also on another member's list, so this listing waits 30 days." The other member's name and BP number are never shown to members, and a baby moved from another member's list does not show that member's BP number.
- Reporting the death of a new main member in the wait shows "{name} is supported from {date}. New members are supported 30 days after they join. A death before that date cannot be supported. If you have questions, WhatsApp an admin."
- **Report a death** shows the waiting period before anything is uploaded: if the person is still waiting, or the date of death is before the day they are supported from, the member sees "{name} is supported from {date}. New people are supported 30 days after they are added to a family list. A death before that date cannot be supported. If you have questions, WhatsApp an admin." The server says the same if it is sent anyway.
- A member who already added 2 new people in the last 12 months is told: "You have already added 2 new people in the last 12 months. To add more, please speak to an admin."
- A stillbirth stays condolences only, as before.

### Notes
- One rule file, waiting.js, kept the same on the server, the admin site and the member site (a test checks the three copies), so the date a phone shows is the date the server checks. Days are South African dates, the same as 2.20.3.
- Stored: society `waitFrom` and `waitSet` (who, when, what it was; never sent to members); on a person `born`, `bornSeen`, `firstList`, `overLimit`, `movedFrom` and `alsoOn` ({ since }: the day of the other listing, never which member); on a moved-away entry `moved`; on a request `waitBlock`. New family changes: `replace` and `move`. New call: `adminSetWaitFrom`.
- Unit tests (tests/unit/waiting.test.mjs): the 29th and 30th day in South African dates, no start date and people added before it, a past start date (30 November 2026), a parent and a step-parent at 60 and 61 days, a grandparent's baby waiting and the move removing the wait, the limit of 2 (the 3rd needing a full admin with a reason and a full admin to approve, babies, merges, spelling fixes and a first list not counting), a rename that swaps the person, an open request in the wait and one approved before, the ID number's date of birth, a new main member (joined or came back before and after the start date), the same person on a second member's list (matching, "not the same person", the entry being moved, that listing's own wait, no newborn exemption, the earlier listing unchanged), and a move giving the place back. Integration tests (tests/int/waiting.test.mjs) for the super admin setting, marking open requests (a new main member's too), the limit, the move, the replacement, and the second-list mark and its removal.
- New member text has translations in zu, xh, st and tn. **They are drafts for first-language review.** Both saved copies of the sites are renewed.

## [2.20.3] - 2026-12-12

**A death before the day a person was put on the family list is never approved** (the owner's rule of 12 December). Until now the check had a day of slack: someone added today at 10:00 who died yesterday only got the "Added to the family list … before the death" warning, which two full admins could approve past. Now days are compared as **calendar dates in South African time**, not hours. The other rules, the holds, the two-admin rules and the R15,000 limit do not change.

### Admins
- **A stop, not a warning.** If the date of death is on any day before the day the person was added, the request shows "Date of death is before this person was listed (2026-12-12)" and cannot be approved by any admin, at whatever hour the person was added (00:30 or 23:30). If this is wrong, fix the member's record first, as with the other stops.
- **A death on the same day the person was added is still allowed**, with the warning, now worded "Added to the family list on the day of the death" (it could say "-1 days" before). The warning counts calendar days, up to and including 90, so it never shows for fewer days than before.
- **Dates in these checks are South African dates.** A person added at 00:30 shows that day, not the day before (the date in UTC). The same for "Member came back after leaving on …" and "Joining fee was confirmed after the date of death (…)".
- **Main members do not change.** A person listed twice and merged (2.19.0) keeps the earlier of the two dates added, so the earlier day still counts.

### Members
- Nothing changes on the member page: it never checked this date. A death reported for someone added later is still received, and the admins see the stop.

### Notes
- One rule in rules.js, `listedOn(addedAt)`: the South African date (UTC+2, no daylight saving) of when the person was added, from any stored form ({ $date }, a Timestamp, a Date, an ISO text or milliseconds). `requestReview` and checks.js `addedShortlyBefore` both use it, so the stop and the warning agree. The admin site only shows the server's checks and has no copy of the rule.
- Unit tests (tests/unit/listedday.test.mjs): added today at 00:30, 10:00 and 23:30 with a death yesterday (a stop), a death the same day and the day after (allowed), 22:30 UTC on the 11th being the 12th in South Africa (and the message showing the 12th), every stored form, the 90-day boundary, main members, and a merged entry keeping the earlier day. No earlier test relied on the day of slack.
- No new member text, so no new translations. No page files changed, so the saved copies of the sites stay as they are.

## [2.20.2] - 2026-12-11

A tidier Support list, clean fold arrows, and **one way to show names** (the owner's request of 11 December). **Nothing about the rules or the money changes**: the name check, the holds, the two-admin rules and the R15,000 limit work exactly as before, and no stored name is changed.

### Admins
- **To do > Support requests is in folds.** The requests are grouped, work first: **Name hold**, **Pending**, **Disputed**, **Approved** (members contributing, the family being paid), then **Paid** and **Rejected**. Each group shows its name and count ("Approved · 3") and opens and closes. The groups with work start open; Paid and Rejected start closed. In a group, each request is one short row (the request number, the person who passed away, the member's BP number and a status label) that opens to the full card, which works as before. What you open or close is remembered while you stay on the site.
- **Paid and Rejected are new in this list**: the last 30 finished requests, to look back on (who, when, the certificate, and for full admins what the family received). Nothing can be changed there, and they are never counted as waiting.
- **Clean fold arrows everywhere.** Every fold in the admin site (Money's closed contributions, the bank statement check's groups, Add proof, More about …) has the same drawn chevron on the right that turns when it opens, instead of the browser's triangle or a sideways "›". A fold opened with a tap eases open, unless the phone asks for less motion. The same in all three looks.
- **Names with capitals per word.** A name typed "SIPHO DAVID MFEKAYI" or "sipho david mfekayi" now shows as "Sipho David Mfekayi" on request cards and rows, Phone the family, the member page's support requests, Money's contributions and who still owes, the WhatsApp messages (a contribution opens, reminders, the thank-you note) and the death notice, progress and thank-you pictures. Hyphens, O'Neil, kaZodwa and ka-Zodwa, McDonald, "Pieter van der Merwe" and initials ("S Mtshazo", "TG Mokoena") are kept right. The names on a death certificate as read are still shown exactly as printed, because they are what is checked.

### Members
- **Your requests** and Home show the family-list name with capitals per word ("for the late Zodwa", "On your family list: Zodwa Sample"). The certificate's names stay as read. The help videos and the questions on the start page fold with the same chevron as the admin site.

### Notes
- One shared helper, names.js `nameCase()`, kept the same on the server, the admin site and the member site (a test checks the three copies). It is for display only: the 2.17.0 name check still ignores capitals, and a test shows its results, the marked words, the person key and the bank letter holder check are the same for names in any case.
- The groups are one small rule (adminnav.js `requestGroups`), with a unit test for the order, the counts, which groups open first, and a status the app does not know yet (shown in its own open group, never hidden).
- The fold style is in the shared theme.css and the easing in the shared ui.js, so both sites match. The screens check has a paid request typed in capitals, checks the groups, rows and chevrons, and opens the rows before it uses the cards.
- No new member text, so no new translations. Both saved copies of the sites are renewed.

## [2.20.1] - 2026-12-11

**The keep-back moves to the end and becomes R500** (the owner's choice of 11 December). Nothing is kept back on an early part any more; R500 is held back when collection ends and paid to the family a week later, if no payment was undone. **The safety rules do not change**: every payment, the release too, is filled in by one full admin, approved by every approver, paid at the bank by a different full admin and proven with the bank's proof; never more than R15,000 in all, and never more than what members paid and an admin confirmed.

### Admins
- **Early parts: nothing kept back.** An early part can be up to what was collected and confirmed (at most R15,000), less what was already paid to the family. The R2,000 minimum, the family's ask and the limit of 3 payments stay. The **Kept back** line is gone from **Pay the family** while members are still contributing.
- **The final part: R500 held back.** When collection ends, the final part pays what is left less R500 (**Held back (in case a payment is undone)**). When R500 or less is left, all of it is held: there is nothing to pay in the final part, and two full admins use **Finish: the final part has nothing to pay**.
- **Releasing the held amount.** Pay the family shows "R500 held until 18 Dec 2026: released if no payment is undone." The date is 7 days after collection ended, and starts again after any payment for that contribution is undone or rejected. Then the held amount is paid as one last payment, **Release of the held amount**, through the same steps (fill in, approve, a different admin pays, then the proof). It is not one of the 3 payments and has no minimum. It is R500 less anything undone since collection ended; if that comes to R0, two full admins **Finish: nothing is left to release**. It is never a negative amount. If the family was already paid more than was finally collected and confirmed, a red note says so ("Nothing more is paid to them; tell the owner").
- **The request stays Approved** until the release is paid (or finished at R0), then becomes Paid with the total. The **thank-you** note and picture still unlock with the final part (with what was paid by then); they do not wait for the release. The contribution card says "R500 is held back for 7 days after collection ended…" until then. Progress still counts everything collected.
- **Money ledger.** The release is its own line, "Release of the held amount of the support for C-…", numbered like the other parts (out-C-…-p and the next number).
- Money already paid at the bank can be recorded as a part as before: the bank reference must be one not used for another part, and the part's paid date is the day it is recorded (there is no date to type).

### Members
- **Your requests**: once collection has ended, the family still sees "R… has been sent to you so far." and when and into which account, but no longer "Members are still contributing." The held amount is never shown or promised. Checking a request by its number then says "Approved. Money has been sent."

### Notes
- The rules stay in parts.js (the server and the admin site share it): `KEEP_BACK = 500`, applied only to the final part, and `HOLD_DAYS = 7`. A new read, adminPayoutHeld, gives To do the dates of the 7 days (when collection ended, and the last payment undone or rejected since).
- Tests: no keep-back on early parts, R500 held on the final part (or all of a smaller rest), the release after 7 days with no undo, the 7 days starting again after an undo, a smaller release after an undo, never a negative amount, and the release not counting toward the 3 payments (unit and integration). The earlier integration tests that paid a family a few rand in one go now hold it back and release it.
- The new member sentence has isiZulu, isiXhosa, Sesotho and Setswana drafts, for a first-language speaker to read. Both saved copies of the sites are renewed.

## [2.20.0] - 2026-12-11

A family can be **paid in parts** while members are still contributing, and a family can send a **bank confirmation letter** when they report a death. The owner approved the eight rules on 11 December. **The safety rules do not change**: every part is filled in by one full admin, approved by every approver, paid at the bank by a different full admin and proven with the bank's proof, the same as one payment today; never more than R15,000 in total, and never more than what members paid and an admin confirmed. Paying everything at once, after collection ends, stays the normal way.

### Admins
- **To do > a support request > Pay the family** now shows **Collected and confirmed**, **Paid to the family so far**, **Kept back** (R300, in case a payment is undone; only on early parts; 2.20.1 replaced it with R500 held back at the end) and **Can pay now**, with when collection ends: when R15,000 is reached, 7 days after the contribution opened, or when a full admin closes it.
- **Parts.** Up to 3 payments for a death: two early parts and the final part. An early part is at least R2,000 and is paid only when the family asks on WhatsApp or in writing from the cellphone on file: the admin adds a screenshot or photo of the ask, and ticks that it came from that number. The final part has no minimum, nothing is kept back (2.20.1: R500 is held back from it instead), and it can be filled in only once collection ended. Nothing is ever topped up from the fund, and no part is paid to an undertaker.
- **One part at a time.** Only one part can wait for approval; the next part can be filled in only after the last part's bank proof is uploaded ("Part 2 can only be filled in after this part's proof is uploaded."). A bank reference or a proof file can never be used for two parts (checked on this request and across the society). The amount is checked when it is filled in and again when it is recorded as paid.
- **A changed bank account locks approval.** If a part goes to another account than the one on file (the bank letter's, or part 1's), every approver sees a red flag ("Different bank account from part 1 (••••4417)"), and approval is locked until a different full admin phones the claimant and records "The claimant confirmed the new account".
- **The request stays Approved** until the final part, then becomes Paid with the total. After part 1 it cannot be set to Disputed or Rejected; instead **Stop further payments** (two full admins to stop, two to restart) holds every later part. When everything collected was paid in parts, two full admins can **Finish** it.
- **Money ledger.** Each part is its own line ("Paid to the family · C-0008 · part 1", "… · final part"); the ledger check counts every part. Requests paid before this version keep their one line.
- **Thank-you.** The thank-you note and picture come only after the final part (or the one payment), with the total the family received. Before, an open contribution offered a thank-you picture that showed R15,000 before anything was paid: that button is gone. Progress, posts and pictures always count everything collected, never less a part. Before the final part the contribution shows "Paid to the family so far: R… in N parts".
- **Bank confirmation letter.** On the request card and next to the bank details when filling in a payment, with **View** (full admins only). The robot reads the account holder, the bank and the last 4 digits; a full admin can type or correct them. Red flags: the holder is not the claimant or the member, or the account being paid is not the letter's. With no letter: "No bank confirmation letter: phone the family to confirm the account." A letter is never required. A new letter after a payment was filled in means it must be filled in again.

### Members
- **Report a death, step 3** has an optional **Bank confirmation letter (photo or PDF)**: Take a photo or Choose from phone. A missing letter never stops a request. On **Your requests** the family can add or replace it until the family is paid.
- **Your requests**, while parts are paid: "R4,500 has been sent to you so far.", "Paid on 14 Dec into the account ending 4417." and "Members are still contributing. An admin will phone you before the next payment." Never an amount still to come. Checking a request by its number says "Approved. Part of the money has been sent. Members are still contributing."

### Notes
- The rules live in one small file (parts.js) shared by the server and the admin site (a test keeps the copies the same), so "Can pay now" on the page is what the server allows.
- Tests: the limits, R300 kept back (2.20.1: R500 held at the end instead), one part waiting, the final part, at most 3 payments, the changed-account lock, progress never less a part, the thank-you only after the final part, the ledger check with parts, the bank letter read and the account-holder check (unit); filling in, approving and paying parts end to end, a reused reference or proof refused, stopping payments, and the bank letter upload (integration).
- The new member sentences have isiZulu, isiXhosa, Sesotho and Setswana drafts, for a first-language speaker to read. Both saved copies of the sites are renewed.

## [2.19.1] - 2026-12-10

On To do > Phone the family, admins can also **WhatsApp the person who reported the death**, with a kind message ready. An admin asked for it: a WhatsApp reaches a family that does not answer the phone, and they can send the right certificate straight back. **The rules do not change**: only the certificate counts, nothing is decided by a message, and a rejection still needs two different full admins.

### Admins
- **WhatsApp {first name}**, a green button under the Phone button, on both kinds of card (a name hold, and a request not accepted for the names). It opens WhatsApp in a new tab with the message written; the admin can change it there before sending. It is not shown when the reporter's number cannot be used on WhatsApp.
- **The message.** On a hold: sorry for the loss, the names on the certificate next to the name on the family list, the rule the members agreed, "Was a wrong or unclear certificate sent by mistake? If you have the right one, please send a clear photo of it here." On a request not accepted: sorry for the loss, both names, why it could not be accepted, and that they can report the death again with the right certificate or send it on WhatsApp. Only the names and the request number: never an ID number or an amount, and no promises.
- **It is saved.** Tapping the button also saves "Sent a WhatsApp message" with who and when on the request and in the log ("WhatsApp to the family"), in the background, so WhatsApp opens at once (a failed save shows a message only). The card shows "WhatsApp sent Thu, 10 Dec, 08:15 (Admin B)." with the "Tried … no answer" lines. Like "No answer", it keeps the item in Phone the family: the family still has to answer. A limited admin can send it too.
- On a hold, the question under the buttons is now "What did the family say (on the phone or WhatsApp)?". On a request not accepted, "Done: I phoned the family" is now **"Done: we spoke to the family"** and still ends the item.
- The request card's "Phoned by …" line shows phone calls only, not WhatsApp messages.

### Members
- Nothing new in the member app.

### Notes
- The message is built in its own small file (web/admin/familymsg.js) so it can be tested: both kinds, the certificate names as read, no ID or cellphone digits, no amounts, no words members should not read (unit). The new answer keeps the item open, on a hold and after a rejection (unit and integration). The screens check has a request not accepted for the names in Phone the family, and checks the WhatsApp button and its message on both cards.
- Both saved copies of the sites are renewed.

## [2.19.0] - 2026-12-10

One person, one entry on a family list. The owner decided on 10 December: **a next of kin is supported too**, the same as a dependant. So a person who is the next of kin is not listed again as a dependant. Nothing in the data is changed automatically: people already listed twice are merged one by one, by two different full admins.

### Members
- **No one is added twice.** Adding a person whose name and surname are already on the family list (in any order, with or without capitals) is refused kindly: "Zanele Mokoena is already on your family list. Your next of kin is supported too, so there is no need to add them again." When that person is a dependant: "… is already on your family list, so there is no need to add them again." The same for a person already waiting for approval, and for the same person twice on one form ("… is on this form twice. Please add each person once.").
- **My family** shows the next of kin as **"Next of kin · supported"**, so it is clear they are helped too.

### Admins
- **Adding a person** (one or several) is refused the same way: "… is already on BP-…'s family list as the next of kin. The next of kin is covered too, so they are not added again as a dependant. Nothing was sent." A change sent before this version for a person already on the list cannot be approved ("Reject this one"). "Fix name" cannot make a name the same as another person's on the same list.
- **The member page** shows the next of kin as "Next of kin · covered".
- **To do > Possible doubles > Listed twice on one family list** (new): each member with the next of kin listed again as a dependant, both entries side by side (role, relationship, date added). When the two relationships differ they are in red: look before merging, and choose the right one. Full admins have **Merge: keep the next of kin**; every admin has "Not the same person". These count on the To do row like the other doubles (a merge already asked for counts in Family changes instead).
- **A merge needs two full admins.** It goes to To do > Family changes for a different full admin, like a protected name fix, with "List after: N of 14" one lower. On approval the next of kin entry stays, with its cellphone (for signing in), and the dependant entry is removed and kept under "Removed from the list" with the reason. The log says "Merged a person listed twice".
- **The date added never gets later.** If the dependant entry was added before the next of kin entry, the next of kin keeps the earlier date: a death after that date is not stopped as "before this person was listed", and the "added N days before the death" check counts from it. A name change on either entry is kept too, so the "name changed shortly before the death" check is not lost.
- **A merge is refused** when either entry has a support request, the person passed away, a request was not accepted for the names, the two names no longer match, or only one entry has a date added (ask the owner). All of it is checked again when the second admin approves.

### Notes
- Names are compared with one rule everywhere (names.js, shared with both sites): the same words, in any order, without capitals, accents, apostrophes, hyphens or initials. The check for the same name on another member's list uses it too.
- Tests: refusing a person twice, the pairs, when a merge is refused, the date kept and that support never starts later, the label's translation (unit); members, admins, an old change, and a merge by two full admins end to end (integration).
- The new member sentences have isiZulu, isiXhosa, Sesotho and Setswana drafts, for a first-language speaker to read. The facts for posts say the next of kin is supported and one entry per person. Both saved copies of the sites are renewed.

## [2.18.0] - 2026-12-10

A name hold is clearer for everyone, and members are asked to check the names before they upload, so fewer requests are held at all. **The rules do not change**: only the certificate counts; the surname must be exactly the surname on the family list and at least one first name must be the same; a request on a name hold can never be approved; a rejection needs two different full admins; the robot never decides.

### Members
- **Report a death, step 2 (the certificate).** Before the upload: "Check the certificate before you upload", the name on the family list in large letters with the surname in capitals, the two rules ("Surname on the certificate: MOKOENA, exactly" and "And at least one first name: Lerato or Grace"), and "If the names are different, talk to an admin before you upload." The member must tick **"I checked: the names on the certificate are the same"** before choosing the file or going on. This replaces the short hint under the upload.
- **Your requests, on a name hold.** A gold "Names being checked" label; the four steps with "Received" done and "Checked" held (an orange !); a gold box "The names do not match yet" with the rule in one sentence; the name on the family list next to the name on the certificate as we read it; "What happens now? An admin will phone you soon…"; and a **WhatsApp an admin** button with a first message ready ("Sawubona, the names on my request C-… are being checked. Please help me with it."). The certificate names are sent only for the member's own request, and nothing about the admins.
- **Home.** While a request is on a name hold: "Request C-…: names being checked. For the late Sipho M. An admin will phone you soon.", with **See my request**, which opens Report a death and Your requests. The name is shortened as everywhere on Home. Home asks for the requests only when the member has one, and keeps the answer for two minutes (less data).

### Admins
- **The request card on a hold.** A red "Name hold" pill beside the title (also on the To do list's requests row, with the number held); Status reads "On hold: names do not match" in red; the first ✗ line is "Names on the certificate do not match the family list (see below)", and the red box comes before the green one. The panel is now a red problem box: "Names do not match. It cannot be approved until this is sorted." Each word of both names is marked: green when it matches, red and underlined when it does not, by the same check the server uses. The ✓/✗ lines for the surname and the first names stay, and a small red line says "Locked: Approved is not possible while the names do not match."
- **To do > Phone the family.** The same marked names, a "What to say" box with the words to use ("Do not promise anything. Only the certificate counts."), and three answers instead of "Done: I phoned the family": **They will send a new certificate** (saved, the item ends, and Replace the certificate opens on the request), **The certificate is right: the names differ** (saved, the item ends, and Ask to reject opens, with the reason filled in), and **No answer: try again later** (saved with the time; the item stays and shows the earlier tries). Who phoned, when and the answer are saved on the request and in the log. A limited admin can save the answer; the next steps stay with full admins. On a request already rejected, "Done: I phoned the family" works as before.
- **Ask to reject** now needs a short reason, shown to the second admin.
- **The second admin, confirming a rejection.** "Reject: 1 of 2 admins", with who asked, when and why, three small steps (asked, you confirm, the member is told), **Confirm: names differ** (red) and a new **I don't agree: keep it on hold**. Not agreeing needs a reason; it clears the ask, keeps the hold, is in the log, and the card shows who did not agree, when and why. Only a different full admin can do it: the admin who asked cannot disagree with their own ask, and neither a limited admin nor the robot can.

### Notes
- The name check moved to its own file, shared by the server and both sites (a test keeps the three copies the same), so the green and red words always agree with the server's rule.
- Tests: the word marking and that it never disagrees with the name check, the saved phone answers, "I don't agree", the To do pill (unit); the screens check now covers the tick box, the member's held request and Home line, the marked words and the three answers.
- The new member sentences have isiZulu, isiXhosa, Sesotho and Setswana drafts, for a first-language speaker to read.
- The facts for posts describe the new screens. Both saved copies of the sites are renewed.

## [2.17.2] - 2026-12-09

Admins can replace the death certificate on an open support request. When the family sent a wrong or unclear certificate and the right one came another way (usually on WhatsApp), an admin puts it on the request instead of two admins rejecting it and the member reporting the death again. The rule does not change (the owner, 9 December): **only the documents count**. The certificate's surname must be exactly the surname on the family list, and at least one first name must match.

### Admins
- **Replace the death certificate**, a fold on every open request card (waiting or disputed), closed until opened so the card stays short. Full admins only. Choose the new photo or PDF (the same kinds and size as the member's report), type the surname and the first names exactly as printed on the new certificate, and say why (for example "Family sent the right certificate on WhatsApp"). All four are needed. "Keep the first one: it stays in the history. The names on the new certificate are checked against the family list again."
- **The same name check as everywhere.** Names that match end the name hold (kept on the request as cleared "with a new certificate", by whom and when) and the request leaves To do > Phone the family. Names that do not match keep the request on a name hold (or put it on one) with the new names and the reason, and "Phone the family" opens.
- **"Names to check"** on a held request has a third choice in step 2: **The family sent a new certificate**, which opens the fold.
- **Nothing is lost.** The first file is never deleted: the request card and the member page list each replaced certificate with who replaced it, when and why, and "Open the old certificate". What was about the old file (the robot's read, a first approval, an "ask to reject") is cleared from the card and kept in that history, so it is never shown as if it were about the new file. Claude (the robot) reads the new certificate in its next queue; its read is advice only and does not put the hold back.
- **Two admins.** The admin who replaced a certificate cannot give the final approval of that request; a different full admin does, and the names typed then must still match (as after "Robot misread").
- **The same file twice.** A new certificate that is the same file as another request's is flagged on this request ("Same certificate file as C-…"), as for a member's report, and the admin is told when saving. The same file as the one already on the request is refused.
- Not on an approved, paid or rejected request, and never by the robot or a limited admin. Every replacement is in the log.

### Members
- Nothing new to read. When a new certificate's names match, the member's request goes back to "Received. Our admins are checking it and will phone you." The app does not message the member: the admins phone.

### Notes
- Certificates an admin replaced are deleted with the request's own certificate, the number of months after the family was paid that the owner chose (POPIA); who replaced them, when and why stay.
- Tests: the change to the request (unit), deleting the old files too (unit), and replacing a certificate end to end (integration): names that match clear the hold, the old file is kept and can be opened, the admin who replaced it cannot approve and another can; names that do not match keep the hold; the same file on another request is flagged; closed requests, the robot, a limited admin, and a missing file, names or reason are refused. The screens check has the third choice and the closed fold on the held request, and a replaced certificate in the history.
- The facts for posts and the robot's notes describe the new route. Both saved copies of the sites are renewed.

## [2.17.1] - 2026-12-09

A request on a name hold is easier to read, for admins and for members. The rules do not change: names that do not match are still held, a rejection still needs two different full admins, and "Robot misread" still needs a different full admin for the final approval. The owner's word on 9 December: **only the certificate counts**. The surname and at least one first name must match the family list; what a family says on the phone never settles it.

### Admins
- **One "Names to check" panel** on a held request, instead of the same mismatch up to four times (the robot's flag, the red name lines, the hold box and its reason). It shows the name on the family list next to the name on the death certificate, with a tick or a cross for the surname and for the first names, who held it and when ("Read by the robot (high)" when the robot read it), and the line "Only the certificate counts: the surname and at least one first name must match the family list."
- **What to do, in order.** 1. Phone the person who reported it (the Phone button and "I phoned the member" are now in the panel, not twice on the card): tell them kindly the names are being checked, and ask if a wrong or unclear certificate was sent. 2. Choose one: **The robot misread it** (type the names as printed, then "Check the names": if they match, the hold is cleared and a different full admin approves as usual) or **The names really differ** ("Ask to reject": a different full admin confirms, and only then is the member told, kindly, and they can report the death again with the right certificate). Both choices stay folded until opened, so the card is shorter. The second admin sees who asked to reject it, when, and what they read if it differs.
- Names that are close (a short form, names in another order, part of a double surname) say "The names are close. Look at the certificate carefully: the robot may have misread it." They no longer say "may be the same person — phone the family". The robot's note and the name check use the same words.
- Under Status on a held request: "Approved is not possible while the names are checked."
- **To do > Phone the family** uses the same words: the names in the same order (first names, then the surname), and what to say on the call.

### Members
- While the names are checked (Your requests and "Check a request with its number"): "We are checking the names on request C-0009. The names on the death certificate must match your family list: the surname and at least one first name. An admin will phone you soon. If a wrong or unclear file was sent, please tell the admin. You can then send the right certificate."
- Not accepted for the names, with "Check a request with its number": "We are sorry for your loss. Request C-0009 could not be accepted because the name on the death certificate is not the same as the name on your family list. If a wrong file was sent, you can report the death again with the right certificate. Questions? WhatsApp an admin." Your requests says the same, with both names and the WhatsApp button as before.

### Notes
- The new member sentences have isiZulu, isiXhosa, Sesotho and Setswana drafts, for a first-language speaker to read.
- Tests: the panel's comparison (unit), the member texts being the same in the app and on the server and translated (unit), and the screens check now has a held request and checks that its names show once, with one Phone button and two folded choices.
- The facts for posts describe the new wording. Both saved copies of the sites are renewed.

## [2.17.0] - 2026-12-09

The name on a death certificate must match the name on the family list. The members agreed at the start to be strict on names, because the name is the only thing the society can check (there is no date of birth). The owner's decision of 9 December: names that do not match are **held, with two admins confirming** any rejection. Nothing is rejected automatically, and the robot never decides.

### The rule
- **Names match** when the surname on the family list is **exactly** the surname on the certificate, **and** at least one of the first names on the list is among the first names on the certificate. Both first names is better; one is enough.
- Capital letters, accents, hyphens, spaces and apostrophes do not count. A first name of more than 3 letters may have one typing slip (one letter), no more: "Florence" and "Florra" are different names. A surname has no slip. "van", "der", "de", "du" and the like are part of the surname ("van der Merwe" is not "Merwe").
- The same check is used everywhere: when Claude (the robot) reads a certificate, when an admin approves, and when an admin re-checks a hold.

### Name hold
- **Names that do not match put the request on a name hold**, whether the robot read them (at any confidence) or an admin typed them at approval. The request stays waiting; it can **never be approved** while held (no override, by one admin or two), and it cannot be rejected the ordinary way. "Phone the family" opens in To do.
- **May be the same person.** A short form of a first name (Thandi and Thandiwe), the list in a different order (its first word is the certificate's surname), or one part of a double surname on one side only, is held the same way and marked "May be the same person — phone the family". The app never suggests rejecting these.
- **Robot misread.** Any full admin can type the names as printed on the certificate. If they match, the hold is lifted; that admin cannot give the final approval, a different full admin does (and the names typed then must still match). If they do not match, the hold stays.
- **Reject: names do not match.** A full admin types the names they read on the certificate (they must really not match) and asks to reject; a **different** full admin confirms. Only then is the request rejected ("name-mismatch", by both admins), the member is told, the person's request number is cleared so the member can report the death again, and "Phone the family" opens again. Either admin may still choose "Robot misread" instead. Every step is in the log.
- Requests rejected this way stay as they are: no status change, and the robot no longer reads them.

### Name changes
- **Fix spelling** is refused for a person who has passed away, who has a support request, or whose request was not accepted because of the names, unless **two full admins** agree: the first sends it, a different full admin approves it in To do > Family changes. The same for the main member's own name (Edit details). Both are logged and the old name is kept.
- The check "name changed shortly before the death" now also flags a name changed **after** the death.

### Members
- While held, Your requests and "Check a request with its number" say: "We are checking the names on request C-0009. An admin will phone you soon."
- When two admins rejected it: "We are sorry for your loss. Request C-0009 could not be accepted. The name on the death certificate does not match the name on your family list.", then the name on the list, the name on the certificate as read, and what differs (the surname, the first names, or both), why names must match, and what the member can do: report again with the right certificate, or WhatsApp an admin (a button with the message filled in; "Please speak to an admin." when there is no help number). The name on the list cannot be changed for that request.
- **Report a death** shows the person's name on the list before the certificate is chosen: "Before you upload: the certificate must show the same surname as …, and at least one of the same first names."
- **Adding family members**: "Type the names exactly as on their ID or birth certificate: all first names and the surname. Support later needs these names to match." The family list now says a spelling can be fixed only while the person is alive.

### Admins
- **To do > Phone the family**: each name hold and each name rejection, with the request number and the list name against the certificate names, until an admin (any admin) ticks "Done: I phoned the family".
- The request card shows the hold, who asked to reject it, and the buttons **Reject: names do not match**, **Confirm: names do not match** (not for the admin who asked) and **Robot misread: check these names**. While held, Status offers only waiting and disputed, and the approve form is hidden.

### Notes
- New member sentences have isiZulu, isiXhosa, Sesotho and Setswana drafts, for a first-language speaker to read.
- The constitution (draft 2) has the name rules: keep names as on the ID (2.7), names must match (3.5), two admins decide (3.6), a misread certificate (3.7).
- The robot's routine (bank-statement-check), its tool (`tools/money/robot.mjs`) and the facts for posts describe the hold.
- Both saved copies of the sites are renewed.

## [2.16.0] - 2026-12-09

Members now have 5 days to pay a death contribution, up from 2 days. Deaths already open get the 5 days too. The owner decided this on 9 December to ease the pressure on members.

### Changed
- **5 days to pay.** When a death is approved, the contribution is due 5 days later (it was 48 hours). The death notice for the group, the member pages ("within 5 days") and the progress pictures all show the new due time.
- **Deaths already open.** A contribution that is still open gets the 5 days too: its due time moves to 5 days after it opened (only ever later, never earlier). This happens at the next automatic check (within 30 minutes, or at once with **Check unpaid now** in More, Repair tools), and the log says "Payment time is now 5 days".
- **Holds.** A member whose support went on hold only because of a contribution that, with 5 days, is not due yet comes off hold, with a line in the log. Anyone who also owes another contribution that is past its due time, or one kept owing when a contribution was closed, stays on hold.

### Money and the rules
- Who owes a contribution does not change: it is still decided by the due time it had when it opened. Somebody who joined after that does not start owing it because of the extra days. A new contribution, due after 5 days, is owed by members who joined before those 5 days end, as before.
- Credit (money paid ahead) still pays a new contribution at once, and closing a contribution (keep owing or remove, rule 7.2) works as before, with the new due time.
- The number of days is set in one place (`rules.PAY_DAYS`), so a later change of rule is one change.

### Notes
- Member text changed: two sentences on the join and rules pages now say "within 5 days". The isiZulu, isiXhosa, Sesotho and Setswana sentences only change the number; they are still drafts for a first-language speaker to read.
- The facts for posts, the draft 2 rules (4.1 and 7.2) and the WhatsApp picture example say 5 days. Draft 2 still says the society aims to pay the family within 2 days of approval (3.4): for the owner to decide.
- Both saved copies of the sites are renewed.

## [2.15.0] - 2026-12-08

An undone payment can come back to Payments to be checked again, for example to correct its amount. The owner asked for this after undoing a payment that only had the wrong amount.

### Added
- **Re-open an undone payment (full admins).** On the member page (Find, then the member), an undone payment shows who undid it and why, and a **Re-open: back to To do** button. Say why, and it goes back to Payments to check. The super admin's "Fix a payment" can re-open an undone payment too. Re-opening a rejected payment stays a super admin step.
- **Undo and check it again.** When you undo a payment (from Possible doubles or the super admin's Fix a payment), the app still first says what changes. You then choose **Undo it** (as before) or **Undo and check it again**: it is undone and goes straight back to Payments, with the same reason. The message then says where it is: "P-0123 is back in Payments to check" or "P-0123 is undone".
- On Possible doubles, **Undo and check it again** does not count it as the double, so the pair stays on the list until someone decides it.

### Money and the two-admin rule
- Re-opening changes no money. The undo already took it out: the member's credit came back off, and what it paid is owed again. Its money counts again only when it is confirmed again.
- The admin who re-opened it cannot confirm it, and neither can an admin who corrected its amount. A different full admin checks it, as with any payment.
- A payment undone as the double of another payment cannot be re-opened: that money is already counted on the other payment. Record a new payment instead.
- The undo stays on the payment (who undid it, when and why), with a line in its corrections and its checks. Every re-open is in the log. Claude (the robot) and members can never re-open or undo a payment.
- **Money ledger**: a payment confirmed again gets a new entry next to its first ones (for example `pay-P-0123-r2`, and `pay-P-0123-r2-undo` if it is undone again), so its first entry and the entry that took it back out stay as they were and nothing is counted twice. The ledger check now reads every payment, so undone payments and earlier rounds are expected there (before this, an undone payment's two entries could show as unknown).

### Notes
- Admin text only; no member text changed, so the translations are unchanged. Both saved copies of the sites are renewed.

## [2.14.1] - 2026-12-08

The WhatsApp pictures now use the same colours as the 2.14.0 app, and a small label on the death notice is easier to read.

### Changed
- **Pictures (progress, thank-you and the letterhead posts)**: the headline words, the grey words and the paragraph words use the softer dark blue and grey of the app, and the page behind them matches the app's page colour.
- **Death notice**: the small gold labels "PASSED AWAY" and "MEMBER" are darker gold so they are easy to read on the cream boxes, and the tick beside "verified and checked by our admins" is a deeper green. The notice keeps its dark blue look and its serif writing.
- **Gold**: the gold lines and words on the death notice are the same bright gold as the other pictures, and gold words on a light page (the letterhead posts) are a darker gold so they can be read.

### Notes
- No change to what members see in the app, to money or to the rules. The saved copies of both sites are renewed.

## [2.14.0] - 2026-12-08

A tidy-up of both sites, approved by the owner from the design pictures: calmer colours, one card, one message box, one typing box, drawn icons in place of symbols, and dates and amounts written one way everywhere.

### Changed
- **Colours.** The words are a slightly softer dark blue. "You owe" is a white card with a light gold edge, the payment reference box has a light gold edge, and "Total to pay" is a plain soft grey box. Good news is green.
- **Night sky** is calmer: buttons and the main Pay tile are the logo's silver-blue with navy words, the focus ring is silver-blue, the brown boxes are now dark blue, and gold is only used for small labels. Card edges are a little darker in Shweshwe gold and Night sky, so cards stand out.
- **Sunrise is gone.** There are three looks now: Shweshwe navy, Shweshwe gold and Night sky. A phone or a society that had chosen Sunrise gets Shweshwe navy, and Sunrise can no longer be chosen.
- **One card**: 16px round corners, 16px inside on a phone and 24px on a bigger screen. Boxes inside a card have 12px corners.
- **Four message boxes, all the same shape**, each with its own drawn icon: blue for how things work, green for done, gold for waiting or owed, red for a problem. The bank details and similar lists are plain grey boxes.
- **Drawn icons** in place of the symbols ✓ ✗ → ⚠ ⛔ 🔒 🎉 ↑ ↓ 📣 📲. Screen readers read the words beside them, or the icon's name when it stands alone.
- **Six text sizes** only (30, 24, 20, 18, 16 and 14px), nothing smaller than 14.
- **Typing boxes**: one style everywhere (52px high, a 2px edge, 12px corners, a bold label above). Drop-down lists look the same, with a drawn arrow. The language choice is a normal drop-down. The **Show** button for a secret code is a small round button inside the box. The box you are in has a blue ring (silver-blue in Night sky). A mistake shows a red edge and red words under the box, and screen readers hear them.
- **Tick boxes and round choices** are bigger (26px), drawn the same way in every look.
- **Member family list**: each person has labelled boxes, **First name**, **Surname** and **How they are related**.
- **Dates** read one way on both sites, for example "Mon, 8 Dec" (the year only when it is not this year) and "Mon, 8 Dec, 08:33" when the time matters. The member site uses the member's language for the day and month names. Date pickers keep the phone's own format.
- **Amounts** read one way, for example "R1 500" (a space between thousands, cents only when there are cents).
- **Payments to check (admin)**: when the slip has not been read yet, the card says "Slip not read yet" in place of question marks. What was read shows with drawn ticks and crosses. When a payment was sent on the day it was paid, the grey line shows only the time it was sent (the day is on the line above), so the card stays on one phone screen. The double-payment warning on the card uses normal-weight words, which keeps it short.
- **The short messages that come and go (admin)** look like the message boxes: green when something was done, red for a problem, blue otherwise.
- **Loading and empty screens**: one calm style, a round icon and one line.
- **Spacing** uses only six steps (4, 8, 12, 16, 24 and 32px).
- **Bigger writing on the admin site too** (More, **Colours and writing**), kept on that phone, like the member site's setting.
- Support request messages about the warnings to check say "1 warning" or "2 warnings" in place of a cross.

### Notes
- New shared file `fmt.js` (dates and amounts) is the same on both sites and on the server (for the bank statement check); unit tests and CI check the copies match. `theme.css` and `ui.js` are renewed on both sites, and both saved copies of the sites are renewed.
- A new unit test checks that words (at least 4.5) and edges and icons (at least 3) are readable on their backgrounds in every look.
- New member words: "First name", "How they are related", "Next of kin" and "Choose…", in isiZulu, isiXhosa, Sesotho and Setswana. These translations are drafts: please have a first-language speaker check them.
- The member site's main writing stays at 18px (one of the six sizes), as it is easier to read for older members. Chart labels on Insights stay short ("1 Dec") so the bars fit a phone. The thank-you and death notice pictures are drawn images and keep their own lettering.

## [2.13.0] - 2026-12-08

One button style everywhere, on the member site and the admin site. The owner asked for this: many buttons looked different from each other.

### Changed
- **Every button is fully round** (like Slide to confirm and Back already were), in only four kinds: navy filled for the main action, navy outline for a second action, red outline for a careful action such as Reject, and the green Slide to confirm (its knob is now a circle). Two heights, big (52px) and small (44px), with the same thick border and bold words. Tabs, filter chips, Back, Show (secret code), Choose a photo, Copy and the language button are round too.
- Cards, boxes, typing boxes, notes, the To do rows, the Home and More tiles, list rows and the bottom menu keep their soft corners, so a button always looks like something you press.
- Admin: the small green buttons (for example WhatsApp and Send) and the green "I approve this payout" are now navy, like every other main button. A green Slide to confirm is the only green button.
- **Payments to check (admin)**: the pen box beside the proof picture is gone, so the picture is full width again. Under what the payment covers there is now a full-width button with the pen, **Slip shows a different amount?**, above Reject and Slide to confirm. It opens the same amount fix as before. To keep the card on one phone screen, the gaps in it are a little smaller (the words are the same size).
- **The message box at the top (admin)**: an icon at the left (a blue "i" when it is how the app works, a red warning sign for a real problem), the words, and a round **x** in the top right corner to close it, in place of the Close button. Only real problems are red and say "Not saved.".
- When you changed a payment's amount and try to confirm it, the card already says "You changed the amount, so a different admin must confirm this payment.", so the same words no longer show again in the box at the top.
- Member site: the notices from the admins and "Put this app on your home screen" close with the same round **x**.

### Notes
- The button sizes and roundness are named once in the shared `theme.css` (`--r-btn`, `--h-btn`, `--h-btn-s`, `--bw-btn`, `--fw-btn`) and used by both sites. `ui.js` gains the "i" and "x" icons, so both sites get the same new copy; both saved copies are renewed.
- No member text changed, so the translations are unchanged.

## [2.12.1] - 2026-12-08

Tidier payment cards after the 2.12.0 amount fix. Admin only.

### Changed
- **Payments to check**: the pen that changes the amount is now a proper button with the pen icon, the same size and look as the app's other buttons (44px, easy to tap, light and dark looks). It sits at the right of the proof picture, so it no longer covers the amount, the name and amount keep the whole width, and the card is no taller than before.
- After you change a payment's amount, the card says **"You changed the amount, so a different admin must confirm this payment."** in place of Slide to confirm. Reject still works.
- When a different admin must confirm, the box at the top is a calm blue notice, not a red "Not saved." error. Real errors still say "Not saved." in red. Its **Close** button looks like the app's other small buttons.

### Notes
- The pen icon is added to the shared `ui.js`, so the member site gets the same file (nothing new shows there) and its saved copy is renewed.
- No member text changed, so the translations are unchanged.

## [2.12.0] - 2026-12-08

Admins can set a waiting payment to the amount the slip really shows. Some members put in R150 but typed R75, so the payment was captured as one contribution.

### Added
- **To do, Payments to check**: each card has **Slip shows a different amount?** It offers one tap for any other amount read from the slip ("Slip says R150") and a box for any amount. The app works out again what the money pays (the contributions owed, the rest as credit), the "paid / due" note and the possible-double checks, and keeps who changed it from what to what, on the payment and in the admin log.
- The admin who changed the amount cannot confirm that payment: a different admin does, as with cash an admin recorded.
- Only while the payment is waiting for a check, and not while another admin is checking it.

## [2.11.2] - 2026-12-08

Confirmed payments are no longer a "Not found in the bank" warning. The owner asked for this: when admins have confirmed a payment, take it as received. It may be in the bank under another name, or inside a cash deposit.

### Removed
- **To do (admin)**: the **Not found in the bank** row and its list ("Confirmed, but missing on the statement") are gone, and they no longer add to the number on the To do button or in the tab title. An old link to that list opens To do.
- The server no longer works out that list (adminAlerts no longer sends `notSeen` or `notSeenBy`), so To do reads fewer records when it opens.

### Not changed
- **Check the bank statement** (Money) still shows **In the app, not found in the bank** (section E) when an admin reads a statement, and matching statement lines to payments works as before.
- Payments to check still say how many are already seen in the bank.

### Notes
- No member text changed, so the translations are unchanged.

## [2.11.1] - 2026-12-08

How-to videos show the new screens, recorded again with the made-up data and Leah's voice. Recording them found two small admin bugs, fixed here.

### Changed
- **Member videos** (Help) show the 2.11.0 page: Sign in ends on "Sawubona" with the one card and the five tiles; Pay and send proof starts from **Pay R… now** and ends on **Your payments**; Report a death starts with **Your requests** and their steps. Join and Add your family say "support" instead of "cover" and "covered".
- **Admin videos** (More, How-to videos) show the 2.10.0 screens: each starts from To do or the bottom bar (To do · Find · Money · More), Possible doubles is one list, and Record a payment is in Money.
- The "Record cash given to an admin" video is now called **Record a payment** (it shows any payment an admin records).

### Fixed
- **Code requests (admin)**: after **Make a new code** on the last request waiting, the list said "All done" and the **WhatsApp** button to send the new code was gone (since 2.10.0), while the old code had already stopped working. The card with the button now stays until you leave the list. The Back navigation check now taps Make a new code and looks for the button.
- **Check the bank statement (admin)** was wider than a phone screen (by about 30px), because the hidden "Choose the statement PDF" input took the full width. It is 1px again, so the page no longer moves sideways.

### Added
- Admin video **Check the bank statement**: Money, Check the bank statement, a made-up statement read and compared, and linking bank money to a member.
- Admin video **Find a member, or add one**: search, the Find lists (Fee not paid and the others, Remind all, Download for Excel), and Add a member.

### Notes
- The chat look-alike for the WhatsApp video (`tests/demos/share/chat.html`) fits the taller made-up slip, so its Share button is on the screen again.
- No new member text: the video titles are unchanged, so the translations are unchanged.

## [2.11.0] - 2026-12-08

Member: one card, five tiles. The last of three small releases that make both sites simpler. Signed-out members see the same page as in 2.9.0.

### Changed
- **Home (signed in)** says "Sawubona, {name}" and shows one card: **You owe R…** with each thing owed (the registration fee, each contribution "for the late …" with its date) and one **Pay R… now** button, or a calm **All paid. Your family is supported.** card. It keeps saying when support is paused or on hold, when support starts, a payment being checked, and money paid ahead. The registration fee and family list rows show only while one of them is missing. Then the admins' notice, then five tiles: **Pay** (dark when something is owed), **My family**, **Report a death**, **Help** and **My details**, with the same icons and colours.
- **Pay** has **Your payments** under the steps: the newest payments with where each one is, and "See all" for the full list. The "What you owe" total is worked out the same way as on Home.
- **Report a death** shows **Your requests** at the top: each request the member reported, with four steps (Received, Checked, Members paying, Family receives) and their dates, then "Report a new death". "Check a request with its number" stays in Help, for families who are not signed in.
- **My details** has **Add to home screen** for signed-in members.

### Removed
- The Pay-now box, the "Contributions: N to pay" row, the number on the Pay tile and the Pay-ahead box on Home (all in the one card now), the "Other help" tiles for signed-in members (Help and My details are tiles), and the My payments tile (it is in Pay). Old links still work: `history`, `/?go=pay`, `/?bp=` and sign-in links open the same place, and Back from all payments returns to Pay.

### Notes
- New server action **`memberRequests`**: a signed-in member gets their own support requests only (found by the BP number in their sign-in, whatever the page sends), at most 20, newest first, with only the request number, where it is, the step dates, the amount the family received and the first name of the person who passed away. No ID number, cellphone, certificate, notes or bank details. A super admin viewing as the member sees the same (read only).
- Members can no longer read support request documents through `read` (it returned the whole request, their own only). `memberRequests` is the only way now. Tests show a member cannot see another member's requests.
- Screen names are unchanged, so `VIEW_SCREENS` is unchanged.
- New member text has isiZulu, isiXhosa, Sesotho and Setswana drafts for a first-language check.

## [2.10.0] - 2026-12-07

Admin: one place per job. The second of three small releases that make both sites simpler. Admin only: the member page is unchanged.

### Changed
- **To do is the first screen** and Home is gone. The bottom bar is To do · Find · Money · More, and signing in lands on To do. It says hello, the date and "N things are waiting", then **Start with the next one**. Each list is a row with a count and a short grey line; rows with nothing waiting are hidden, and "All done for today" shows when nothing waits. Tapping a row opens that list, and the button at the end of each list opens the next one (instead of the row of tabs). Admins who are not full admins see no money rows, as before.
- **The Home warnings are To do rows or sit where the job is.** "Confirmed, but not found in the bank" is the **Not found in the bank** row. "Paid through an admin, no proof" is the **Family payment proof** row, a warning at the top of Money and a line on the contribution. "Possibly the same person" is a section of **Possible doubles**. "A change is waiting for a second admin" is at the top of To do, and the death certificate count is a grey line under the rows.
- **Possible doubles** is one list with three sections: money recorded twice, people on two family lists (was "Listed twice"), and possibly the same person.
- **Find** has the lists that were on Home and in More: chips for Fee not paid, No family list, Paused, On hold and Waiting list, each with its count, and the group. Fee not paid, No family list and Paused keep **Remind all on WhatsApp** and **Download for Excel**; Fee not paid keeps "Extend the deadline". The numbers are in the line under the chips. **Add a member** is at the end of Find.
- **Money**: the open contributions on top (with the progress bar; who still owes is behind "See who still owes"), then **Record a payment** (was Record proofs), **Money ledger** and **Check the bank statement**, then money paid ahead and the closed contributions.
- **Check the bank statement** is one screen: the statement check (was Money check), and under it the bank money not linked to a member (was Bank deposits), with Link to member, Set aside and Add a deposit.
- **The Monthly report is "By month" in the Money ledger**: money in, payments and money out per month, from the ledger entries, so there is one set of totals.
- **More** keeps its groups without the items that moved (Members and money). Install the app is in More, with help for iPhone.
- The messages about a change waiting for a second admin say "at the top of To do".

### Removed
- Admin Home, its charts and the registration fee ring (the counts are in Find), and the To do tabs. Old links and the phone's Back button still work: home, reg, nofam, paused, dups, deposits, report, ledger, reconcile, calls, quick and add open the new place (for example reg opens Find with Fee not paid on, report opens the ledger by month). Admins who are not full admins are never sent to a money screen.

### Notes
- Server unchanged apart from the screen names counted for Insights (`VIEW_SCREENS`: the money ledger is now counted; home, reg, nofam, paused, dups, deposits and report are no longer counted) and the wording of the second-admin messages.
- Admin-only text: no new member page text in this release.

## [2.9.0] - 2026-12-07

Take away and tidy: the first of three small releases that make both sites simpler. Nothing members or admins can do is lost.

### Changed
- **More is a button on the admin bottom bar** (Home · To do · Find · Money · More), instead of a long fold at the end of Home. It opens a short menu in groups: Help and records, Members and money, My settings, For members, and Owner. Otherwise each admin sees the same items as before (money items for full admins; Admins, Privacy and Insights for the owner). Sign out and the version number are at the end of More. Back on a screen opened from More returns to More.
- **Insights (the owner)** now has the weekly summary at the top, with **Share on WhatsApp** and Copy, and the problems and refused requests list in a fold at the end.
- **Member Help** is one screen: the how-to videos first, then the questions, then WhatsApp an admin, then "Check a request with its number". The separate How-to videos tile is gone; old links to the videos open Help.
- **Join and Find my BP number** show only to people who are not signed in.
- **Member wording**: "cover" and "covered" are gone. "When does support start?", "Support starts", "the people you want supported", and "Paid ahead: Next 2 contributions".

### Removed
- Admin: **Ideas and problems** (never used), **WhatsApp messages** (invites and family-list reminders are on the member page and in Find), the separate **Weekly summary** and **Problems** screens (now inside Insights), and **Match bank statement** in To do (the money check already marks waiting payments "in the bank", and To do confirms them in one go). Old links to these open the nearest screen.
- Admins who are not the owner no longer have "How the app is doing", the weekly summary or Problems: these numbers are now only in Insights, the owner's page.
- Member: the "Welcome to the new member page" box.

### Fixed
- The progress bar on the contribution card on admin Home now shows.

### Notes
- Server unchanged apart from the screen names counted for Insights (More and member Help are counted; the removed screens are not). The server actions for ideas (`adminIdeaAdd`, `adminIdeas`, `adminIdeaSet`), WhatsApp messages (`adminSendList`, `adminSendInvite`, `adminMarkSent`) and the weekly summary (`adminWeekly`, used by Insights) stay; nothing in the app calls the ideas or WhatsApp-messages ones now.
- New member text has isiZulu, isiXhosa, Sesotho and Setswana drafts for a first-language check.

## [2.8.1] - 2026-12-07

### Changed
- **Payment cards** name a contribution that was closed with the member kept owing: "R75 Contribution L-0001 (closed, was owing)", so admins see the old debt was paid first. New payments carry the list in their plan (`plan.closed`); older ones use the closed contributions already loaded.

## [2.8.0] - 2026-12-07

### Added
- **Robot suggestions.** When the owner asks Claude (the robot) to "read today's slips", it looks at the pictures waiting in the app from a computer and leaves what it read next to each one. There is no AI inside the app: the robot reads the pictures itself and sends back only a few checked fields. It never confirms, approves, rejects or decides anything, and it never changes what was captured or what an admin typed.
- **Payment cards** show "Robot read: R150 · 3 Dec · ref BP-0042 (high)" under the proof, and say in red when the robot's amount or BP reference is not what was captured ("Robot read R100, captured R150 — check").
- **Support requests**: the approve form fills the empty names and certificate number boxes from the death certificate the robot read ("Filled in by the robot — check it against the certificate"), and says whether the ID number you type is the one the robot read ("Robot read ID ending 1234 — matches the ID typed here", or in red when it does not). After a first approval it compares with the ID on the request. A different date of death or certificate number is shown in red. The full ID number is still never kept: only its last 4 digits and a scrambled copy, as when approving.
- **Doubles**: a pair can show "Robot's note (advice only)" with its view (probably the same money, probably both real, or not sure). The pair stays on the list and the payment stays held until an admin decides, as before.
- `tools/money/robot.mjs queue`, `suggest` and `note` for the robot, and the "read today's slips" steps in the bank statement guide.

### Notes
- Members never see what the robot read. Every robot call is kept in the robot's call list and the log, as before.
- Admin-only text: no new member page text in this release.

## [2.7.0] - 2026-12-07

### Added
- **Hard stops on a support request.** These can never be approved: support was on hold on the date of death, the death was before the person was on the family list, the death was before the group went live, or the joining fee is not paid. The server checks them again at the moment of approving, as the member's record is then (fix the record first if it is wrong).
- **Any other ✗ needs two admins.** When a request has any other warning, the first full admin types the ID number, the names and the certificate number, and writes why they approve it anyway. It then waits: a different full admin checks every ✗ and approves it to open the contribution (or marks it disputed or rejected). Both names are kept on the request and in the log. A request with no ✗ is approved by one full admin, as before.
- **The death certificate number** is now typed when approving, and the same certificate number (like the same ID number) can never be used on two requests.
- **New ✗ checks:** a name changed on the family list ("Fix spelling") less than 90 days before the death (the old name is shown), and the same names and surname on another membership (another member's family list, or another main member). Fix spelling now keeps the old name and when it was changed.

### Notes
- Already in place and unchanged: a death certificate picture is needed to report a death; a person added to the list less than 90 days before the death and the same certificate file on two requests are ✗.
- The "Claimant cellphone differs" ✗ also needs the second admin.

## [2.6.2] - 2026-12-07

### Fixed
- **Undo works on older confirmed payments.** Payments confirmed before the app kept where each payment's money went could not be undone ("Undo it by hand"), so some possible doubles on the Doubles page could not be dealt with. Undo now works out where the money went from the member's record and her other payments, when that is certain: the contribution is marked paid on her (not from credit), no other payment of hers is for the same contribution, and the amount covers it (more than R5 over became credit). As before, Undo first shows what she will owe again and what credit comes off. The joining fee, part payments and anything not certain still say "Undo it by hand".

## [2.6.1] - 2026-12-07

### Added
- **Claude (the robot) can run the money check** after it checks a bank statement: it marks the payments it found on the statement as seen, and saves the statement lines it matched as dealt with. Notes only: nothing about the money changes. It never replaces a mark or a line a person already saved (those are skipped), and it can never take a line back off the list.
- Payments Claude marked as in the bank are left out of To do's "Confirm the N on the statement": a person opens each one, checks the proof and confirms it. The card says "Matched by Claude".
- `tools/money/robot.mjs seen` and `robot.mjs settle` for the two steps.

## [2.6.0] - 2026-12-06

### Added
- **One admin, one decision.** Opening a payment to decide it makes it yours for 10 minutes. On a laptop that is the payment shown on the right; on a phone it is the moment you touch its card (the proof, Read the proof, Reject or the slide). Another admin sees "... is checking this" with the time, and cannot confirm or reject it until the 10 minutes are up; then they can take it over by opening it. The owner (super admin) can take a payment over at any time with **Take it over**, and must say why. Every take-over is in the log ("Took over a payment"). Moving to another payment on a laptop gives the last one back.
- **A possible double must be decided before Confirm.** The server now refuses Confirm while the payment may be the same money as an earlier one: the same member and amount within 2 days (or the same paid date), the same proof file, or the same slip (also on another member's payment). The payment card says "Held" with an **Open Doubles** button instead of the slide. On the Doubles page, choose "Both are real", or reject or undo one; then confirm. The earlier payment of a pair is never held back by a later one.
- **A second payment that becomes paid ahead needs proof.** When a member pays about the same amount again within 3 days and it would become money paid ahead, "Both are real" needs a reason and the bank statement line of the second payment (date, amount and reference). The line is kept with the decision and in the log. A similar-looking slip picture on its own never holds a payment back.
- **Members are never refused.** A member's own upload that looks like a double is saved as always, and held until an admin decides on the Doubles page. In My payments it shows "Being checked with your other payment", with a line saying they do not need to send it again.

### Changed
- The Doubles page lists pairs across members when they share a proof file or slip (one slip for two members), shows which payment each pair is holding back first, and shows the bank line in Done.
- Recording a payment that would be paid ahead within 3 days of about the same amount now asks "Same money?" first, as other possible doubles do; "Save anyway" saves it held.
- Claude (the robot) is unchanged: it cannot confirm, claim or take over a payment, or decide a double. What it records is held by the same rules and still counts as the owner's, so a different admin confirms it.

### Notes
- New member page text ("Being checked with your other payment" and the line under it) in isiZulu, isiXhosa, Sesotho and Setswana is a draft and needs checking by first-language speakers.
- Payments decided before this release are unchanged; only waiting payments can be held.

## [2.5.1] - 2026-12-06

### Changed
- Claude (the robot) can now add the bank statement picture as proof to a payment that another admin already confirmed, when that payment has no proof yet. Before, it could only do this while the payment was waiting for a check, so payments confirmed before the picture was attached stayed without one. On a confirmed payment only the picture is added: the payment, holds and credit stay exactly as they are. The log says "Added the proof of a payment (confirmed)".
- Claude still never replaces or removes a proof, never touches a rejected or undone payment, and never confirms or rejects. A picture that is already the proof of another payment is refused, with a clear message. Admins add proofs as before.

## [2.5.0] - 2026-12-06

### Added
- Super admin (the owner; switched on in the database, there is no button for it). On a member's page, a "Super admin" section:
  - **View as the member:** opens the member page in a new tab exactly as the member sees it (holds, credit, payments, notices), for 30 minutes, with a red bar "Viewing as BP-xxxx (read only)". Nothing can be changed from it: the page and the server both refuse. Every open is in the log.
  - **Fix a payment**, always with a reason that goes in the log: correct the paid date, add or replace the proof (even after it was confirmed; the old proof is kept), move its bank statement line to the right payment, re-open a rejected payment so it waits in To do again, or undo a confirmed payment (as Possible doubles does).
  - The two-admin rule stays: nobody confirms a payment they recorded or re-opened, the super admin included. Payout rules are unchanged.
- Claude can help with the bank statement from a computer, with its own secret key (only a scrambled copy of the key is kept on the server). It shows as "Claude for" and the owner's first name in payments and the log. It can read what a full admin reads, record payments from the bank statement and add a statement picture as proof. It can never confirm or reject a payment, pay out, or change members or admins. What it records, and any proof it adds, counts as done by the owner it works for, so a different admin must confirm it. Every call it makes is kept, at most 300 an hour.

### Notes
- New member page text ("Viewing as ... (read only)", "Stop viewing") in isiZulu, isiXhosa, Sesotho and Setswana is a draft and needs checking by first-language speakers. Only admins see it.

## [2.4.0] - 2026-12-05

### Added
- Members can change their own secret code under My details. They type the current code, then the new one twice. Codes that are easy to guess are refused: one digit repeated, digits in a row such as 1234, or the end of their own cellphone number. Wrong current codes count like wrong sign-in tries. Other phones still signed in with the old code are signed out; the phone being used stays signed in. The change is recorded in the log as "Member changed their secret code" (the code is never recorded).
- A warm welcome on the member Home page after sign-in: "Welcome, {name}", with a thank-you. It can be closed, and it shows again the next time the member signs in. Translated into isiZulu, isiXhosa, Sesotho and Setswana (drafts, to be read by first-language speakers).

## [2.3.0] - 2026-12-05

### Added
- Money check: lines that are in the bank but not in the app, where the member is known, now have a **Record** button. This includes lines that show only the member's name, such as "T Duka". It shows what the member owes and where the money goes before saving. Lines with odd amounts have the button too.
- Money check: **Record all** records every such line in one go, each for what the member owes (oldest first) with the rest paid ahead. Lines that look like a payment already in the app are skipped and say why.
- Either way, a different admin confirms each payment in To do. The payment says whether the member was found by their BP number or only by their name.

### Fixed
- Admin home: the "Next thing to do" button and the first card under it no longer touch.

## [2.2.3] - 2026-12-04

### Fixed
- A proof shared from WhatsApp into the app (admin and member) could be lost on the way, so the admin had to choose it again. A new version of the app cleared the shared proof while the app was opening. It is now kept until it is used. If a share still arrives without the proof, Record proofs says so.

### Changed
- Record proofs: the reference read from the slip (a BP number or a name) goes into the member search, so the member is one tap away. The search also finds references with an initial and a surname, such as "N Dube".
- The large "Open Admin in Chrome" card on Home and Record proofs (2.2.2) is gone, because sharing works from the Samsung browser too. On the Samsung browser, Repair tools has an "Open Admin in Chrome" button instead.

## [2.2.2] - 2026-12-04

### Fixed
- Samsung phones: Admin did not show in WhatsApp's Share list when it was opened or added from Samsung Internet (the Samsung browser). Admin now says so on Home and on Record proofs, with a button that opens it in Chrome and the steps to add it to the home screen from there.

## [2.2.1] - 2026-12-04

### Added
- Bring back a member who left: on the member's page, any full admin types why they are coming back. They keep their BP number, family list and history. Every contribution they missed while away (and the one they were removed for) is added to what they owe, and support stays on hold until it is all paid. The member page shows when they came back.
- A death report within 3 months of a member coming back gets a warning for the admins.

## [2.2.0] - 2026-12-04

Fraud and mistake checks, an easier member page, and three admin jobs: deleting old death certificates, giving back credit after leaving, and checking that bank statements carry on.

### Added
- Changes to who controls the money wait 48 hours. Adding an admin, making an admin full, or changing who approves payouts shows on Home for every full admin. Any full admin can stop it; a second owner can make it at once. Payouts are paused while a change waits. Removing an admin or making one limited is still immediate, and the first list of payout approvers is set at once.
- Payout warnings for every approver: the payee is not the claimant, the member or the next of kin; the payee has an admin's name; the bank account was used on another request.
- Proof of payment warnings: saved with editing software, paid into an account that is not the society's, dated before the contribution opened, or a picture that looks like another payment's slip (cropped or screenshotted again).
- Support request warnings: the age on the ID number does not fit the relationship, the ID number is the main member's own, the person was added to the family list shortly before the death, or the certificate file was used before. These need "I checked with the member" before approval.
- Home (full admins): confirmed payments not found on a saved bank statement, with how many each admin confirmed; members who may be the same person (same ID number, or same names), with "Not the same"; payouts through an admin with no proof after 7 days; certificates due to be deleted.
- Home: "Next thing to do" opens the first waiting item, money first.
- Members can save their ID number (optional). Only a scrambled copy and the last 4 digits are kept. Admins can save it on the member page too.
- Member page: "Bigger writing" makes the words and buttons bigger on that phone.
- Member page: a payment sent with no signal is saved on the phone and sent when the signal is back.
- Death certificates can be deleted a set time after the family is paid (6 to 60 months, chosen by the owner under Admins). It is off until the owner chooses.
- Credit of a member who left can be given back: one full admin fills it in, a different one pays it and records the bank reference. It shows in the money ledger.
- Money check: "Save this check" keeps the statement's dates and balances, and warns when the next statement does not carry on (a different opening balance, or days missing).

### Notes
- New member text in isiZulu, isiXhosa, Sesotho and Setswana is a draft and needs checking by first-language speakers.

## [2.1.2] - 2026-12-04

Loose ends from the 2.0 design review.

### Fixed
- Pay screen: the "Waiting for an admin to check" note is translated again (2.1.1 had split it, so only the English showed), and payment numbers still do not break at the dash. The second "support is on hold" message is translated too.
- Admin Home on a small phone (320px): the count on a tile sits on the corner of its icon, not on the words.
- Admin Home: when only "Active members" is shown beside the charts, it takes the full width instead of leaving a gap.
- Admin Home: "Possible doubles" has its own icon; it shared one with "Credit changes".

### Changed
- Corner rounding uses the three shared sizes (small, medium, large) across both sites.
- The offline bar and the "something went wrong" note take their colours from the shared theme.

## [2.1.1] - 2026-12-04

A look through every screen in Shweshwe navy, Shweshwe gold and Sunrise. Their colours are fine; three layout fixes apply in every look.

### Fixed
- Member Home: "Paid ahead" stays on one line next to "1 contribution covered" (it had split into two lines in 2.0).
- Pay screen: payment numbers such as P-0452 no longer break at the dash.
- Find a member: the search box hint fits on a phone ("Name, BP or cellphone"); the / shortcut is in its tooltip.

## [2.1.0] - 2026-12-04

The member list stays on the server. Admin phones no longer download every member's name, cellphone and payments.

### Changed
- Find a member, its filters and the Excel download, the Record proofs search, the Registration fee and No family list lists, the numbers on Home, who still owes each contribution, and the money check are now worked out on the server. Each screen gets only the members it shows.
- Record proofs: the slip is still read on the phone; only the words on it are sent to find the member, and they are not kept. The money check sends the statement's lines to compare them, and does not keep them. The screens now say so.

### Security
- Browsers can no longer read the member list (the roster) directly, even as an admin. Members never could.

## [2.0.0] - 2026-12-04

The new look. Nothing changes in how payments, family lists or support requests work.

### Changed
- A cleaner look on both sites: flat buttons, thin borders and soft shadows instead of the gold bars down the left of every tile, more even spacing, and section names written normally instead of in capitals.
- New icons (Lucide, ISC licence, kept in each page), and arrow icons on the Back buttons and tiles instead of the ‹ and › characters.
- Night sky is now a real dark look: dark page and cards, light words, gold buttons with navy words. A phone in dark mode gets it by itself, unless a look was chosen on that phone.
- Member Home: Pay a contribution across the top, My family and Report a death as two squares under it, and Other help as one list. On phones the screen is no longer inside a card, which leaves room for longer translations.
- The one-time Welcome goes away after the member's first sign-in. Notices share one style.
- Disabled buttons are grey and still readable. Under the greyed-out Join button a line says why (tick the box to agree).
- Member Home: the latest payment ("arrived and is being checked" or "confirmed") is now the second line of the status card under My account, not a separate box at the top.
- Empty states on the member site: "No payments yet" with a Pay a contribution button, and "Nothing to pay right now" with a tick, each in a soft circle.
- Admin Home: every tile has its icon, softer count badges on the tiles, no empty space under a closed More, and a clearer All done.
- Admins on a computer: the menu runs down the left side, and Members and Money tiles are even.
- Money ledger: amounts line up on the right.
- Smaller fixes from a full check: one clear focus ring in every look, file pickers and tick boxes in the main colour, the Pay tile stands out when something is owed, Pay ahead is a quieter button, long names and amounts wrap instead of spilling, notices and the Ask sheet keep an edge in Night sky, and photos are slightly dimmed at night.
- A new screen fades in gently, only when the phone allows motion; the status card on Home no longer pops on every visit.
- Count badges use the lighter logo gold, so the numbers are easier to read. Every colour pair in all four looks was checked for contrast.
- The phone's top bar uses the logo navy. Both sites keep a fresh offline copy (member cache v4, admin cache v5).

### For developers
- New colour names in theme.css for filled things (`--fill`, `--fill-ink`, …), always-dark surfaces (`--deep`, `--deep2`, `--ok-fill`), spacing (`--s1` to `--s6`), corners (`--r-s`, `--r-m`, `--r-l`) and movement (`--ease`, `--t-press`, `--t-view`).
- The screens check knows the admin side menu on computers and runs with reduced motion.
- CLAUDE.md: run only the unit tests locally; CI runs the screens and Back navigation checks.

## [1.62.0] - 2026-12-04

### Changed
- The two biggest files are split into smaller ones, with no change to what admins or members see. This makes the coming 2.0 look easier and safer to build.
  - Admin site: `web/admin/app.js` (2,170 lines) now only starts the site (sign-in, Home, the Back button, the click handler). The screens are in `state.js`, `shell.js`, `todo.js`, `todoitems.js`, `members.js`, `moneycheck.js`, `calls.js`, `more.js` and `pictures.js`. The offline helper keeps the new files (cache v4).
  - Server: `lib/admin.js` (1,264 lines) keeps sign-in and admin management and passes on the rest from `adminauth.js` (the admin check and log), `adminpay.js`, `adminfamily.js`, `admincalls.js`, `admindoubles.js` and `adminmembers.js`.

## [1.61.0] - 2026-12-04

### Added
- Statement marks in To do. "Save this check" in the money check now also marks payments that are still waiting for a check when the bank statement shows the money arrived. Their card says "✓ In the bank: seen on the statement …", Home shows how many of the payments to check are in the bank, and Payments has "Confirm the N on the statement" (with the usual 5-second undo; cash an admin recorded themselves still needs a different admin).
- A Help screen for members (Help and questions, on the start page and once signed in): the questions people ask, WhatsApp an admin, the how-to videos and the privacy notice.
- The start page: Join and Sign in as the two big buttons, and two more answers (how much the family receives, who can be on the family list).
- Find my BP number: "Sign in with it" next to the number found, with the BP number and cellphone filled in.
- My family, when family lists are closed: a WhatsApp an admin button.
- Family changes in To do show "List after: N of 14".
- A filter on the activity log: words (a BP number, a payment number, an action) and which admin.

### Changed
- Home shows only the contributions still running. Once a contribution's due date has passed, it is no longer on Home; it stays under Contributions, where the members who still owe it are followed up.
- A paused member's "Pay now" card shows the registration fee and the contributions they owe, with the total, instead of only the fee.
- On a phone, opening a payment's proof (or reading it) tells the other admins "… is checking this", as it already did on a laptop.
- The figures on the start page are written with a space (R15 000).

## [1.60.0] - 2026-12-03

### Added
- The same slip on two payments, whoever they are for. When "Read the proof" reads a slip (amount, date and time to the minute) and another payment's slip shows the same, the payment says "Same slip as P-…" for the admin who confirms it, and the admin sees it straight away. This catches a slip saved again as a new picture, or sent to two admins, or filed under the wrong member.
- Payouts: when the bank account is changed after it was first filled in, every approver sees the old account and who changed it, in red, until the payout is paid. The change is also in the admin log.

### Changed
- Recording from the bank statement now asks "Save it anyway?" when the member already has a payment of the same amount from the last 2 days (for example their own slip). Before, it saved without asking; that is how a statement line and the member's slip were both counted.
- The same statement line is recognised by its date and amounts (money in and the balance after it), so a second download of the statement where the description is cut at a different place no longer records it twice.
- A member sending the same file again is told they already sent it. The same file on another member's payment is flagged for the admin who confirms it.
- "Save anyway" after a duplicate warning is now noted on the payment ("Saved anyway by … after the warning: …"), so the admin who confirms it sees it, and it is in the admin log.
- Payouts: the admin who filled in the payout can't also record it as paid; a different full admin does.

## [1.59.2] - 2026-12-03

### Added
- Proof after the fact on possible doubles. In To do, Doubles, each pair under Done has Add proof (Replace proof once there is one): a photo or PDF, such as the bank statement lines. For an undone pair it is also kept on the undone payment. It is stored with the payments, so only full admins can open it, and adding or replacing it is logged.

## [1.59.1] - 2026-12-03

### Added
- How-to video "Undo a payment recorded twice" (71 s, Leah's voice): the Doubles tab, both payments side by side, Undo with the reason, and Both are real.

### Fixed
- Lists and totals that read a whole collection (payments, members, the money record, messages, the log and others) stopped at the first 1000 records. With 569 payments this had not happened yet, but it would have from the 1000th payment: the money figures, the doubles list and the money record check would quietly have left later payments out. They now read up to 5000, the most the database gives in one read.
- When a read comes back full (1000 or 5000 records), the server now writes an error to its log saying that later records were left out, so it can't happen quietly. Reading past 5000 will need reading in pages; that is not needed for years at the current pace.

## [1.59.0] - 2026-12-03

### Added
- A Doubles tab in To do (full admins). It lists every pair of payments that may be the same money: the same member and amount within 2 days, or paid on the same date, worked out from all payments so older pairs show too. Each pair shows both payments side by side (who recorded it, when, what it was for), says when both have exactly the same proof file, and has Open proof for each. Home shows "Possible doubles" while any are waiting.
- Undo a payment. On a pair, "Undo P-0492" first says what changes ("R75 comes out of the money record. BP-…'s credit goes down by R75. BP-… will owe L-0002 again"), then asks why, and takes a screenshot of the bank lines if there is one. One admin is enough. The member's credit goes down; a contribution that the undone credit had already paid is owed again; the money record keeps the payment's entry and adds one taking it back out (pay-P-0492-undo). The payment shows as Undone on the member page.
- "Both are real" takes a pair off the list, with a note. Pairs dealt with are listed under Done, with who decided, why and any screenshot.

### Changed
- An undone payment no longer counts as a possible double or as the same proof used before.
- The money check expects an undone payment's entry and the entry taking it back out.
- Laptop and phone payment cards keep under 700px with the fonts used in CI (smaller proof preview); a full artifact store no longer fails CI.

## [1.58.0] - 2026-12-03

### Added
- Possible doubles are flagged. When the same member has another payment of the same amount received within 2 days, or paid on the same date (a member's upload and an admin's entry, or two admins recording the same slip), the admin recording it is asked "Possible duplicate: BP-… already has P-… for R75 (from the member, 4 h ago). Same slip?" with Save anyway. The match is kept on the payment, and the confirm card shows "Possible double of P-0527" with a button to open that payment's proof. Member uploads are never refused for it; the confirming admin sees the flag. Rejected payments are not counted.
- The slip is checked against the payment. On the confirm card the proof is read by itself, one card at a time (no tap needed), and the reading is saved for the other admins; a reading saved earlier (for example in Record proofs) is shown straight away. When the amount on the slip is not the payment's, the card says "Slip shows R75, payment is R150." (or "(part of it?)" when one slip was split into several payments). In Record proofs, typing an amount or date that is not on the slip shows a warning, and Save asks "Save anyway?".

### Changed
- "Read from the proof" is one line on the card ("Slip: ✗ R75 · ✓ 25 Nov 2026 · ? reference"); tap it for the full reading. The card stays under 700px.
- The old duplicate check (same member, amount, paid-on date and contribution) is replaced by the possible-double check above, which also catches a different date within 2 days and a different contribution.

## [1.57.2] - 2026-12-03

### Fixed
- A slip shared from WhatsApp into the admin app is no longer lost when the admin has to sign in with Google first. Google sign-in came back to the app without the "shared" mark, so the app opened Home and the slip stayed waiting on the phone. The app now opens Record proofs with the slip after any sign-in when one is waiting.

### Added
- How-to video "Record a proof on Samsung or Huawei" (68 s, Leah's voice): on phones where Admin is not in WhatsApp's Share list, save the slip from WhatsApp, then choose it in Record proofs. It ends with how to install Admin from Chrome so it appears in the Share list.
- Record proofs says what to do when Admin is not in WhatsApp's Share list (Samsung Internet, Huawei, iPhone): save the slip, then choose it.

### Changed
- How-to videos stop just after the last step, without the few still seconds at the end.

## [1.57.1] - 2026-12-03

### Changed
- The how-to video "Record a proof from WhatsApp" now starts in a WhatsApp chat on Android: open the member's slip, tap Share, choose the Admin app, and Record proofs opens with the slip read and the member suggested. Read aloud by Leah, like the other videos (75 s).
- How-to videos can be voiced from a cloud session: `tests/demos/edge-tts-ca.py` lets the voice tool trust the session's proxy certificate.

## [1.57.0] - 2026-12-03

### Added
- "Record proofs" starts from the slip. Share a proof of payment from WhatsApp into the admin app, or choose it on the screen: the app reads it on the phone (as "Read the proof" does) and shows the amount, date and reference it found. It suggests the member from the BP number, a cellphone number (also written with spaces or +27), name and surname, or initial and surname ("L Zulu", "Zulu L") on the slip, and asks "Is this the same person?". "Yes" opens the record form with the slip attached and the amount and date filled in, to check against the picture. "Not them?" searches as before, and "Close this slip" drops a slip that is not a payment to the society or not from a member (nothing is saved). Members who left are never suggested, and the society's own name is ignored. What was read is kept on the payment for the money check. A different admin still confirms every payment.
- How-to video "Record a proof from WhatsApp" (captions only for now).

### Changed
- The record form says "The proof is attached" for any slip, not only one shared from WhatsApp.

## [1.56.0] - 2026-12-03

### Changed
- Money a member has already paid is no longer refused for the credit limit. When a payment leaves more credit than the usual 6 contributions ahead (for example R500 paid when only R450 fits), the whole amount is recorded and the extra is kept as their credit, instead of "Too much … Record less and give the rest back". This applies to "Record a payment" and to proofs members send. The record form shows the extra in grey, and the confirm card has a note ("R50 more than the usual limit of 6 contributions ahead (R450): kept as credit anyway"). Choosing "Contributions ahead" and the quick amounts still offer at most 6.

## [1.55.0] - 2026-12-02

### Added
- Closing a contribution that members still owe is now safe. "Close" lists every active member who has not paid it (credit pays first) and the admin chooses for each: "Keep owing" (the default: it stays on their account, with their hold, and they can still pay it on the pay page; paying it lifts the hold) or "Remove (rule 7.2)" (marked as left, with the reason kept on record). It will not close until every member has a choice, and a member with a payment for it waiting for a check cannot be removed. The closed card shows how many were kept owing and removed, and who still owes it.

### Changed
- "Read the proof" is a full-size button like the others.
- A member who joins after a contribution is due does not owe it. They are not put on hold for it, it is not in what they owe (member pay page, "Record a payment", reminders and counts), their credit is not used for it, and it is not listed when it closes. Members who joined after it opened but before it was due still owe it. Late joiners who already paid it keep it as paid.

## [1.54.1] - 2026-12-02

### Changed
- Money a member paid is always recorded as a payment, never added as credit. "Add credit" is gone: "Credit (correct)" on the member page now has a "Record it as a payment" button (paid ahead, paid twice, or more than was recorded), so the proof is attached, a different admin confirms it, and it goes into the money ledger as a payment; any extra becomes their credit. Credit changes are only for taking off credit added by mistake, and still need a second admin. Credit that admins added earlier is unchanged.

## [1.54.0] - 2026-12-02

### Added
- Add proof to a waiting payment: a payment with no proof (recorded from the bank statement, or sent without one) shows "Add proof" on its card. A full admin attaches a photo or PDF, for example a picture of the bank statement line; it is saved with the payment, the card says who added it, and the confirming admin sees it like any other proof. Only while the payment waits for a check; the same proof used on another payment is caught (with "Save anyway"); every upload is logged.

## [1.53.2] - 2026-12-02

### Fixed
- Money check: a statement line is now remembered by its date, amounts and running balance only. Each bank export can cut a long description at a different place ("Tongaat Main 2nd" one day, "Tongaat Main" the next), which would have brought saved lines back as new.

## [1.53.1] - 2026-12-02

### Changed
- When more than one contribution is open, members know which one their money pays (it always pays the oldest first):
  - The pay page names each contribution after the person who passed away ("✓ R75 for the late … (L-0001)", "… The late … (L-0002): not paid yet"), and says "Your payment pays these in the order listed, from the top", in all five languages.
  - The Remind message to a member who owes more than one lists each contribution with the name, the total, and that a payment pays the oldest first (and that support is on hold until it is paid, for members on hold).
  - The group message for a new contribution tells members who have not paid an older one that they now owe both, and that a payment pays the oldest first.

## [1.53.0] - 2026-12-02

### Added
- Admins: "Make a thank-you picture" on a contribution, next to "Make a progress picture" (and once the family is paid). It thanks the members in the society's look: "Siyabonga. Thank you, Busizwe Phuthuma family", the amount in support of the family (never more than the payout limit), and thanks for every contribution and every effort to pay. The name, the amount, "Our first official support payment" (ticked for the society's first contribution) and who it is from can be changed before sharing. Nothing is saved.
- Paying a family through an admin: in "Pay the family", choose "Straight from the society's account" or "Through <admin>", with that admin's bank fees (R50 by default). Only the admins are on the society's bank profile, so members never see its balance. Once everyone has approved, the button says "The society has paid <admin>" and the amount to pay includes the fees; the fees go into the money ledger next to the payout, and the ledger check expects them.
- The proof that the family was paid: once a contribution's family is paid, an admin uploads the proof (a photo or PDF, from the bank or from the admin who paid). It is kept with the request and the contribution, anyone can open it with "View", and until then the contribution says it is waiting for the proof. Every upload is logged.

### Changed
- The thank-you note to the group no longer says how much was collected in total, only what the family received (at most the payout limit).

## [1.52.0] - 2026-12-01

### Added
- Money check remembers what is dealt with. "Save this check" keeps the matched statement lines (and marks their payments as seen), and "Dealt with…" saves a short note on any line or app payment, for example "BP-… extra R125, kept by the fund". These are not shown as problems again; they are listed under "Dealt with before", where a saved line can be put back on the list.
- A new group, "In the bank, waiting for a check", lists bank lines that match a payment still waiting for a second admin, so it can be confirmed.
- Suggested pairs: a bank line with no name or someone else's name shows "Could be" payments that have no bank line yet, of a similar amount on the same or the next day. Best first: exact amount, same day, cash deposit with cash deposit, and the order of the proof times within the day (the statement has no times). "Yes, this is it" saves the pair.
- Record a payment has an optional box, "Name on the bank statement", for when the reference is not the member's (for example a relative paid). The money check then matches that line straight away, and the confirm card shows it.
- "Read the proof" also finds the time and the reference the payer typed, and keeps them on the payment, so the money check can match a line in someone else's name by that reference and order payments within a day.

### Changed
- Better matching:
  - R5 either way counts as the same payment (an R70 deposit for R75, or R70 for the R65 registration fee).
  - When amounts are equally close, the closest date wins.
  - Two bank lines can be one payment (R65 + R10 for R75), and one bank line can be up to four payments of the same member.
  - A first initial picks the member ("Z Ndlela" is Zamandlela, not Mabusi). A name shared by members with no initial is listed as "More than one member has this name" instead of being guessed.

## [1.51.1] - 2026-12-01

### Added
- Members on hold see it on the pay page too, in the same red box as on the home page (the family page box is red now as well): "Your family's support is on hold because a contribution is not paid yet. Pay it to switch your support back on." If they have already sent the payment, it says support switches back on when an admin confirms it. In isiZulu, isiXhosa, Sesotho and Setswana too.

## [1.51.0] - 2026-12-01

### Added
- Members: "Pay a contribution" now asks how much you paid. The order is: what you owe (a list and the total), the account to pay into with your reference, how much you paid (quick buttons such as "What you owe R140", "+1 ahead R215", or "1 ahead" to "6 ahead" when nothing is owed, and a box you can type over), then how, the date and the proof. Lines show in your language what the amount pays: registration first, then the oldest contribution, then the rest kept for your next contributions.
- Payment history says "An admin recorded it for you" on payments an admin recorded.
- isiZulu, isiXhosa, Sesotho and Setswana for all new text.

### Changed
- The tick boxes and the "Pay ahead" dropdown are gone from the member page. The server works out what the amount is for (everything owed, oldest first; with nothing owed, paid ahead), stores the split, and refuses an amount that would take a member past 6 contributions of credit.
- The "6 in advance" count is only used when items are chosen by hand; otherwise the credit limit in rand decides.
- `money.js` (where a payment's money goes) is now the same file on both sites, checked by the tests and CI.
- How-to video "Pay and send proof" updated.

## [1.50.0] - 2026-12-01

### Added
- Admins: "Record a payment" now starts with the amount. Pick the member, tap a quick amount ("What's owed R140", "+1 ahead R215" …, or "1 ahead" to "6 ahead" when nothing is owed) or type what they paid, and the form shows in plain lines where the money goes: registration first, then the oldest contribution, then the rest kept as credit. R5 either way counts as paid; more than R5 short stays unpaid until topped up.
- The same form is used in all four places that record money: Record proofs (Money tab, which now also includes the registration fee), the member page (now near the top), "Record for BP" on the bank statement (now with a preview before saving) and unlinked deposits (type the BP number, see what they owe; the "REG or ADV2" box is gone).
- Bank statement: lines with a member's BP number now show for any amount (for example R140 for registration and a contribution), not only whole contributions or the registration fee.
- A small "Change what it's for" link lets an admin choose the items when a member asked for something else. The ticks and the "paid ahead" dropdown are gone.
- Confirm card: shows where the money goes, and who recorded it and from what (bank statement, unlinked deposit, the member's proof, or cash given to them).
- Server: a new call says what a member owes right now (with part payments, leaving out items waiting for a check), so the forms never work it out themselves.

### Changed
- A payment recorded with nothing chosen is for everything owed (oldest contribution first); with nothing owed it is paid ahead. A payment that would take a member over 6 contributions of credit is refused before saving.
- Payments store where the money goes (the plan) and the recording admin's name.
- Progress picture: members never see more than the payout limit (R15 000). Once it is reached, the picture says "Together we reached the full amount" and thanks everyone. Admins still see the real total, and how much is over the limit, on the screen.
- How-to video "Record a payment" updated.

## [1.49.1] - 2026-12-01

### Changed
- Members who join while a contribution is open (after the death was approved) still owe it, once their registration fee is paid. Before, they only owed contributions that opened after they joined. This counts for the 48-hour hold, the admin counts and reminders, money paid ahead and the contribution report (the "has not paid registration also paid" line no longer counts them).

## [1.49.0] - 2026-12-01

### Added
- Odd amounts: admins (and members) can record a payment that is not exactly what is due, for example R100 or R165 for a R75 contribution. When a second admin confirms it:
  - More than R5 extra becomes the member's credit (paid in advance), and credit pays open contributions by itself.
  - R5 or less either way counts as paid in full (a round-up of R5 or less is kept by the fund).
  - More than R5 short is a part payment: the contribution stays unpaid (and any hold stays) until it is topped up. The member, the member page and the record forms show only the rest as still to pay.
- The payment card says what will happen to an odd amount, the record forms show it as you type the amount, and the thank-you WhatsApp says what is still to pay or kept as credit.
- Members: payment history shows "R… still to pay" or "R… kept as credit" on an odd payment.

### Changed
- Recording from the bank statement or a deposit now uses everything the member owes for any amount (before, only when the amount matched exactly); with nothing owed, an odd amount is kept as money paid in advance.
- Ledger: a confirmed payment's parts come from where the money actually went (contributions, paid ahead, round-up).

## [1.48.6] - 2026-12-01

### Added
- Members: an "Add to home screen" tile under Other help, there until the app is on the home screen. The phone's own offer only appears sometimes (Chrome decides, hides it for a while after it is closed, and iPhones never show it), so the option seemed to have gone. The tile opens Chrome's prompt when it can, or shows the steps for the phone (Chrome menu, or the iPhone Share button).

## [1.48.5] - 2026-12-01

### Added
- Money ledger (owner): "Money added as credit" finds the money admins added straight onto members' credit before 1.48.4 (advance payments, and payments that were more than recorded), so it never came into the ledger. The owner unticks any that are not real money in, then adds the rest once (type ADD). They count as paid ahead or paid more; running it again adds nothing twice.

## [1.48.4] - 2026-12-01

### Changed
- Credit changes need a second admin: "Add credit" (admins, member page) now asks; a different full admin confirms it in To do, Credit (or turns it down with a reason). Home shows "Credit changes".
- Adding credit needs one of the member's confirmed payment numbers (for example "paid R130 for the R65 registration"). Money a member paid ahead is recorded with "Record a payment" (paid in advance), so the proof is checked and it goes into the money ledger.
- Credit cannot be taken off while the member owes an open contribution: credit pays open contributions by itself (since 1.48.2).

## [1.48.3] - 2026-12-01

### Changed
- Contributions paid from money paid ahead now show with the payments: members see them in My payments ("Contribution L-0001 · Paid from money paid ahead"), admins in the member's Payments list ("Paid from credit"). The paid-ahead list says "Used for contribution L-0001".

## [1.48.2] - 2026-12-01

### Fixed
- Credit (money paid ahead) now pays an open contribution whenever it covers it: when an admin adds credit, and before anyone is put on hold. Before, credit an admin added with "Add credit" only paid contributions that opened later, so members with enough credit still showed as owing L-0001 and would have gone on hold.
- Credit only pays contributions the member owes: while the registration fee is in use, a member who has not paid it keeps their credit (as in the 48-hour rule since 1.48.1). The same rule now applies when a confirmed "paid in advance" payment pays an open contribution.

## [1.48.1] - 2026-11-30

### Fixed
- The 48-hour hold now follows the same rule as the admins' counts and reminders: only members who have paid the registration fee (and joined before the contribution opened) owe a contribution, so only they can be put on hold for not paying it. Before, a member who had not paid registration could be put on hold for a contribution they did not owe.
- Death reports from a member who is not on the main list (for example on the waiting list) now show a warning for the admin.
- Members on hold were told "You are fully active. Your family is supported." at the top of their account; it now says their family's support is on hold.
- Monthly report (admins): "Paid out" counted the R15 000 limit for every paid claim instead of what the family was actually paid, so paid out and the balance were wrong.

## [1.48.0] - 2026-11-30

### Added
- How-to videos now have an English voice (Leah, South African English) reading each step, as well as the captions. Each is under a minute (180 to 400 KB).
- Read the proof (admins, To do, Payments): "Read the proof" on a payment finds the amount, the BP reference and the date on the proof of payment and shows each as the same as the payment, different, or not found. Text PDFs from banking apps are read directly; photos and screenshots with text recognition. It only helps the check: the admin still looks at the proof and confirms or rejects.
- The reading happens on the admin's own device; the proof is not sent anywhere. The two libraries (pdf.js and tesseract.js, Apache-2.0) are kept on the admin site and load only the first time "Read the proof" is used (about 9 MB).

## [1.47.0] - 2026-11-30

### Added
- Death notice picture (admins): on an approved support request, "Make a death notice picture". Choose who passed away: someone on the member's family list (the usual case) or the member; the sentence changes to match. The name, dates, member and "Our thoughts are with …" line are filled in and can be changed; the date of birth is optional. Share it on WhatsApp from the phone (on a computer it is downloaded).
- Contribution progress picture (admins): on an open contribution, "Make a progress picture" with what has been collected so far, the R15 000 limit, the due date, the amount each and how to pay.
- Both pictures are drawn on the admin's phone from the society's colours and logo (1080 x 1350); nothing is sent to a server or saved.

## [1.46.0] - 2026-11-30

### Added
- How-to videos. Members: "How-to videos" on the start page (join, sign in, pay and send proof, add your family, report a death). Admins: More, How-to videos (check a payment, record cash, approve a family change, send a new code, pay a family). Each is 15 to 35 seconds and 80 to 250 KB, and loads only when tapped.
- The videos are made from the made-up data of the screens check by `tests/demos/record.cjs`, so no real member appears; rerun it after a screen changes.

## [1.45.0] - 2026-11-30

### Changed
- Joining online: the new member's secret code is shown on the screen straight away, with a button to save it on their own WhatsApp and a button to open their account. No admin has to send a code first. Cover still starts only when an admin confirms the joining fee and its proof of payment.
- Joining again with the same cellphone and surname gives only the BP number, never a code, so nobody can take over a member's account by joining.
- Members who joined online with the code on screen are no longer on the admins' invite list.

### Added
- When the main list is full, the join page says so before the form, shows the person's number on the waiting list, and the button reads "Add me to the waiting list". After joining it shows their place on the list.

## [1.44.0] - 2026-11-30

### Added
- Admins on a laptop (wide screen), To do, Payments: the list of payments on the left and the chosen payment with its proof on the right. Click a payment or use the arrow keys to move; C confirms and R rejects the payment shown (Z undoes, as before). Showing a payment marks it as being checked, so other admins see who has it.

## [1.43.1] - 2026-11-30

### Changed
- Admins, To do: the "… is checking this" note on a payment now appears and goes away by itself within a minute, without leaving the screen.

## [1.43.0] - 2026-11-30

### Added
- Money ledger (admins, Money on Home): every rand that came into the fund or went out, never changed or deleted. Shows the balance, the money held for members who paid ahead, where the money came from (joining fees, contributions, paid ahead) and went (families, costs), a check that every confirmed payment and payout is in it, every entry, and a download for Excel.
- Other money in or out (costs, bank charges, corrections): one admin records it, a different admin confirms it before it counts.
- Owners add the money from before the ledger once, with a check of the figures first.
- Paying a family now takes three steps: one admin fills in the amount and the account; every approver the owner chose approves it (changing it starts the approvals again); then the money is paid at the bank and the reference recorded. Owners choose the approvers under Admins and PINs.

### Changed
- A request that has been paid can no longer be changed to another status.
- Saving: when one part of a change could not be saved, none of it is saved (before, the earlier parts could stay saved).

## [1.41.0] - 2026-11-30

### Added
- Members: "My details" screen (tap your BP number at the top, or the tile under Other help): your BP number, name and cellphone, the colours for this phone, the language (when switched on), the privacy notice and Sign out, all in one place.
- Members: "My payments" screen with every payment, newest first, and what is paid ahead. Opened from Home, the Pay screen and the Other help tile.

### Changed
- Report a death now goes in three clear steps with a progress bar: who passed away (tap a name from your family list), the date and the death certificate, then check and send.
- Home no longer has the "Colours" fold-out or the payment lists; they moved to My details and My payments. The header button shows your BP number instead of "Sign out".
- New texts have draft isiZulu, isiXhosa, Sesotho and Setswana translations (a fluent speaker still needs to check them).

## [1.40.0] - 2026-11-30

### Changed
- Every card, box, button and message now follows the chosen look on both sites. All colours are named once in `theme.css` (with values per look); the `style.css` files use only those names.
- The style files are tidied: each rule is written once instead of being overridden two or three times further down.
- Admins: "Colours" under More is there for every admin and sets the look on their own phone. Full admins still set the group's colours there too.

### Added
- A unit test that fails if a colour code or a repeated rule creeps back into `style.css`.

## [1.39.3] - 2026-11-30

### Removed
- The short dotted bar under every page heading (added in 1.39.1): squeezed that small, the pattern looked broken.

## [1.39.2] - 2026-11-30

### Changed
- Pay, Family and Report a death: the payment reference no longer breaks across two lines, the bank details wrap instead of pushing the Copy button out, people on the family list are separate cards with the look's accent, and the cards and total bar follow the chosen look.

## [1.39.1] - 2026-11-30

### Changed
- More of the app follows the chosen look: the page background, the edge of cards and tiles, the tile accent and icon colour, the main buttons, the numbers and the heading underline now change with Shweshwe navy, Shweshwe gold, Sunrise and Night sky, on both the member and admin pages.
- The screens check can show every screen in one look (`LOOK=night`, see `tests/screens/README.md`).

### Fixed
- The browser walk-through ticks the new "I accept the rules" box on the Join screen.

## [1.39.0] - 2026-11-30

Release 2.0, step 3 (first part): the member Home.

### Changed
- Home tells a member where they stand at a glance: the status line and the "pay now" card become clear coloured cards (green when all is paid, gold when something is owed, red when paused or on hold, blue when waiting), and the account rows are separate rounded lines.

### Not done yet
- Free push notifications (needs the society's push keys set up first) and the redesigned Pay, Family, Report-a-death and Me screens: coming in the next releases.

## [1.38.0] - 2026-11-30

Release 2.0, step 2: people who are not members yet.

### Added
- A front door on the start page for people not signed in: who we are, and the four facts people ask first (the joining fee, the contribution, the most a family can receive and how many people go on a family list), taken from the society's own settings, with short answers to common questions. New public action `joinInfo` returns only those figures.
- The Join screen says what joining costs, gives the rules in four short lines and needs a tick to accept them before "Join" works. After joining, a three-step line shows where they are: Joined, Pay the joining fee, Cover starts.
- Draft translations of the new texts in isiZulu, isiXhosa, Sesotho and Setswana (a fluent speaker must check them).

### Not changed
How people join, what the server records, and when cover starts. Showing the sign-in link on screen straight away, and a waiting-list page, are left for a separate release because they change sign-in.

## [1.37.0] - 2026-11-30

First step of release 2.0: the shared design layer. Nothing about money or who can do what has changed.

### Added
- One shared look for both sites (`theme.css`, `ui.js`): every colour is taken from the logo (navy, blue, orange, gold, silver-blue, white), with four looks: Shweshwe navy (the default), Shweshwe gold, Sunrise and Night sky. The header carries the look's bead strip.
- The society chooses its default look (admins: More, Colours of the app); each member can choose their own under "Colours" on the home page (kept on that phone) or go back to the society's look.
- Drawn icons, a new loader (the logo in a ring of orange and navy beads), the self-drawing tick and counting numbers, for the redesigned screens to use. Animations switch off for people who turn them off on their phone.
- The rules "does this member owe", "is the registration fee in use or paid" and "a different admin must do the next step" now live in one place on the server (`rules.js`) and are used everywhere, with tests.

### Changed
- Existing screens take the new colours from the shared variables (no more colour codes repeated through the style sheets).
- Started splitting the big admin file: text and date formatting moved to `format.js`. The offline copy (service worker) lists the new files.
- Member text: "Colours" and "Use the group's colours" (draft translations in isiZulu, isiXhosa, Sesotho and Setswana; a fluent speaker must check them).

## [1.36.1] - 2026-11-30

### Fixed
- Privacy: members now receive only what they must pay for a contribution (who it is for, the amount, the dates and whether it is open). The amount collected, the number of contributors, what the family received, who was reminded, the bereaved member and which admin opened it are no longer sent to members' phones (they were never shown on screen, but could be seen with browser tools). Members also no longer receive the admins' email addresses with the society settings. Admins see everything as before.

## [1.36.0] - 2026-11-30

### Changed
- Contributions screen, made easier to read. Each open contribution comes first: "139 of 245 members have contributed", then short lines: paid themselves, paid from money they had paid ahead, still to pay (with amounts). Then **Money paid ahead**: how much is held for how many members, how many contributions that pays, and a short sum showing how it got there (paid ahead + extra credit added by admins - taken off - used to pay each contribution - to give back to members who left = held now), with a tick when it adds up. **Today** is one sentence at the end. Closed contributions are listed last.
- Admin Home, made shorter (by how often each card was opened). It keeps: search, Today (payments, family changes, support requests), the open contribution in one line ("L-0001 · 139 of 245 members have contributed · 106 still to pay", tap for Contributions), Members (Find, Registration fees, No family list), Money (Record proofs, Contributions, Money check) and two numbers (active members and the registration-fee ring). Add a member, Monthly report, WhatsApp messages, Weekly summary, Member notice, Listed twice, Bank deposits and Ideas moved into "More" at the bottom (nothing was removed from the app). Paused members (the same people as overdue registration fees), Places left, the members-over-time chart and the team's week card are no longer on Home.
- Screen counts now include Record proofs and Money check.
- Who owes a contribution is now the same everywhere (server and admin screens, "Still to pay", "Remind all" and the Excel download): active members who have paid the registration fee and joined before the contribution opened. Members who have not paid registration are no longer counted as owing or reminded.

## [1.35.0] - 2026-11-30

### Added
- Admin Contributions screen: **Today** (how many people contributed today: paid directly, covered from advance, and new advance paid) and the **Advance pot** (still held for members, in whole contributions and leftover rands, received, used on contributions, and credit to return to members who left), with the names of who holds advance. Each contribution card now shows paid directly, covered from advance, and everyone who contributed, with the amounts.
- Money check: the contribution money in the bank is shown as paid directly + advance received + not in the app, and advance received - used = still held, with a warning when the credit records do not add up.
- Server: `adminAdvanceFigures` (full admins only); `adminMoneyFigures` also returns the advance totals.

### Changed
- When credit pays a contribution, the member's credit history now gets a dated "Used for L-0001" entry (it was only subtracted before). Earlier uses are dated from when the contribution opened or the advance was confirmed, and the day is worked out, not recorded.
- Credit held by members who have left is shown apart, as "to return", and is not counted as available advance.

## [1.34.0] - 2026-11-30

### Added
- Admin "Money check" (full admins; Home → Messages and checks). Choose the bank statement PDF (read on the phone, never saved or sent) and it shows: the balance when cover started and now; what the bank received against what the app records (registration fees, contributions, everything), including credit admins added; money out and bank charges since cover started; what each contribution call has collected and the prepaid credit still waiting. Statement lines are matched to payments by BP number or name, and what is left is grouped: in the bank but not in the app, paid twice, payer not identified, odd amounts, and in the app but not in the bank. A work list can be downloaded for Excel.
- "Mark as seen": adds a note to payments that were found on the statement (`seenOnStatement`). Nothing about the money changes.
- Server: `adminMoneyFigures` and `adminMarkSeen` (full admins only).
- Tests: the statement reading and matching (`tests/unit/reconcile.test.mjs`), the two server actions (`tests/int/money.test.mjs`), and the Money check screen with a stand-in PDF reader (`tests/screens/nav.cjs`).

### Changed
- Admin screens show the payment method "Cash to an admin" as "Sent through an admin": members send the proof or the EFT through an admin, not cash. The stored word is unchanged.

## [1.33.1] - 2026-11-30

### Fixed
- Member Back button: after signing in, Back now returns to the start page instead of the sign-in form. The sign-in and privacy steps are no longer separate history entries; the screen you reach replaces them.
- Admin: the "‹ Home" and "‹ Find" buttons always go to the screen they name.

### Added
- Back navigation check (`tests/screens/nav.cjs`), run in CI after the screens check.

## [1.33.0] - 2026-11-30

### Added
- Back button on every inner screen. Admin: "‹ Home" (or the parent screen, such as "‹ Find" on a member page) at the top of every page that had none. Member: "‹ Back" at the top of every screen except the start page; the "Back to start" link at the bottom stays.
- The phone's own Back button (and the browser Back button) now returns to the previous screen in both apps, instead of leaving the site. The on-screen Back buttons use it too.

## [1.32.1] - 2026-11-29

### Changed
- Admin member page, Credit: choosing "Take credit off" changes the button ("Take credit off", red), the labels and the hints. It shows the member's current credit, makes the reference optional, and is switched off when there is no credit to take off.
- Words that were all small letters (statuses such as "active", "pending", "to-check", roles, and "next of kin") now start with a capital letter on the admin and member pages.

## [1.32.0] - 2026-11-29

### Changed
- Paying ahead is easier to find. The pay screen shows the "pay ahead" choice openly with a plain explanation, and when nothing is owed it says "You are up to date" and offers to pay ahead. The member home shows how many contributions are already paid ahead, with a "Pay ahead" button.
- Group message and contribution reminders end with a tip about paying ahead.
- Admin Contributions screen: how many active members have a contribution paid ahead. The member list entries now carry the credit, so run "Rebuild member list" (Repair tools) once after this update.
- New member-facing text has draft translations (zu, xh, st, tn) that need a first-language check.

## [1.31.0] - 2026-11-29

### Changed
- Admin contribution reminders (single "Remind" and "Remind all"): the WhatsApp message now has the member's own payment reference and the "Pay here" link (/?go=pay), so one tap takes them to the pay screen.

## [1.30.0] - 2026-11-29

### Added
- Member pay screen: the member's own payment reference (BP number) in a large box with Copy, and a line asking them to use it. "EFT / app" is chosen by default.
- "Pay here" link (/?go=pay) in the group message for a contribution: opens the pay screen straight after signing in.
- Members can share a proof straight from the banking app or WhatsApp into the member app (Android, app on the home screen); the pay screen opens with it attached.
- Member home: the latest payment's state ("arrived and is being checked, you do not need to send it again" / "confirmed").
- Admin "Match bank statement": choose the statement PDF (read on the phone with pdf.js; nothing uploaded) as well as CSV or pasted text.
- Admin payment checking: opening a proof marks the payment "being checked" for 10 minutes; other admins see "… is checking this" and are told if someone opened it first.

### Changed
- "This is my own phone" keeps a member signed in for 6 months (was 30 days); a new secret code still ends it at once.

### Fixed
- To do: an error when leaving the page while the list was still loading.

## [1.29.0] - 2026-11-28

### Added
- Share a proof straight from WhatsApp into the admin app (Android, with the admin app on the home screen): Share → Busizwe admin opens "Record proofs" with the picture attached.
- Match bank statement: lines with a member's BP number in the reference that no waiting payment matched are listed as "Paid with a BP number, no proof sent" and can be recorded straight from the line (once per line; advance credit when nothing is owed). A different admin confirms them.
- Match bank statement: "Confirm all sure matches" confirms every sure match in one go.
- The group message for a contribution asks members to use their BP number as the payment reference.

### Changed
- Duplicate warning when recording a payment: the same proof used before (also members' own uploads), or the same member, amount and date already recorded, asks "Save it anyway?" first. A contribution the member already paid is refused.

## [1.28.1] - 2026-11-28

### Added
- Admin home → Money → "Record proofs of payment": find a member by BP number, name or cellphone, add the proof they sent on WhatsApp, save, and go straight on to the next. With no contribution open yet the payment is kept in advance and pays the next contribution automatically when the death is approved. A different admin confirms each one.

### Fixed
- An advance payment confirmed after a contribution had already opened now pays that contribution straight away (and lifts a hold for it), instead of sitting as credit while the member showed as not paid.

## [1.28.0] - 2026-11-28

### Added
- Admins can report a death for a member who cannot use the app ("Report a death" on the member page, with the certificate the family sent). The request shows who keyed it in.
- Death reports list the checks for the organiser as ✓ and ✗: on the family list since, member fully active (joining fee confirmed) before the death, died after the group went live (new setting `coverFrom`), reported within 90 days, plus the existing warnings.
- Approving needs the full names on the death certificate. If they do not match the list, the organiser must tick "Same person" after checking with the member; the list then takes the certificate's names (the old name is kept).
- Marking a death Paid shows what was collected and what the family receives (what was collected, up to the limit), needs the amount paid, and refuses more than was collected. The contribution keeps the amounts.
- Contributions: "Share with the members' group" makes the WhatsApp message (who, when, R75, due date, where to pay); after the payout, "Send the thank-you note to the group" says how much was collected and what the family received.

### Changed
- An admin can no longer remove a person with a reason that says they died ("deceased", "passed away", "ushonile" and similar); the app points to "Report a death" instead. Removed people are kept on the member's record (who, when, why) under "Removed from the list".

## [1.27.1] - 2026-11-28

### Changed
- Admin member page: "Record cash" is now "Record a payment". Admins choose how the member paid (cash given to them, EFT, or cash deposit at the bank). For EFT and cash deposits they add the proof the member sent (for example on WhatsApp), which is required and saved with the payment like a member's own upload. A different admin still confirms it, with a reminder to check it on the bank statement.

## [1.27.0] - 2026-11-28

### Added
- Payment slips archive: slips of payments confirmed or rejected more than 90 days ago move from the app's file storage to the owner's Google Drive ("Society app backups/Payment slips/<month>"), so the free storage does not fill up. The owner's nightly backup script does it after each backup (up to 200 a night) through a new owner-only `/archive` endpoint (same Google sign-in check as the backup). The app deletes its copy only after Drive reports the saved file, and the payment keeps a "View (Google Drive)" link.

## [1.26.0] - 2026-11-27

### Changed
- Member "My family" shows how many people are on the list and how many places are left (for example "13 of 14 people on your list. 1 place left."). The add form only offers as many rows as there are places, and "Add another person" hides when the list would be full.
- Member home: the "add to home screen" suggestion is now a clear card near the top ("Put this app on your home screen"), which can be closed for 30 days.

## [1.25.1] - 2026-11-27

### Changed
- Admin "Record cash": tick what the money is for (registration fee, each open contribution) instead of typing codes such as REG or L-0003. The amount fills in from what is ticked, and "Paid ahead" adds contributions in advance.

## [1.25.0] - 2026-11-27

### Added
- Admin member page: "Sign-in link" sends a one-time link on WhatsApp (works once, for 48 hours; the member types the last 4 digits of their cellphone number). The secret code does not change.
- Admin member page: "Rules and privacy" shows whether the member accepted, when and how. Admins can record a yes given on WhatsApp, in a call or in person, with the date; it is saved with the admin's name and logged.

## [1.24.1] - 2026-11-26

### Changed
- Admin "Privacy and rules" page (was "POPIA acceptance") also tracks acceptance of the updated rules: how many accepted, who still has to, what each still has to accept, and a WhatsApp reminder that mentions the rules.

## [1.24.0] - 2026-11-26

### Changed
- Rules screen simplified to what members joined for: R75 per death, up to R15,000 for the family, money left over stays in the group's account to run it and is recorded, and the note after every death. The fund, savings, setup payments, developer fee and money checker are no longer listed. The tick box reads "I have read and accept the updated rules."

## [1.23.5] - 2026-11-26

### Changed
- Rules screen: the developer's fee is paid only from the Phuthuma fund, never from members' savings (matches the carry-forward rule).

## [1.23.4] - 2026-11-26

### Changed
- Rules screen: the joining-fees point is a full sentence and no longer mentions asking to see the money report.

## [1.23.3] - 2026-11-26

### Changed
- Rules screen: money left over after the family goes to the Phuthuma fund until it holds enough for 6 months of running costs, then to members' savings.

## [1.23.2] - 2026-11-26

### Changed
- The rules on the privacy screen describe the new money split: the family first, a small part to the Phuthuma fund, and the rest saved for members, who decide what it is used for. The money report is now yearly, with a short note after every death.

## [1.23.1] - 2026-11-26

### Changed
- The rules on the privacy screen no longer show amounts for the setup payments and the app support fee. They say the details are in the money report, which any member can ask to see.

## [1.23.0] - 2026-11-26

### Added
- Members accept the group's updated rules in the app, on the same screen as the privacy notice ("Your privacy and our rules"). The screen lists the key rules and asks for a second tick. Each member's acceptance is saved with the date (member.rules: version, acceptedAt). It is switched on by setting rulesVersion on the society; until a member accepts, the app shows this screen before paying, family changes or reports, as it does for the privacy notice. Societies without rulesVersion are not affected.

## [1.22.6] - 2026-11-26

### Changed
- Member site wording: Busizwe Phuthuma is described as a bereavement support group, not a society ("Join the group", "the group's admins", "the code we sent you"). Same change in the language files, so their translations still match.

## [1.22.5] - 2026-11-26

### Fixed
- Member home, "All my payments" and "My credit": shown as a list instead of a table, so words no longer break in the middle ("Confirme d", "AMOUN T") on narrow phones or with large text. The account lines (Registration fee, Family list, Contributions) move the answer to the next line instead of overlapping when there is no room.

## [1.22.4] - 2026-11-25

### Changed
- The language picker on the member home page is hidden for now, and members always see English, while the isiZulu, isiXhosa, Sesotho and Setswana texts wait for a read-through by first-language speakers. The translations are still in the app: opening the member page with ?lang=zu (or xh, st, tn) shows that language for that visit, so reviewers can look at it. To switch the picker back on, set LANGUAGE_PICKER to true in web/member/config.js.

## [1.22.3] - 2026-11-25

### Fixed
- Test only: the member browser walk-through still expected the old "Welcome back" box on a second visit, but a member who ticked "This is my own phone" now stays signed in, as intended. The test now checks that.

## [1.22.2] - 2026-11-25

### Fixed
- Translations (isiZulu, isiXhosa, Sesotho, Setswana): a second review pass found and fixed mistakes in the first drafts, for example the word for "next of kin" in isiZulu (it meant "summer"), "Copy" in Setswana (it meant "ask"), the WhatsApp help button in all four languages (it read as "send the admin"), "We will guide you" in isiZulu (it meant "we will pay for you"), the wording for money paid ahead, and many wrong word forms and endings. About 180 texts changed. The questions the reviewers could not settle are listed in docs/TRANSLATION_REVIEW.md for a first-language speaker; the translations still need that read-through.

## [1.22.1] - 2026-11-25

### Fixed
- Making a new secret code or sending an invite failed with "Something went wrong" since 1.21.0, because the one-time sign-in link was saved at an invalid place in the database. Fixed. Until this version is live, admins can still not make new codes.

## [1.22.0] - 2026-11-25

### Added
- Languages, step 2: the text the member pages build while you use them is now translated too, in isiZulu, isiXhosa, Sesotho and Setswana: the account summary, payment and request receipts, family list messages, the "Pay now" card, the account tables, and the messages the app and the server show (for example "Please tick what you paid for" and the sign-in messages). Dates use the language's own format where the phone supports it. Relationship words picked in another language are still saved in English for the admins. Notices written by the admins and the WhatsApp messages they send stay as the admin wrote them. The translations are still first drafts that need a read-through by first-language speakers.

### Fixed
- Tapping a language no longer breaks on elements that have an accessible label, and long words in another language wrap inside the account tables instead of making them wider than the screen.
- The paused-membership message told members to open "Send a payment", which no longer exists. It now says "Pay a contribution".

## [1.21.0] - 2026-11-25

### Added
- A one-time sign-in link. The invite and new-code WhatsApp messages now include a link. Opening it asks for the last 4 digits of the member's cellphone number (their own or their next of kin's) and signs them in, with no secret code to type. The link works once, for 48 hours, and stops working after 5 wrong tries. The secret code in the message still works as before. Only a hash of the link is kept, and only the BP number and a random key are in it, never the cellphone number or the code.
- "This is my own phone" on the member sign-in page keeps the member signed in for 30 days on that phone (it replaces "Remember me on this phone", which only remembered the BP number and cellphone). Without the tick, a sign-in still ends when the tab closes. A phone that stayed signed in stops working at once when the member is given a new secret code or leaves.
- The new text is also in isiZulu, isiXhosa, Sesotho and Setswana (drafts).

## [1.20.0] - 2026-11-25

### Added
- "Forgot your secret code?" on the member sign-in page. The member types their BP number and cellphone number, and a request appears in the admins' To do (a new "Codes" tab, and a "Code requests" line on the home page when there are any). An admin taps "Make a new code" and then sends it to the member on WhatsApp, to the number the society already has. The reply to the member is the same whatever they type, so nobody can find out who is a member. A request is only made when the details match; a member whose number has changed is pointed to the WhatsApp help button. One request per BP number per hour.
- The new text is also in isiZulu, isiXhosa, Sesotho and Setswana (drafts).

## [1.19.0] - 2026-11-25

### Added
- The member pages can be shown in isiZulu, isiXhosa, Sesotho and Setswana as well as English. Choose the language at the top of the home page; the phone remembers it, and a phone set to one of these languages starts in it. This first step covers the fixed text of every member page (menus, forms, the privacy notice). Messages the app builds while you use it (your account summary, payment messages, errors) are still in English and come next. The translations are first drafts that still need a read-through by first-language speakers. Admin pages stay in English.

### Fixed
- The "This is my own phone" tick on the admin sign-in page was stretched across the row and pushed its text away. Every tick box in the app is now a small box next to its text.
- The screens check now fails when two buttons, links, fields or labels overlap, or when a tick box is stretched, and it also checks the admin sign-in screen and each language.

## [1.18.4] - 2026-11-25

### Changed
- Counting badges now look the same on every page: a gold pill with a navy number, small on tiles, tabs, the bottom bar and the member home tiles, and large only in the Today list. On tiles and the member home they sit on the top right corner. A zero is a grey pill in a tab, a green tick in Today, and hidden on tiles and the bottom bar. The "On" chip on Member notice uses the same pill.

## [1.18.3] - 2026-11-25

### Added
- The weekly WhatsApp summary has four new lines about how the app is used: members who signed in this week, sign-in success, the share of payments sent by members themselves (full admins only) and items still waiting.

## [1.18.2] - 2026-11-25

### Added
- Insights page for the owner, with eight cards: members using the app (ever, last 7 days, today, and a 4-week trend), sign-in health (success rate and why sign-ins failed, with a hint for each reason), self-service (payments sent by members and recorded by admins, death reports sent online, per week), funnels this week (opened Pay → sent proof, opened Report → sent request), the most used member and admin screens, admin workload (per admin per day, time to confirm a payment, the oldest item waiting), busy hours, and the top refusals this week. It shows counts only; the only names are admins' names in the workload card.

## [1.18.1] - 2026-11-25

### Added
- The app now counts which screens are opened, on the member and admin pages, so the owner can see what is used. Only the screen name is counted: no BP number, no name, no email and no device id. Counts are sent together at most every 30 seconds and when the page is closed. Unknown screen names are ignored, and each caller is limited to 120 batches an hour.
- The privacy notice has a line saying the app counts which pages are opened, with nothing personal attached.

## [1.18.0] - 2026-11-25

### Changed
- The owner's "How the app is doing" page is now called "Insights". Other admins still see "How the app is doing" with the same summary.

## [1.17.3] - 2026-11-25

### Changed
- Report a death and other pages: the confirm tick, the date choices and the photo buttons are now big enough to tap (at least 44px). The same goes for the "View" links and ticks on the admin pages.
- Screens check: it now measures a tick or choice by its whole label, and names each small target it finds.

## [1.17.2] - 2026-11-25

### Changed
- Member pay page is shorter and clearer. When you owe exactly one thing, it shows as a line with the amount instead of a tick list. "Pay ahead" is behind a link ("Pay ahead for later contributions"). "Reference: BP-0101" is the first, biggest line above the bank details, with a Copy button. The Copy buttons are big enough to tap. Your latest payment shows in full and earlier ones fold away. The total only shows when there is something to pay.

## [1.17.1] - 2026-11-25

### Changed
- The WhatsApp invite and new-code messages now link to the member page with the BP number in the address (for example "https://…/?bp=0101"). Opening that link shows the sign-in screen with the BP number already filled in, and the number is then removed from the address bar. Only the BP number is in the link, never the cellphone number or the secret code.

## [1.17.0] - 2026-11-25

### Added
- After a failed member sign-in, the page shows "Need help? WhatsApp an admin". It opens WhatsApp with "Sawubona, I cannot sign in to the member page. My BP number is BP-0101." to the society's help number. The error message itself is exactly as before (it never says which detail was wrong). The button is hidden if no help number is set.
- Admins (full) can set the help number under Settings and records, "Help number".
- The server now counts why sign-ins fail (no such member, cellphone does not match, wrong code, blocked). Counts only, no BP numbers.

## [1.16.7] - 2026-11-25

### Changed
- Admin member page, "Add people": it now shows "13 of 14 · 1 place left" before the form (people waiting for approval count as taken) and offers only as many blocks as there are places left. When the list is full it says "This list is full. Remove someone first." instead of a form.

## [1.16.6] - 2026-11-25

### Added
- Admins get a bottom bar with four buttons: Home, To do (with the number of things waiting), Find and Money (full admins only). It is hidden on the sign-in and privacy screens, never covers the end of a page, and respects the phone's bottom edge.

### Changed
- The "‹ Home" link is gone from pages where the bottom bar already has Home. Pages that go back somewhere else (for example a member back to Find) keep their link.

## [1.16.5] - 2026-11-25

### Changed
- Payments to check: the proof of payment now shows as a picture on the card (tap it to open the large view; PDFs keep their button). The card is shorter: member and amount as the title, what it is for and when and how it was paid below, and the payment number, BP number, who sent it and when in a grey line. Reject and Slide to confirm stay in view on a phone.

## [1.16.4] - 2026-11-25

### Fixed
- Admin home, "The team this week": the three boxes no longer cut off their words.
- Admin home, "Our society": the lines under the ring are now short and evenly spaced ("1 to go · 391 places open", "1 family supported this year").
- "Got it" (tip) and "Show all" (family list) are now buttons in the same style as the rest of the app.

## [1.16.3] - 2026-11-25

### Added
- Admin sign-in with name and PIN has a tick "This is my own phone". When ticked, the sign-in is kept on that phone for 7 days. When not ticked, it works as before: only until the tab closes, for 6 hours.
- A new PIN (or changing your own PIN) now signs that admin out on every phone.

### Fixed
- Tests: the member browser walk-through tapped the wrong "Pay" button after the Pay now card was added, which stopped the site from being published. It now taps the Pay tile by its id.

## [1.16.2] - 2026-11-25

### Fixed
- The home tile "Check a support request" is now "Check a request", so it fits on narrow phones with other fonts.
- Tests: the member browser walk-through now taps the Pay tile by its own id, since the home page also has a "Pay now" button.

## [1.16.1] - 2026-11-25

### Added
- To do, Family: waiting family changes are grouped by member. A member with two or more waiting changes gets one "Approve all N" swipe, besides the existing Approve and Reject on each change. The whole batch can be undone for 5 seconds, and the page tells you the result, for example "2 approved, 1 needs a different admin".
- The server can approve up to 30 changes in one request. Every change keeps all its checks (a different admin from the one who keyed it in, the 14-person limit, one next of kin); a change that fails is skipped and the rest are applied.

## [1.16.0] - 2026-11-25

### Added
- Next of kin: an admin can now change the cellphone number from the member page ("Change cellphone"). The number is checked, the change is logged as "Changed next of kin cellphone", and no second admin is needed (same rule as fixing a name).

### Changed
- Admin member page: each family person is now one tappable row. Tapping it opens a sheet with Fix name, Make next of kin, Change cellphone (next of kin only) and Remove. A list of 14 shows 14 rows and no buttons.
- The payments now show above the family list. A family list of more than 5 people shows 5, with "Show all 14".

## [1.15.3] - 2026-11-25

### Changed
- Member home: "Sign out" moved into the top bar, next to the BP number. When a registration fee or contribution is owed, a gold card at the top shows the amount, who it is for and the due date, with one "Pay now" button.
- The close buttons on the welcome note and the admin notice are now big enough to tap.

## [1.15.2] - 2026-11-25

### Changed
- Admin home is shorter and puts the day's work first: search, Today, Members, Money, Messages and checks, then the numbers, Our society and the team's week.
- The numbers are now a small 2 by 2 grid instead of a strip you swipe sideways. Tiles are more compact, with the count in a small corner dot.
- The tip can be hidden with "Got it" and stays hidden on that phone.

## [1.15.1] - 2026-11-25

### Changed
- The pull-request checks now also open every page at phone width (320 and 360) and fail on page errors, pages wider than the screen, or button labels over two lines.

## [1.15.0] - 2026-11-25

### Changed
- Shorter button and tile names on the admin and member home pages, so they fit on one line on a phone (for example "No family list", "Registration fees", "Remind all", "Match bank statement").
- Admin home: "Member notice" shows a small "On" chip while a notice is showing; "Switch society" shows the society name on a grey line.
- Registration fee list: the due date moved to its own grey line.

## [1.14.4] - 2026-11-25

### Fixed
- On the admin member page, the payments list now shows as short stacked rows instead of a cramped table.
- The admin "How the app is doing" page no longer crashes with "fmt is not a function".

## [1.14.3] - 2026-11-25

### Added
- When an admin adds people to a family list, ticking "Next of kin" now shows a cellphone box. The number is checked,
  shown on the approval card, and saved on the person when a different admin approves. It is optional.

## [1.14.2] - 2026-11-24

### Added
- When the page shows "Something went wrong on our side" because of a fault in the page itself (not a reply from the server),
  it now also reports what kind of fault it was and where in the page's code it happened. It shows on the admin
  "Problems and refused requests" page as "Seen on the page". Nothing the person typed is sent.

## [1.14.1] - 2026-11-24

### Added
- When a page shows "Something went wrong on our side", it now also tells the server which action, which screen and what
  reply it got. These show on the admin "Problems and refused requests" page as "Seen on the page". Nothing the person typed is sent.

## [1.14.0] - 2026-11-24

### Added
- Admins can key in several people for one member at once ("Add people" on the member page). Everyone is sent for approval together and
  nothing is sent if one entry is wrong, if there would be two next of kin, or if the list would go over 14 people.

## [1.13.2] - 2026-11-24

### Changed
- Correcting a name, removing someone from a family list and setting a deposit aside now ask their question inside the app
  (a sheet that matches the rest of the screens) instead of the browser's pop-up box.

## [1.13.1] - 2026-11-24

### Changed
- Removed the red "members are paused" banner from the admin home page. The Paused members card under Messages and checks
  and the "Paused (fee overdue)" figure show the same thing.

## [1.13.0] - 2026-11-24

### Added
- "Paused members" card under Messages and checks, with the count, opening the list of members whose registration fee is overdue.
- An admin who belongs to more than one society can switch between them (Settings and records). Both sites also accept `?s=<society>`
  to open a particular society, which is how the private practice society for demonstrations is reached.

## [1.12.0] - 2026-11-23

### Added
- "Unlinked bank deposits" for admins: bank deposits that could not be tied to a member are listed, and a full admin links one to a
  BP number (which files a payment for a different admin to check) or sets it aside with a reason.

## [1.11.0] - 2026-11-23

### Changed
- Until family lists close, every member who has paid the registration fee sees the one-page "Add your family" form, even if
  they already have a list (people already on it stay). After the closing time only admins can add people.

## [1.10.0] - 2026-11-23

### Changed
- "Add your family" is one quick screen: four rows ready to fill (next of kin and three people), the surname filled in from the
  member, the relationship chosen from a list, one tick and one Save. What a member has typed is kept for the rest of the visit
  if the page is closed or reloaded, and cleared once the list is saved.

## [1.9.0] - 2026-11-23

### Changed
- Adding credit now needs a payment number (checked to belong to that member) or a bank reference, so every credit points
  to real money. The reference shows in the credit history. Taking credit off still needs only a reason.

## [1.8.0] - 2026-11-23

### Added
- Full admins can take credit off a member (with a reason), as well as add it, so a mistake can be corrected. It cannot go
  below zero.
- Credit history: every credit change shows on the admin member page and on the member's own account ("My credit"), so
  payments and credit always tally.

## [1.7.1] - 2026-11-23

### Fixed
- Approving a family change that cannot be saved (for example the member's list already has 14 people) now shows a red
  message that stays until closed, naming the member and what to do, instead of a short message that disappeared while the
  item came back to the list. The message said "Approved" before the check; it now says "Approving…".

## [1.7.0] - 2026-11-23

### Added
- Members have a Sign out link on the start page (shown while signed in), useful on shared phones.

## [1.6.1] - 2026-11-23

### Fixed
- Payments paid in advance now read "3 contributions paid in advance" in payment history and admin lists, instead of a code.

## [1.6.0] - 2026-11-23

### Added
- Pay in advance: members can pay 1 to 6 contributions ahead on the Pay page. Once an admin confirms, the money is held
  as credit and pays the next contribution calls by itself. At most 6 can be held at a time (credit plus advances waiting).
  Admins can record cash for an advance through the server; the admin screen for it comes later.

### Changed
- The contribution for each bereavement call is now R75 (the registration fee stays R65). Calls already open keep their amount.

## [1.5.0] - 2026-11-23

### Changed
- Family lists close for members at 19:01 on 23 November 2026 (a time set on the society, checked by the server). After that
  members cannot add people, change them or change their next of kin, and the member page says so. Admins still can.
  Before the time, the member page shows when lists close.

## [1.4.0] - 2026-11-23

### Added
- Ideas and problems: a suggestion box for admins, with a friendly card on the admin home. Any admin can send an idea or
  report something that is not working; everyone can see the list; full admins set its status (new, planned, doing, done,
  not now). No member data is kept there.

## [1.3.0] - 2026-11-23

### Added
- "How the app is doing" page for admins: how many members have used the new app (ever, last 24 hours, last 7 days),
  sign-ins that worked or failed, slips sent, cash recorded, how long payments wait to be confirmed, and a chart of
  members signing in each day. Counts only: no names, phone numbers or money. Counting starts at this release.
- The app has a version number. It shows in the admin settings and in the member page footer, and the server reports it.
- A midnight check (South African time) writes one line in the activity log with the number of paused members, and the
  admin home shows a red card with the count and a link to the list. It changes no member record.
- Tests for errors: unknown actions, forged sign-ins, bad input and lock-outs give plain messages and leak nothing.

### Changed
- Admin numbers leave out paused members: Active members, the family-list and on-hold counts and lists, and the
  Contributions progress. Paused members have their own count, and Places left shows free places.

## [1.2.0] - 2026-11-22

### Added
- Members can sign in straight from the start page and land on their account, without going through My family first.
- Refused requests are logged for the admin Problems page (never codes, PINs or phone numbers), and people see friendly
  messages and an offline notice instead of technical errors.

### Fixed
- A page that fails to load (a network blip or a slow start on the server) now tries once more by itself. The admin member
  page no longer says "Member not found" when the load failed: it says it could not load, with a Try again button.

## [1.1.0] - 2026-11-22

### Added
- Credit: full admins can add credit to a member (for example after paying twice). When the next contribution call
  opens, a member whose credit covers it is marked as paid from credit automatically. Members see their credit on
  their page.
- Paused membership: an active member who has not paid the registration fee by the pay-by date shows as paused (a red
  message on their page, a Paused filter for admins). They can still send proof of payment; when an admin confirms
  it they are active again.
- Admin sign-in page with a welcome, the logo and the Google G.

### Fixed
- Admin Numbers card text no longer overlaps.

## [1.0.0] - 2026-11-21

First release on the new app (Supabase and Firebase Hosting); the old Apps Script app was closed with a "We have moved" page.

### Added
- Admin home: Our society card (fully active progress, families supported this year, places open), The team this
  week (payments checked, family changes, messages sent, with a thank-you line) and a daily tip.
- Notice to members: admins write a short notice that shows on every member's home page until they close it.
- Our society card for members: members, % fully active and families supported this year (no names, no money).
- A small count on the Pay and My family tiles when something needs doing.
- Admin home: "All done for today" when nothing is waiting; numbers and charts in one swipeable strip, so the page is
  shorter on phones.
- Admins: match payments with a pasted or uploaded bank statement (read on the phone only, never saved), remind
  everyone on a list one after another, and download any list for Excel.
- Members: a plain-words status line (fully active, or what is missing), all my payments, and a quicker sign-in on a
  remembered phone (just the secret code).
- The server is pinged every 6 hours from the database, so the free-plan project never counts as idle.
- Phone photos are made smaller before sending (1,400 pixels), so slips upload faster; the admin home reuses the
  member list for a minute instead of reloading it on every visit.
- Switch-over kit: `tools/old-app/switchover.gs` closes the old app with a "We have moved" page and runs the final copy
  with a count check; `docs/SWITCHOVER.md` is the step-by-step for switch-over night.
- Admins can filter Find a member by messaging group (A to D).
- A one-time welcome note on the member page for members coming from the old page.

### Changed
- Phone layout tidied: Weekly summary as tiles with progress bars, People listed twice with clear full-width buttons,
  Contributions with a paid-so-far ring, Monthly report with totals, two charts and a proper table, and a member's
  payments as a table.

### Added
- Members: add to home screen, remember me on this phone (BP number and cellphone only, never the secret code),
  a "My account" summary, a payment tracker (Sent, Being checked, Confirmed), tap to copy bank details, share on
  WhatsApp, and small touches (confetti, vibration, errors scrolled into view).
- Admins: slide to confirm or approve, 5 seconds to undo, proof of payment opens in a viewer with zoom, counts refresh
  every minute and show in the tab title, small charts, filters and keyboard shortcuts on Find a member, an install link,
  and a light look on every phone.

### Changed
- Member screens now look and read like the old app: start page tiles with icons (Pay highlighted), "How we use your
  information", "Find your membership" sign-in with hints and a Show button for the secret code, "Your family" and
  "What you owe" headings, a running total and the bank warning, Today / Yesterday / Another date for the date of death,
  Take a photo / Choose from phone for slips and certificates, and the "received" screen after a payment or request.
- Pay a contribution is a plain tile like the others (no dark blue background).
- Computers and bigger screens get a wider layout (start page tiles side by side, forms centred; admin home and
  to-do lists in columns). Phones look exactly as before.
- Both sites show the society's name in the header and footer before anyone signs in, and use the logo as the tab icon.

### Fixed
- Admins can view proof of payment and death certificates brought over from the old app: Google Drive slips open in
  Drive, and cash receipt numbers are shown; each payment on a member's page has a View link.
- Admin page no longer draws a dark box around the page after a screen change.

### Added
- Nightly backup to the owner's Google Drive (`tools/backup/`): a small Apps Script signed with the owner's Google identity
  fetches every record of the society each night and keeps the newest 30 copies. No keys; only owners and migrators may fetch.
- Join page on the member site (name, surname, cellphone, as on the old join form): next BP number, waiting list when full,
  joining twice finds the same number, at most 5 tries a day per cellphone.
- Members fill in their own family list (next of kin with cellphone, up to 14 people), as with the old family form:
  directly the first time, and for 7 days whenever an admin allows changes; otherwise each person goes for approval.
- Admin screens from the old app: Send WhatsApp messages (invite with a new secret code, family reminders, groups A to D,
  mark as sent), Weekly summary, People listed twice, Let the member add people, ticks for contribution reminders.
- The import carries the old Send list (who already got an invite, groups, reminders) and open "allow changes" windows.
- The old app's privacy notice, word for word, with the storage line corrected (Supabase, Ireland) and the tick to
  confirm family members were told; everyone accepts the new version once. The old admin privacy rules, also with a tick.
- Admin screens from the old app: System errors, Change my PIN, POPIA acceptance (owners, with WhatsApp reminders).
- Registration fee pay-by dates, as in the old app: copied across per member, 7 days for members who become active later,
  shown on the member's Pay screen and the admin list (with a count past the date); full admins can extend the deadline.
- Admin sign-in by name and PIN, as in the old app, next to Google sign-in. Old PINs carry over with the data copy.
  Full admins can give an admin a new PIN (shown once), which also clears a lock-out.
- Import from the old Sheets app (`tools/old-app/migrate.gs` + `api/migrate`), with a dry run and a count-by-count check.
- Members can sign in with their next of kin's cellphone, as in the old app.
- Admin site: Google sign-in, To do (payments, family approvals, support requests), find members, member pages,
  contributions and reminders, registration fee status, reports, activity log, errors, admin management.

### Fixed
- Add a member saved the BP counter as the new member's name. No real member was affected (nobody had been added in the new app).
- CI now fails on merge-conflict leftovers or syntax errors in site and server scripts.

### Changed
- Moved the server side from Firebase to Supabase (free plan; no card or prepayment). One Edge Function
  (`api`) carries every rule unchanged; data sits in Postgres as one document per record, locked to the server.
  Browsers read through the server, which applies the same privacy rules as before.
- Admins sign in with Google through Supabase Auth. Members get a 12-hour session signed by the server.
- Server secrets are created inside the Supabase Vault; nobody copies keys anywhere.
- The 48-hour rule runs before screens load (at most every 30 minutes) instead of on a timer.
- Tests run against a local Supabase in CI, including browser walk-throughs of both sites.
- Releases: Supabase's GitHub integration releases the database and server from `main`; CI publishes the sites.

## [0.1.0] - 2026-11-20

### Added
- Firebase project setup (africa-south1), multi-society data model and build plan.
- Firestore and Storage security rules with emulator tests.
- Member sign-in with per-member wrong-code limits and admin alerts.
- Member site: privacy acceptance, My family, Pay with proof upload, Report a death, request status, find BP number.
- CI: unit, security-rule and end-to-end tests; deploy from `main` once the Firebase key is added.
