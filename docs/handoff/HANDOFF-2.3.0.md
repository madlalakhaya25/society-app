# Handoff after 2.3.0 (5 Dec 2026): continue in the personal Claude account

Attach this at the start of the first session in the **personal** Claude account. It covers what happened from 3 to 5 December after HANDOFF-1.57.0.
Read HANDOFF-1.57.0 too: its section 0 (moving accounts) and section 6 (step 2, the society WhatsApp number) still apply.
Member names and cellphone numbers are kept out of the repo. The member is named by BP number only.

## 0. Working with the owner
- Short replies in plain words. Ask only when a decision is really theirs.
- **Merge only when the owner says so**, after CI is green (rebase merge through `gh api`). Every change goes in a feature branch and a pull request.
- No AI attribution anywhere: commits, PR titles and bodies, issues (CLAUDE.md).
- No real member data in the repo, tests or screenshots.
- Live data is in Supabase project `aobqjeejzbsyxapeykwn`, table `public.docs`, society `busizwe-phuthuma`. Read freely. Change live data only when the owner asks for that change, and log it ("… (by hand)").
- Nothing from the owner's employer is part of this project. Don't touch the employer's account, artifacts or connectors.

## 1. Where things stand
- **Live: 2.3.0** (PR 177, merged and deployed 5 Dec).
- Versions 1.57.2 to 2.2.3 (PRs 163–175) were built in other sessions: possible doubles, the new look (2.0), the member list kept on the server, fraud checks, bringing back a member who left, shared slips from Samsung. See `CHANGELOG.md`.
- 263 active members, 249 fully active. 3,322 people are on their family lists, so about 3,585 people are covered.
- Contribution calls open: **L-0001** (opened 28 Nov) and **L-0002** (opened 3 Dec), R75 each.

## 2. Built in this conversation (3–5 Dec)
| PR | What |
|---|---|
| 158, 159 | 1.57.0 Record proofs starts from the slip; handover docs (see HANDOFF-1.57.0) |
| 160 | 1.57.1 How-to video "Record a proof from WhatsApp": Android, WhatsApp, Share, Admin; Leah's voice; `tests/demos/edge-tts-ca.py` makes the voice work in cloud sessions |
| 161 | `docs/society/`: constitution drafts, POPIA policy, licence agreement and note, admin and dependents plans, prototype, advert and infographic designs, the December budget. The money record and the claim C-0002 minutes are left out on purpose (member data). |
| 176 | Invoice INV-003 covers December and January (R1,100); minutes updated |
| 177 | **2.3.0 Money check records bank lines.** Lines "in the bank, member known, not in the app" have **Record** (found by BP number or by name only, the usual preview). Odd amounts have it too. **Record all** files every member-known line for what the member owes, oldest first, the rest paid ahead. It skips possible duplicates and shows why. A different admin confirms each one. The payment's checks say "BP number" or "the member's name, no BP number" in the reference. The same line can't be recorded twice (keyed by date and amounts, shared with Match bank statement). Also: space under "Next thing to do" on Home. |

**Sharing a slip from WhatsApp into Admin (Android).** It needs the admin site installed as an app. Huawei phones without Google services can't show Admin in the Share list at all, whatever we change. Samsung was handled in 2.2.2 and 2.2.3 (other sessions). The way that works on every phone: Money, Record proofs, choose the slip from the gallery (WhatsApp Images).

## 3. Live data changed by hand (the owner asked for each)
Direct SQL on `public.docs` in one transaction each, with an admin log line. Next time prefer `doc_commit`, as HANDOFF-1.55.0 says.
1. **BP-0345 and BP-0346 were the same person** (same cellphone). Everything was on BP-0345: registration fee P-0243, L-0001 P-0475, 13 family members, the login code. BP-0345's surname was changed to the one the member wanted. BP-0346, which was empty and unpaid, was marked left: "Duplicate of BP-0345 (same person…)". The roster and counts were updated.
2. **BP-0151: P-0653 combined into P-0650.** The member's slip was R150 (bank 4 Dec, R150) but P-0650 was captured as R75, and the owner added P-0653 (R75) for the difference. Now:
   - P-0650 is R150: L-0002 plus 1 contribution ahead, so the member has R75 credit. Ledger `pay-P-0650` is R150.
   - P-0653 is `rejected`, with the reason "Combined into P-0650".
   - The statement lines were re-paired: the 4 Dec R150 goes to P-0650, the 30 Nov R75 to P-0345. P-0345 shows R150 but was corrected to R75 by a credit entry on 29 Nov.
   - Bank and app now both total R290 for BP-0151.

## 4. Money
**Statement 3 Nov – 5 Dec** (Capitec stokvel account): money in R54,242.30, out R30,150, fees R108.86, interest R18.65. Closing balance **R23,983.44**.
- Money out included the setup payments in November, R15,050 on 2 Dec (the first claim), and three payments to Khaya on 3 Dec (R400, R150, R550 = INV-003).
- On 5 Dec Khaya ran the Money check and saved it: 516 lines remembered, 518 payments marked as seen. All 516 are linked to payments; none were waved through.
- **Still to do** from that statement (re-run Money check to see the live list):
  - In the bank, member known, not in the app: 33 lines, R3,610 (21 with a BP number, 12 name only). With 2.3.0 these can be done with Record or Record all. Check BP-0046's three R75s first.
  - Payer not identified: 80 lines, R6,909.
  - Odd amounts: 25.
  - In the app, not found in the bank: 110, R8,275.
