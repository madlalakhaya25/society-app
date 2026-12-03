# Possible doubles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Flag a payment that may be the same money entered twice (same member, same amount, within 2 days or same paid-on date), for the admin who records it and the admin who confirms it.

**Architecture:** One pure rule in `rules.js`. The server runs it whenever a payment is filed (admin `filePayment`, member `submitPayment`) and stores the matches on the payment as `doubles`. Admin filing asks first (the existing "Possible duplicate" / Save anyway path); member filing never fails. The admin payment card shows the stored matches with a button to open the other proof.

**Tech Stack:** Deno/Node ES modules (Supabase edge function `api`), plain JS admin site, `node:test` unit tests, Playwright screens check.

**Spec:** `docs/superpowers/specs/2026-12-03-possible-doubles-design.md`

## Global Constraints
- Rule: not rejected, same `bp`, same `amount`, `receivedAt` within **2 days** either side, or same `paidOn`.
- A flag, never a block, for members; money already paid is never refused. The exact-same-file check stays as it is.
- Nothing about doubles on members' screens (so no new member text, no translations).
- Admin error text starts with `Possible duplicate: ` (record.js and app.js match that prefix for Save anyway).
- The payment card stays under 700px tall at 320 and 360.
- No real member data in tests or screenshots. No AI attribution in commits or the PR.
- Release 1.58.0: version.js, web/member/backend.js, web/admin/backend.js, CHANGELOG.

## Review Focus
1. A member paying two contributions on the same day (R75 + R75 as two payments): flagged; the admin decides. Expected: a flag, no block. Test in Task 1.
2. The rejected half of an earlier double: never flagged again. Test in Task 1.
3. A payment compared with itself (the no being filed already in the list): never matched. Test in Task 1.
4. `receivedAt` stored as `{ $date }` / Timestamp / ms: all handled through `rules.toMs`. Test in Task 1.
5. Bank-statement recording (`allowDup: true`, BP in the reference): still saves without asking, but stores the flag. Covered by Task 2's implementation note.

---

### Task 1: The rule

**Files:**
- Modify: `supabase/functions/api/lib/rules.js` (add two functions, add both to the export list at line ~350)
- Test: `tests/unit/rules.test.mjs`

**Interfaces:**
- Produces: `possibleDoubles(p, others, days = 2)` → array of the matching payments from `others`, closest `receivedAt` first. `p` = `{ no?, bp, amount, paidOn, receivedAt? }` (`receivedAt` missing = now).
- Produces: `doubleOf(x)` → `{ no, amount, by, status, at, file }` where `by` = `x.recordedByName || 'the member'`, `at` = `toMs(x.receivedAt)`, `file` = `x.file || ''`.
- Produces: `doubleNote(list)` → `''` for none, else `Possible double of P-0527 (R75, from the member, waiting for a check)`; several joined with `; `. Status words: `to-check` → `waiting for a check`, `confirmed` → `confirmed`. `by` is written `from the member` or `recorded by Zoliswa`.

- [ ] **Step 1: Write the failing tests** (`test('possible doubles: …')`)
  - same bp + amount, received 4 h apart → 1 match; 47 h apart → match; 49 h apart, different paidOn → none; 49 h apart, same paidOn → match.
  - different amount → none; different bp → none; status `rejected` → none; same `no` as `p` → none.
  - `receivedAt` as `{ $date: '2026-12-03T08:00:00Z' }` and as a number both work.
  - two matches come back closest first.
  - `doubleNote([doubleOf({ no: 'P-0527', amount: 75, status: 'to-check' })])` === `'Possible double of P-0527 (R75, from the member, waiting for a check)'`; with `recordedByName: 'Zoliswa', status: 'confirmed'` → `'Possible double of P-0527 (R75, recorded by Zoliswa, confirmed)'`; `doubleNote([])` === `''`.
- [ ] **Step 2:** `npm test --prefix tests` → the new tests fail (not a function).
- [ ] **Step 3:** Implement in `rules.js` using `toMs`; 2 days = `2 * 864e5`.
- [ ] **Step 4:** `npm test --prefix tests` → all pass.
- [ ] **Step 5:** Commit "Rule for possible doubles: same member and amount within 2 days".

### Task 2: Store and ask on the server

**Files:**
- Modify: `supabase/functions/api/lib/admin.js` (`filePayment`, lines ~278-296)
- Modify: `supabase/functions/api/lib/member.js` (`submitPayment`, lines ~112-126)

