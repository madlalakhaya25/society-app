# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions: Semantic Versioning.

## [Unreleased]

### Added
- Nightly backup to the owner's Google Drive (`tools/backup/`): a small Apps Script signed with the owner's Google identity
  fetches every record of the society each night and keeps the newest 30 copies. No keys; only owners and migrators may fetch.
- The old app's privacy notice, word for word, with the storage line corrected (Supabase, Ireland) and the tick to
  confirm family members were told; everyone accepts the new version once. The old admin privacy rules, also with a tick.
- Admin screens from the old app: System errors, Change my PIN, POPIA acceptance (owners, with WhatsApp reminders).
- Registration fee pay-by dates, as in the old app: copied across per member, 7 days for members who become active later,
  shown on the member's Pay screen and the admin list (with a count past the date); full admins can extend the deadline.
- Admin sign-in by name and PIN, as in the old app, next to Google sign-in. Old PINs carry over with the data copy.
  Full admins can give an admin a new PIN (shown once), which also clears a lock-out.

### Changed
- Moved the server side from Firebase to Supabase (free plan; no card or prepayment). One Edge Function
  (`api`) carries every rule unchanged; data sits in Postgres as one document per record, locked to the server.
  Browsers read through the server, which applies the same privacy rules as before.
- Admins sign in with Google through Supabase Auth. Members get a 12-hour session signed by the server.
- Server secrets are created inside the Supabase Vault; nobody copies keys anywhere.
- The 48-hour rule runs before screens load (at most every 30 minutes) instead of on a timer.
- Tests run against a local Supabase in CI, including browser walk-throughs of both sites.
- Releases: Supabase's GitHub integration releases the database and server from `main`; CI publishes the sites.

### Added
- Import from the old Sheets app (`tools/old-app/migrate.gs` + `api/migrate`), with a dry run and a count-by-count check.
- Members can sign in with their next of kin's cellphone, as in the old app.
- Admin site: Google sign-in, To do (payments, family approvals, support requests), find members, member pages,
  contributions and reminders, registration fee status, reports, activity log, errors, admin management.

## [0.1.0] - 2026-11-20

### Added
- Firebase project setup (africa-south1), multi-society data model and build plan.
- Firestore and Storage security rules with emulator tests.
- Member sign-in with per-member wrong-code limits and admin alerts.
- Member site: privacy acceptance, My family, Pay with proof upload, Report a death, request status, find BP number.
- CI: unit, security-rule and end-to-end tests; deploy from `main` once the Firebase key is added.
