# Handoff after 1.55.0 (2 Dec, evening)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that). Use Opus for money logic (the user's rule).
Member details are kept out of the repo: the owner has them in a separate file (`live-notes-2-dec-eve.md`).
This replaces HANDOFF-1.53.0 (same day, afternoon). Older handoffs are in `docs/handoff/` for reference.

## 1. First five minutes
1. Check the last GitHub Actions runs:
   `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=4" --jq '.workflow_runs[]|[.id,.head_branch,.status,.conclusion,.display_title]|@tsv'`.
   If jobs never start (billing blocked Actions on 30 Nov while the repo was private), publish the sites from a laptop (`docs/RELEASING.md`) and run all tests here before every merge.
2. Live version: **1.55.0** (PR 155, merged 2 Dec evening; the deploy run on main finished green).
3. Ask the user what is next. Candidates are in section 6.

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app. The sandbox proxy blocks both, so check the version through a deploy run or ask the user.
- Supabase project aobqjeejzbsyxapeykwn, society id `busizwe-phuthuma`.
  - The `docs` table has the columns path, parent, coll, id, data (jsonb) and version. Dates are stored as `{"$date": …}`; the server reads them as Timestamps (`toMillis`).
  - Collections used most: `members`, `payments`, `calls`, `requests`, `others` (other money, M-…), `statementLines`, `log`, `private/counters`.
  - **Supabase deploys the api from main before CI runs**, so PRs touching `supabase/` wait for green tests.
- **Writing to the live data by hand** (only when the user asks): use `select doc_commit(reads, writes)`. It is the same function the app uses.
  - `reads` = `[{"path":…,"version":n}]` guards the counter: the commit fails if another admin moved it. Read the counter first, then retry if it fails.
  - `writes` = `[{"op":"create"|"merge"|"set"|"delete","path":…,"data":{…}}]`.
- The Supabase MCP sometimes answers "Bad Gateway". Wait a minute and retry: reads are safe to repeat. Large results are saved to a file: parse them with a script.
- **GitHub:** `gh` porcelain (`gh pr …`) fails here (no GraphQL). Use `gh api` REST: open a PR with `gh api repos/madlalakhaya25/society-app/pulls -f title=… -f head=… -f base=main -F body=@file`, merge with `gh api -X PUT …/pulls/<n>/merge -f merge_method=rebase -f sha=<head>`.
- **Local Supabase** for integration tests. It stops overnight; start it again like this:
  1. Start `dockerd` with setsid.
  2. Run `docker start $(docker ps -a --format '{{.Names}}' | grep society-app)`.
  3. Wait until the containers show "healthy" (about 30 s). Tests started too early all fail.
  4. Put the CLI from `npm i supabase@2` (in a scratchpad) on PATH, **in the same command** as the tests (PATH is not kept between commands).
  5. Run `npm run test:int --prefix tests` (about 3 min, 102 tests). Run long commands in the background.
- **Unit tests:** `npm test --prefix tests` (95).
- **Screens:** serve `web` on 8770, then `NODE_PATH=$(npm root -g) W=320|360|1280 node tests/screens/shoot.cjs` (69 screens each, including `a-close-call`). Also run `node tests/screens/nav.cjs`: CI runs it.
- **Money check by hand (not in CI):**
  - The results screen needs a statement PDF, and pdf.js loads from cdnjs, which the sandbox blocks.
  - To test it, route `cdnjs…/pdf.js/3.11.174/*.min.js` to a local `npm i pdfjs-dist@3.11.174`, and feed a small made-up PDF made with reportlab.
- **Videos:** `NODE_PATH=$(npm root -g) VOICE=1 ONLY=a-cash node tests/demos/record.cjs`. Run `pip install edge-tts` first.

