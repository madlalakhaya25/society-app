# How we work on society-app

Private repository. © 2026 Khaya Madlala. All rights reserved.

## Branches

| Branch | Purpose |
|---|---|
| `main` | Always releasable. Only changes through a reviewed pull request. Releases to Supabase and Firebase Hosting. |
| `feat/<short-name>` | New features, e.g. `feat/admin-todo` |
| `fix/<short-name>` | Bug fixes |
| `chore/<short-name>` | Tooling, docs, dependencies |

Never commit directly to `main`.

## Pull requests

1. Branch from the latest `main`.
2. Keep each pull request to one purpose. Fill in the template: what changed, why, how it was tested, risks.
3. CI must pass: unit tests, the end-to-end and privacy tests on a local Supabase, and the browser walk-throughs.
4. The owner (@madlalakhaya25) reviews and merges. Use **Squash and merge**, with a Conventional Commit title.
5. Delete the branch after merging.

## Commit messages (Conventional Commits)

```
feat(member): show contribution due date on the Pay screen
fix(admin): stop double confirm when two admins tap at once
chore(deps): update supabase cli
docs: explain the payout two-admin rule
test(rules): limited admins cannot read payments
```

## Testing

| Command | What it checks |
|---|---|
| `npm test --prefix tests` | Society rules, code handling, document store, member sessions (fast, nothing to start) |
| `supabase start` | Local Supabase for the tests below (Docker) |
| `npm run test:int --prefix tests` | Member and admin journeys end to end, and who may read what |
| `node tests/ui/member.mjs`, `node tests/ui/admin.mjs` | Browser walk-throughs with screenshots (`tests/ui/shots/`) |

New rules or business logic come with tests. Test data is always made up: never real member names,
cellphone numbers, ID numbers or documents.

## Releases

- Versions follow `MAJOR.MINOR.PATCH`. Every merge to `main` that changes behaviour adds a line to `CHANGELOG.md`.
- A release is a tag on `main` (`v0.2.0`) with release notes copied from the changelog.
- Deploys happen from `main` only, through CI, after all checks pass.

## Data and privacy (POPIA)

- No real member data, exports, keys or secret codes in the repository, issues or pull requests.
- Server secrets (code pepper, member session key) are created inside the Supabase Vault and never leave it.
  Deploys are keyless. Nothing secret belongs in code, GitHub settings or chat.
- Anything touching personal information, money or the two-admin rules needs a note under **Risks** in the pull request.
