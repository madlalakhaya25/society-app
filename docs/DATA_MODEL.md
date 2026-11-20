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
  admins/{uid}                       Admin role in this society: full | limited
  log/{autoId}                       Admin activity log (never edited, never deleted)
  errors/{autoId}                    System errors for the admin Errors page
  stats/summary                      Pre-computed home-screen figures (kept fresh by functions)
  private/codes                      Member secret-code hashes (never readable from any browser)
users/{uid}                          An admin's Google account -> societies they administer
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
- **Admins:** Google sign-in, then the admin PIN. Roles come from `societies/{sid}/admins/{uid}` and are
  copied into custom claims by a function. Removing the document removes access at once.

## Files (Cloud Storage, africa-south1)

```
societies/{sid}/payments/{paymentNo}/{file}
societies/{sid}/requests/{requestNo}/{file}
```
Never public. Admins open files through a signed link from a function. A monthly job moves files older
than 3 months to the society's Google Drive archive; death certificates are deleted on the POPIA
retention schedule.