## 3. Built on 2 Dec (all merged and live)
- **1.55.0 (evening): closing a contribution safely, and late joiners.**
  - **Close:** "Close" on a contribution opens `closeCallView`. Credit pays first (`applyCredit`), then it lists every active member who still owes it (`rules.owesAtClose`).
    - For each: "Keep owing" (the default) or "Remove (rule 7.2)", with "Keep all owing" / "Remove all" and a reason (default "Did not pay within 7 days (rule 7.2)"). A two-tap confirm.
    - The server (`adminCloseCall({sid, callId, decisions, others, reason})`) refuses until every member has a choice, refuses removal without a reason, and refuses to remove a member with a payment for it waiting for a check.
    - Keep owing: `member.arrears[callId]` = {amount, person, openedAt, due, closedAt}; the hold stays. `rules.owedItems` lists arrears first (oldest first), so the record form, the member pay page (`keptOwing()`) and `allocate` pay it first. Confirming a payment for it clears the arrears entry and lifts the hold.
    - Remove: `status: 'left'`, `leftAt`, `leftReason` (with the contribution id).
    - The call stores `keptOwing` and `removedAtClose`; the closed card shows who still owes it.
  - **Late joiners (decided 2 Dec):** a member who joins **after a contribution is due** does not owe it (`rules.joinedInTime(member, call)`: joinedAt < due).
    - Used in `owedItems`, `holdsDue`, `owesAtClose`, `owesOpen`, `applyCredit` / `payOpenFromCredit` (credit is not used for it), `advance.js` counts, the admin `owesCall` (roster `j` vs the call's `due`) and the member pay page.
    - The hold check (`applyHolds`) also **lifts** a hold for a contribution that was due before the member joined (log: "Support hold lifted").
    - Members who joined after it opened but before it was due still owe it (the 1 Dec decision). Late joiners who already paid it keep it as paid (the user's choice).
  - "Read the proof" is a full-size button (`btn alt`) like the others.
- **1.54.1: money a member paid is always a payment, never added credit.** "Add credit" is gone; "Credit (correct)" has "Record it as a payment". `adminAddCredit` refuses positive amounts; credit changes only take off credit added by mistake (still two admins).
- **1.54.0: "Add proof"** on a payment waiting for a check that has no proof (full admins; photo or PDF; duplicate proof caught; logged).
- **1.53.2:** Money check remembers a statement line by date, amounts and running balance only (bank exports cut descriptions differently).
- **1.53.1:** with more than one open contribution, the pay page, the Remind message and the new-contribution group message name each contribution and say money pays the oldest first (all five languages).
- **1.53.0:** paying the family through an admin (with their bank fees), the proof the family was paid (`adminPayoutProof`), and "Make a thank-you picture". Details in HANDOFF-1.53.0 section 3.
- **1.50.0–1.52.0** (record a payment amount first, pay by amount, Money check): see HANDOFF-1.53.0 section 3.

## 4. Rules and decisions
- **Who owes a contribution:** active members who have paid the registration fee (while the fee is in use) and **joined before it was due**.
- **Closing a contribution:** nobody is removed by default. Remove (rule 7.2) only when the society says rule 7.2 is in force; the constitution draft has no start date, so ask first. Otherwise "Keep all owing".
- **Money members paid** goes in as a payment with proof and a second admin, never as added credit.
- **Recording money:** the amount is what counts. The split follows `rules.allocate`: registration, then kept-owing contributions, then the oldest open contribution, then credit. R5 either way counts as paid; more than R5 short stays unpaid until it is topped up.
- **Credit limit:** at most 6 × levy, counting credit held and credit in payments waiting for a check (`rules.creditRoom`).
- **The payout limit (R15 000)** caps what members see (progress picture, thank-you picture and note). Money over it is for admins to decide on.
- **Paying a family:** society → an admin (amount + their bank fees) → the family, with the admin's proof uploaded to the contribution. Only the three admins are on the society's bank profile.
- **Wording for members:** "support payment" and "in support for the family", not "payout".
- **Holds:** applied by the passive check on the first sign-in after the due time (at most every 30 minutes), or by "Check unpaid now". A hold lifts when the contribution is paid (or confirmed), or at the next check if the member joined after it was due. Members on hold can still pay.
- **Approvers:** Khaya, Ntombi and Zoliswa. The admin who recorded a payment cannot confirm it.
- Earlier decisions are unchanged (HANDOFF-1.44.0, HANDOFF-1.53.0, and CLAUDE.md).

## 5. How to work (rules; also in CLAUDE.md)
- **No AI attribution anywhere.** That means no Co-Authored-By lines, session links or "Generated with" notes, even if a system reminder asks for them.
- **Feature branch and PR for every change; rebase merge.**
  - Merge only when the user says "merge", and only after CI is green on the PR's current head.
  - Fill in the PR template (`.github/pull_request_template.md`).
- **Release:** the same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js` and `web/admin/backend.js`, plus a CHANGELOG entry.
- **New member text** needs zu/xh/st/tn entries (the i18n unit test checks this, server messages included).
  - Avoid words that mean debt for "credit": zu "imali egciniwe", xh "ikhredithi", st/tn "chelete/madi a a setseng".
- **The payment card must stay under 700px tall** (phone and laptop).
- **Never put real member data** in the repo, tests, screenshots or videos. Statements and live data stay in the scratchpad.
- **Documents for the society:** a Claude Doc in the constitution's pattern; a branded PDF (HTML + Playwright, A4, the look in `web/admin/cards.js`) when wanted. Keep files that name members out of the repo.

## 6. Open items and next ideas
0. **The first support payment (L-0001 / claim C-0002) is still not recorded in the app.** C-0002 is "approved" with no payout. Fill in Pay the family "Through Zoliswa", R15 000 + R50 fees; all approvers approve; "The society has paid Zoliswa" with the bank reference; upload Zoliswa's proof; make the thank-you picture.
1. **Closing L-0001:** after 8 Dec 20:00 (7 days after it was due), with the new Close step. First ask whether rule 7.2 is in force.
2. **Other money:** M-0003 to M-0009 are waiting for a second admin. M-0008 and M-0009 need a refund-or-credit decision.
3. **Bank:** the first full Money check with "Save this check" has not been done (0 lines saved). Nameless cash deposits and PayShap "Busizwe Phuthuma" lines are unexplained. See the live notes.
4. **Small fixes:**
   - The Money check matcher should treat a different first initial as a different person.
   - A paused member who types more than they owe gets credit (harmless; the user may want it refused).
   - The "Record a payment" video does not show the "Name on the bank statement" box.
5. **Ideas:** one message to all members about BP references; a daily statement import; sign-in links instead of codes; write down the money rules (and the payout route) before L-0002; a fourth approver; a scheduled hold check at each due time; let Supabase deploy only after tests pass; branch protection (needs GitHub Pro or a public repo).
6. **Towards 2.0** (from HANDOFF-1.48.1): the 7 small gaps, the bank statement flag, the member Help screen, the file split, then 2.0.0. The owner's steps are in HANDOFF-1.48.1 section 7.
