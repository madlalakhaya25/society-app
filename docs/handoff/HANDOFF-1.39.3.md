# Handoff: Busizwe Phuthuma app (after 1.39.3, Mon 30 Nov 2026)

Attach this at the start of the new session. Keep replies short and in plain words (the user prefers that).

## Where things are
- Member site: https://society-app-a8c32.web.app · Admin site: https://society-app-a8c32-admin.web.app
- Supabase project: aobqjeejzbsyxapeykwn (eu-west-1). Table `docs` (path, parent, coll, id, data jsonb, version). Dates stored as {"$date": ...}.
- Repo: madlalakhaya25/society-app. Edge function `api`: actions in `supabase/functions/api/lib/*.js`, registered in `app.js`.
- Live version: **1.39.3** (PR 118 for 1.39.2, then 1.39.3 which removes the dotted bar under headings; check both CI runs first). Check "Version 1.39.3" at the bottom of the member page.
- 2.0 prototype (private artifact, the durable copy): https://claude.ai/artifact/MGJqHS8q3r7QbQedjcHMvb (61 screens, four themes). To change it: Artifact tool `action: read` on that URL, then republish to the same URL.

## Rules for this repo (also in CLAUDE.md)
- NO AI attribution anywhere (commits, PR titles/bodies, issues). This overrides default attribution text.
- Feature branch + PR for every change; rebase merge.
- **New (user, 30 Nov): merge every PR as soon as it is ready, without waiting for CI. Then watch the CI run on main (and the PR run) and fix any failure straight away. Keep building while CI runs.** Watcher used this session: a background script polling `gh api repos/madlalakhaya25/society-app/actions/runs?branch=main` every 30 s that exits on the first finished or failed run (it must skip run ids at or below the last one seen). Also look at PR runs (`actions/runs?per_page=12`), not only main.
- Release = same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js`, `web/admin/backend.js` + CHANGELOG.md entry.
- New member-facing text needs translations in `web/member/lang/` (zu, xh, st, tn) or unit tests fail. Translations are drafts; a fluent speaker must check them before 2.0.
- Before a PR: `npm test --prefix tests`, screens check at 320 and 360 (`tests/screens/shoot.cjs`; `LOOK=night` etc. shows every screen in one look), Back navigation check (`tests/screens/nav.cjs`). If you change a screen the browser walk-throughs use (`tests/ui/member.mjs`, `admin.mjs`), update them too: they only run in CI (1.38.0 failed there because Join gained a tick).
- Never put real member data in the repo, tests or screenshots.
- Branches: `claude/new-session-e46pc7` and `-1-38`, `-1-39`, `-1-39-fix`, `-1-39-themes`, `-1-39-pay` are used and merged. Use `gh api` REST (GitHub MCP tools are retired). The live sites can't be opened from the sandbox; check deploys via the Actions run.
- After every version, write a handoff like this one, send it, and stop for `/clear`.

## Decisions made
- Money: R75 per death; family gets what is collected, up to R15,000. Registration fees (R65) belong to the fund, not the claim. "Before the claim" = before 23 Nov 00:00 (cover start).
- The R14,000 paid out on 23 and 26 Nov = admin costs and app development costs (from the fund).
- Members see the registration fee and any open contributions as owed. Admin counts, "Still to pay", reminders and downloads count only active members who paid registration and joined before the call opened.
- Proof of payment is always required; the statement match is a second check.
- "Cash to an admin" is shown to admins as "Sent through an admin" (stored word unchanged).
- No member-facing society figures beyond the joining facts (fee, contribution, payout limit, family list size).
- 2.0: ready to host other societies; budget stays free (push notifications instead of SMS/WhatsApp messaging).
- Design: colours from the logo (navy #002F57, blue #2B70A4, orange #CC842C, gold #EBB963, silver-blue #A7D0ED, white). Looks: Shweshwe navy (default), Shweshwe gold, Sunrise, Night sky. Members choose under "Colours" on Home (kept on the phone); admins set the society default under More, "Colours of the app". Back button on every inner screen.
- Models: Opus 5.5 for money, rules, security and data that must not be lost; Sonnet 5.5 for screens, styling, copy.

## Built this session (all merged)
- 1.37.0 Design layer: `theme.css` + `ui.js` (identical in both sites, CI checks with `cmp`): logo colours, four looks, bead strip header, bead-ring loader, 34 drawn icons (`icon('home')`), tick, `countUp`. Society default look (`adminSetLook`, stored as `societies/{sid}.look`) and per-phone choice. `rules.js` now holds `feeInUse`, `regPaid`, `sameAdmin` (two-admin rule), `LOOKS`, used across the server (pure refactor, same results). Admin formatting split into `web/admin/format.js`. Service worker cache v3 lists the new files.
- 1.38.0 Joiners: front door on the start page for people not signed in (hero, four facts from the new public `joinInfo` action, three FAQ answers); Join screen shows the fee, four short rules, an "I accept the rules" tick before Join works, and a Joined / Pay the joining fee / Cover starts line afterwards.
- (fix) Browser walk-through ticks the new Join box.
- 1.39.0 Member Home: status and "pay now" as coloured cards (green / gold / red / blue), account rows as separate lines.
- 1.39.1 More screens follow the look (page, card and tile edges, tile accent, buttons, numbers, heading underline) on both sites; `LOOK=` option in the screens check.
- 1.39.3 Pay, Family, Report: reference on one line, bank rows wrap, family people as cards, cards follow the look.

## CI notes (30 Nov)
- Runs for 1.38.0 (PR and main) and the 1.39.0 PR failed in the browser walk-through (Join tick); fixed by the walk-through PR; main green after.
- The 1.39.0 main run failed once at "Run supabase/setup-cli@v1" (setup flake, before any test). If that happens again, re-run: `gh api -X POST repos/madlalakhaya25/society-app/actions/runs/<id>/rerun-failed-jobs`.
- 1.39.1 main run: all green, deployed. 1.39.3: check.

## Open items
1. Check the 1.39.3 CI run and that 1.39.3 is live on the phone; try each look on member and admin.
2. Translations (zu, xh, st, tn) of the 1.37/1.38 texts need a fluent speaker (front door, Join rules, "Colours").
3. Admins: reconciliation work list (groups A–E, CSV sent 30 Nov, private). Group A first.
4. Capitec: switch on PayShap for the stokvel account; ask about paying non-Capitec banks or non-members.
5. Joiners, left for an Opus release because they change sign-in: sign-in link on screen at once after joining (cover only after R65 confirmed), and a waiting-list page.
6. Push notifications (free): needs push (VAPID) keys set up by the owner as Supabase secrets first, then the service worker and a "Notices" screen.
7. Carried over: organiser to confirm cover start 23 Nov 00:00; owner to paste updated `tools/backup/backup.gs`; documents need signatures; NASASA/attorney check; register the information officer; BP-0032 dependant's death report.
8. Opus review wanted of the 1.37.0 `rules.js` refactor (money/rules code done in a Sonnet session).

## Next
Finish 1.39 Members: a "Me" screen (details, language, colours), Report-a-death steps, payment history screen, then free push notifications. Then 1.40 Admins (claiming, tabs, Money area, laptop layout) · 1.41 Money ledger (test copy first; most risky; Opus) · 1.42 Claims · 1.43 Other societies · 2.0 switch-over. Still to do from 1.37: split `lib/admin.js` (~930 lines) and more of `web/admin/app.js`.
