# Busizwe Phuthuma – Membership & Claims Admin Proposal

Oct 30, 2026 · @Khaya Madlala

## Summary

We recommend registering dependents through Google Forms now (Option 1), then adding automation to the same Google Sheet before the first claim (Option 2). Both are free and build on the member list we already have.

Members have agreed the core rules: no waiting period, no date of birth, and each member covers 14 people including a next of kin. A person may be listed under only one member, so the Sheet should flag the same name under two members as soon as it is registered.

## Where we are now

The member list is in place and working. By 30 October the Google Form had received 351 submissions.

- **Google Form:** members enter their name, surname and cellphone number. Only 10-digit numbers starting with 0 are accepted.
- **Ref List tab:** one row per member with a reference number (BP-0001, BP-0002 and so on). It updates by itself when someone new submits.
- **Duplicate checking:** repeat submissions are left out automatically. On 29 October, 90 of 299 submissions were repeats, leaving 209 members.
- **All Entries tab:** every submission, with duplicates marked, so nothing is hidden.

The old Word list (216 names) has not yet been compared with the form list.

## How the society works

Every member pays R65 when any member or one of their listed people passes away. With about 300 members, each claim raises R19,500.

| Item | Amount |
| --- | --- |
| Members | about 300 |
| Contribution per member, per claim | R65 |
| Collected per claim | R19,500 |
| Payout to the member | R15,000 |
| Kept for running costs | R4,500 |

Each main member is covered, plus 14 people: a next of kin and 13 other dependents. That is 15 people per member, or about 4,500 across 300 members.

## Agreed rules

Members agreed these rules after the first draft of this proposal. They decide what the forms ask and how claims are checked.

| Rule | Agreed | What it means for admin |
| --- | --- | --- |
| Who is covered | The main member plus 14 people: 1 next of kin and 13 dependents | The form asks for the next of kin first, then up to 13 more names |
| Next of kin | Handles everything if the main member passes away | We need the next of kin's cellphone to reach them |
| Contribution | Every member pays R65 for each death | Each claim gets its own payment reference |
| Payout | R15,000 per claim | The balance stays for running costs |
| Waiting period | None | Cover starts once the person is on the list |
| Date of birth | Not required | Names identify dependents, so correct spelling matters |
| One member per person | A person may be listed under only one member | The Sheet flags the same name under two members |
| Same person under two members | The first claimant is paid; the other listings fall away | The date and time a claim is received decide who is first |

Still to agree: what proof a claim needs, and what happens when a member pays late or not at all.

Without a waiting period or date of birth, two checks carry the load: a death certificate for every claim, and spotting duplicate names early. An optional ID number for each listed person would make duplicates far easier to catch.

One more rule saves the most admin later: every payment uses a fixed reference, the member's number plus the claim number (for example `BP0123 C05`).

## How the information is organised

All records live in one Google Sheet, in four lists linked by the member's BP number. Both options use this same setup, so nothing is redone when we move from Option 1 to Option 2.

| List | One row per | Main details |
| --- | --- | --- |
| Members (exists today) | member | BP number, name, surname, cellphone, next of kin's name and cellphone, date joined, status |
| Dependents | listed person (up to 14 per member) | BP number, name, surname, relationship, next of kin (yes or no), date added |
| Claims | death reported | claim number, BP number, person who passed away, date of death, date and time received, certificate received, approved, paid out |
| Contributions | member per claim | claim number, BP number, R65, paid or not, date paid |

## The two options

Option 1 can start within days; Option 2 adds automation to the same setup and cuts most of the admin.

### Option 1: Google Forms (free, ready in days)

- **Dependents form:** each member gets a personal link with their BP number and name already filled in. They add their next of kin first (with cellphone), then up to 13 more dependents: name, surname and relationship (from a list).
- **Claim form:** BP number, name of the person who passed away, date of death, and a photo of the death certificate.
- **Admin by hand:** the administrator checks each claim, posts it in the WhatsApp group and ticks off payments from the bank statement.

What works: free, familiar, works on any phone.

