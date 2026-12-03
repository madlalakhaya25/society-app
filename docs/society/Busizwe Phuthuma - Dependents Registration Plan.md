# Busizwe Phuthuma – Dependents Registration Plan

Nov 3, 2026 · @Khaya Madlala

## Summary

Every member registers up to 14 people (a next of kin plus 13 dependents) through one Google Form. There are two ways in: members key in their own details through a personal link, and admins key in for members who send their list by WhatsApp or on paper.

Both routes land in the same Google Sheet. The Sheet turns each submission into one row per covered person and flags problems automatically, so admins only deal with the exceptions.

## What we collect

We collect only what the agreed rules need: no date of birth and no waiting period.

| Who | Details | Required |
| --- | --- | --- |
| Main member | BP number, cellphone (to confirm it is them) | Yes |
| Next of kin (1 person) | Name, surname, relationship, cellphone | Yes |
| Dependents (up to 13) | Name, surname, relationship | At least the name and surname for each one listed |
| Optional, if the committee agrees | ID number for each listed person | No |

The main member is covered automatically and does not list themselves.

## The form

One form with four short pages, so nobody faces 40 boxes on one screen.

1. **Page 1 – Main member**
   - BP number (filled in already on personal links; must look like BP-0123)
   - Cellphone number (10 digits starting with 0)
   - Who is filling in this form? (Myself / An admin on my behalf)
   - Admin's name (shown only when an admin is filling it in)
2. **Page 2 – Next of kin** (required)
   - Name, surname, relationship (from a list), cellphone
3. **Page 3 – Dependents 1 to 7**
   - Name, surname, relationship (from a list) for each; leave unused rows blank
4. **Page 4 – Dependents 8 to 13**, then a confirmation tick box: "I confirm these people are not listed under another member."

**Relationship list:** spouse, child, grandchild, parent, parent-in-law, grandparent, sibling, niece or nephew, aunt or uncle, cousin, other.

**After submitting**, the thank-you message says: "Thank you. You only need to submit once. To change your list later, contact an admin."

## Two ways in

Most members key in their own list; admins key in for the rest using the same form, so all data ends up in one place.

|  | Members key in themselves | Admins key in for members |
| --- | --- | --- |
| Who | Members comfortable with a phone form | Older members, or anyone who sends their list by WhatsApp, voice note or paper |
| How | Personal link with their BP number already filled in, sent by WhatsApp | Admin opens the same form, enters the member's BP number and chooses "An admin on my behalf" |
| Proof | The member's own cellphone number must match the Members list | Admin keeps the WhatsApp message or photo of the paper list |
| Check-back | Member can check their list on the "Check my cover" page | Admin sends the member a screenshot of their list to confirm |

The form records who keyed in every submission, so any list can be traced back if there is a dispute.

## How the data flows

&#91;embedded content: dependents data flow · 2 routes, 1 form, 2 outputs\]

Whichever route a list comes in by, it goes through the same checks. Clean lists go straight into the Dependents list; admins only see the flags.

## Automatic checks and rules

The Sheet checks every submission the moment it arrives and lists only the problems for admins to sort out.

| Check | What the Sheet does | What the admin does |
| --- | --- | --- |
| BP number exists | Flags a BP number that is not on the Members list | Contacts the member for the right number |
| Cellphone matches | Flags a submission whose cellphone does not match the member's (self-service only) | Confirms with the member before accepting |
| Next of kin present | Flags a list with no next of kin | Asks the member for one |
| 14-person limit | Counts each member's people; flags anything over 14 | Asks the member which to drop |
| Same person under two members | Flags matching names (allowing small spelling slips) under different BP numbers | Tells both members early; if a claim comes, the first claimant is paid |
| Second submission from the same member | Keeps the newest list and marks the older one as replaced | Nothing, unless the member says it was a mistake |

**Changes after registration** go through an admin, who keys in the member's full updated list. The newest list always replaces the old one, and the old one stays in the records.

## Claims: the claim web page

Claims use a small web page linked to the same Sheet, because a Google Form cannot show each member only their own people.

1. The member (or their next of kin) opens the claim page and enters the BP number and cellphone.
2. The page shows **only that member's covered people** in a dropdown, plus the main member.
3. They pick the person who passed away, enter the date of death and upload a photo of the death certificate.
4. On submit, the page shows the result straight away: the claim number and time received, and whether the person is on the list or was already claimed by another member.
5. The claim lands in a Claims tab for an admin to approve before any money moves.

The same page doubles as **"Check my cover"**, so members can see their own list at any time.

## Rollout plan

About four weeks from building the form to closing registration; the committee sets the actual dates.

1. **Week 1 – Build and test.** Build the form and the Dependents list. Five members test it, including one admin key-in, and we fix what confuses them.
2. **Week 1 – Train admins.** Each admin keys in one test list so they know the steps.
3. **Week 2 – Launch.** Send every member their personal link by WhatsApp, with the closing date.
4. **Weeks 2 to 3 – Key-in support.** Admins capture lists sent by WhatsApp or paper, ideally the same day they arrive.
5. **Week 3 – Reminders.** The Sheet lists members with no submission; admins send a reminder to just those members.
6. **Week 4 – Close and clean up.** Close the form, sort out remaining flags, and share each member's confirmed list with them.

Members who miss the closing date can still be keyed in by an admin later.

## Messages to members

Three short WhatsApp messages cover the whole round; they can be translated into isiZulu before sending.

**1. Launch (personal message to each member)**

> Sawubona \[Name\]. Your Busizwe Phuthuma number is \[BP-0123\]. Please register your next of kin and up to 13 dependents here: \[personal link\]. It takes about 5 minutes. Closing date: \[date\]. If you can't use the link, send the names to \[admin name\] on \[number\] and we will capture them for you.

**2. Reminder (only to members who haven't submitted)**

> Reminder: we have not received your dependents list yet. Please fill it in by \[date\]: \[personal link\]. Or send the names to \[admin name\] on \[number\].

**3. Confirmation (after the list is checked)**

> Thank you \[Name\]. Your cover list is confirmed: \[next of kin\] plus \[number\] dependents. If anything is wrong, reply to \[admin name\] by \[date\].

## Decisions needed before launch

- [ ] Launch and closing dates
- [ ] Which admins will key in lists, and their WhatsApp numbers for members
- [ ] Whether to ask for an optional ID number for each listed person
- [ ] Whether the messages go out in English, isiZulu or both
- [ ] Five members to test the form in week 1
- [ ] How members change their list later (suggested: through an admin, once a year)
