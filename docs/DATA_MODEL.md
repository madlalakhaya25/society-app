# Data model (Firestore, africa-south1)

One Firebase project hosts many societies. Every society's data sits under its own
`societies/{sid}` document, so societies never see each other's data.

```
societies/{sid}                      Society profile and settings (name, cap, fees, bank details, branding)
  members/{bp}                       One member: details + whole family list in one document (one read per lookup)
  payments/{paymentNo}               Proof-of-payment uploads and cash entries, with the check/confirm trail
  calls/{callId}                     Contribution calls (one per death), who has paid
  requests/{requestNo}               Support requests (claims), two-admin approve and pay
  approvals/{id}                     Family changes waiting for an admin
  admins/{email}                     Admin: name, role (full | limited), privacy acceptance
  log/{autoId}                       Admin activity log (never edited, never deleted)
  errors/{autoId}                    System errors for the admin Errors page
  stats/roster                       One small list of every member's key facts (admin screens read it in 1 read)
  private/codes                      Member secret-code hashes (never readable from any browser)
```

## Member document (`societies/{sid}/members/{bp}`)

| Field | Type | Notes |
|---|---|---|
| bp | string | `BP-0001`, never reused |
| name, surname | string | |
| cell | string | 10 digits, `0821234567` |
| status | string | `active`, `waiting`, `left` |
| joinedAt, leftAt | timestamp | |
| regFee | map | `{ status: 'paid' \| 'unpaid' \| 'checking', paymentNo, paidAt }` |
| family | array (max 14) | `{ id, name, surname, role: 'next-of-kin' \| 'dependent', relationship, cell?, addedAt, approved, deceasedAt? }` |
| popia | map | `{ version, acceptedAt }` |
| onHold | map | `{ since, callId }` when a contribution is unpaid after 48 hours |
| fullyActive | bool | derived: active + registration fee paid + family list registered |

Why the family list is inside the member document: a member lookup is then a single read
(fast and inside the free quota), and a family can never be half-saved.

## Secret codes

Member secret codes are stored only as salted hashes in `private/codes` and checked inside a
Cloud Function. Wrong-code limits (5 an hour, 15 in 6 hours per member; admin alert at 30/100/300
society-wide) are kept in the function, as in the current app.

## Sign-in

- **Members:** BP number + cellphone + secret code -> `memberSignIn` function -> short-lived custom
  token with claims `{ sid, bp, role: 'member' }`. Security rules then let that browser read only its
  own member document, its own payments and its own requests.
- **Admins:** Google sign-in (2-step verification on the Google account). Roles come from
  `societies/{sid}/admins/{email}`; every admin function re-checks that document, so removing an admin
  stops their actions at once, and their sign-in is revoked. Only owners (`owners` on the society) manage admins.

## Files (Cloud Storage, africa-south1)

```
societies/{sid}/payments/{paymentNo}/{file}
societies/{sid}/requests/{requestNo}/{file}
```
Never public. Admins open files through a signed link from a function. A monthly job moves files older
than 3 months to the society's Google Drive archive; death certificates are deleted on the POPIA
retention schedule.

## Rules enforced by the functions

- Payments: full admins only; cash recorded by an admin is confirmed by a different admin.
- Family changes: whoever keyed a change in cannot approve it; only full admins remove people.
- Support requests: full admins approve (after phoning, with a valid 13-digit ID, no duplicate ID);
  a different admin marks it paid, with the bank reference. Approval opens a contribution call.
- 48-hour rule: every 30 minutes, active members who joined before a call and have not paid it 48 hours
  after it opened go on hold; confirming their payment lifts the hold.
- New members get the next free BP number (never reused), join the waiting list when the cap is reached,
  and receive a secret code shown once to the admin.
