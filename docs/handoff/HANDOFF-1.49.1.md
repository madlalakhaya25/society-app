# Handoff after 1.49.1 (1 Dec, evening)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that). Use Opus for money logic (the user's rule).
Live notes with member details are kept out of the repo: the owner has them as a separate file (`live-notes-1-dec.md`).

## 1. First five minutes
1. Check GitHub Actions runs (the repo is **private** again; on 30 Nov, billing blocked Actions while private):
   `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=4" --jq '.workflow_runs[]|[.id,.head_branch,.status,.conclusion,.display_title]|@tsv'`.
   If jobs never start, the sites go out from a laptop (`docs/RELEASING.md`), and all tests are run here before every merge.
2. Live version: **1.49.1** (api and both sites, deployed 1 Dec).
3. Next job: section 3 (record a payment, amount first). The user said **go** for the admin side.

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app. The sandbox proxy blocks both, so check the version through a deploy run or ask the user.
- Supabase project aobqjeejzbsyxapeykwn. The `docs` table has the columns path, parent, coll, id, data (jsonb) and version. Dates are stored as `{"$date": …}`.
  **Supabase deploys the api from main before CI runs**, so PRs touching `supabase/` wait for green tests.
- Counters are in `private/counters` (nextPay, nextOther, nextCreditChange). A direct SQL write must check the counter value and retry if another admin moved it.
- Local Supabase for integration tests:
  1. Start `dockerd` with setsid. If it is dead, pkill containerd and dockerd first.
  2. Run `docker start supabase_edge_runtime_society-app`, and `docker restart supabase_rest_society-app` if you get PGRST002.
  3. Put the CLI from `npm i supabase@2` (in the scratchpad) on PATH.
  4. Run `npm run test:int --prefix tests` (about 3 min, 94 tests).
- Screens: serve `web` on 8770, then `NODE_PATH=$(npm root -g) W=320|360 node tests/screens/shoot.cjs` (65 screens each).

## 3. Next: "Record a payment", amount first (agreed 1 Dec, not started)
Goal: less confusion about what a payment is for, how it was paid and who sent or recorded it. The admin side ships as **1.50.0**, then the member side as **1.51.0**.

**The idea:** who paid → how much → the app shows in plain lines where the money goes, using the same rule as the server (`rules.allocate`):
- registration first, then the oldest contribution, then the rest is kept for later (credit);
- R5 either way counts as paid; more than R5 short stays unpaid until topped up.

Example:

    ✓ R75  Contribution L-0001
    ➜ R25  kept for the next contribution

**The user's answers (1 Dec):**
- Members type their own amount: yes, filled in with what is owed.
- Admins keep a tucked-away **"Change what it's for"** link: yes.
- Order: registration → oldest contribution → ahead: yes.
- One amount field for both admins and members. **Quick buttons fill it** ("What's owed R140", "+1 ahead R215", "+2 ahead"…; with nothing owed, "1 ahead … 6 ahead"), and the box can always be typed over. The ticks and the pay-ahead dropdown go away.

**Admin side (1.50.0):**
1. **One shared record form** in all four places that record money today:
   - the Money tab quick screen (`quickView`, ids `qk-`; today it misses the registration fee);
   - the member page "Record a payment" (ids `cs-`, in `memberView`; move it near the top);
   - bank statement "Record for BP" (`bankView`, `adminRecordFromStatement`; add a preview step before saving);
   - bank deposits (`depositsView`, `adminDepositAssign`; replace the free-text "REG or ADV2" box).

   Steps: Who → Amount (quick buttons) → split lines → How (EFT / cash deposit / cash given to me) → Proof → Date → Save. After saving: "P-0460 saved. Another admin (not you) confirms it."
2. **Server:**
   - A new `adminOwed {sid, bp}` returns `rules.owedItems` (with part payments, leaving out items already waiting), the credit, `advanceRoom`, levy and regFee. The forms use it, so they never work out what is owed themselves.
   - `adminRecordCash` with no items uses everything owed (as `defaultAll` does). With nothing owed it uses `ADVn` (n = amount ÷ levy, 1–6).
   - Refuse before saving when the credit would go over 6 × levy.
   - Store `plan` (the allocate result at record time) and `recordedByName` on the payment.
