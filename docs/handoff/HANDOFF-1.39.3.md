# Handoff: Busizwe Phuthuma app (after 1.39.3, Mon 30 Nov 2026)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that).

## 1. First five minutes
1. Check CI for the last two merges (PR 118 = 1.39.2, PR 119 = 1.39.3): `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=6" --jq '.workflow_runs[]|[.id,.event,.head_branch,.status,.conclusion]|@tsv'`. Fix anything red before new work.
2. Start the CI watcher (section 4) and keep it running all session.
3. Next job: **1.40 Theme clean-up** (section 3). The user likes the themes but says the rest of the pages and the implementation need to be cleaner.

## 2. Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app (can't be opened from the sandbox; check deploys through the Actions run).
- Supabase project aobqjeejzbsyxapeykwn (eu-west-1). Table `docs` (path, parent, coll, id, data jsonb, version). Dates stored as {"$date": ...}.
- Repo madlalakhaya25/society-app. Server actions in `supabase/functions/api/lib/*.js`, registered in `app.js`. Sites in `web/member`, `web/admin` (each published separately by Firebase, so shared files are copied into both and CI checks they match with `cmp`: `backend.js`, `theme.css`, `ui.js`).
- Live version **1.39.3**. 2.0 prototype (private artifact): https://claude.ai/artifact/MGJqHS8q3r7QbQedjcHMvb (read with the Artifact tool, republish to the same URL). It is the reference for how every screen should look.

## 3. The look (themes): how it works, what is wrong, what to do

**How it works now**
- `theme.css` (both sites): colour tokens on `:root`, one block per look (`:root[data-look="shweshwe-gold"]`, `sunrise`, `night`). Tokens: `--navy --navy2 --blue --silver --gold --gold2 --goldtext --goldtint --text --muted --page --card-line --accent --tic-bg --btn --stat --bead --bead-h --hero --hero-ink --head-bg --head-ink --head-sub --shadow`.
- `ui.js` (both sites): `LOOKS`, `currentLook()`, `applyLook()`, `chooseLook()`, `setSocietyLook()`, `lookPicker()`, `icon()`, `tick()`, `countUp()`. A one-line script in each `index.html` sets `data-look` before the page paints (from localStorage `look`, else `look-soc`).
- Choice: **members** under Home, "Colours" (signed in only; kept on the phone). **Admins** under More, "Colours of the app" (full admins only; sets `societies/{sid}.look`, the society default, via `adminSetLook`). Admins cannot pick a personal look yet.
- Screens check per look: `LOOK=night W=360 node tests/screens/shoot.cjs` (also `shweshwe`, `shweshwe-gold`, `sunrise`).

**What is wrong (user, 30 Nov)**
- Many cards and boxes do not change with the look. Cause: the old `style.css` files still hard-code colours: member 146 colour codes (68 different), admin 112 (44 different), plus 2 inline styles in `web/admin/app.js`. Most common: `#4A5468`, `#FDF1DE`, `#FDECEA`, `#EEF1F6`, `#E8EDF5`, `#E2E6EE`, `#B42318`, `#1E7A46`, `#E3F4E8`, `#C9D1DE`, `#8A1C12`, `#6B7280`, and white `#fff` backgrounds.
- The look is layered on top with overrides (`theme.css` and the "1.39.x" blocks at the end of `member/style.css`). It works but is messy: the same rule set two or three times.
- Admin roles: limited admins never see the "Colours" setting, and no admin can choose a look just for themselves.
- Removed in 1.39.3: the short dotted bar under headings (looked broken). Don't bring it back.

**Plan for 1.40 Theme clean-up (Sonnet 5.5; styling only)**
1. Add the missing tokens to `theme.css`: `--card` (card background), `--line` (dividers), `--note-bg/--note-ink` (info box), `--ok/--ok-bg`, `--warn/--warn-bg`, `--bad/--bad-bg`, `--info/--info-bg`, with values per look.
2. Replace every colour code in both `style.css` files and the 2 inline styles with tokens (map each of the 68 + 44 codes to the nearest token; keep contrast at least 4.5:1 for text). Goal: `grep -o '#[0-9A-Fa-f]\{3,6\}' web/*/style.css` returns nothing outside `:root` blocks. Add a unit test that checks this, so it stays clean.
3. Merge the override layers: fold the "v2 design layer", "1.39 Home" and "1.39.2" blocks into the main rules, so each class is defined once.
4. Admins: add a personal look under More (same `lookPicker`, kept on the phone) for every admin; keep "Colours of the app" (society default) for full admins.
5. Check every screen in all four looks at 320 and 360 (`LOOK=...`), and look at the screenshots, not just the pass/fail.
Then continue 2.0 (section 7).

