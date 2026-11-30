# Handoff after 1.48.1 (30 Nov, late)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that).

## 1. First five minutes
1. **GitHub Actions is blocked by billing** (failed payment / spending limit) while the repo is private. The repo was public for a few hours on 30 Nov so CI and deploys could run; it is **private again**. Check: `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=4" --jq '.workflow_runs[]|[.id,.head_branch,.status,.conclusion,.display_title]|@tsv'`. A job that never started has the annotation "recent account payments have failed…" (`gh api repos/madlalakhaya25/society-app/check-runs/<job id>/annotations`).
2. Was **1.48.1's site deploy** done? (main run for "Member on hold sees it at the top…"). The api/database part is live anyway (Supabase deploys from main). If the site deploy did not run, the member site still shows 1.48.0 (no harm: the hold fix is on the server; the site part is the "on hold" status line and the monthly report fix).
3. Ask the user how to deploy and run CI while billing is blocked: (a) fix billing, (b) public again for a while, (c) Google Cloud Build (free daily allowance, owner connects the repo once), (d) owner runs `npx firebase-tools deploy --only hosting` from a laptop. Until then: **run all tests here before every merge** (unit, integration with local Supabase, screens at 320/360/1280).
4. Next job: section 3.

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app (can't be opened from the sandbox).
- Supabase project aobqjeejzbsyxapeykwn (eu-west-1). Table `docs` (path, parent, coll, id, data jsonb). **Supabase's GitHub integration deploys the database and api as soon as main changes, before CI**, so PRs touching `supabase/` wait for tests (here, if CI is blocked).
- Live version: **1.48.1** on the server; sites 1.48.0 or 1.48.1 (see 1.2).
- 2.0 prototype (private artifact): https://claude.ai/artifact/MGJqHS8q3r7QbQedjcHMvb.
- Cloud environment **society-app** (personal) is used by this repo's sessions: allows `speech.platform.bing.com` (for the Leah voice). No secrets saved on it.
- Local Supabase for integration tests: start `dockerd`, `npm i supabase@2` in the scratchpad, put its `node_modules/.bin` on PATH, `supabase start -x studio,imgproxy,logflare,vector,realtime,mailpit,postgres-meta,supavisor`, then `npm run test:int --prefix tests` (about 3 min). Browser walk-throughs: `cd tests/ui && node member.mjs && node admin.mjs` (need the local Supabase).

## 3. Next: towards 2.0
Waiting for the user's yes on this set (suggested 30 Nov):
1. **Small gaps** (each under an hour): payment "checking" claim also on phones (`claimPay` only runs in the laptop `paySplit`); paused Home card shows fee + contribution (`renderPayNow` shows only the fee); front page with Join and Sign in as the two big buttons, the two missing FAQ answers, "R15 000" spacing (`paintFront`); "Sign in with it" after Find my BP number; "WhatsApp an admin" when the family list is closed (`#fam-locked`, `helpInfo`); "list after: N of 14" on admin family-change cards (`appCard`); filter on the activity log.
2. **To do: bank statement flag**: show `seenOnStatement` (saved by `adminMarkSeen`, never read by the admin app) on payment cards and Home, plus "Confirm the N on the statement".
3. **Member Help screen**: FAQ and "WhatsApp an admin", reachable when signed in.
4. **Split** `lib/admin.js` (~920 lines) and `web/admin/app.js` (~1,950 lines).
5. **Final check, then 2.0.0.** After 2.0: owner steps (section 7).
Later (after 2.0): settings screen for fees/bank/limits, tabs on the admin member page, PIN keypad, notices list, 4-step joining, request timeline, member bottom bar. Not doing: other societies, "set up a new society", push notifications, translations (user, 30 Nov).

## 4. How to work (rules; also in CLAUDE.md)
- NO AI attribution anywhere (commits, PR titles/bodies, issues).
- Feature branch + PR for every change; rebase merge. Branch suffixes used: … `-1-44`, `-1-44-split`, `-handoff-1-44`, `-1-45`, `-1-46`, `-1-47`, `-1-48`, `-rules`, `-handoff-1-48`.
- The session's safety check blocks the merge call unless the user says "merge" (or "merge <n>") in that turn.
- CI watcher: `watch.sh <run id>…` in the scratchpad polls `actions/runs/<id>` and `/jobs` every 30 s, exits when all finish or a job fails. "Run supabase/setup-cli@v1 … rate limit exceeded" is a flake: rerun failed jobs after the run ends.
- Release = same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js`, `web/admin/backend.js` + CHANGELOG entry. Two open PRs both bumping the version clash on rebase: renumber the later one.
- New member-facing text needs zu/xh/st/tn entries in `web/member/lang/` or unit tests fail (write drafts; a fluent check is out of scope). Labels passed through a variable (`t(x ? 'a' : 'b')`) are not caught by the test: write `x ? t('a') : t('b')`.
- Screens: serve `web` on 8770, `NODE_PATH=$(npm root -g) W=320|360|1280 node tests/screens/shoot.cjs` and `tests/screens/nav.cjs`. Payment card must stay under 700px (phone and laptop). Labels at most two lines at 320px in CI fonts.
- New site files go in that site's `sw.js` list; `sw.js` skips `/how/` and `/vendor/`.
- Never put real member data in the repo, tests, screenshots or videos.

## 5. Built on 30 Nov (all merged)
- **1.45.0 Joiners**: secret code shown on screen after joining, "Save it on my WhatsApp", "Open my account" (signs in with the code). Same cellphone + surname again gives only the BP number, never a code. Waiting-list view when the main list is full (`joinInfo` returns `max`, `full`, `waiting`).
- **1.46.0 How-to videos**: 5 member + 5 admin MP4s in `web/*/how/`, made by `tests/demos/record.cjs` from the screens-check fixture (caption bar, tap ring). How-to page on both sites.
- **1.47.0 Pictures to share** (`web/admin/cards.js`, canvas 1080×1350): death notice from an approved support request (choose family-list person or the member; date of birth optional, the ID number is not stored) and contribution progress from an open contribution. Motto "Izandla Ziyagezana" fixed in code (`S.soc.motto` overrides).
- **1.48.0 Read the proof** (`web/admin/proofread.js` + `web/admin/vendor/` pdf.js and tesseract.js, ~8.5 MB, loaded on first use): amount, BP reference, date found on the proof, each same / different / not found; never decides. Videos re-recorded with **Leah's voice** (en-ZA-LeahNeural via `edge-tts`, free Edge read-aloud; clips cached in `tests/demos/voice/`): `VOICE=1 EDGE_TTS=<path to edge-tts> node tests/demos/record.cjs`. edge-tts needs `--proxy $HTTPS_PROXY` and `SSL_CERT_FILE=/root/.ccr/ca-bundle.crt` here (the script does this).
- **1.48.1 Rules review fixes**: holds follow the contribution rule (only members who paid registration and joined before the call opened owe it, as in the admin counts); waiting-list warning on death reports; a member on hold now sees it at the top of their account (it said "fully active"); monthly report "Paid out" uses `paidAmount` (it used the R15 000 limit).

## 6. Decisions made (new on 30 Nov)
- Joining shows the secret code on screen (no phone check; cover starts only after the R65 proof is confirmed).
- How-to videos: English voice only (Leah); captions stay.
- Death notice wording: "lost a loved one on the family list" (no he/she).
- Repo: was made public on 30 Nov to get free Actions (admin emails and private notes in old commits were exposed for those hours; the user accepted this), then made private again the same night.
- Earlier decisions (money, ledger, payouts, approvers Khaya, Ntombi and Zoliswa) unchanged; see HANDOFF-1.44.0.md section 6.

## 7. Owner steps (the user will do them at the end of 2.0)
1. Admins and PINs → Who approves payouts: tick Khaya, Ntombi, Zoliswa → Save.
2. Money ledger → "Add the earlier money" → check → type ADD.
3. Record the R14,000 costs (23 and 26 Nov) as money out; a second admin confirms each.
4. The approved claim waiting for payment goes through "Pay the family".

## 8. Open items
1. GitHub billing (section 1).
2. Section 3 list, then 2.0.0.
3. Small things seen in the rules review, not changed: a removal reason containing "late" counts as a death; death-report checks don't warn when the member had no family list.
4. Carried over: reconciliation work list (group A first); Capitec PayShap; organiser to confirm cover start; owner to paste the updated `tools/backup/backup.gs`; documents need signatures; NASASA/attorney check; register the information officer; BP-0032 dependant's death report.
