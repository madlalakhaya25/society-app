---
name: society-facts
description: The checked facts about Busizwe Phuthuma (amounts, rules, what members see, words to avoid, what not to say in public). Load before writing anything a member, family or admin will read, before answering "can members/admins do X", and before checking a post or message.
---

# Busizwe Phuthuma: facts to write from

Check the source when it matters: the app's code (`supabase/functions/api/lib/`) is what actually happens;
`docs/society/Busizwe Phuthuma constitution (draft 2).md` is a **draft** until members vote on it. When the two differ, say so.

## Money and rules (as the app works now)
- Joining fee **R65**, once (draft 2: within 7 days of joining).
- When a death is approved, every active member pays **R75**, due within **5 days** (since 2.16.0, 9 Dec 2026; it was 48 hours). One setting: `rules.PAY_DAYS`.
- Approving a death (2.7.0): never when support was on hold on the date of death, the death was before the person was listed or before the group went live, or the joining fee is not paid. Any other ✗ needs a second full admin. The certificate number and ID number can be used only once.
- Names on the death certificate (2.17.0, the members agreed to be strict because the name is the only thing checked, to prevent fraud): the surname on the family list must be the certificate's surname, and at least one of the list's first names must be among the certificate's first names (one is enough; only a one-letter typing slip is allowed, so "Florence" is not "Florra"). No admin can approve past a mismatch. When Claude reads the certificate and is sure the names do not match, the system rejects the request; the member is told "the name on the death certificate does not match the name on your family list" and may report the death again with the correct certificate. Members cannot change the name at this stage. A full admin can re-open a request that was misread; a different full admin then approves it.
- Not paid after 5 days: that member's family support goes **on hold** until it is paid (automatic, `adminmembers.js` applyHolds).
  Draft 2 adds: one reminder, then removal after 7 days unpaid. Draft 2 still says the society aims to pay the family within 2 days of approval (3.4); check with the owner before repeating that. Treat removal as draft, not practice.
- The family receives **up to R15,000** (`payout.js`: at most min(limit, collected)). If fewer members pay, the family receives
  what was collected. Anything above R15,000 goes to the society fund.
- Up to **15 people** on one membership (the member plus 14), any age, **no health questions**.
- **No waiting period** in the current rules or the app (only a warning when a member who came back reports a death within 3 months).
- Members can **pay ahead**; credit pays the next contributions automatically.
- Maximum **400** members.
- Members get a short report **after every death**. Do not promise a money report every 3 months (not in place).
- Members **cannot see money totals** in the app. Do not say "every rand is visible in the app".
- Members can change their own secret code (My details); admins can give a new code or a one-time sign-in link.
- The member page (2.11.0): signed in, Home is one card with what the member owes and one "Pay R… now" button (or "All paid"),
  then five tiles: Pay, My family, Report a death, Help, My details. Pay lists **Your payments** (and money paid ahead); Report a
  death lists **Your requests** with their steps (the member's own only). Help keeps "Check a request with its number".
- Every payment, proof and contribution due is recorded and checked against the bank by a second admin.

## What the owner has asked for in public posts
- Member numbers: say **"just over 200 families"** and **"more than 3,000 people"**, not exact counts.
- Do not mention running costs, the society fund balance, or unpaid admin work to members. That goes only in admin-only messages.
- Do not present a monthly amount (R200–R415, R290, R300) as what members pay. "Keep about R300 aside, just in case. It is not a monthly fee."
- The comparison with funeral policies is the main selling point: policies charge every month, rise with age, often refuse people
  over 75–85, and charge for each extra relative; we ask R75 only when a death happens, the same for every age, up to 15 people.
  Always add, small: "A policy pays a fixed amount by contract. We are a burial society, not insurance: what we give depends on members paying."
- Do not promise that busy months will end. "Some months are busier than others."
- Do not claim growth makes it cheaper: each death still costs every member R75.

## Words
- Never in member-facing text: policy holder, premium, claim, payout, cover, covered, guaranteed, insurance (except "not insurance").
- Use: contribution, support, the family receives, helping hand, death report, support request, on hold.
- Motto: **Izandla Ziyagezana** (hands wash each other). Greetings: Sawubona, Siyabonga, Siyabonga kakhulu.
- Members read isiZulu, isiXhosa, Sesotho, Setswana and English; keep English short and plain (about Grade 6).

## Privacy (POPIA)
- Never put a member's name, BP number, cellphone, ID or family details in a group post, a file in the repo, or a request to an outside service.
- Aggregates only (counts, totals). Deceased person's name only in the death notice and progress posts the admins already approve.
