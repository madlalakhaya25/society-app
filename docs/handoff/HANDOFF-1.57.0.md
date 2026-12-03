# Handoff after 1.57.0 (3 Dec): moving to the owner's personal Claude account

Attach this at the start of the first session in the **personal** Claude account. Keep replies short and in plain words (the user prefers that). Use Opus for money logic (the user's rule).
Member details are kept out of the repo. This replaces HANDOFF-1.55.0 (2 Dec, evening), which is also in this folder: its sections 2 to 6 still apply, with the changes below.

## 0. Moving accounts (do these first)
The work moves from the work Claude account to the owner's personal one. **Nothing belonging to the employer is part of this project or this move.** Leave the work account's own artifacts, connectors and repositories alone.
1. **GitHub:** in the personal account, connect GitHub (claude.ai, Settings, Connectors) and install the Claude GitHub App on `madlalakhaya25/society-app`. Start a cloud session on that repository.
2. **Supabase:** connect the Supabase connector with the account that owns project `aobqjeejzbsyxapeykwn`. Check with a read: `select count(*) from public.docs where parent='societies/busizwe-phuthuma/members'`.
3. **Cloud environment:** the setup that worked here had package registries allowed. Integration tests need Docker and the Supabase CLI (section 2 of HANDOFF-1.55.0); this session had no Docker, so CI ran them.
4. **Artifacts:** they cannot be moved between accounts. The owner has a zip of copies of the personal ones (society documents, money record, constitution drafts, licence papers, POPIA policy, prototype, advert, infographics, and the Grade R printables and SGB letter). Republish or re-create them in the personal account from those copies. Two documents from 3 Dec (the Claude Pro budget request with invoice, and the minutes approving it) were made as PDFs, not artifacts.
5. **Watch list after the move:** none of the work account's scheduled tasks or watches belong to this project; nothing to recreate.

## 1. First five minutes
1. Check the last GitHub Actions runs (command in HANDOFF-1.55.0 section 1).
2. Live version: **1.56.0** (PR 157, merged 3 Dec). **1.57.0** is in the PR that carries this handoff; when it is merged and the deploy run on main is green, 1.57.0 is live.
3. Ask the user what is next. Candidates are in section 5.

## 2. Built on 3 Dec
- **1.56.0 (merged, PR 157): money already paid is never refused for the credit limit.**
  - `rules.overLimitNote(credit, room, levy)`: when a payment leaves more credit than 6 × levy, the whole amount is recorded and the extra is kept as credit. The note goes in the payment's `checks` for the confirming admin ("R50 more than the usual limit of 6 contributions ahead (R450): kept as credit anyway").
  - Applies to `filePayment` (admin) and `submitPayment` (member). The record form shows the extra in grey instead of "Too much … give the rest back"; the member pay page no longer shows an over-limit error (two member messages and their translations were removed).
  - The "Contributions ahead" picker and quick amounts still offer at most 6.
- **1.57.0 (this PR): "Record proofs" starts from the slip.**
  - The admin shares a slip from WhatsApp into the admin app (Android, app on the home screen: `share_target` → service worker → `takeShared`), or chooses it on the screen (`#qk-f`).
  - `proofread.js`: `proofText(blob)` reads the slip on the phone (tesseract.js / pdf.js from `vendor/`, nothing leaves the device). `membersOn(text, roster, skip)` suggests members: BP number, cellphone (with spaces or +27), name and surname, or initial and surname either way round. Members who left are never suggested; the society's name is ignored. `sure` only when exactly one strong match.
  - The slip card shows the picture, what was read, and "Is this the same person?" with Yes per suggestion, "Not them? Search below", and "Close this slip" (nothing saved).
  - Yes opens `recordForm` with `prefill: { amount, date, seen }` and the slip attached. After saving, the read facts go to `adminSaveProofFacts` for the money check.
  - Tested on two real banking-app "successful" screens: the amount was read correctly; those screens show **no payer name or reference**, so the admin searches by name or cellphone. Slips with a reference ("L Zulu") are matched.
  - How-to video `web/admin/how/a-slip.mp4` (1.57.1, 75 s, Leah's voice): starts in a WhatsApp look-alike chat on Android (`tests/demos/share/chat.html`, made-up member and slip), Share → Admin, then Record proofs. The voice works in cloud sessions through `tests/demos/edge-tts-ca.py` (edge-tts otherwise ignores the proxy's certificate). Record with: serve `web` on 8770, `NODE_PATH=$(npm root -g) VOICE=1 ONLY=a-slip node tests/demos/record.cjs`.
  - Screens check now has 71 screens per width (`a-quick-slip`, `a-quick-slip-form`, using the made-up `tests/screens/slip.png`).

## 3. Live data changed by hand on 3 Dec (the user asked for each)
These were written with direct SQL on `public.docs` in one transaction each, **not** with `doc_commit`. Next time use `doc_commit` as HANDOFF-1.55.0 section 2 describes.
- **91 members marked as left** (reason "Registration fee not paid by the pay-by date"): every active member whose registration fee was unpaid after their pay-by date. None had ever made a payment; one had signed in. Each has a "Marked as left" log line by Khaya; the roster and `counts` were updated (active 351 → 260, fully active 242). Five members who still had time to pay were not touched.
- **P-0515 (R50, EFT, 3 Dec):** the rest of a member's R500 payment, of which R450 is P-0505 (same proof). Recorded by Khaya and, at Khaya's request, **confirmed by Khaya too (no second admin)**: the payment's checks and the log say so. Ledger entry `pay-P-0515`; the member's credit is R500.

## 4. Decisions on 3 Dec
- Money already paid over the credit limit is kept as credit, not given back (the user chose this over a "to give back" list).
- Members with an unpaid registration fee after their pay-by date are removed (marked as left) rather than kept paused.
- A proof screenshot of the bank app's "Confirm payment" step is not proof: ask members for the "Successful" screen. (One such old slip was checked against the statement and was fine.)
- **WhatsApp number (step 2, not built; agreed design):** only admins forward proofs to a society number. Members change nothing. See section 6.
- **Google Chat instead of WhatsApp (asked, not decided):** possible only if admins re-send each slip into a Chat space the society owns (members are on WhatsApp, not Chat). It saves no work over sharing into the admin app, and the Chat connector in the work account must not be used for this. Recommendation given: stay with step 1 (share into the app) and step 2 (admins' WhatsApp number).

## 5. Open items and next ideas
All of HANDOFF-1.55.0 section 6 still applies (the first support payment for L-0001 still to record in the app; closing L-0001 after 8 Dec 20:00 and asking first whether rule 7.2 is in force; other money M-0003 to M-0009; the first full Money check; small fixes; ideas; the road to 2.0). New:
1. Step 2: the admins-only WhatsApp number (section 6). Start Meta Business verification early: it is the slow part.
2. One message to the members' group: "Put your BP number as the payment reference, and send the Successful screen". Payments with a BP reference can be recorded from the bank statement without a slip (only 4 this week).
3. The owner's Claude Pro: a budget request, an invoice and the minutes approving it (meeting at 14:00 on 3 Dec) were drafted as PDFs for the owner to check, complete and sign.

## 6. Step 2 design: the society WhatsApp number (admins forward, the app captures)
Agreed with the user on 3 Dec. Not built yet.

**How it works**
1. A member sends their slip to an admin, as now.
2. The admin forwards it to the society number (several at once is fine), with a short caption when the slip has no name, such as "BP 39" or "Ellen T".
3. The number accepts messages only from the three admins' cellphones (from the `admins` docs, plus a `cell` field to add). Anyone else gets one reply: "Please send your proof to your admin."
4. The server reads the slip (the same `factsFrom` and `membersOn` as `web/admin/proofread.js`, plus the caption: a BP number or name in the caption wins). It files a payment waiting for a check with `filePayment`, recorded by the admin who forwarded it (`recordedBy` = that admin, `source` = 'proof', `from` = 'WhatsApp: <admin>'). The proof is saved like an uploaded one, with the duplicate-proof check (`fileHash`).
5. The number replies to the admin: "P-0516 · BP-0039 · R500 · waiting for a check". If it is not sure who paid: "Who paid this? Reply with the BP number", and the admin's reply finishes it.
6. A different admin confirms in the app, as today. The admin who forwarded it cannot confirm it.

**Why admins only:** works on any phone (sharing into the app only works on Android), only three trusted senders, nothing new for members, and replies go only to admins.

**The catch:** a forwarded message does not carry the member's cellphone number, so matching uses only the slip and the caption. Rule for admins: always add the BP number when you forward.

**Cost (South Africa, from 1 Oct 2026; check Meta's rate card before budgeting):** messages to the number are free; the number's replies are service messages, with 1,000 free a month per number, then about US$0.0095 (about R0.16) each plus VAT. At about 260 slips per contribution this is R0 a month. Use Meta's Cloud API directly (no reseller fees). One-off: a new SIM.

**Which kind of number (the user asked whether a normal number works):**
- A personal WhatsApp number (the normal app): no. There is no official way for an app to read it; WhatsApp Web automation (whatsapp-web.js, Baileys) breaks WhatsApp's terms and the number can be banned. Not for the society's money.
- A WhatsApp Business app number: yes, through Meta's "coexistence" (the number stays in the Business app on a phone and is also connected to the Cloud API). Newer, with limits: check Meta's current rules when setting it up.
- A fresh number on the Cloud API only: simplest and most reliable, but it cannot be opened in WhatsApp on a phone.
- Suggested: a new SIM on the WhatsApp Business app, connected with coexistence; if Meta will not allow it, the same SIM on the Cloud API only.

**What it needs:** a new SIM; a Meta Business account and verification (free, can take days or weeks); a webhook in the api (Supabase edge function) with the Meta app secret and access token kept as function secrets, never in the repo; reading slips on the server (tesseract in the function, or an AI model at a few cents a slip); tests with made-up slips. About 1 to 2 weeks of work.

**Google Chat instead:** not chosen. Members are on WhatsApp, so admins would have to re-send every slip into a Chat space, which is no less work than forwarding.
