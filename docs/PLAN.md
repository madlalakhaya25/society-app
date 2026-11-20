# Build and migration plan

Goal: move Busizwe Phuthuma from Google Apps Script + Sheets to Firebase (Johannesburg) for speed,
safety and room to host other societies. The old app keeps running until the admins are comfortable.

## Architecture

| Part | Firebase service | Region |
|---|---|---|
| Member site, admin site | Hosting (two sites) | Global CDN |
| Data | Firestore (Native mode) | africa-south1 |
| Business rules | Cloud Functions (2nd gen) | africa-south1 |
| Proofs, death certificates | Cloud Storage | africa-south1 |
| Sign-in | Firebase Auth (custom tokens for members, Google for admins) | |
| Admin spreadsheet view | Nightly export to a Google Sheet | |

## Phases

1. **Foundations** (this branch): repo layout, data model, security rules, function skeletons, deploy pipeline.
2. **Member side**: sign-in, My family, Pay (upload proof), Report a death, Check a request, privacy acceptance.
3. **Admin side**: To do (payments, approvals, requests), member pages, find, registration fee, contributions,
   reports, PINs, activity log, errors.
4. **Migration**: import from the current Sheet (members, families, payments, requests, codes, files),
   with a check that every count matches.
5. **Side by side**: both apps run; admins test the new one with made-up data, then with a copy of real data.
6. **Switch-over**: a quiet evening, final import, the short link points to the new site, old app read-only
   for a month.

## Costs (200-400 members)

Expected R0-R20 a month on the Blaze plan with a R100 budget alert. Firestore free quota covers
50,000 reads and 20,000 writes a day; files cost about R0.50 per GB per month in Johannesburg.

## Rules carried over from the current app

- Membership cap (400), waiting list, BP numbers never reused.
- Once-off R65 registration fee; only fully active members can ask for support.
- Contribution call per death; 48 hours to pay, then that member's family support is on hold.
- Two-admin rule: one approves, a different admin pays; cash recorded by an admin is confirmed by another.
- Limited admins never see money data.
- POPIA acceptance by members and admins; retention and deletion of documents.
- Background rebuilds never block members or admins.
