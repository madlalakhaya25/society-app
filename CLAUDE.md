# Working on this repo

## Commits and pull requests
- No AI attribution anywhere: no `Co-Authored-By` lines, no session links, no "Generated with" notes in commit messages, pull request titles or descriptions, or issues.
- Use a feature branch and a pull request for every change; wait for CI to pass before merging (rebase merge).

## Releases
- Bump the version in `supabase/functions/api/lib/version.js`, `web/member/backend.js` and `web/admin/backend.js` (all three the same) and add an entry to `CHANGELOG.md`.
- New member-facing text needs translations in `web/member/lang/` (zu, xh, st, tn), or the unit tests fail.
- Run the unit tests (`npm test --prefix tests`) before opening the pull request. Do not run the screens check or the Back navigation check locally: CI runs them (and the integration tests and walk-throughs) on every pull request. Only look at screenshots by eye when a change is about how pages look.

## Data
- Never put real member data in the repo, tests or screenshots; test data is invented.
