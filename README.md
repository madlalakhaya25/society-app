# society-app

Member and admin app for a burial and bereavement society, built for **Busizwe Phuthuma**. When a death is
approved, every member pays a R75 contribution so the family can receive up to R15,000. Members pay, send proof
and follow support requests on their phones; admins check every payment and death report, pay families, and keep
the money records in line with the bank. Both sites install on a phone's home screen, open from the copy saved on
the phone, and work in English, isiZulu, isiXhosa, Sesotho and Setswana.

Runs on Supabase (database, sign-in, files and server code, in Ireland) with the two web pages on Firebase
Hosting. Both are on free plans.

**Private. © 2026 Khaya Madlala. All rights reserved.** See [LICENSE](LICENSE).

## What it does

### Members (`web/member`)
- **Home** says what is owed in one big card: for whom, how much and the due day. New contributions open one at a
  time, in the order deaths were approved, each with 5 days to pay.
- **Pay** is one step per screen: the amount, the society's bank details, the BP number as the reference, then a
  photo of the slip. Money paid ahead pays the next contribution by itself.
- **My family**: keep the family list. New people are supported after a waiting period (30 days; three months from the day a super admin sets).
- **Report a death** with the death certificate, and follow the request through four steps (Received, Checked,
  Members paying, Family receives).
- **On hold?** Home explains why and offers three choices: *I am staying* (choose a day to pay), *I need help* (an
  admin contacts you privately) or *I want to leave*. A member can also send a private **buddy link** to someone
  they trust, who pays for them without signing in.
- Help with short how-to videos (with a voiceover), WhatsApp an admin, the rules box and the privacy notice.
- Choose the look (Shweshwe navy, Shweshwe gold or Night sky), bigger writing and their language.

### Admins (`web/admin`)
Four tabs: **To do**, **Find**, **Money** and **More**.
- **To do** shows the next thing to do: payments to check, support requests, family changes, code requests,
  holds and the members on hold to talk to.
- **Payments to check**: the slip first, the member's payment history and warnings about possible doubles, then
  Reject or Slide to confirm. Claude (the robot) can read slips and bank statements and only suggests; it never
  confirms, rejects, undoes or approves anything.
- **Support requests**: death certificates are checked against the family list, the waiting period and holds.
  A death while support was on hold, or within 72 hours after the late payment reached the app, cannot be
  approved.
- **Paying a family**: in one go or in parts, approved by 2 of the chosen approvers and paid at the bank by a
  different admin with the bank's proof. R500 is held back until a week after collection ends, and a family never
  gets more than R15,000 or more than the money seen in the bank.
- **Money**: the money ledger, money paid ahead, the bank statement check (which bank line is which payment, and
  money out booked in the ledger), and **Fix the money**: one page for every money repair (Check, send for
  approval with a reason, and a different full admin approves).
- **The nightly money check** makes sure payments, credit, contributions, payouts, the ledger and the bank
  statement agree, and shows full admins what does not.
- Find a member, add one, send WhatsApp reminders and sign-in links, download lists for Excel, a weekly summary,
  and a log of what each admin did. The money ledger and the log can only ever be added to.
- **Switched off until members vote:** the **boost pot** (extra money kept to help any family that gets less than
  R15,000) and **Help to finish** (a voluntary amount asked for one family, given back as far as late members pay).
  Only a super admin can switch either on, and must record the vote.

Second admins are needed where money leaves or a sign-in could be taken over. The full list of changes, release by
release, is in [CHANGELOG.md](CHANGELOG.md).

## Layout

| Path | What it is |
|---|---|
| `docs/PLAN.md`, `docs/DATA_MODEL.md` | Build plan; data structure, who may read what, sign-in, files |
| `docs/RELEASING.md`, `docs/SWITCHOVER.md` | How a release goes out; the move from the old app |
| `docs/society/` | Society documents, including the constitution draft |
| `supabase/migrations/` | Database: the document store, locked to the server; the private files bucket |
| `supabase/functions/api/` | The server (one Edge Function): sign-in, admin roles and every society rule (`lib/`) |
| `web/member`, `web/admin` | Member and admin sites (Firebase Hosting), with how-to videos in `how/` |
| `tests/` | Unit tests, end-to-end tests on a local Supabase, screen checks and the demo video recorder (`demos/`) |
| `tools/money/` | Claude's money tools: read bank statements and slips, suggest, record for a second admin |
| `tools/posts/` | Themed WhatsApp pictures and Status videos |
| `tools/backup/`, `tools/old-app/` | Backups; copying the old Google Sheets app's data |
| `tools/stamp.mjs` | Gives each published version its own fingerprint, so phones update cleanly |
| `.claude/` | Agents and skills used to work on the app and the society's messages |
| `.github/workflows/ci.yml` | Tests on every change; publishes the sites from `main` |

## Where it runs

- **Supabase project** `aobqjeejzbsyxapeykwn` (free plan, West EU / Ireland). Database changes and the api
  function are released by Supabase's GitHub integration when `main` changes.
- **Firebase Hosting** project `society-app-a8c32` (free plan): `society-app-a8c32.web.app` (members) and
  `society-app-a8c32-admin.web.app` (admins).

## Never commit

Real member data, exports from the Sheet, bank statements, keys, passwords or secret codes. Test data is made up.
`.gitignore` blocks the usual file names.
