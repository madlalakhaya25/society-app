# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions: Semantic Versioning.

## [Unreleased]

### Added
- Import from the old Sheets app (`tools/old-app/migrate.gs` + `migrateImport`), with a dry run and a count-by-count check.
- Members can sign in with their next of kin's cellphone, as in the old app.

### Changed
- Deploys use keyless Google sign-in from GitHub (Workload Identity Federation) instead of a key file.

### Added
- Admin site: Google sign-in, To do (payments, family approvals, support requests), find members, member pages,
  contributions and reminders, registration fee status, reports, activity log, errors, admin management.

## [0.1.0] - 2026-11-20

### Added
- Firebase project setup (africa-south1), multi-society data model and build plan.
- Firestore and Storage security rules with emulator tests.
- Member sign-in with per-member wrong-code limits and admin alerts.
- Member site: privacy acceptance, My family, Pay with proof upload, Report a death, request status, find BP number.
- CI: unit, security-rule and end-to-end tests; deploy from `main` once the Firebase key is added.