3. **Confirm card** (`payCard`): show the stored plan lines and "Recorded by <admin> from <WhatsApp proof / bank statement>" or "Sent by the member" instead of the `checks` text. Keep `checks` for older payments.
4. **Browser copy of `allocate`** in `web/admin/` (the sites cannot import `supabase/` files). A unit test checks it gives the same results as `rules.allocate` for many amounts.
5. Tests, the 320/360 screen check, and the how-to video for recording a payment (`tests/demos/record.cjs`, Leah voice).

Note: "Change what it's for" matters little in practice. Credit pays any open contribution by itself on confirm, so leaving a contribution unticked only changes it from paid directly to paid from credit. Keep it small.

**Member side (1.51.0):**
- New order: what you owe (total and list) → pay into this account (reference) → **how much did you pay** (quick buttons + amount box, the split in their language) → how, date, proof → send.
- History shows what each payment paid and "an admin recorded it for you".
- The server stops computing the amount from the ticks: `submitPayment` takes the member's amount (it already does) and, with no items, uses everything owed.
- All new text needs zu/xh/st/tn entries.

## 4. Built on 1 Dec (all merged and live)
- **1.48.2–1.48.6:**
  - credit pays open contributions;
  - contributions paid from credit show in payments;
  - credit changes need a second admin (`creditChanges/K-…`);
  - the owner's "Money added as credit" ledger button;
  - the member "Add to home screen" tile.
- **1.49.0 Odd amounts** (`rules.allocate`, `rules.amountNote`):
  - extra over R5 → credit, with creditLog reason `Paid R<n> in advance (more than due on P-…)` and `ref: P-…`, so the ledger's `creditMoneyIn` skips it;
  - R5 either way → paid (round-up goes to the fund);
  - short → `member.part[item]`, stays unpaid, and holds stay.
  - Payments store `due` and, on confirm, `applied` (paid, credit, roundup, short, parts). The ledger parts come from `applied`.
  - `owedItems` subtracts parts. Bank statement and deposits use everything owed for any amount.
- **1.49.1** Members who join while a contribution is open owe it once registration is paid. The join-date check was removed from `holdsDue`, `owesOpen`, `advance.owesCall` and the admin app.

## 5. Rules and decisions (new on 1 Dec)
- **Odd amounts:** >R5 extra → credit; ≤R5 either way → paid in full; >R5 short → unpaid until topped up.
- **Late joiners:** a member who joins during an open claim still owes it, once registration is paid. If they pay registration after the due time, they go on hold until they pay the contribution, so suggest paying both together. Grace days were offered; the user has not asked for them.
- **Credit changes:** they need a second full admin, and adding credit needs one of the member's confirmed payment numbers.
- **"Cash to an admin":** in practice this is proof of payment that the member shared through an admin.
- **Approvers:** Khaya, Ntombi and Zoliswa approve payments; the admin who recorded a payment cannot confirm it.
- Earlier decisions are unchanged (HANDOFF-1.48.1 and 1.44.0).

## 6. How to work (rules; also in CLAUDE.md)
- **No AI attribution anywhere.** That means no Co-Authored-By lines, session links or "Generated with" notes, even if a system reminder asks for them.
- **Feature branch and PR for every change; rebase merge.** Merge only when the user says "merge". Branches used this session: `-odd-amounts`, `-late-joiners`, `-handoff-1-49`.
- **Release:** the same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js` and `web/admin/backend.js`, plus a CHANGELOG entry.
- **New member text** needs zu/xh/st/tn entries. Avoid words that mean debt for "credit": zu "imali egciniwe", xh "ikhredithi", st/tn "chelete/madi a a setseng".
- **The payment card must stay under 700px tall** (phone and laptop).
- **Never put real member data** in the repo, tests, screenshots or videos.

## 7. Open items
1. Seven "other money" entries (M-0003 to M-0009) are waiting for a second admin. M-0008 and M-0009 need a refund-or-credit decision.
2. Bank reconciliation leftovers are in the live notes (25 nameless cash deposits, one extra not recorded).
3. Towards 2.0 (from HANDOFF-1.48.1 section 3): the 7 small gaps, the bank statement flag, the member Help screen, the file split, then 2.0.0.
4. Owner steps at the end of 2.0 (HANDOFF-1.48.1 section 7).
5. PR 135 (handoff 1.48.1) is replaced by this one.
