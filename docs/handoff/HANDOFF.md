# Handoff: read this first, update it last

**The one living handoff for every agent, model and Claude profile working on this repo.** Read it before you start.
Update it in the same pull request as your change (or in a small PR of its own for work outside the repo: a vote, a post,
a money check). Keep it short and current: replace what is out of date, don't append a diary. What each version changed is in
`CHANGELOG.md`, never here. The older `HANDOFF-x.y.z.md` files in this folder are history only.
**Never a member's money here, and no BP, P-, Q-, M- or F- number at all**: `tools/privacycheck.mjs` fails the pull request.

Last updated: **2 Jan 2027**. Live: **2.126.2** (below); 2.127.0 and 2.127.1 (the next two lines) go live when their pull requests are merged, 2.127.0 (PR 439) first; 2.128.0 (the line after this one) is ready and has no pull request yet. Before them 2.126.1, 2.126.0 (Payments to Check, below), 2.125.3, 2.125.2, 2.125.1 and 2.125.0 (Report a Death and My Family), all on 1 January. On 31 December 2026: 2.124.0 (the new Find), 2.123.0 (the status list), 2.122.2 (thank-yous told once), 2.122.1 (faster admin pages) and 2.122.0 (below).
2.128.0 (**the owner, 2 Jan 2027**): a payment says why it does not count. `saywhy.js` on the admin site has the words and the question "Same money as which payment?"; `lib/saywhy.js` on the server keeps the admin's note and that answer on the payment, for admins only, and has "Add Why" (`adminPaymentWhy`). To do: full admins can add the reason to the 16 older rejected payments that have none. Not done: Payment History still shows only the word Rejected, and money added by hand does not show its bank line (the page does not have the lines).
2.127.1 (**the owner, 2 Jan 2027**): on an opened death request the certificate and, once approved or paid, the death notice picture come first (`todoitems.js certFirst`). The picture goes by the request's number (`app.js noticeOf`), not its place. To do: the admin video `a-death` shows the certificate button in its old place; record it again with the others.
2.127.0 (seven small fixes after a review, **approved by the owner**; no money rule changes): every call to the server has a time limit (`issues.js callLimit`, the same file on both sites; a new call that saves for many members at once goes in `SAVES_MANY`, one that only reads in `LOOKS`). What to pay in cash is `memberux.js cashPay`. The reference on Home is `app.js refHere`; the old reminder at the bottom is gone, and the server's `memberRefTip` can go once no old page asks for it. The same press again by the same admin is `adminpay.js decidedAlready` and `payout.js paidAlready`. The nightly statement check and closing a month have one rule: each side R50 or less. To do: a first-language reader for the four new member sentences; the member videos that show Home or Pay show the old reminder and words; and **the owner keeps the two server secrets** (`docs/restore.md`, "keep the server's secrets"), not done yet.
2.126.2 (**the owner's decision of 1 Jan 2027**): a contribution counted up to R5 above its bank line (R75 for R70) and confirmed before 19 Dec 2026 (when that stopped, 2.30.0) is explained, "A few rand less, accepted as paid in full" on Bank and app, and no longer counts towards the R50 for closing a month. The exact rule is one function, `bankgap.js acceptedShort`; anything it is not sure of stays in "Tied, but the amounts differ". It changes that list only: a payment recorded as R70 still leaves R5 owed (`rules.js SHORT_OK` is 0). Since 2.127.0 explained money does not make the nightly check red either.
2.126.1 (1 Jan 2027): a payment kept on the phone that is sent while Pay is open is said there too, and the form is emptied only when it is that very payment (`app.js paySentElsewhere`, `samePay`); what Pay sends is built in one place, `payForm`. Also two small ones for admins (CHANGELOG).
2.125.3 (PR 434, live 1 Jan 2027): two quick taps on Send send once (`app.js sends` goes around every handler that asks `sender`), and a payment, a death report or a bank letter sent again unchanged keeps its number for 10 minutes or while it waits on the phone (`sameRid`; the server's `once` gives its first answer for ever). The other calls have no such number on the server.
2.125.2 (1 Jan 2027, an urgent fix, PR 433): a tap on Send (a death report, a payment, a family list) could end without a word when the sign-in had ended, and a form in a second window could go out as another member. `app.js`: a new button that sends starts with `sender` and ends with `answered` or `sendFailed`, so no tap ends without a word. To do: a first-language reader for its four sentences.
2.125.1 (PR 431, live 1 Jan 2027): bank interest over R100 that Claude suggested could never be booked. Claude's is now refused (`moneyin.robotStop`), and a super admin's own suggestion takes over one left open (`adminmoneyout.js saveRow`).
Money, 1 Jan 2027: the statement to 1 January 2027 is uploaded. The bank has R0 more and the app has R15 more (2.126.2 is live). Do not switch on "Add cash deposit fees to the ledger" yet: the joining fees group is one fee short, and the fees would take the app side to about R55. Find that fee first, then switch it on, then close the month. Before the first month can be closed, the owner of one deposit of 29 November (R75) must still be found.
Old joining fees, 1 Jan 2027: 17 November fees have no bank line of their own and the deposits hold only 12, so 5 are too many in the app. Every other November deposit has an owner, so **a slip only says who paid; it does not close the gap**. The "cash receipt" numbers on those payments are a running count, not a receipt book, and the old Drive slips have none of the 17. By day, branch and how each member paid later, nine are probably the named days' deposits; the owner asks the admins about the other eight (their chats, at the minute each was recorded) and two members about R65 that was counted as something else. Never reverse a joining fee before the member is asked and the new payment is ready: a family is not supported while the fee is unpaid.
2.124.0 (**the owner's choice from drawings, 31 Dec 2026**; PR 428): the admin site's Find and member page. `members.js` draws them, `memberstate.js` chooses every word and row (pure, tested), `adminroster.js partOf`
groups a search before it is cut at 60 (keep the two the same; a test checks it). The status card's look (`.scard`, `.sc-*`) is now in `theme.css`, shared by both sites. What was in "More for this member" is in the More tab.
After a review: Family Support says "On" only when `adminOwed` has answered (its new `holdNext` is the hold check's own rule, `rules.holdNext`), and late answers stay in their own member's page (`lateanswers.test.mjs`).
2.126.0 (**the owner's choice from drawings, 31 Dec 2026**; the owner said yes to the pictures on 1 Jan 2027; PR 435, merged and live the same day): the admin site's Payments to Check. `paycheck.js` sorts the list (pure, tested), `payone.js` draws the rows, the comparison and the slide at the bottom,
`todoitems.js payCard` one payment, `todo.js payShow` with `app.js payHere` its history entries (`a: [number]`, `a: [number, 'history']`). A new warning on a payment goes into one place, `paycheck.js reasonsOf` (the row and the warning box both read it).
A decision goes by the payment's number and the amount on the slide (`data-no`, `data-amt`), never by its place: after every await find it again with `todoitems.js payNow`/`payAsSeen`. The server refuses a changed amount (`sawAmount`).
Possible Doubles goes by the two payment numbers and the amount (by its place it could act on another pair; that was live until 2.126.0). Requests, payouts, phone calls, code requests and people listed twice still go by place, behind one guard (`listMoved`, todo.js; `listMark`, adminnav.js): a new button by place on To do must be added to `PLACES` in app.js. Read every box of a form before the first `await` (a box id ends in the place, so after a redraw it is another family's), then ask `sameRequest` before saving. A list with something typed in it is not drawn again by itself (`typedIn`, todo.js): `S.todo` stays the one it was drawn from, the newer one waits in `S.todoNew` (`holdList`), and `listMoved(button, place)` and `sameRequest` compare the tapped item with that one. `adminPayoutPrepare` also refuses another payout version than the admin saw (`sawVersion`, `sawLast`). Open: saving one card draws the list again, so text typed on another card of it goes. Looked at for 2.126.1 and left: a box is known only by its place (two lists on the page count from 0), the cards carry no number, and a file cannot be put back safely, so a family's payment form could come back half filled. To fix it, give every card its number first, or draw only the saved card again.
To do: these admin videos show the old pages, so record them again (the scripts are already changed): `a-find`, `a-left`, `a-extra`, `a-restore`, `a-kin`, and for 2.126.0 `a-payment` and `a-buddy`.
2.123.0 (**the owner's choice from pictures, 31 Dec 2026**; merged and live the same day): the status list, one card at the top of the member's Home (`status.js` chooses what each part says, `app.js homeCard` has the words).
Money, dates and waiting come from the same functions as before. "Your own beads" is a row on My details. The quiet Home is unchanged.
On hold, the payment that ends the hold ("Pay R75 first") is the first, filled button (**the owner's choice, 31 Dec 2026**). While everybody still waits, the day support is back is the later of the hold's and the wait's (`wayback.js notBefore`). To do: a first-language reader for the 15 new sentences, and these member
videos show the old Home, so record them again: `m-signin`, `m-pay`, `m-family`, `m-report`, `m-buddy`, `m-hold`, `m-boost`, `m-one` (and their `s-` share copies).
2.125.0 (**the owner's choice from drawings, 31 Dec 2026**; PR 429, live): Report a Death (a card, one line per request, each request on its own) and My Family (circles in groups, a tap opens the person). Also a shared phone (`app.js` `WHOSE`, `HELD`): a new value read for the member goes in `forgetMember`, one they fill in goes in `forgetForms` (it waits for the same member when the sign-in ends by itself), and a new read asks `stillFor` after its wait.
`familymap.js` groups, `reqlist.js` orders, `app.js famHouse` and Home's card share `standing`, so the two pages say the same. Pictures looked at. Still to do: a first-language reader for the new texts, and record `m-family`, `m-report` (and `s-family`, `s-report`) again: they show the old pages.
Tests and the new year (fixed with 2.125.0): the app writes a day in another year with its year. A test that expects such a day uses `yr(2026)` (`tests/unit/year.mjs`), and a test never relies on today's date.
2.122.2 (**asked for by the owner, 31 Dec 2026**): thank-yous on the member's Home (help given, early help back; a payment confirmed is in "Last payment" since 2.123.0) are told once and go when the member opens another page or leaves the app (`memberux.js newsShown`, `app.js newsOn`,
kept on the phone as `bp-news`).
2.109.0: the top-up list marks what was already given by hand; "Join to money added by hand"; "Put one line back" for a payment on two lines. To do with it: the two-line rows first, then join the
lines that come free.
2.110.0: "Add the left-over early help" on an open Help to finish (`earlymore.js`, fix kind `earlyMore`: a super admin asks, a different full admin approves; `boost.giveMoreInTx` makes the same gift
larger, `gift.extra` keeps each addition). **Done on 28 Dec 2026:** the left-over was added for all 33 members, and the four payments of the last day were marked as early help. Help to finish closes 30 Dec 2026, about 20:25.
Proof pictures cut from the statement (`tools/money/proof.py`) no longer show the account's balance or other people's lines (the owner, 28 Dec 2026). Members could never open them (full admins only).
2.111.0 (merged and live 28 Dec 2026, `adminnewpics.js`): older pictures made by the tool still showed the balance to full admins. **Done:** all 56 were swapped by a super admin the same day and the old files are
deleted (`robot.mjs new-pictures` shows none left). The other 15 are slips or pictures added by hand and stay. **To do by the owner:** the old copies in the owner's Google Drive (Society app backups, Payment
slips, the month it was paid): the app does not delete them; the owner has a one-time script for it.
2.112.0 (merged and live 28 Dec 2026): the helper bead "Two hands" (`boost.helperMonths`, `beads.js` `helperSvg`; one edition for each month with help to finish, automatic, **the owner's decisions of
28 Dec 2026**, who saw all twelve before it went live), and money seen in the bank after a copy is undone (`banked.creditUse`): family payout caps can go up and helpers can get money back at a nightly run.
To do: a mother-tongue reader for the two new sentences.
2.113.0 (#412): the signs on messages are beads (`beads.js SIGNS`, `beadSign`, `signMask`; the masks `--ib-*` in `theme.css`). A new sign is a line in `SIGNS`.
2.114.0 (#413, live): buttons are soft squares (`--r-btn` 14px), with a fine thread of gold beads on the big filled one (`theme.css` `--btn-bead`; `.nobead` turns it off). It fills while
sending (`ui.js` `pressWait`, called by `busy()`); after 4 seconds the usual loader shows.
2.115.0 (**the owner's decision of 28 Dec 2026**): three calendar months' waiting instead of 30 days, for waits that count from `society.wait3From` (`waiting.js waitEnd`, the one place; the words:
`waitwords.js`). **On since 29 December 2026:** the owner saved that day, so a person added from then on waits three months; everyone added before keeps their date.
The how-to videos say three months since 2.122.0. Not done: a mother-tongue reader for the new texts.
2.122.0 (**asked for by the owner, 30 Dec 2026**): the join link `/join` (firebase.json rewrite; `?go=join` on a plain server), the link picture `web/member/share.jpg` (source `tools/posts/share.html`; R65 and R75 are
typed into it and into the tags in `index.html`: change them with the amounts), "Know before you join" (`app.js paintKnow`, `waitwords.js joinFrom`), and all 35 how-to videos again. Live, and `/join` checked on the live site
on 31 Dec; the owner still looks at the picture in a WhatsApp chat. Marketing pictures and two TikTok videos were made for the owner (not in git); all can be posted now.
The owner said yes (28 Dec 2026) to asking members to accept the new rules, after the date is saved: a super admin taps it.
2.116.0 (**the owner's choice from drawings, 28 Dec 2026**): stages as beads (`beads.js` `stageLine`, `stageList`; `theme.css` `.bst`, `.bsl`, `.calm`): a member's payments, the family's request (calm blue),
and paying a family (`web/admin/paystages.js`, a bead that fills half with the first of two approvals). Look only, no rule changed.
2.117.0 (approved by the owner, 29 Dec 2026), for super admins: "Reverse a payment" also takes an old payment that was only the joining fee (`reverse.js`, `oldFee`: off unless a person asks). **Claude's proposals
may not use it**: `undoCounted` still refuses such a payment. The box says which payment it is and warns when its money is in the bank. A hold's start is right again after a payment undone by mistake is brought
back (`rules.holdSplit`, at the confirm and in the hold check). To do after it is live: look in the activity log for "Support hold date put right"; a hold the app was not certain of stays as it was.
Also in 2.117.0, "Match it to its bank line" (`othermatch.js`, `adminothermatch.js`; the kinds `joinHand` and `untieHand`): other money in recorded by hand and its bank line, shown once on each side. To do after it is
live: a full admin asks for the one old R65 entry in Bank and app, and a different full admin approves.
2.118.0 (**the owner's decision of 29 Dec 2026**): "Move help from another family" on a family's Help to finish card (`movehelp.js` on both sides, fix kind `moveHelp`; a super admin asks, a different full admin
approves). A small equal part of what each helper gave one family (R5 at first) goes to the other, which is short of R15,000. **The helpers are told first and can say no.** Nothing else about the first family changes.
`gift.out` and `gift.extra` with `from` keep each move; whether a member gave the ask is now `boost.gaveAsk`, never "is there a gift". **Done on 29 Dec 2026:** the help was moved,
and the first family reached R15,000. A mother-tongue reader for the two new sentences.
2.119.0 (**the owner's decision of 29 Dec 2026: "let's not hold"**): no R500 is held back from a family's last payment any more (`parts.KEEP_BACK` is 0; an amount held before is still released). A last payment for
less than what can be paid is saved as a part, and the rest can be paid at once (`payout.js`, `rest`). It waits while Help to finish is open and not full (`boost.boostBusy`); stop the help to pay sooner.
Money added by hand counts as seen in the bank once its line is tied (`banked.tiedOf`, `handTiesOf`): tie the free lines first, then pay.
2.120.0 (**the owner's decision of 29 Dec 2026**): "Final early payment" (`finalearly.js` on both sides, fix kind `finalEarly`): a family that chose to take its early payment as the last one is closed as paid at what it
received. A super admin asks, a different full admin approves, **never alone** (`alone.js` `ALONE_NOT`: a family's money stays with two people; the owner can decide otherwise). No money moves. Paid on the day of the last part:
what had reached the app by then and was not paid out is the fund's, what comes after goes to the helpers first (`boost.backFigures`, one plan for the dry run and the pay back). It cannot be put back in the app.
A mother-tongue reader for the new sentence.
2.121.0 (**the owner's decision of 29 Dec 2026**): when all the help for such a family was given only after its last payment (`boost.helpUnused`), all of it goes back to the helpers at once as money paid ahead, and
the rest stays with the society fund, also what late members pay. One gift before that payment: the rule above, for all of it. It is refused when the help changed after it was asked.
Also 2.121.0 (asked for by the owner): `banked.creditUse` follows the same money through corrections made by hand (early help, a use put back, credit taken off and given back, a part paid first), so money that is on the
statement counts for a family's payment.
**Done on 29 Dec 2026:** both families have had their last payment (one R15,000; the other closed at what it had received, and its helpers got their help back). Both contributions are closed;
members who have not paid still owe them (where that money goes: section 2). A thank-you post for the first family is ready and checked.
**To do now:** approve the waiting death reports, one at a time, in the order they came in: one new contribution, then wait for its 5 days. Look for stops (hold, 72 hours, waiting period, names) just before each one.
2.120.1 (live): "view as member" shows all of the member's page. The page's list of calls and the server's are both `VIEW_CALLS` (`backend.js`, `lib/app.js`); a unit test keeps them the same.
The database timeouts of 29 Dec (many calls at once, each reading the same collections) are handled in 2.122.1: the admin site's reads take turns (`web/admin/callgate.js`; a new call that saves nothing may be added to its
`PLAIN` list, a unit test runs each one and counts the saves), pages that only show use `ledger.wholeKept` (a check that decides a save must keep `wholeNow`), and a plain read stopped with 57014 is asked once more. After it
is live, look at Errors and slow calls again after a few days.
The corrections written as money out are now paired with what they correct (two sides down R675 each); the rest of the gap waits for answers from members (the owner's private list).
Money check, 28 and 29 Dec 2026: the owner tied and moved the sure bank lines in the app. Every line is recorded or explained, but one cash deposit with no name (2 December).
Do not close the month while deposits are parked, or before both sides are R50 or less.

**Money worklist: the owner's private list, and Approvals and Bank and app in the app.**

**Owner decisions, 27 Dec 2026:**
- The bank check fails when **either side** is over R50 (the bank has more, or the app has more), not only the difference between them.
- Translations are paused for now: the language picker stays off, and nobody looks for readers.
- The repo stays public for now and goes private after this run of releases. **While it is private, no test and no site is published once the GitHub Actions budget is used up** (seen
  27 Dec 2026: "an Actions budget is preventing further use"). Set a small Actions budget first (GitHub, Settings, Billing and licensing). Never merge around it: the server would update
  and the sites would not.
- For now only super admins confirm payments, once the switch is on; the owner names one deputy (**never write who in the repo**).
- One death at a time: the next report is approved only when the contribution before it has had its 5 days.
- Every Help to finish row says which family, on both sites (2.105.0).
- `adminNames` stays exactly as it is, for good.
- No cash was ever handed to an admin: "Cash to an admin" was the word of the first versions for a deposit or an EFT. So such a payment
  with no bank line was not paid, or its money is under another payment.
- R5 or less more on a cash or ATM deposit is the cash deposit fee, kept by the society: no top-up. Up to R10 on a move to a cash line.
- "One tool for each job" (26 Dec): Claude may not propose what another tool does (`proposals.js RETIRED_KINDS`, `stopNew`).

**Owner to do now:**
1. Make the deputy (More, Admins and PINs; 48 hours). Then switch on "Who confirms payments" (More, Society settings); switch it back when
   the records are clean. Rule: `lib/confirmby.js`; deputy: `lib/admin.js adminSetDeputy`, `lib/guard.js`.
2. Put the new `tools/backup/backup.gs` in Apps Script and share the backup folder with a second society Google
   account (`docs/restore.md`, "Once"); then practise one restore (the same page) and write its date here. Not practised with a real file yet.
   Death certificates copied to Drive stay there until a person deletes the month's folder ("Once a month"): say if the script should do it.
3. When you want Claude to use them: switch on "Undo money that should not count" and "Pair a correction with its payments" (More,
   Society settings, Claude's proposals).
4. Close the 38 old deposits (This statement, "Old deposits: find the bank line"). Delete the Supabase secrets FIRST_MIGRATORS, MIGRATE_ON and
   MIGRATE_CLIENT_IDS. Switch off "Super admin confirms alone" once 2 statements in a row are clean. Delete the PR body footers by hand.
5. "Add cash deposit fees to the ledger" (Society settings) only once the two lists of the statement are sorted out: before that the check
   could pass while money both ways is still not explained.

**The bank check.** It is red until the records are clean; that is the true position. Since 2.103.0 each side must be within R50
(`lib/bankgap.js sidesOf`). A fix written straight into the database shows as "Changed outside the app" for 7 days (migration
`20261227160000_outside_writes.sql`). **Writing to the database by SQL is no longer a route for a money fix:** use a
proposal, or a super admin's tool in the app. Never "Tick all" on This statement: most lines "not recorded" are in the app already and need a tie.
The one thing with no tool yet: Help to finish for the two open cases, and closed contributions with money already given to a family.

**After 2.105.0, the Content-Security-Policy:** it only reports. Before it is made real: open every page of both sites with the browser's console open for a
week (a statement PDF, "Read the proof", Google sign-in, a slip, the videos) and look for "Report Only" lines; one about `new Function` from pdf.js is expected.
A phone with a saved copy keeps the page's old headers until `index.html` itself changes (`sw.js saveAll`).

**The new look, all merged** (the owner's choices of 26 Dec; briefs and pictures in **`next/new-look/README.md`**, start there):
- 2.94.0 hold timeline: merged, PR #378. 2.95.0 thread icons (`claude/thread-icons`): merged, PR #379. 2.96.0 navy pop-ups
  (`claude/popups`): merged, PR #381. The first profile merges the rest too, in order.
- 2.98.0 laptop layout for the admin site (`claude/laptop-admin`): merged, PR #383. All in `web/admin/wide.css`, `wide.js` (rules, unit tested),
  `sidemenu.js` (left menu), `beside.js` (list with the opened one beside it) and `todowide.js` (To do in two columns). A row shown by itself
  is never opened: no claim, no slip, no server call, also after Back. A list that scrolls on its own needs `data-scrolls` (`keepplace.js`,
  the same file on both sites).
- 2.99.0 laptop layout for the member site (`claude/laptop-member`): merged, PR #384. The owner saw the pictures on 26 Dec and said yes to merging
  when all tests are green; the new words (Home, Choose a file, Drop the slip here) are checked. All in `web/member/wide.css` (from 900px
  only) and `wide.js`; browser checks in `tests/screens/navwide.cjs`. A new member page needs nothing there unless it wants more than one
  column. Side by side on Pay, a step waits (`inert`) until Next, and a change after Next closes step 3 again (`app.js payGo`, `paySaid`).
- 2.99.1 (`claude/pay-cannot-load`): merged, PR #385. Pay that could not load is only the card with Try again (`app.js payReady`,
  `payFail`; `PAY_READ` is the member whose Pay has loaded on this visit, who keeps the steps with no signal); Back lands on the pixel
  (`keepplace.js` switches scroll anchoring off while it puts a page back).
- 2.97.0 seven pages with a clear stop (`claude/seven-pages`): merged, PR #382, with the zu, xh, st and tn words (drafts).
  The second profile builds none of the new look.
- The owner's standing yes: merge when all checks are green.

## 0. Working with the owner (Khaya Madlala)
- Short replies in plain words; lists and short sections. Ask only when a decision is really the owner's; otherwise pick
  the sensible default, say so, and carry on. The owner often types quickly ("?" = "what's the status?").
- Follow `CLAUDE.md` strictly: owner as committer, no AI attribution anywhere, one feature branch and PR per change, wait
  for CI, rebase merge (squash if the branch has a merge commit or another author), version in three files, CHANGELOG,
  member text in zu/xh/st/tn, `npm test --prefix tests` (never the screens or Back checks locally; CI runs them).
- Merge only when the owner says so. They usually say "merge when ready"/"merge when green": then merge as soon as CI is
  green, watch the main run's `deploy-sites` job, and report.
- Use the agents in `.claude/agents/` as the CLAUDE.md table says (app-developer for code, translator for member text,
  fact-checker before anything is posted, member-comms/admin-comms for messages, money-checker for statements). Give each
  developer agent its own `git worktree` and branch from `origin/main`, its own local server port, and tell it to update
  this file. Parallel agents must not share a checkout.
- No real member data in the repo, tests or screenshots. Members are named by BP number only.
- Live data: Supabase project `aobqjeejzbsyxapeykwn`, table `public.docs`. Read for counts only (`safe-data-query`
  skill). Never write to it unless the owner asks for that exact change. Never print or save keys.
- GitHub: only `gh api` REST works (no `gh pr …`). The environment appends a "Generated by Claude Code" footer to every PR
  body; it can't be removed from a session, the owner deletes it by hand. Repo settings (About text) can't be changed.
  Force pushes may be blocked: merge `origin/main` into the branch instead, then squash merge.
- Two owner profiles ship in parallel (branches `claude/...` and `ccr-...`). Always start from the latest `origin/main`.
- Deploy: merging to main runs CI, then `deploy-sites` (Firebase Hosting, both sites); the `api` edge function is
  released by the Supabase GitHub integration.

## 1. What shipped
Every version with what changed, why and the security reviews: `CHANGELOG.md` (newest first). The plan of the five releases: 1 = 2.103.0, 2 = 2.104.0,
3 = 2.105.0, 4 = 2.106.0, 5 = 2.107.0. The rules of each part are written at the top of its file in `supabase/functions/api/lib/`.

## 2. Help to finish (the voluntary boost): ON since 23 Dec 2026
- CHANGELOG 2.55.0 (the start), 2.55.8 and 2.103.0 (early help), 2.62.0 (several families), 2.104.0 and 2.105.0 (what the member and the admins see).
  Rules: `lib/boost.js`, `earlyrules.js`. Members voted yes on 21 Dec 2026; only a super admin switches it on or off in the app, never code.
- Both families of December are paid and closed (29 Dec 2026). Late money for the one that received R15,000 goes back to its helpers first, up to what each gave (it stops 90 days after), then the fund. For the other, all of it goes to the fund.
- Left to do: measure for 3 months (how many helped, days to R15,000, how much was given back, whether on-time paying dropped). The
  boost pot (`pot.js`) is separate and off.

## 3. Money: Bank and app
- CHANGELOG 2.56.0 to 2.59.0 (Bank vs app), 2.83.0 (top-ups), 2.84.0 to 2.91.7 (Claude's proposals), 2.90.0 and 2.92.4 (one page, one list), 2.97.0 on.
  Plan: `docs/plans/2026-12-bank-vs-app.md`. Code: `lib/bankgap.js` (every group, to the cent), `tiematch.js`, `adminbankgap.js`; pages
  `web/admin/bankgap.js`, `banknext.js` (Do next, the opened row), `claudedid.js`, `bankfix.js`, `bankplaces.js`. "sure" and "likely":
  `lib/rowfit.js`; "If you do this": `lib/bankeffect.js`, left out where it cannot be worked out, never guessed; the two sides on Money and
  Checks: `lib/banksides.js`; Check first: `lib/holdclues.js`. How Claude checks a statement: skill `bank-statement-check`.
- **Close a month (2.107.0):** the rules and the one guard are in `lib/closemonth.js`; the store (`lib/store.js`) asks it in every save. The ask and the
  approval: `adminclosemonth.js`; what the page says: `closestate.js`, `web/admin/closemonth.js`. A new function that saves a bank line, a tie, a payment or
  a ledger entry must be put on the list in `tests/unit/closewrites.test.mjs`. A change by SQL goes past the guard: never on a closed month. A
  statement can be closed only from the day after its last day: money of that same day would still move it.
- **Order for one wrong thing:** a tie on This statement; a copy: suggest-undo; a wrong amount: setAmount or a top-up; counted but not in the bank,
  or another member's: `undoCounted`; money out that only corrected payments, or money an admin added by hand: `pairCorrection`; the rest: a super admin, Reverse a payment.
- **Known gaps:** a slip-based top-up stays "not seen in the bank" until its line is tied; a real Capitec CSV's columns were never checked.

## 4. Open items

**A contribution closed before its due time, for the owner to decide (found in the review of 2.123.0, 31 Dec 2026):** a member kept owing it gets no hold
when that date passes (`rules.js arrearsLate`: only with `extraUntil`, which `closeRun` saves only for extra time or a payment already waiting, or after an undo), while `pledge.js lateItems`
counts it late from the moment it closes. Which is right: a hold from the due time, or none? The member's card calls it late only after the due time.

**Messages still in the plain box after 2.97.0, by page** (next for the clear stop, if the owner wants; form errors under a box stay plain):
- Families to pay: paid more than was collected, further payments stopped, letter holder not the claimant, letter changed, no approvers chosen,
  Claude's flags. Support requests: the "Locked" lines, Claude's differences, last try failed, did not agree to reject.
- To confirm and Record: held as a possible double, looks like cash, owes again after an undo, payer warning. Recorded twice: blocked rows.
- Approvals: refused rows, proposals not read, slip not loaded. Bank and app: file totals, gap that does not add up. Fix the money: a check
  that could not run. Money: pot and ledger that do not match, stopped contribution not finished.
- Find: member not found, slip not read. App health: the backup. People: relationships differ, next of kin blocks. Society: rules out of step.
- Member: names do not match yet, signed out and other BP number (Home), save the list once (My family), help short and big amount (Pay).

**The words of the seven pages (2.97.0), for a first-language reader** (zu, xh, st and tn are drafts). First: "Do not pay again…" (every line with it),
"It will not count by itself…", "Not counted for you", "Sent, then undone…". Then the rest of the 2.97.0 block in `web/member/lang/`. On a phone the three
step names go under each other in these languages (too long side by side). In st the older step names ("Ho rometsoe", "Ha e amoheloa") use another spelling than
the new lines ("E rometswe", "Ha e a amohelwa").

**The timeline of a hold (2.94.0), what is left:** the zu, xh, st and tn words are drafts for a first-language reader: check "Timeline",
"Support back", the colon before a date in zu and xh ("kusukela: 20 Dec"), "approve" in st and tn (dumella / dumelela here, amohela / amogela in
older strings) and the st lines (South African spelling here, older lines not all) first. For a family to see the dates the admin must choose the hold reason when
rejecting: any other reason, or a typed one, shows only "Not approved".

**The owner's decisions of 26 Dec 2026 (admin review; `plan/decisions.md` in the coordinator's notes):**
- Release order: 1 quick wins (2.91.9), 2 the warm look (2.91.6), 3 checks made simple, 4 one statement list, 5 fewer money tools (2.93.0), 6 tidier screens,
  7 remove the clean-up screens after 2 clean statements.
- The warm look ("Warm hands") goes on both sites, admin and member. An "Evening" look (warm, dim paper) is by choice in the looks list,
  never automatic.
- Icons: bead icons lead, drawn as beads on a thread since 2.95.0 (bead icons on every To do tile; one line icon set at 2.2 stroke for menus and buttons; drawn icons, not text symbols).
- Beads: all 8 bead accents (gold bead badges; the menu shows the warm pill plus three beads under the chosen item; section beads on To do
  and More; a bead string on Next thing to do; a bead ring when empty; the bead loader; PIN beads; the done glow). Never on money rows,
  forms, warnings (except the message signs, 2.113.0), deaths, families, name holds, on hold or rejections (also in the `society-facts` skill).

**Claude's proposals and Approvals, what to know:** each kind is off until a super admin switches it on. Reasons use a fixed word list
(`proposals.js REASON_WORDS`; never "PayShap" or "plus"). An opening counts only for the version opened (`approvals.js versionOf`); a super admin's
override is one at a time on the card, or several with one reason in Approvals. A new kind of suggestion needs a group in `approvals.js GROUPS` and a
branch in `adminapprovals.js`; a new proposal kind a short name in `SHORT`, a title in `web/admin/aprows.js PROP`, words in `proposals.js propWords` and in
`web/admin/claudedid.js didWords`, a step in `propeffect.js AFTER` and a test in `propeffect.test.mjs` or `countedkinds.test.mjs`. `handkinds.js` and
`adminhandkinds.js` go after 24 Jan 2027, except what `undocounted.js` uses (named at their top). The money checker runs `robot.mjs asks` first.
A seen mark is never bank proof: tie the payment to its line. Seen marks always need two admins (`ALONE_NOT`).

**Claude's flags (2.84.2), what is left:** a family payment proof's amount, date or account holder cannot be flagged (the app keeps no read
of payout proofs and Claude cannot open them); "age" works only where the list has a date of birth (babies, mostly); **"family:sameId"
and "cert:id" for a person on a family list cannot fire yet**: family entries keep no idHash (only after a death or an ID typed in), so
for now only a main member's own ID on file is compared. A dismissed flag's thing is not flagged again for 30 days (no "its facts
changed" exception yet). The activity log shows a flag's numbers only; the reason and why it was dismissed are on the flag. A flag stays open until a full admin dismisses it, also when its cause is
gone (the card says what it was about). Members never see flags. Run the money check with step 6k to fill the first ones in.

**Where to look when something breaks (2.64.0):** More > Super admin > App health > Errors and slow calls (since 2.91.2; super admins and the owner): faults first,
grouped by call; open one for each request id, screen, version and the database code (57014 = timeout). A member who saw "Something
went wrong" can be matched by time and screen. Raw records: `societies/{sid}/errors` (field `level`; older records only have `kind`).
Nightly job failures show as `night:<step>`. The activity log (More > Activity log) is append-only and never trimmed.

**Kept by the owner's word:** no paid Supabase plan; no slip is deleted before about 20 Mar 2027; death certificates 6 months (set in More > Admins
> Death certificates; the privacy notice says 6 months). About text for GitHub: "Member and admin app for a burial society (Busizwe Phuthuma): contributions,
proof-of-payment checks, holds, payouts to families, bank statement checks and a nightly money check. 5 languages. Supabase and Firebase
Hosting. Private. (c) 2026 Khaya Madlala. All rights reserved."

**Owner decisions waiting (rules review, 22 Dec):** ask everyone to accept the current rules (update the rules box first;
it is hash-pinned and still says "group"); time holds by the bank date; turn the "left member" and "late joining fee"
warnings into stops; a catch-up plan for members on hold; the bereaved family's own R75; removing the fund top-up in
draft constitution 4.3; when to switch the language picker on (after a first-language read-through).

**For the owner to know about 2.76.0:** after a stop, a new approval runs every check again, the waiting period included; Help to finish
stays once per death; a round-up of R5 or less that was confirmed before stays with the fund or the pot; a stop is refused, with the BP
numbers, when what a member paid cannot be worked out for certain or a refund to a member who left is filled in and not paid.

**Translations:** all new member lines since 2.55.8 are translator-checked drafts (early help, Pay lines, ~30 lines and
the day/month names of 2.55.14, Sesotho/Setswana months most of all). A first-language speaker should read them aloud
before the language picker goes on (`config.js LANGUAGE_PICKER`).
2.57.2's four lines ("R{amount} did not go to help: …", "The help did not go: …") were checked by the
`translator` agent; still drafts for a first-language reader.

**Code, not yet done:**
- 2.76.0: if a stopped contribution had collected more than R15,000 and the boost pot already gave that extra to another family, the
  pot goes below R0 and gives no more until it is filled again. Only possible while the pot is on.
- **K, owner to confirm:** since 2.57.2 a refund to a member who left keeps back what they owed then (`rules.owedWhenLeft`) as
  their money paid ahead, and gives back only the rest (the careful default). If the owner wants all of it given back, or the
  owed part paid into those contributions, change `refunds.js refundSplit`.
- Amounts: since 2.58.0 the bank and money-out files write amounts with `rand()` too ("R1,500", "R12.50"). Left as
  they are: `banklines.js rands` and Bank vs app's own amounts (always to the cent, as on the statement), `fixmoney.js R`
  and `moneyout.js Rc` (commas already; a minus sign `-` instead of `−`).
- Small, noticed in 2.57.2, not changed: the hold check's joined-late lift looks only at the hold's own contribution, not at
  ones added to it after an undo (`also`); Finish reads undone/rejected payments for the release's 7 days outside its save
  (an undo also changes the member, which Finish reads inside it, so only a rejection of an unconfirmed payment is missed).
- Not covered by the reviews: `restore.js`, `holdchain.js`, `bankrepair.js`, `moneyout.js`, `pledge.js`, `pot.js` (money
  review); restore, Help to finish check/start/stop, refunds, reasons editor and statement upload (admin hands-on).
- Checked on main in 2.57.2, fixed since 2.55.2 (tests in `tests/unit/fixes2552.test.mjs`): H, Finish works everything out
  inside its save (the request, the contribution, every member, the help to finish record); J, a hold after a late joining
  fee starts when it is put on (`rules.holdStart`, every caller passes the society).

## 5. Videos and pictures
- `tests/demos/record.cjs` records every how-to video (voice Leah en-ZA; amounts read in words; clips cached in
  `tests/demos/voice/`). Member videos → `web/member/how/` (list `HOW` in `web/member/app.js` with seconds and KB; Help to
  finish shown only while it is on), admin → `web/admin/how/` (list in `web/admin/more.js`), share copies →
  `tools/posts/out/` (not in git). Run: `(cd web && python3 -m http.server <port> --bind 127.0.0.1) &` then
  `BASE=http://127.0.0.1:<port> VOICE=1 ONLY=<name> NODE_PATH=$(npm root -g) node tests/demos/record.cjs` (names like
  `m-boost`, `s-boost`, `a-bankgap`); stop only the server you started. If a second pass times out, record that video alone.
- Phones keep a video they played for up to a week. After recording again, change `HOW_R` in `web/member/app.js` and `web/admin/more.js` (since 2.122.0): the new address is fetched at once.
- Recording: 3 at a time is fine; `a-bankgap` needs about 8 minutes on its own. Look at the pictures (`SHOTS=<folder>`): a video that finishes can still say something its screen does not show.
- Encoding that plays on the owner's phone (since 2.55.11): 360×720, H.264 Main level 3.1, crf 30, yuv420p, faststart;
  AAC 44.1 kHz stereo 64k. Check with `ffprobe` and `ffmpeg -v error -i f -f null -`.
- `m-hold` (member, 86 s, 2.59.1) is the `hold` entry in record.cjs (`TWICE`; `s-hold` is its share twin): Home on hold, the three
  choices, a day promised (fake `memberChoose`/`memberHold` remember it), help, leave, then Pay's BP reference. `locale: 'en-ZA'`
  on a video starts its own browser with that LANG, so date boxes read 30/12/2026. Share copy:
  `tools/posts/out/new-feature-videos/members/0-on-hold-choose-one-promise-a-day.mp4`. `a-left` (96 s) and `a-buddy` (90 s) say
  "once everything late is paid and checked" since 2.59.2. Since 2.59.3 the app's texts say it too (Home, Pay, the FAQ, the reminder,
  `society-facts`; `tests/unit/holdwords.test.mjs` checks).
- Pictures: `letterhead-post` skill and `tools/posts/render.mjs`. Always run `fact-checker` before anything is posted.

## 6. Suggested next steps (ask the owner which first)
1. Close the first month with the owner, once both sides are R50 or less.
2. Help the owner through the statement and the Approvals list, with the new kinds.
3. The owner's answer on K (section 4); a review of the files the reviews did not cover.
4. Tidier screens: the rest (move once-only tools, reason chips). Remove the clean-up screens after 2 clean statements.
5. On 31 Jan decide: the on-hold choices, extra time, the buddy and pay links, the boost pot.
