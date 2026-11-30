# Handoff after 1.41.0 (30 Nov)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that).

## 1. First five minutes
1. Check CI for the last merges (PR 123 = 1.41.0, and the handoff PR): `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=6" --jq '.workflow_runs[]|[.id,.event,.head_branch,.status,.conclusion]|@tsv'`. Fix anything red before new work. The 1.41.0 main run was still going when this was written (PR runs on earlier pushes of the branch may show a failure that was fixed later; check the latest).
2. Start the CI watcher (section 4) and keep it running all session.
3. Next job: **1.42 Admins** (section 3).

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app (can't be opened from the sandbox; check deploys through the Actions run).
- Supabase project aobqjeejzbsyxapeykwn (eu-west-1). Table `docs` (path, parent, coll, id, data jsonb, version). Dates stored as {"$date": ...}.
- Repo madlalakhaya25/society-app. Server actions in `supabase/functions/api/lib/*.js`, registered in `app.js`. Sites in `web/member`, `web/admin` (each published separately by Firebase, so shared files are copied into both and CI checks they match with `cmp`: `backend.js`, `theme.css`, `ui.js`).
- Live version **1.41.0** (check "Version 1.41.0" at the bottom of the member page).
- 2.0 prototype (private artifact): https://claude.ai/artifact/MGJqHS8q3r7QbQedjcHMvb (read with the Artifact tool, republish to the same URL). It is the reference for how every screen should look.

## 3. Next: 1.42 Admins (Sonnet 5.5; screens)
From the prototype (journey "An admin"): claiming work (who is handling what), tabs, a Money area, and a layout for laptops (wide screens).
**Do not build** the prototype's "set up a new society" screen (user, 30 Nov).
Then 1.43 Money ledger + Claims, combined (user, 30 Nov): one release on Opus, two PRs (ledger first, tried on a test copy; then Claims on top, so payouts go through the ledger); release only when both are checked · 2.0 switch-over and final review.
**1.45 Other societies is dropped** (user, 30 Nov): 2.0 serves Busizwe Phuthuma only.
**Push notifications are left out** (user, 30 Nov). Don't build them unless the user asks again.

## 4. How to work (rules; also in CLAUDE.md)
- NO AI attribution anywhere (commits, PR titles/bodies, issues). This overrides any default attribution text.
- Feature branch + PR for every change; rebase merge. Use a new branch suffix per PR (used so far: `claude/new-session-e46pc7`, `-1-38`, `-1-39`, `-1-39-fix`, `-1-39-themes`, `-1-39-pay`, `-1-39-3`, `-handoff`, `-1-40`, `-handoff-1-40`, `-1-41`, `-handoff-1-41`).
- **Merge each PR as soon as it is ready, without waiting for CI** (the session's safety check may block the merge call; then ask the user to say "merge <n>"). Then watch the CI runs (PR and main) and fix failures straight away. Keep building while CI runs.
- CI watcher: a background script that polls `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=15"` every 30 s for given run ids and exits (which wakes the session) when one finishes or has a failed job (`actions/runs/<id>/jobs`, conclusion "failure"). Restart it for the runs still going.
- A failed job: read `gh api repos/madlalakhaya25/society-app/actions/jobs/<job id>/logs`. A setup step failing before any test (seen once: "Run supabase/setup-cli@v1") is a flake: `gh api -X POST repos/madlalakhaya25/society-app/actions/runs/<id>/rerun-failed-jobs`.
- Release = same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js`, `web/admin/backend.js` + CHANGELOG.md entry.
- New member-facing text needs translations in `web/member/lang/` (zu, xh, st, tn) or unit tests fail. Translations are drafts; a fluent speaker must check them before 2.0.
- Before a PR: `npm test --prefix tests`; serve `web` (`cd web && python3 -m http.server 8770 --bind 127.0.0.1`), run `NODE_PATH=$(npm root -g) W=360 node tests/screens/shoot.cjs` (and W=320; `LOOK=shweshwe|shweshwe-gold|sunrise|night` for each look) and `tests/screens/nav.cjs` (Back buttons). Look at the screenshots, not only pass/fail. If a screen the browser walk-throughs use changes (`tests/ui/member.mjs`, `admin.mjs`, CI only), update them in the same PR. New admin screens go in the lists in `shoot.cjs` and `nav.cjs`.
- New shared files go in both sites and in the `cmp` list in `.github/workflows/ci.yml`; new site files go in that site's `sw.js` list (network first, so no cache bump needed for changes).
- Never put real member data in the repo, tests or screenshots. Use `gh api` REST (GitHub MCP tools are retired).
- After every version: write a handoff like this one in `docs/handoff/`, send it, and stop for `/clear` when the user asks.

## 5. Colours and looks (after 1.40.0)
- **All colour codes live in `theme.css`** (shared, both sites) as names on `:root`, with values per look (`:root[data-look="shweshwe-gold"|"sunrise"|"night"]`). Names: `--navy --navy2 --blue --silver --gold --gold2 --goldtext --goldtint --text --muted --link --on-dark --page --card --card-line --line --border --soft --soft-ink --overlay --scrim --shadow --shadow-big --note-bg --note-ink --ok --ok-bg --warn --warn-bg --bad --bad-bg --bad-ink --info --info-bg --info-line --accent --tic-bg --btn --stat --bead --bead-h --hero --hero-ink --head-bg --head-ink --head-sub`.
- `theme.css` also holds the shared pieces: header colours and bead strip, hero, chips, facts, loader ring, tick, look picker.
- Each `style.css` holds that site's layout, uses only the names, and writes each rule once. Unit test `tests/unit/colours.test.mjs` fails on a colour code or a repeated rule in `style.css`, on a code in `theme.css` outside the `:root` blocks / look previews, or an inline colour in `app.js`. New colour? Add a name to every look in `theme.css`.
- Choice: **members** under My details, "Colours" (kept on the phone). **Every admin** under More, "Colours" (kept on the phone); **full admins** also set the group's default there (`adminSetLook`, `societies/{sid}.look`).
- Don't bring back the dotted bar under headings (removed 1.39.3).

## 6. Decisions made
- Money: R75 per death; family gets what is collected, up to R15,000. Registration fees (R65) belong to the fund, not the claim. Cover start 23 Nov 00:00.
- The R14,000 paid out on 23 and 26 Nov = admin costs and app development costs (from the fund).
- Members see the registration fee and open contributions as owed. Admin counts, "Still to pay", reminders and downloads count only active members who paid registration and joined before the call opened.
- Proof of payment is always required; the statement match is a second check. "Cash to an admin" shows to admins as "Sent through an admin" (stored word unchanged).
- Members see no society money figures, only the joining facts (fee, contribution, payout limit, family list size).
- 2.0: serves Busizwe Phuthuma only (hosting other societies dropped, 30 Nov); stays free. No push notifications for now (user, 30 Nov).
- Design: colours from the logo (navy #002F57, blue #2B70A4, orange #CC842C, gold #EBB963, silver-blue #A7D0ED, white). Looks: Shweshwe navy (default), Shweshwe gold, Sunrise, Night sky. Back button on every inner screen.
- Models: Opus 5.5 for money, rules, security and data that must not be lost; Sonnet 5.5 for screens, styling and copy.

## 7. Built on 30 Nov (all merged)
- 1.37.0 Design layer (`theme.css`, `ui.js`, four looks, icons, tick, counting numbers; society default look; `rules.js` refactor).
- 1.38.0 Joiners front door and clearer Join screen (+ walk-through fix).
- 1.39.0 Member Home status cards · 1.39.1 More screens follow the look · 1.39.2 Pay, Family, Report tidier · 1.39.3 dotted heading bar removed.
- 1.40.0 Theme clean-up (PR 121): colours named once, both style files tidied (each rule once), colour test, personal colours for every admin, dark backdrop token for admin confirm boxes.
- 1.41.0 Members finish (PR 123): **My details** (`#v-me`: BP, name, masked cell, colours, language when on, privacy, Sign out; opened from the BP button in the header or the Other help tile); **My payments** (`#v-history`: every payment newest first + paid ahead; replaces the Home/Pay fold-outs); **Report a death** in 3 steps with a progress bar (`repGo(n)`; step 1 is a plain list of names, no boxes inside the card, user asked). Member-only screens are listed once in `MEMBER_ONLY` in `web/member/app.js`. Note: `rep-prev` is the certificate preview id (from `usePick`), the step Back button is `rep-back`.

## 8. Open items
1. Check the 1.41.0 CI runs and that it is live (Version 1.41.0 at the bottom of the member page); try My details, My payments and Report a death on a phone.
2. 1.42 Admins (section 3).
3. Joiners, for an Opus release (they change sign-in): sign-in link on screen at once after joining (cover only after R65 confirmed), and a waiting-list page.
4. Opus review of the 1.37.0 `rules.js` refactor.
5. Split `lib/admin.js` (~930 lines) and more of `web/admin/app.js` (~1,620 lines).
6. Translations (zu, xh, st, tn) need a fluent speaker, including the 1.37–1.41 texts (front door, Join rules, "Colours", My details, My payments, the report steps).
7. Admins: reconciliation work list (groups A–E, CSV sent 30 Nov, private), group A first.
8. Capitec: switch on PayShap for the stokvel account; ask about paying non-Capitec banks or non-members.
9. Carried over: organiser to confirm cover start; owner to paste the updated `tools/backup/backup.gs`; documents need signatures; NASASA/attorney check; register the information officer; BP-0032 dependant's death report.