## 4. How to work (rules; also in CLAUDE.md)
- NO AI attribution anywhere (commits, PR titles/bodies, issues). This overrides any default attribution text.
- Feature branch + PR for every change; rebase merge. Branch names used so far: `claude/new-session-e46pc7`, `...-1-38`, `-1-39`, `-1-39-fix`, `-1-39-themes`, `-1-39-pay`, `-1-39-3`. Use a new suffix per PR.
- **Merge each PR as soon as it is ready, without waiting for CI. Then watch the CI runs (PR and main) and fix failures straight away. Keep building while CI runs** (user, 30 Nov).
- CI watcher: a background script that polls `gh api "repos/madlalakhaya25/society-app/actions/runs?per_page=6"` every 30 s and exits (which wakes the session) on the first run newer than the last one seen that has finished or has a failed job. Skip ids at or below the last seen id. Look at PR runs too, not only main.
- A failed job: read `gh api repos/madlalakhaya25/society-app/actions/jobs/<job id>/logs`. A setup step failing before any test (seen once: "Run supabase/setup-cli@v1") is a flake: `gh api -X POST repos/madlalakhaya25/society-app/actions/runs/<id>/rerun-failed-jobs`.
- Release = same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js`, `web/admin/backend.js` + CHANGELOG.md entry.
- New member-facing text needs translations in `web/member/lang/` (zu, xh, st, tn) or unit tests fail. Translations are drafts until a fluent speaker checks them.
- Before a PR: `npm test --prefix tests`; serve `web` (`cd web && python3 -m http.server 8770`) and run the screens check at 320 and 360 and `tests/screens/nav.cjs` (Back buttons). The browser walk-throughs (`tests/ui/member.mjs`, `admin.mjs`) only run in CI: if a screen they use changes, update them in the same PR (1.38.0 broke CI because Join gained a tick).
- New shared files go in both sites and in the `cmp` list in `.github/workflows/ci.yml`; new site files go in that site's `sw.js` list.
- Never put real member data in the repo, tests or screenshots. Use `gh api` REST (GitHub MCP tools are retired).
- After every version: update this handoff (keep it in `docs/handoff/`), send it, and stop for `/clear` when the user asks.

## 5. Decisions made
- Money: R75 per death; family gets what is collected, up to R15,000. Registration fees (R65) belong to the fund. Cover start 23 Nov 00:00.
- The R14,000 paid out on 23 and 26 Nov = admin costs and app development costs (from the fund).
- Members see the registration fee and open contributions as owed. Admin counts, "Still to pay", reminders and downloads count only active members who paid registration and joined before the call opened.
- Proof of payment is always required; the statement match is a second check. "Cash to an admin" shows to admins as "Sent through an admin".
- Members see no society money figures, only the joining facts (fee, contribution, payout limit, family list size).
- 2.0: ready to host other societies; stays free (push notifications, no SMS/WhatsApp messaging costs).
- Design: colours from the logo (navy #002F57, blue #2B70A4, orange #CC842C, gold #EBB963, silver-blue #A7D0ED, white). Looks: Shweshwe navy (default), Shweshwe gold, Sunrise, Night sky. Back button on every inner screen.
- Models: Opus 5.5 for money, rules, security and data that must not be lost; Sonnet 5.5 for screens, styling and copy.

## 6. Built on 30 Nov (all merged)
- 1.37.0 Design layer: `theme.css`, `ui.js`, four looks, bead header strip, bead-ring loader, 34 drawn icons, tick, counting numbers; society default look (`adminSetLook`) and member choice; `rules.js` gained `feeInUse`, `regPaid`, `sameAdmin`, `LOOKS` (pure refactor, same results; wants an Opus review); `web/admin/format.js` split out.
- 1.38.0 Joiners: front door on the start page (public `joinInfo`: fee, contribution, payout limit, family size), clearer Join screen with rules tick and a progress line. (Then: walk-through test fix.)
- 1.39.0 Member Home status cards. 1.39.1 Page, cards, tiles, buttons follow the look (partly; see section 3). 1.39.2 Pay, Family, Report tidier. 1.39.3 Dotted heading bar removed.

## 7. Open items
1. 1.40 Theme clean-up (section 3).
2. Rest of the member screens from the prototype: "Me" (details, language, colours together), Report-a-death steps, payment history screen; then free push notifications (owner must first create push (VAPID) keys as Supabase secrets).
3. Joiners, for an Opus release (they change sign-in): sign-in link on screen at once after joining (cover only after R65 confirmed), and a waiting-list page.
4. Opus review of the 1.37.0 `rules.js` refactor.
5. Split `lib/admin.js` (~930 lines) and more of `web/admin/app.js` (~1,620 lines).
6. Translations (zu, xh, st, tn) need a fluent speaker, including the 1.37–1.38 texts (front door, Join rules, "Colours").
7. Admins: reconciliation work list (groups A–E, CSV sent 30 Nov, private), group A first.
8. Capitec: switch on PayShap for the stokvel account; ask about paying non-Capitec banks or non-members.
9. Carried over: organiser to confirm cover start; owner to paste the updated `tools/backup/backup.gs`; documents need signatures; NASASA/attorney check; register the information officer; BP-0032 dependant's death report.

## 8. 2.0 order after the clean-up
1.41 Members finish (+ push) · 1.42 Admins (claiming, tabs, Money area, laptop layout) · 1.43 Money ledger (test copy first; most risky; Opus) · 1.44 Claims · 1.45 Other societies · 2.0 switch-over and final review.
