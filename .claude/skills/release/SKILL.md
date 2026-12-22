---
name: release
description: The release checklist for this app (branch, version in three files, changelog, member translations, unit tests, pull request, merge after CI). Use whenever code in web/ or supabase/ changes.
---

# Release checklist

1. Branch from the latest `origin/main` (`claude/<topic>`). Never commit to main.
2. Make the change. Keep functions small and comment why, in plain English, as the code already does.
3. New member-facing text (page text, `t('...')`, server messages members can see) needs entries in
   `web/member/lang/zu.js`, `xh.js`, `st.js`, `tn.js`. They are drafts for first-language review; say so.
4. Version: bump the same version in `supabase/functions/api/lib/version.js`, `web/member/backend.js`, `web/admin/backend.js`
   (feature = minor, fix = patch) and add a `CHANGELOG.md` entry in the existing style (what members/admins notice, plain English).
5. A new page file? Add it to `SHELL` in that site's `sw.js` (a unit test checks). Never set `V` by hand: publishing stamps it
   (`tools/stamp.mjs`, since 2.53.0; keep the 'shared' cache in activate).
6. Tests: add unit tests (`tests/unit/`) for pure rules, an integration test (`tests/int/`) for new server calls.
   Run only `npm test --prefix tests` locally. CI runs the integration tests, screens and walk-throughs.
7. Commit and pull request: no AI attribution, no session links, no "Generated with" lines anywhere. Fill
   `.github/pull_request_template.md`.
8. Merge (rebase) only when the owner says so, after CI passes, then watch the `Test and deploy` run on main and report each job.
9. Never put real member data in code, tests or screenshots.
