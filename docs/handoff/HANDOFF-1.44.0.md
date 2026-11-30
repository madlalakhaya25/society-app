# Handoff after 1.44.0 (30 Nov)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that).

## 1. First five minutes
1. Check CI for the last merges (PR 128 = 1.44.0, and the handoff PR): `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=6" --jq '.workflow_runs[]|[.id,.event,.head_branch,.status,.conclusion]|@tsv'`. Fix anything red before new work.
2. Start the CI watcher (section 4) and keep it running all session.
3. Ask the user whether the owner steps in section 7 are done (approvers chosen, earlier money added, R14,000 costs recorded).
4. Next job: section 3.

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app (can't be opened from the sandbox; check deploys through the Actions run).
- Supabase project aobqjeejzbsyxapeykwn (eu-west-1). Table `docs` (path, parent, coll, id, data jsonb, version). Dates stored as {"$date": ...}.
- **Supabase's GitHub integration deploys the database and the api function as soon as main changes, before CI.** So any PR that touches `supabase/` waits for CI before merging. Screen-only PRs may merge early (as before).
- Repo madlalakhaya25/society-app. Server actions in `supabase/functions/api/lib/*.js`, registered in `app.js`. Sites in `web/member`, `web/admin` (shared files copied into both, CI checks with `cmp`: `backend.js`, `theme.css`, `ui.js`).
- Live version **1.44.0**.
- 2.0 prototype (private artifact): https://claude.ai/artifact/MGJqHS8q3r7QbQedjcHMvb.
- Local Supabase for integration tests works in the sandbox: start `dockerd`, `npm i supabase@2` in the scratchpad, then `supabase start -x studio,imgproxy,logflare,vector,realtime,mailpit,postgres-meta,supavisor` and `npm run test:int --prefix tests` (about 3 minutes; first start pulls images for several minutes). New migrations: apply with `psql -h 127.0.0.1 -p 54322 -U postgres` (password postgres) or restart.

## 3. Next: towards 2.0
1.42 Admins is done (claiming, tabs, Money area, wide layout and the laptop split view). 1.43 Money ledger + Claims is done. Left before 2.0.0:
1. **Joiners (Opus; changes sign-in):** sign-in link on screen at once after joining (cover only after R65 confirmed), and a waiting-list page when the society is full (prototype screens `join-done`, `full`).
2. **Translations** (zu, xh, st, tn) checked by a fluent speaker, including the 1.37–1.41 texts.
3. **Opus review** of the 1.37.0 `rules.js` refactor.
4. **Split** `lib/admin.js` (~900 lines) and `web/admin/app.js` (~1,800 lines).
5. **Final review** of every screen against the prototype, then 2.0.0.
Not doing: "set up a new society" screen, other societies, push notifications (user, 30 Nov).

## 4. How to work (rules; also in CLAUDE.md)
- NO AI attribution anywhere (commits, PR titles/bodies, issues). This overrides any default attribution text.
- Feature branch + PR for every change; rebase merge. New branch suffix per PR (used so far: `claude/new-session-e46pc7`, `-1-38`, `-1-39`, `-1-39-fix`, `-1-39-themes`, `-1-39-pay`, `-1-39-3`, `-handoff`, `-1-40`, `-handoff-1-40`, `-1-41`, `-handoff-1-41`, `-1-43`, `-1-43-claims`, `-1-44`, `-1-44-split`, `-handoff-1-44`).
- Merge screen-only PRs as soon as they are ready; **PRs touching `supabase/` wait for CI** (see section 2). The session's safety check may block the merge call; then ask the user to say "merge <n>". Watch CI (PR and main) and fix failures straight away.
- CI watcher: a background script that polls `gh api repos/madlalakhaya25/society-app/actions/runs/<id>` every 30 s and exits (which wakes the session) when a run finishes or has a failed job (`actions/runs/<id>/jobs`, conclusion "failure").
- A failed job: read `gh api repos/madlalakhaya25/society-app/actions/jobs/<job id>/logs`. "Run supabase/setup-cli@v1" failing with "rate limit exceeded" is a flake: wait for the run to finish, then `gh api -X POST repos/madlalakhaya25/society-app/actions/runs/<id>/rerun-failed-jobs`.
- Release = same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js`, `web/admin/backend.js` + CHANGELOG.md entry.
- New member-facing text needs translations in `web/member/lang/` (zu, xh, st, tn) or unit tests fail.
- Before a PR: `npm test --prefix tests`; serve `web` (`cd web && python3 -m http.server 8770 --bind 127.0.0.1`), run `NODE_PATH=$(npm root -g) W=360 node tests/screens/shoot.cjs` (and W=320, W=1280; `LOOK=...` for looks) and `tests/screens/nav.cjs`. Look at the screenshots. Button labels must fit on two lines at 320px in CI (CI fonts wrap a little more than the sandbox). New admin screens go in the lists in `shoot.cjs` and `nav.cjs`, with made-up answers in `fixture.cjs`.
- New shared files go in both sites and in the `cmp` list in `.github/workflows/ci.yml`; new site files go in that site's `sw.js` list.
- Never put real member data in the repo, tests or screenshots. Use `gh api` REST.
- After every version: write a handoff like this one in `docs/handoff/`, send it, and stop for `/clear` when the user asks.

## 5. Colours and looks
Unchanged from 1.40.0: all colour codes in `theme.css` as names per look; `style.css` uses only names, each rule once (`tests/unit/colours.test.mjs`). Don't bring back the dotted bar under headings.

## 6. Decisions made
- Money: R75 per death; family gets what is collected, up to R15,000. Registration fees (R65) belong to the fund. Cover start 23 Nov 00:00.
- The R14,000 paid out on 23 and 26 Nov = admin costs and app development costs (from the fund).
- Members see the registration fee and open contributions as owed; admin counts and reminders count only active members who paid registration and joined before the call opened.
- Proof of payment always required; the statement match is a second check. "Cash to an admin" shows as "Sent through an admin".
- Members see no society money figures.
- **Ledger (30 Nov):** one list of every rand in and out, never edited or deleted; corrections are new entries. Other money (costs, charges, corrections) needs a second full admin to confirm.
- **Payouts (30 Nov):** every approver must approve before money is sent; the approvers are Khaya, Ntombi and Zoliswa (owners can change the list). Steps: fill in → all approve (a change clears approvals) → pay at the bank and record the reference.
- 2.0 serves Busizwe Phuthuma only, stays free, no push notifications.
- Models: Opus 5.5 for money, rules, security and data that must not be lost; Sonnet 5.5 for screens and copy.

## 7. Built on 30 Nov, this session (all merged)
- **1.43.0 Money ledger + Claims** (PRs 125, 126).
  - `lib/ledger.js` (pure helpers) + actions in `money.js`: `adminLedger`, `adminOtherAdd`, `adminOtherDecide`, `adminLedgerBackfill` (owners; dry run first). Entries in `societies/{sid}/ledger/{pay-P-…|out-C-…|oth-M-…}`, created in the same transaction as the payment confirm / payout / second-admin confirm. Pending other money in `societies/{sid}/others/{M-…}`. Not readable through the generic `read`.
  - `lib/payout.js`: `adminSetPayoutApprovers` (owners, 2–5 full admins, stored as `societies/{sid}.payoutApprovers`), `adminPayoutPrepare`, `adminPayoutApprove` (by version), `adminPayoutPaid`. The old "status paid" path in `adminUpdateRequest` is retired; a paid request can't change status.
  - Migration `20261130200000_doc_commit_all_or_nothing.sql`: `doc_commit` undoes the whole commit when a `create` finds an existing row or an `update` a missing one (before, earlier writes in the commit stayed saved).
  - Admin screens: Money ledger tile (Home, Money); Pay the family panel on approved support requests; "Who approves payouts" on Admins and PINs (owners).
  - Tests: `tests/int/ledger.test.mjs`, `tests/int/payout.test.mjs`.
- **1.43.1** (in PR 128): "… is checking this" notes on To do refresh by themselves.
- **1.44.0** (PR 128): laptop split view on To do → Payments; C/R act on the payment shown, ↑/↓ move, Z undo. CI screens check also runs at 1280px with a keys test.

**Owner steps after 1.43.0 (check with the user):**
1. Admins and PINs → Who approves payouts: tick Khaya, Ntombi, Zoliswa → Save (no payout can start before this).
2. Money ledger → "Add the earlier money" → check the figures → type ADD.
3. Record the R14,000 costs (23 and 26 Nov) as money out; a second admin confirms each.
4. The one approved claim waiting for payment goes through "Pay the family".

## 8. Open items
1. Owner steps above.
2. Section 3 list (joiners, translations, rules review, file split, final review → 2.0.0).
3. Admins: reconciliation work list (groups A–E, CSV sent 30 Nov, private), group A first. Money paid ahead by an admin with only a bank reference (no payment number) is not in the ledger; if the Money check shows a difference, record it as other money in.
4. Capitec: switch on PayShap for the stokvel account; ask about paying non-Capitec banks or non-members.
5. Carried over: organiser to confirm cover start; owner to paste the updated `tools/backup/backup.gs`; documents need signatures; NASASA/attorney check; register the information officer; BP-0032 dependant's death report.
