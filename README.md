# society-app

Member and admin app for burial and bereavement societies: registrations, family lists, contributions,
proof-of-payment checks and support requests. Runs on Supabase (database, sign-in, files and server code)
with the two web pages on Firebase Hosting. Both are on free plans.

**Private. © 2026 Khaya Madlala. All rights reserved.** See [LICENSE](LICENSE).

## Layout

| Path | What it is |
|---|---|
| `docs/PLAN.md` | Build and migration plan, phases, costs |
| `docs/DATA_MODEL.md` | Data structure, who may read what, sign-in, files |
| `supabase/migrations/` | Database: the document store, locked to the server; the private files bucket |
| `supabase/functions/api/` | The server (one Edge Function): member sign-in, admin roles, every society rule |
| `web/member`, `web/admin` | Member and admin sites (Firebase Hosting) |
| `tests/` | Unit tests, end-to-end tests on a local Supabase, browser walk-throughs |
| `tools/old-app/migrate.gs` | Copies the old Google Sheets app's data into the new app, with a count check |
| `.github/workflows/ci.yml` | Tests on every change; publishes the sites from `main` |

## Where it runs

- **Supabase project** `aobqjeejzbsyxapeykwn` (free plan, West EU / Ireland). Database changes and the api
  function are released by Supabase's GitHub integration when `main` changes.
- **Firebase Hosting** project `society-app-a8c32` (free plan): `society-app-a8c32.web.app` (members) and
  `society-app-a8c32-admin.web.app` (admins).

## Never commit

Real member data, exports from the Sheet, keys, passwords or secret codes. `.gitignore` blocks the usual file names.
