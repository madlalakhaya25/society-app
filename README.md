# society-app

Member and admin app for burial and bereavement societies: registrations, family lists, contributions,
proof-of-payment checks and support requests. Built on Firebase (Johannesburg region).

**Private. © 2026 Khaya Madlala. All rights reserved.** See [LICENSE](LICENSE).

## Layout

| Path | What it is |
|---|---|
| `docs/PLAN.md` | Build and migration plan, phases, costs |
| `docs/DATA_MODEL.md` | Firestore structure, sign-in, files |
| `firestore.rules`, `storage.rules` | Security rules: browsers read only what they are entitled to and write nothing directly |
| `functions/` | Cloud Functions (Node 22, africa-south1): member sign-in, admin roles, business rules |
| `web/member`, `web/admin` | Member and admin sites (Firebase Hosting) |
| `.github/workflows/ci.yml` | Tests on every change; deploys from `main` once the Firebase key is added |

## Firebase project

`society-app-a8c32` (Blaze plan, budget alert R100/month). Firestore, Functions and Storage in `africa-south1`.

## Never commit

Real member data, exports from the Sheet, service-account keys or secret codes. `.gitignore` blocks the usual file names.
