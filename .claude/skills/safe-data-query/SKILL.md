---
name: safe-data-query
description: How to read Busizwe Phuthuma's live data safely (Supabase project aobqjeejzbsyxapeykwn, table public.docs) for counts and trends without exposing members. Use for questions like "how fast are people paying", "how many on hold", "compare deaths".
---

# Reading the data safely

- Read only. Never update or delete through SQL; changes go through the app.
- The store is `public.docs(path, data jsonb)`, Firestore-shaped: `societies/busizwe-phuthuma/<collection>/<id>`.
  Exclude sub-documents with `path not like '%/<collection>/%/%'`.
- Return **aggregates only** (counts, sums, timings). Never select names, cellphones, ID data, family lists or emails.
  If you must look at one record, strip personal fields (`data - 'member' - 'cell' - 'family' ...`) and do not repeat them in chat.
- Useful fields:
  - members: `status` ('active', 'left'), `calls` (map of death id to 'paid'), `onHold.callId`, `credit`, `regFee.status`.
  - calls (deaths): `id` L-000n, `openedAt`, `due`, `paidAmount`, `open`. `collected` and `contributors` are a snapshot from when the
    family was last paid (empty before that): never report them as today's total. For that, count the members whose `calls` hold the
    death id, times the call's `amount`.
  - payments: `items` (L-000n, REG, ADVn), `status` ('to-check', 'confirmed', 'rejected'), `receivedAt`, `amount`.
- Payment speed for a death: count non-rejected payments whose `items` contain the death id, bucketed by
  `receivedAt - openedAt` (24, 48, 72, 96 hours, 7 days). Paid from credit does not create a payment; count those from members.calls.
- Dates are stored as `{"$date": ...}`: cast with `(data->'x'->>'$date')::timestamptz`.
- Say what the numbers do not show (for example credit-paid contributions, payments still being checked).
