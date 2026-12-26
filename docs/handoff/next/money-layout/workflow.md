# Admin money pages: jobs, map, better version, build order

Read from code 2.88.8 (`web/admin`; `lib/` = `supabase/functions/api/lib`). Taps counted from code, from To do.

## 1. The jobs

| Job | Today | Better |
|---|---|---|
| Member sent a slip | Record a payment > slip > member > Save: 2 screens, 5 taps | Same, first in Money in |
| Check a payment | To do > next payment > slide: 1 screen, 2 taps | Keep |
| Statement arrives | Two uploads, then To do and Fix the money: 4-5 screens, 8+ taps | Money > Bank > upload > one list: 2 screens |
| Payment is wrong | Four starts: member page, Bank vs app, Approvals, Fix the money | Member or Bank; both send to Approvals |
| Second admin confirms | Approvals, Needs your approval, Confirm with one tap, Money ledger | One Approvals page |
| Approve a family payment | Needs your approval > Families to pay > approve twice: 3 screens, 5 taps | Approvals > family card > approve twice: 2 screens, 4 taps |
| Pay a family | Families to pay: fill in, approvals, pay, proof | Same, under Families |
| What did one member pay | Find > name > member: 2 screens, 2-3 taps | Keep |
| Month end | Ledger > By month > Download; Bank vs app; nightly check under More | Books, with "Bank agrees / R… apart" |
| Super admin repairs | More > Fix the money > Check > why > Send: 2 screens, 6 taps | Money > Bank > Checks |

## 2. Where everything goes

Bank vs app has **18 groups, not 11** (`lib/bankgap.js:36-55`).

| Today | New place | Plain name |
|---|---|---|
| **Bank vs app:** waiting | Bank | Confirm: it is in the bank |
| unrecorded, unknown, parked | Bank | Say who paid |
| certain, likely; Ties to look at; "N tied by the app" | Bank | Match to a payment |
| differs, dateFar | Bank | Put the amount or date right |
| notSeen, outApp | Bank | In the app, not in the bank |
| undone | Bank | Undone, but the money came |
| outBank | Bank | Write down money that went out |
| notSaved | Bank | Upload this statement again |
| app, timing, spare, fees, noted | Bank, folded | Explained |
| Row buttons (Record, Split, Park, Note, Restore, Reject, Correct, Use bank date, Untie, Put back, Ask Claude) | Same rows | Same |
| Cash batches | Money in | Cash paid in together |
| Bank line keys (super) | Bank > Checks | Old deposits: add bank line |
| **Check the bank statement:** upload, Save | Bank | Upload a statement |
| W; A, C; E; S | With waiting; unrecorded, unknown; notSeen; noted | As above |
| B paid twice, D odd amounts, unlinked deposits, Add a deposit | Bank, own buttons kept | Say who paid |
| Totals folds, Excel | Bank, folded | Detailed comparison |
| **Fix the money:** 14 nightly checks, Run it now | Bank, second part | Checks on all records |
| bankLines, usedLine, holdChain (super) | Checks | Line on wrong payment; Credit line missing; Holds after a restore |
| moneyOut, charge hints | Bank | Write down money that went out |
| Payments smaller than their bank line | Bank | Put the amount right |
| Claude saw these in the bank | Approvals | Seen in the bank? |
| Claude's flags | Approvals; note stays on member | Claude's questions |
| Other tools (4, super) | More | Same |
| **Approvals:** all groups | Approvals | By what it changes |
| Needs your approval: fixes, cellphones, family payments | Approvals | Same; families as doors |
| Confirm with one tap: payer links, old fixes, credits, extra days | Approvals | One admin is enough |
| Claude's proposals: switches, limits, decided, put back | More, linked from Approvals | Claude's settings and history |
| Ledger: other money waiting | Approvals | Other money |
| Give back credit (member page) | Stays; door in Approvals | Pay back credit |
| Stop, restart, Finish a family payment | Stay; door in Approvals | Family payment changes |
| With another admin | Approvals | Waiting for someone else |
| Payments to check (with top-ups), Possible doubles, Money recorded twice | To do | Same |
| Payer register | Money in | Who pays for whom |
| Reference reminders | Money in | Ask for the BP number |
| Record a payment, paid ahead | Money in | Same |
| Families to pay, all contributions, How much is short, Remind today | Families | Same |
| Ledger, By month, Record other money, Today, pot, Help to finish, earlier money, Excel | Books | Same |

