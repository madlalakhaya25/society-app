# Build and migration plan

Goal: move Busizwe Phuthuma from Google Apps Script + Sheets to a proper database for speed,
safety and room to host other societies. The old app keeps running until the admins are comfortable.

Platform decision (20 Nov 2026): Supabase on the free plan. Firebase's server features now need the
paid Blaze plan, which asked for a card prepayment; Supabase's free plan covers the database, sign-in,
files and server code with no card. The web pages stay on Firebase Hosting, which is free.

## Architecture

| Part | Service | Where |
|---|---|---|
| Member site, admin site | Firebase Hosting (two sites) | Global CDN |
| Data | Supabase Postgres (one JSON document per record, locked to the server) | eu-west-1 |
| Business rules | Supabase Edge Function `api` | eu-west-1 |
| Proofs, death certificates | Supabase Storage (private bucket) | eu-west-1 |
| Sign-in | Members: BP + cellphone + secret code (server-signed session). Admins: Google via Supabase Auth | |
| Server secrets | Supabase Vault (created inside the database; nobody handles them) | |

There is no African Supabase region; Ireland was chosen by default. Personal information is kept in the
EU, which POPIA allows (section 72: the EU's data protection law gives adequate protection).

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

R0 a month on the free plans. Supabase free: 500 MB database, 1 GB files, 500,000 server calls a month;
a society of 400 members uses a small part of that. The file allowance is the one to watch: documents
older than three months move to the society's Google Drive archive. Free projects pause after a week
with no use at all; daily use by members and admins keeps it awake.

## Rules carried over from the current app

- Membership cap (400), waiting list, BP numbers never reused.
- Once-off R65 registration fee; only fully active members can ask for support.
- Contribution call per death; 5 days to pay (48 hours before 2.16.0), then that member's family support is on hold
  (checked before any screen loads, at most every 30 minutes).
- Two-admin rule: one approves, a different admin pays; cash recorded by an admin is confirmed by another.
- Limited admins never see money data.
- POPIA acceptance by members and admins; retention and deletion of documents.
- Background rebuilds never block members or admins.
