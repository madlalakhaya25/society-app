# How we work on society-app

Private repository. © 2026 Khaya Madlala. All rights reserved.

## Branches

| Branch | Purpose |
|---|---|
| `main` | Always releasable. Only changes through a reviewed pull request. Deploys to Firebase. |
| `feat/<short-name>` | New features, e.g. `feat/admin-todo` |
| `fix/<short-name>` | Bug fixes |
| `chore/<short-name>` | Tooling, docs, dependencies |

Never commit directly to `main`.

## Pull requests

1. Branch from the latest `main`.
2. Keep each pull request to one purpose. Fill in the template: what changed, why, how it was tested, risks.
3. CI must pass: unit tests, security-rule tests and the end-to-end tests on the Firebase emulators.
4. The owner (@madlalakhaya25) reviews and merges. Use **Squash and merge**, with a Conventional Commit title.
5. Delete the branch after merging.

## Commit messages (Conventional Commits)

```
feat(member): show contribution due date on the Pay screen
fix(admin): stop double confirm when two admins tap at once
chore(deps): update firebase-functions
docs: explain the payout two-admin rule
test(rules): limited admins cannot read payments
```

## Testing

| Command | What it checks |
|---|---|
| `npm test --prefix functions` | Society rules and code handling (fast, no emulator) |
| `npm test --prefix tests` | Firestore security rules (emulator) |
| `npm run test:int --prefix tests` | Member and admin journeys end to end (emulators) |
| `node tests/ui.member.js`, `node tests/ui.admin.js` | Browser walk-throughs with screenshots (run inside `firebase emulators:exec`) |

New rules or business logic come with tests. Test data is always made up: never real member names,
cellphone numbers, ID numbers or documents.

## Releases

- Versions follow `MAJOR.MINOR.PATCH`. Every merge to `main` that changes behaviour adds a line to `CHANGELOG.md`.
- A release is a tag on `main` (`v0.2.0`) with release notes copied from the changelog.
- Deploys happen from `main` only, through CI, after all checks pass.

## Data and privacy (POPIA)

- No real member data, exports, keys or secret codes in the repository, issues or pull requests.
- Secrets live in Google Secret Manager or GitHub Actions secrets, never in code.
- Anything touching personal information, money or the two-admin rules needs a note under **Risks** in the pull request.
