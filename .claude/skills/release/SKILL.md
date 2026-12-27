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
5. A new page file? Add it to `SHELL` in that site's `sw.js` (a unit test checks). Never set `V` or `H` by hand: publishing stamps
   them (`tools/stamp.mjs`, since 2.53.0; per-file `H` and the `modulepreload` links in `index.html` since 2.67.0; keep the 'shared'
   and 'vendor' caches in activate). A new version of a library in `web/admin/vendor/` goes in a new folder (`name-x.y.z`): it is
   kept on phones for a year.
6. Tests: add unit tests (`tests/unit/`) for pure rules, an integration test (`tests/int/`) for new server calls.
   Run only `npm test --prefix tests` locally. CI runs the integration tests, screens and walk-throughs.
7. Commit and pull request: no AI attribution, no session links, no "Generated with" lines anywhere. Fill
   `.github/pull_request_template.md`.
8. Merge (rebase) only when the owner says so, after CI passes, then watch the `Test and deploy` run on main and report each job.
9. Never put real member data in code, tests or screenshots. `node tools/privacycheck.mjs` runs in CI (2.105.0): cellphones, ID numbers, addresses, and a BP number
   beside money or a hold. Only an example goes in `tools/privacy-allow.txt`, with why. The handoff holds no payment or member numbers.
10. A new script, worker or address the pages load? Add it to both the policy in `firebase.json` (Content-Security-Policy-Report-Only) and `tests/unit/csp.test.mjs`. A change
   to the script inside `index.html` needs its new fingerprint there (the test prints it).
