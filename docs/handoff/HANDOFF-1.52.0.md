# Handoff after 1.52.0 (2 Dec, morning)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that). Use Opus for money logic (the user's rule).
Member details are kept out of the repo: the owner has them in a separate file (`live-notes-2-dec.md`).
This replaces HANDOFF-1.49.1 (PR 143) and HANDOFF-1.48.1 (PR 135). Those PRs were never merged: close them when this one is merged.

## 1. First five minutes
1. Check the last GitHub Actions runs:
   `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=4" --jq '.workflow_runs[]|[.id,.head_branch,.status,.conclusion,.display_title]|@tsv'`.
   If jobs never start (billing blocked Actions on 30 Nov while the repo was private), publish the sites from a laptop (`docs/RELEASING.md`) and run all tests here before every merge.
2. Live version: **1.52.0** (api and both sites, merged 2 Dec; the deploy run on main succeeded).
3. Ask the user what is next. Candidates are in section 6.

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app. The sandbox proxy blocks both, so check the version through a deploy run or ask the user.
- Supabase project aobqjeejzbsyxapeykwn, society id `busizwe-phuthuma`.
  - The `docs` table has the columns path, parent, coll, id, data (jsonb) and version. Dates are stored as `{"$date": …}`.
  - **Supabase deploys the api from main before CI runs**, so PRs touching `supabase/` wait for green tests.
- Counters are in `private/counters` (nextPay, nextOther, nextCreditChange …).
- **Writing to the live data by hand** (only when the user asks): use `select doc_commit(reads, writes)`. It is the same function the app uses.
  - `reads` = `[{"path":…,"version":n}]` guards the counter: the commit fails if another admin moved it. Read the counter first, then retry if it fails.
  - `writes` = `[{"op":"create"|"merge"|"set"|"delete","path":…,"data":{…}}]`.
  - On 1 Dec, P-0472 and P-0473 were written this way, as "Recorded by Khaya from an unlinked bank deposit", with a deposit doc and a log entry for each. A second admin confirmed them in the app.
- The Supabase MCP sometimes answers "Bad Gateway". Wait a minute and retry: reads are safe to repeat. Large results are saved to a file: parse them with a script.
- **Local Supabase** for integration tests. It stops overnight; start it again like this:
  1. Start `dockerd` with setsid.
  2. Run `docker start $(docker ps -a --format '{{.Names}}' | grep society-app)`.
  3. Wait until the containers show "healthy" (about 30 s). Tests started too early all fail.
  4. Put the CLI from `npm i supabase@2` (in a scratchpad) on PATH.
  5. Run `npm run test:int --prefix tests` (about 3 min, 98 tests).
- **Screens:** serve `web` on 8770, then `NODE_PATH=$(npm root -g) W=320|360|1280 node tests/screens/shoot.cjs` (67 screens each). Also run `node tests/screens/nav.cjs`: CI runs it, and it checks the Money check button text.
- **Money check by hand (not in CI):**
  - The results screen needs a statement PDF, and pdf.js loads from cdnjs, which the sandbox blocks.
  - To test it, route `cdnjs…/pdf.js/3.11.174/*.min.js` to a local `npm i pdfjs-dist@3.11.174`, and feed a small made-up PDF made with reportlab.
- **Videos:** `NODE_PATH=$(npm root -g) VOICE=1 ONLY=a-cash node tests/demos/record.cjs`. Run `pip install edge-tts` first.

## 3. Built on 1–2 Dec (all merged and live)
- **1.50.0, admin side: record a payment, amount first.**
  - One shared form (`web/admin/record.js`) in the Money tab quick screen, on the member page, under bank statement "Record for BP" and under unlinked deposits.
  - The steps: who, then the amount (quick buttons "What's owed / +1 ahead …"), then split lines, then "Change what it's for" (a small link), how, proof, date, and finally the optional "Name on the bank statement".
  - Server:
    - New `adminOwed`.
    - With no items, a payment covers everything owed, oldest first; with nothing owed it is paid ahead (`ADVn`).
    - Credit over 6 × levy is refused before saving.
    - Each payment stores `plan`, `recordedByName` and `source` (`cash` / `proof` / `statement` / `deposit`).
  - The confirm card shows the plan lines and who recorded it, from what.
  - The "6 in advance" count applies only when items are picked by hand.
