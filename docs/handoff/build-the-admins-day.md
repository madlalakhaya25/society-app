# Build in progress: "The admins' day" (branch `speed`)

For whoever takes over. The lead removes this file before release. No version bump, CHANGELOG or HANDOFF edits on this branch: the
lead adds them. Code comments say 2.77.0 (a guess: 2.76.0 is another branch). Correct it if the release gets another number.

## Done
- **Confirm answers at once** (`adminDecidePayment`). Learning who paid (payer register, payer memory) runs after the answer:
  `core.js afterAnswer`, `index.ts` (EdgeRuntime.waitUntil), `afterpay.js`. A note in `learnQueue/{P-…}` is saved with the decision and
  deleted when learned. A failure is a fault `after:learn`; `nightLearn` (daily.js) catches up. Tests: `unit/afterpay`, `int/afterpay`
  (the int test has not been run: no local Supabase here, CI runs it).
- **`adminPayoutHeld`** counts from the roster (`payout.js collectedSeen`), not from every member. `unit/payoutheld` proves the numbers
  are those of `collectedFor`; a check was added to `int/heldback` (CI).

## Not done
1. To do in two waves: what the admin sees first, then the rest; no read made twice in one opening. Report the server and database
   calls of one opening before and after, measured with `tests/unit/countdb.mjs`.
2. "Waiting for a different person": a WhatsApp button after recording payments, and on To do. Counts and total only.
3. One slip, one download: one link and one download per opened payment, in memory only.
4. Full unit run, a look at the pages at 360 px, the final report.

## Must never move after the answer of a confirm
The payment's status and `applied`, the member (calls, credit, part, holds), the ledger entry, early help, Help to finish, their
activity-log lines, and the `learnQueue` note. All are in the one transaction. Only learning may run later, and it may run twice.

## Decisions
- The note is its own document, so the payment is never written after the answer. Browsers cannot read it.
- Learning reads the payment again first: confirmed teaches; rejected or undone takes back. It checks once more at the end.
- `collectedFor` stays as it is for filling in, approving and paying a payout. The roster count is only for what is shown.
- Slips: the server still logs "Opened document" for every link it gives; the page asks for one link per visit. The page never
  tells the server to skip the log line.
- No new polling, no change to who may confirm, no names or BP numbers in the WhatsApp text.

## How to test
`npm test --prefix tests` (about 4 minutes; 1,246 passed before this build). One file: `node --test tests/unit/afterpay.test.mjs`.
Do not run the screens or Back checks locally. Break each guard once on purpose to see its test fail.