**Interfaces:**
- Consumes: `rules.possibleDoubles`, `rules.doubleOf`, `rules.doubleNote` (Task 1).
- Produces: every new payment doc has `doubles: [doubleOf(...)]` (may be empty) and, when not empty, `doubleNote` added to `checks`.

- [ ] **Step 1:** `filePayment`: replace the `twin` check with: read this member's payments (`where('bp','==',member.bp)`), `dbl = rules.possibleDoubles({ bp, amount: amt, paidOn }, those)`. Without `allowDup` and `dbl.length`, `fail('Possible duplicate: ' + bp + ' already has ' + first.no + ' for R' + first.amount + ' (' + (first by text) + ', ' + hours/days ago + '). Same slip?')`. Store `doubles: dbl.map(rules.doubleOf)` and add `rules.doubleNote(...)` to `checks` (also when `allowDup`, e.g. the bank-statement path).
- [ ] **Step 2:** `submitPayment`: same read and rule; never fail; store `doubles` and the note in `checks`.
- [ ] **Step 3:** `npm test --prefix tests` passes; `node --check` both files.
- [ ] **Step 4:** Commit "Payments store possible doubles; admins are asked before saving one".

### Task 3: The confirm card

**Files:**
- Modify: `web/admin/app.js` (`payCard`, line ~333)
- Modify: `tests/screens/fixture.cjs` (one to-check payment with `doubles` set, made-up member)

**Interfaces:**
- Consumes: payment field `doubles` (Task 2).

- [ ] **Step 1:** In `payCard`, when `x.doubles && x.doubles.length`, add after the "Sent" line: `<div class="warn dbl">⚠ Possible double of P-0527 (R75, from the member, 4 h earlier). Compare before you confirm.</div>` per match, plus, when the match has a `file`, a `btn alt` button with `data-file` = that file, labelled `Open P-0527's proof` (opens in the existing proof viewer, which handles `[data-file]`).
- [ ] **Step 2:** Add the fixture payment; run the screens check at 320 and 360 (`W=320|360 node tests/screens/shoot.cjs`): all ok, and the payment card under 700px; look at `a-todo` screenshot.
- [ ] **Step 3:** `node tests/screens/nav.cjs` all ok.
- [ ] **Step 4:** Commit "Payment card shows possible doubles with the other proof".

### Task 3b: The slip against the payment (added 3 Dec, approved)

**Files:** `web/admin/proofread.js` (add `slipNote`), `web/admin/record.js`, `web/admin/app.js` (`payCard`, `readProofFor`), `tests/unit/proofread.test.mjs`.

**Interfaces:**
- Produces: `slipNote(facts, pay)` → `''` when nothing was read or the amount matches (any read amount within R0.01); otherwise
  `The slip shows R75, this payment is R150. Check before you confirm.`; when a read amount is larger and a multiple
  of the payment, add ` (part of it?)` after `R75` → `The slip shows R150, this payment is R75 (part of it?). …`. `facts.amounts` may be empty.

- [ ] Tests for `slipNote`: match → ''; none read → ''; 75 vs 150 → differs text; 150 vs 75 → "(part of it?)"; [2, 75] vs 75 → ''.
- [ ] Record form: when `prefill.amount` is set and the typed amount differs, show `The slip shows R75. You typed R150.` under the amount; on Save ask `The amount differs from the slip. Save anyway?` (deps.askSure). Same for the date (`The slip shows 2 Dec 2026.`).
- [ ] Confirm card: use stored `x.proofRead` as `x.read` when present; when absent and the card has an image/PDF proof, read it automatically, one card at a time, and save the facts (existing `readProofFor`). Show `slipNote` as an orange line at the top of the card.
- [ ] Screens check 320/360: card under 700px.

### Task 4: Release and the one-off check

- [ ] **Step 1:** Version 1.58.0 in the three files; CHANGELOG entry (Added: possible doubles flagged for recording and confirming admins; members are never refused).
- [ ] **Step 2:** `npm test --prefix tests` passes.
- [ ] **Step 3:** The confirmed pairs from live data (same bp + amount within 2 days or same paidOn, both confirmed): write the list to the scratchpad (it names members; not the repo) for the owner.
- [ ] **Step 4:** Commit, push, open the PR (template; integration tests left to CI).