**Real duplicates (same record, two places)**

1. Claude's proposals: `proposals.js:40`, `lib/adminapprovals.js:70`.
2. Top-up suggestions: `topup.js:23`, `lib/adminapprovals.js:94`.
3. Top-ups to confirm: Payments to check, `lib/adminapprovals.js:95`.
4. Likely ties: `lib/adminbankgap.js:273`, `lib/adminapprovals.js:101`.
5. Bank line repairs: `fixtext.js:21`, `lib/adminapprovals.js:109`.
6. Fixes sent from Approvals: `todo.js:292`, `lib/adminapprovals.js:111`. **Was counted twice on To do** (fixed in 2.89.0).
7. Money recorded twice: `todo.js:275`, `lib/adminapprovals.js:110`. Was one admin on To do and two in Approvals; two in both since 2.89.0.
8. Money out: `lib/bankgap.js:44`, `fixtext.js:22`.
9. Statement upload: `bankgap.js:84`, `moneycheck.js:163`.
10. Flags: four pages (`claudeflags.js:4-8`) plus Approvals.
11. Nightly checks: Fix the money and the nightly page (`fixtext.js:119`).

## 3. The first idea, challenged

**One approvals page: yes, with changes.**

- More than five places exist. Other money (`more.js:81`), seen marks (`nightcheck.js:96`), paying back credit (`members.js:565`) and family payment stop/finish are not on To do.
- Keep Payments to check separate: it has the slip, claim lock and slide.
- Do not mix one-admin and two-admin items. Sections: Families; Changes money; Records only; One admin is enough.
- About 32 confirmations a day (brief's log) invite approving by habit. To do's fix card shows no slip or bank line (`todoitems.js:739`); Approvals makes you open it first. Use the stricter check everywhere.

**Family payments: list them, never approve them there.** The server checks approver, own family, version and "not twice", but **not that the approver opened anything** (`lib/payout.js:317-343`). So:

- A door row on top: request number, amount, "1 of 2 approved", red mark if the account changed or payment is blocked.
- No tick box, Tick all, bulk bar, slide or keyboard shortcut.
- The approve button stays only on the full card (account, bank letter, phone-call lock, warnings), tapped twice.
- Filling in, paying and proof stay in Families.

**One bank list: half right.** Bank vs app covers one statement and adds up to the cent; nightly checks cover all records. Mixed, the total means nothing. So two parts: **This statement** (grouped by action, with its total), then **Checks on all records**, loaded when opened (heavy reads together caused the 23 December timeout).

**Fix the money moves to Money: yes**, as part of Bank. Super-only steps say "A super admin does this".

**Done list:** no single server list exists. Start with links to the activity log and Claude's history.

**Decided 26 Dec 2026:** undoing a double needs two admins, or a super admin alone while the switch is on (2.89.0).

## 4. Build order

The order is now three pull requests: see `README.md`. The table is kept for what each part touches.

| # | Release | Touches | Server | Tests |
|---|---|---|---|---|
| 1 | Count each fix once; doors to hidden approvals | adminnav, todo | None | adminnav, secondadmin, todoextras |
| 2 | Money in four parts, Fix the money included | calls, app, adminnav, nightcheck words | None; server texts name old pages, so old names must keep working | adminnav, moneyout (both expect "More": change on purpose), nav.cjs |
| 3 | One Approvals page | approvals, todo, proposals | None: joined in the browser by record number | approvals, approvalsfix, twoapprovers, ownpayout, batchover. **New: a family payment never has a tick box** |
| 4 | One upload | bankgap, moneycheck | None | bankgap, bankcsv, recordall, moneycheck |
| 5 | Bank list by action, Checks below | bankgap, fixmoney, topup | None | bankgap (same total), bankr2, bankr3, topup. **New: every group, tool and check has one place** |
| 6 | One row style, help folded | styles | None | layouts235, contrast, controls, screens |
| Later | "Opened" needed before approving a family payment or fix; Done list | payout, fixes | Yes | payout, fixes |

Old links and Back keep working throughout.

## Not checked

No tests run, no live data read, no taps timed. Limited-admin screens not viewed. Open deposits may also show under "Say who paid" (`lib/bankgap.js:160`).