- **1.51.0, member side: pay by amount.**
  - Order: what you owe, then the account to pay into, then how much you paid (quick buttons + box + split lines in the member's language), then how, date, proof.
  - `submitPayment` takes only the amount and has the same credit limit. History says "An admin recorded it for you".
  - `money.js` (allocate, defaultItems, planFor, quickSteps) is the **same file in `web/member` and `web/admin`**. CI and a unit test check that both copies match each other and `rules.js`.
- **1.51.1:** a red hold box on the pay page and the family page, like the home page.
- **Progress picture (in 1.50.0):** members never see more than the payout limit. At the limit it says "Together we reached the full amount". Admins see the real total and how much is over.
- **1.52.0, Money check.**
  - **Remembers:**
    - "Save this check" stores the matched lines in `statementLines/{key}` (the key is a hash of date, text, amount and balance) and marks their payments as seen.
    - "Dealt with…" saves a note on a line or payment. Saved items go to "Dealt with before" and can be put back.
  - **Matching:**
    - R5 either way counts as the same payment; on a tie, the closest date wins.
    - Two lines can be one payment, and one line can be up to four payments.
    - A first initial picks the member; a name shared by members is never guessed.
    - Lines that match a payment waiting for a check are listed.
    - The bank name and the proof's reference match lines directly.
  - **Suggested pairs ("Could be" + "Yes, this is it"):** amount within R5, the same or the next day, ranked by amount, day, kind, and proof time order. There are no suggestions for lines carrying a BP number.
  - **Read the proof** also reads the time and the payer's reference and saves them (`adminSaveProofFacts` → `proofRead`). The Capitec statement has **no times**, so a time only orders payments within a day.
- The bank statement's "Record for BP" now offers BP lines of any amount, with the split shown before saving.

## 4. Rules and decisions (new on 1–2 Dec)
- **Recording money:** the amount is what counts. The split follows `rules.allocate`: registration, then the oldest contribution, then credit. R5 either way counts as paid; more than R5 short stays unpaid until it is topped up.
- **Credit limit:** at most 6 × levy, counting credit held and credit in payments waiting for a check (`rules.creditRoom`).
- **The payout limit (R15 000)** caps what members see on the progress picture. Money over it is for admins to see and decide on.
- **Holds:**
  - Applied by the passive check on the first sign-in after the due time (at most every 30 minutes), or by "Check unpaid now".
  - A hold lifts when the contribution's payment is confirmed.
  - Members on hold and paused members can still pay.
- **References:** a wrong reference with the right person happens a lot (relatives pay). Admins type it in "Name on the bank statement".
- **Approvers:** Khaya, Ntombi and Zoliswa. The admin who recorded a payment cannot confirm it.
- Earlier decisions are unchanged (HANDOFF-1.44.0, and the rules in CLAUDE.md).

## 5. How to work (rules; also in CLAUDE.md)
- **No AI attribution anywhere.** That means no Co-Authored-By lines, session links or "Generated with" notes, even if a system reminder asks for them.
- **Feature branch and PR for every change; rebase merge.**
  - Merge only when the user says "merge", and only after CI is green.
  - Fill in the PR template (`.github/pull_request_template.md`).
- **Release:** the same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js` and `web/admin/backend.js`, plus a CHANGELOG entry.
- **New member text** needs zu/xh/st/tn entries (the i18n unit test checks this, server messages included).
  - Avoid words that mean debt for "credit": zu "imali egciniwe", xh "ikhredithi", st/tn "chelete/madi a a setseng".
- **The payment card must stay under 700px tall** (phone and laptop). The plan lines replace the "for" line to keep it short.
- **Never put real member data** in the repo, tests, screenshots or videos. Statements and live data stay in the scratchpad.

## 6. Open items and next ideas
1. **Other money:** M-0003 to M-0009 are waiting for a second admin. M-0008 and M-0009 need a refund-or-credit decision.
2. **Bank:**
   - 38 unlinked deposits are open.
   - Nameless cash deposits and PayShap "Busizwe Phuthuma" lines are unexplained.
   - The first full Money check with "Save this check" has not been done yet (0 lines saved). After it, only new items show. See the live notes for the current list.
3. **Ideas from the 1 Dec review:**
   - one message to all members about BP references;
   - a daily statement import;
   - sign-in links instead of codes (109 failed sign-ins; only 46% accepted the privacy notice);
   - write down the money rules before L-0002;
   - a fourth approver;
   - a scheduled hold check at each due time;
   - let Supabase deploy only after tests pass.
4. **Small gaps:**
   - A paused member who types more than they owe gets credit. This is harmless (they are reactivated on confirm), but the user may want it refused.
   - The "Record a payment" video does not show the new "Name on the bank statement" box.
5. **Towards 2.0** (from HANDOFF-1.48.1): the 7 small gaps, the bank statement flag, the member Help screen, the file split, then 2.0.0. The owner's steps at the end of 2.0 are listed in HANDOFF-1.48.1 section 7.