- **Waiting payments, 5 Dec:**
  - P-0657 (BP-0193) is in the bank on 3 Dec. It can be confirmed, but not by Zoliswa, who recorded it.
  - P-0656 (BP-0163) is in the bank on 5 Dec (Capitec SMS); confirm it.
  - P-0639 (BP-0112, R225): the bank has R150 on 4 Dec with a reference that could be this member or BP-0008. Check the slip.
  - P-0643, P-0646, P-0652 were not on the statement yet.

**How to check a statement from a session** (instead of the app's Money check): export the app's figures with this SQL, then run `parseStatement` and `reconcile` from `web/admin/reconcile.js` on the statement text (`pdftotext -layout`).
```sql
select json_build_object(
 'soc', (select json_build_object('regFee',data->'regFee','levy',data->'levy','coverFrom',data->'coverFrom') from docs where path='societies/busizwe-phuthuma'),
 'pays', (select json_agg(json_build_object('no',id,'bp',data->>'bp','amount',(data->>'amount')::numeric,'paidOn',data->>'paidOn','method',data->>'method','status',data->>'status','items',data->'items','seen',data ? 'seenOnStatement','bankRef',data->>'bankRef','proofRef',data->'proofRead'->>'ref')) from docs where path like 'societies/busizwe-phuthuma/payments/%' and data->>'status' in ('confirmed','to-check')),
 'roster', (select json_agg(json_build_object('bp',id,'n',data->>'name','s',data->>'surname')) from docs where path like 'societies/busizwe-phuthuma/members/%'),
 'credit', (select json_agg(json_build_object('amount',(e->>'amount')::numeric,'reason',e->>'reason','at',e->'at')) from docs m, jsonb_array_elements(coalesce(m.data->'creditLog','[]'::jsonb)) e where m.path like 'societies/busizwe-phuthuma/members/%'),
 'settled', (select json_object_agg(id, json_build_object('payNos',data->'payNos','bp',data->>'bp','note',data->>'note')) from docs where path like 'societies/busizwe-phuthuma/statementLines/%')
) j
```
The figures for `reconcile`:
- `payments`: the confirmed ones.
- `waiting`: the to-check ones.
- Each payment as `{ no, bp, amount, paidOn, method, k, seen, bankRef, proofRef }`, where `k` is `R` (registration), `A` (ahead) or `L` (contribution).
- `creditEntries` from the credit log.
- `settled` from the SQL.

The result has groups: W (waiting and in the bank), A, B, C, D, E (as in the app) and S (dealt with before).

## 5. The developer's payments and the Claude Pro budget
- **Earlier invoices:** INV-001 R5,000 (23 Nov) and INV-002 R1,000 (26 Nov), the setup fee for the member app.
- **INV-003, R1,100, paid 3 Dec** in three payments (R400, R150, R550): Claude Pro for December and January (2 × R400) and VerifyNow death certificate checks for December and January (2 × R150). Reference INV-003, into Khaya's Capitec account.
- **Minutes of 3 Dec 2026, 14:00** (WhatsApp call, Khaya chaired, all three admins agreed, closed 14:15) approve:
  - Claude Pro up to R400 a month from December 2026;
  - VerifyNow R150 a month.
  - January was paid in advance. **The next invoice is INV-004, for February 2027.** First review: March 2027.
  - Khaya can't approve his own invoice; Ntombikayise or Zoliswa check the receipts and pay.
- Files: `docs/society/budget-2026-12/` (the PDFs and `make.cjs`, which rebuilds them with `node make.cjs`). The invoice date is still blank, to fill in by hand.

## 6. Claims, and whether the society can last
- **Claim 1** (L-0001) was paid (R15,050 out on 2 Dec). **Claim 2** (L-0002) is open. **Deaths 3 and 4** were reported on 4 Dec; their calls were not open yet on 5 Dec. Get their details from the app when they are.
- The team is under pressure: four deaths in the first two weeks of cover. They are unsure whether to carry on, and worried how members will react.
- **Numbers given to the owner on 5 Dec:**
  - About 3,585 people covered. At about 10 deaths per 1,000 a year (South Africa), and more because family lists include many older relatives, expect 35–55 deaths a year: about 3–4 a month, uneven. About 1 month in 4 or 5 will have 5 or more.
  - A member pays R75 per death: about **R220–R345 a month on average** over a year.
  - The same cover from a funeral policy (R15,000 each for about 14 people of all ages) costs roughly **R1,000–R1,600 a month**, using FNB's published rates of about R95 a month per person aged 35–64 and R158 for 65–74. Policies usually exclude parents over 75, have 6-month waiting periods, and pay nothing back.
  - Each death collects about 249 × R75 = R18,675 against a R15,000 payout, which leaves about **R3,675 a claim** as a buffer.
- **Options put to the team (none decided):**
  1. A fixed monthly amount (for example R250) into a fund that pays claims. Predictable, but needs a constitution change and open monthly reports.
  2. A cap of, say, 3 calls a month, with extra deaths paid from the buffer.
  3. A waiting period (for example 3 months for natural deaths) for family members added after joining. It targets the early-months spike, where very ill relatives were listed as soon as cover started.
  4. A monthly report to members: deaths, money in, money out, balance.
- **Offered, not yet done:** a one-page explainer for members in English and isiZulu, and app support for whichever option they choose (monthly amount, cap on calls, waiting period).

## 7. Next
1. Ask the owner what the team decided about the society's future (section 6) and whether they want the member explainer.
2. Help clear the Money check list with 2.3.0 (section 4), and open the calls for deaths 3 and 4 when the admins are ready.
3. Step 2, the admins-only society WhatsApp number (HANDOFF-1.57.0 section 6), when the owner wants it.
4. INV-004 for February 2027, when the receipts arrive.