What to watch:

- A form with 14 names is long, and some members may give up halfway.
- Photo uploads on Google Forms need a Google sign-in.
- Matching about 300 payments of R65 per claim by hand is slow.

### Option 2: Google Forms with automation (free, about 1 to 2 weeks to set up)

Members use the same forms, but the Sheet does most of the work:

- **Permanent reference numbers:** a member's BP number never changes once issued.
- **Duplicate check at registration:** if the same person is listed under two members, both are told straight away, before anyone passes away.
- **Automatic claim check:** the Sheet checks that the person is on the member's list, whether another member also listed them, and that the member is up to date. The administrator confirms before anything is paid.
- **First claimant rule:** the date and time each claim arrives is recorded, so the first claimant is clear if two members claim for the same person.
- **Payment tracker per claim:** every member starts as unpaid. The administrator uploads the bank statement and payments are matched by reference.
- **Ready-made WhatsApp message** for each claim: who passed away, the payment reference and the deadline.
- **Unpaid list:** shows who still owes, ready for reminders.
- **"Check my cover" page:** a member enters their BP number and cellphone to see their listed people and payment status.

What works: still free and still Google, with far less admin.

What to watch: members still fill in forms rather than chatting. A WhatsApp bot could be added on top of the same Sheet later.

### How a claim runs under Option 2

&#91;embedded content: claim flow under Option 2 · 7 steps, 1 approval\]

If the check fails or proof is missing, the claim goes back to the member. Nothing is paid until the administrator approves.

## Side by side

|  | Option 1: Forms | Option 2: Forms with automation |
| --- | --- | --- |
| Cost | Free | Free |
| Time to set up | A few days | About 1 to 2 weeks |
| Admin per claim | High: checks and payment matching by hand | Low: checks and matching done by the Sheet, administrator confirms |
| Member experience | Forms only | Forms plus a "check my cover" page |
| Mistakes caught | Only what the administrator spots | Unlisted people, the same person under two members, unpaid members |
| Best for | Getting dependents registered quickly | Running claims month after month |

## Recommended plan

Start with Option 1 to register dependents, and switch on Option 2 before the first claim is paid.

1. **Finish the rules.** Members have agreed the main rules; the committee settles claim proof and late payment.
2. **Finalise the member list.** Compare the old Word list with the form list and send the form to anyone missing.
3. **Register dependents (Option 1).** Send each member their personal pre-filled link and set a closing date.
4. **Switch on automation (Option 2).** Add the claim check, payment tracker and "check my cover" page.
5. **Run the first claim.** Use the payment reference format and the tracker, then review what worked.
6. **Review after three months.** Decide whether a WhatsApp bot is worth adding on top.

## Privacy, money and registration

The Sheet will hold personal details for about 4,500 people, so access and money handling need clear rules.

- **Consent:** each form says the details are used only for Busizwe Phuthuma membership and claims. South Africa's privacy law (POPIA) expects people to know this.
- **Access:** only named administrators can edit the Sheet. Lists shared in the WhatsApp group show BP number and name only, never cellphone numbers or ID numbers.
- **Money:** contributions go into a bank account in the society's name, with at least two signatories.
- **Records:** every claim and payout is recorded in the Claims list, so any member can ask for an account.
- **Registration check:** South Africa has rules on which groups may pay out funeral benefits. The committee should ask NASASA (the national stokvel association) whether the society needs to register. This is a point to check, not legal advice.

## Decisions needed from the committee

- [x] Waiting period: none
- [x] Date of birth: not required
- [x] Cover: the main member plus 14 people, including a next of kin
- [x] One member per person; the first claimant is paid
- [ ] Approve Option 1 now and Option 2 before the first claim
- [ ] Agree what proof a claim needs
- [ ] Set the payment deadline and what happens if a member misses it
- [ ] Decide whether to ask for an optional ID number for listed people
- [ ] Decide when members may change their listed people
- [ ] Name the administrators who may edit the Sheet
- [ ] Ask NASASA about registration
- [ ] Set the closing date for registration
