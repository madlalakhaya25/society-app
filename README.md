# society-app

Member and admin app for a burial and bereavement society (built for Busizwe Phuthuma). Members register, keep
their family list, pay a contribution when a member's family loses someone, and send proof of payment. Admins
check and confirm every payment and every death report, and run the society from their phones. Both sites are
installable on a phone's home screen and work in English, isiZulu, isiXhosa, Sesotho and Setswana.
Runs on Supabase (database, sign-in, files and server code) with the two web pages on Firebase Hosting.
Both are on free plans.

**Private. © 2026 Khaya Madlala. All rights reserved.** See [LICENSE](LICENSE).

## What it does

**Members** (`web/member`)
- Register, pay the registration fee, and keep the family list.
- See what they owe in one card, pay with a reference, and send a photo of the slip. Contributions are due 5 days
  after a death is approved.
- Report a death with the death certificate, and follow the request through four steps (Received, Checked,
  Members paying, Family receives).
- Choose the look (Shweshwe navy, Shweshwe gold or Night sky), bigger writing and their language.

**Admins** (`web/admin`)
- **To do** is the first screen: payments to check, death reports, holds, doubles, and "Start with the next one".
- Proof-of-payment checks: a robot reads the slip and the bank statement and only suggests; an admin confirms,
  and a different admin confirms where the rules say so. Nothing is approved or rejected by the robot.
- Death certificates are checked against the family list: the surname must match exactly and at least one first
  name must match. A mismatch is held, and a rejection needs two admins.
- Fraud and mistake checks (changed documents, wrong account, doubles, reused certificates), changes to who
  controls the money wait 48 hours, and payouts need 2 of the chosen approvers.
- Find a member, add one, send WhatsApp reminders, download lists for Excel, and keep a log of what each admin did.

The full list of changes, release by release, is in [CHANGELOG.md](CHANGELOG.md).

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
