# UI and usability plan (November 2026)

Written 25 Nov 2026 for implementation by Sonnet or Haiku, one ticket per pull request. Owner: Khaya.
Read `docs/RELEASING.md` first. Every ticket follows the normal flow: feature branch, tests, version bump + `CHANGELOG.md`, PR, CI green, rebase-merge, check the live `backend.js` version.
No AI attribution in commits, PRs or issues (owner's standing rule; it overrides any tool default). No real member data in the repo.

## 1. What the numbers say (live data, 21 to 25 Nov 2026)

| Finding | Number | What it means |
| --- | --- | --- |
| Members who have ever signed in | **32 of 337** active | Most members still go through admins. Getting members to self-serve is the biggest lever. |
| Member sign-ins that fail | **30 of 129** in 7 days (77% succeed) | The top refusal (56 times) is "We could not match those details". |
| Payments members sent themselves this week | **3 of 24** (13%) | Admins record the rest by hand ("Recorded cash": 56 so far). |
| Family approvals done one by one | **138** approvals, 62 keyed in | Approving is the single biggest admin job. |
| Admin PIN sign-ins | **116 in 5 days** (3 admins) | A PIN session ends when the tab closes, so admins sign in again and again. |
| "Family list is full" refusals | 15 + 4 related | Admins find out the list is full only after typing. |
| Active members with no family list | 75 | |
| Ideas box submissions | 0 | Nobody has found or used it. |
| Admin activity peaks | 08:00–09:59 and 16:00–20:59 | Before and after work, on phones. |
| **"How the app is doing" page** | **crashes** | `fmt is not a function`, seen live on 24 Nov and in the screens check. |

The app only counts sign-ins, payments and family saves today. It does not count which pages are opened, so "most used pages"
below comes from the admin activity log and the refusals list. Ticket UI-18 adds page counts.

## 2. Rules for every screen (check with `tests/screens`)

1. **Button labels on one line at 360px wide. Never more than two lines** (owner's rule). Shorten the words; do not shrink the font below 15px.
2. Tap targets at least 44px tall (the check flags under 40px).
3. Nothing wider than the screen. Tables and number strips may scroll sideways inside their own box.
4. One main action per card. Destructive actions are secondary (outlined red) and keep the two-step confirm.
5. Plain words, short sentences, the same numbers on every page.
6. Check at **320px and 360px**: `NODE_PATH=$(npm root -g) W=360 node tests/screens/shoot.cjs` (see `tests/screens/README.md`). Look at the screenshots of every page you touched and attach two of them (before/after) to the PR description as text descriptions.

## 3. Screens check results today (25 Nov, version 1.14.3)

Run at 360px and 320px with the made-up data in `tests/screens/fixture.cjs`.

- **Page error:** admin "How the app is doing" (`usageView`) crashes.
- **Too wide at 320–360px:** admin member page, payments table (now scrolls inside `.tbl`, but the columns are cramped).
- **Labels over two lines:**
  - Admin home: "Members without a family list", "Notice to members (showing)", "Problems and refused requests", "Switch society (now: …)", the ideas card; at 320px also "Registration fee and status", "Send WhatsApp messages", "Unlinked bank deposits".
  - Admin member page: "Make next of kin" (3–4 lines), "Fix spelling" (2), "Let the member add people" and "Allow changes for 7 days" at 320px.
  - Admin lists: registration-fee rows ("BP-0108 · Lerato Mahlangu · due 29 Nov", 3 lines at 320px).
- **Two-line labels to shorten:** "Match with the bank statement", "Remind everyone, one by one", "Add a deposit from the statement", "Check unpaid contributions now"; member home tiles "Pay a contribution", "Report a death", "Check a support request", "Find my BP number" (title + long grey description).
- **Long pages:** admin home 2,546px (3.5 screens), admin member page 2,291px, member pay page 2,590px.
- **Small tap targets:** member report page (4), member pay page (3), admin member page (4), member home (1–2).
- Admin home: the search placeholder is cut off ("Name, BP or cellph"); the "Numbers" strip cards are tall with empty space and the third card is cut off.
- Admin member page: each family person has three buttons (Fix spelling / Make next of kin / Remove), so a full list of 14 shows 40+ buttons before the payments.
- Member home (signed in): the "Sign out" link sits alone in the middle of the page; the welcome note takes the top of the screen.

## 4. Tickets

Size: S = under an hour, M = a few hours, L = a day. "Model" is a suggestion: Haiku for copy/CSS/one-function fixes, Sonnet for anything touching server rules, money, permissions or several files.

### Phase 0: bugs (release 1.14.4)

**UI-01 Fix the "How the app is doing" crash** · S · Haiku
- `web/admin/app.js` `barsSvg(items, fmt)`: give `fmt` a default (`fmt = (v) => String(v)`). Line ~893 calls it without one.
- Done when: the screens check shows no PAGE ERRORS; add a unit test or keep the screens check passing.

**UI-02 Member payments table on the admin member page** · S · Haiku
- Replace the 4-column table with stacked rows (number · amount on line 1; what for · status on line 2), like the To do cards.
- Done when: no sideways scrolling at 320px; status still colour + word.

### Phase 1: quick mobile fixes (release 1.15.0)

**UI-03 Shorten labels** · S · Haiku. Copy only, no logic. Use exactly these unless the screens check still shows two lines:

| Where | Now | New |
| --- | --- | --- |
| Admin home tile | Members without a family list | No family list |
| Admin home tile | Registration fee and status | Registration fees |
| Admin home tile | Family changes to approve | Family changes |
| Admin home tile | Send WhatsApp messages | WhatsApp messages |
| Admin home tile | Unlinked bank deposits | Bank deposits |
| Admin home tile | People listed twice | Listed twice |
| Admin home tile | Notice to members (showing) | Member notice, plus a small "On" chip when showing |
| Admin home link | Problems and refused requests › | Problems › |
| Admin home link | Switch society (now: X) › | Switch society › (put the current society name in the grey line below) |
| Admin home search placeholder | Name, BP or cellphone (cut off at 360px) | Name, BP or cell |
| Admin To do | Match with the bank statement | Match bank statement |
| Admin contributions | Remind everyone, one by one | Remind all |
| Admin deposits | Add a deposit from the statement | Add a deposit |
| Admin tools | Check unpaid contributions now | Check unpaid now |
| Admin member | Let the member add people | Let member add |
| Admin member | Allow changes for 7 days | Allow 7 days |
| Admin member | Record a cash payment | Record cash |
| Admin member family row | Fix spelling / Make next of kin | Fix name / Next of kin (superseded by UI-07) |
| Member home tile description | R65 registration fee or a contribution. Send your proof of payment | Fees and contributions |
| Member home tile description | See your family list and update it | See and update your list |
| Member home tile description | Ask for support, with the death certificate | With the death certificate |
| Member home tile description | See where your request is | See how it is going |
| Member home tile description | Forgot your number? Use your cellphone and surname | Use your cellphone and surname |
| Member home tile description | New member? Register here | New members start here |
| Member sign-in checkbox | Remember my BP number and cellphone on this phone. Not on a shared phone. | Remember me on this phone (grey line below: "Not on a shared phone") |
- The member pay tile description is set in `web/member/app.js` (`t-pay-s`), not only in `index.html`.
- Done when: the screens check reports no label over two lines at 320px and none over one line at 360px for the labels above.

**UI-04 Make the label rule part of CI** · S · Sonnet
- Add a CI job (or a step in the existing workflow) that serves `web/` and runs `tests/screens/shoot.cjs` at 320 and 360. It already exits 1 on: page errors, anything too wide, labels over two lines.
- Playwright must come from the CI image or `npx playwright install chromium`; keep it out of the app's runtime.
- Done when: a PR that adds a three-line button label fails CI.

**UI-05 Admin home: tasks first, less scrolling** · M · Haiku
- Order: search, Today (the three task tiles), Members, Money, Messages and checks, then Our society card, Team this week and the tip.
- Numbers strip: replace the sideways strip with a 2×2 grid of compact stat boxes (number + one-line label, no empty space). Keep the ring chart card as its own row.
- Hide the "Tip" once dismissed (store per device in `localStorage`, wrapped in try/catch).
- Done when: the home page at 360px is under 1,900px with the same fixture, and the Today tiles are visible without scrolling.

**UI-06 Member home: show what matters first** · M · Haiku
- Move "Sign out" into the header, right side (same place admins see their name), showing "BP-0101 · Sign out".
- When a contribution or the registration fee is owed, show a gold card at the top: "R75 contribution for the late {person}. Due {day date}." with one button "Pay now" (goes to the pay page). Reuse what `loadAcct()` already loads; no new server call.
- The welcome note: show it only until dismissed once (it is dismissible already; remember the dismissal per device).
- Done when: a signed-in member who owes something sees the amount and "Pay now" without scrolling at 360×740.

### Phase 2: admin usability (release 1.16.0)

**UI-07 Family person actions in one sheet** · M · Sonnet
- On the admin member page, each family person becomes one tappable row (name, role · relationship · cell). Tapping opens the existing bottom sheet (`askText` pattern, `#ask`) with: Fix name, Make next of kin, Change cellphone (next of kin only), Remove. Same server calls as today (`adminFamily` ops); Remove keeps the reason and the different-admin approval.
- New: **Change cellphone** for the next of kin. Add an `adminFamily` op `cell` that validates with `codes.normCell`, logs "Changed next of kin cellphone", and needs no approval (same rule as "Fix spelling"; confirm with the owner if unsure).
- Show the payments section above the family list; collapse the family list when it has more than 5 people ("Show all 14").
- Done when: a 14-person list shows 14 rows and no buttons; integration test for the `cell` op (valid number saved, bad number refused, only for the next of kin).

**UI-08 Approve family changes in bulk** · M · Sonnet
- To do › Family: group waiting changes by member. Each group gets one "Approve all N" swipe plus the existing per-item Approve/Reject.
- Server: `adminDecideApproval` accepts `ids: []` (max 30) in addition to `id`. Each item keeps every existing check: different admin from the one who keyed it in, the 14-person limit, one next of kin. Items that fail are skipped and returned with their reason; the rest are applied. One log line per item, as now.
- Keep the 5-second undo for the whole batch.
- Done when: integration test approves 3 at once, refuses one keyed by the same admin, and reports the refusal; the UI shows "2 approved, 1 needs a different admin".

**UI-09 PIN sign-in that lasts on an admin's own phone** · M · Sonnet
- Admin sign-in with name + PIN: add a tick "This is my own phone". When ticked, keep the PIN session in `localStorage` and issue a 7-day token; when not ticked, keep today's behaviour (tab only, 6 hours).
- Server: `adminPinSignIn` takes `trusted: true` and signs a token with `hours = 168`. Add `pv` (PIN version) to the token claims and to the admin record; `newPin`/`changePin` increment it; `verifyAdminToken` callers must check `pv` against the admin record, so a new PIN signs out every phone.
- Done when: unit test for token hours; integration test that a token stops working after "New PIN"; admins see "Sign out" in the menu as today.

**UI-10 Payments to check: decide without extra taps** · M · Sonnet
- Show the proof of payment as a thumbnail on the card (images only; PDFs keep the button). Tap to open the existing lightbox.
- Shorten the card to: member · amount (title), what for, paid on · how. Move "From" and "Sent" into a grey line.
- Done when: a payment card at 360px fits on one screen with its thumbnail, Reject and Slide to confirm visible.

**UI-11 Bottom navigation for admins** · M · Sonnet
- A fixed bottom bar with four items: Home, To do (badge = total waiting), Find, Money. Hide it on the sign-in and POPIA screens. Pages keep their "‹ Home" link only where it goes somewhere else.
- Must not cover content: add bottom padding equal to the bar; respect `env(safe-area-inset-bottom)`.
- Done when: every admin screen in the screens check shows the bar, nothing hidden behind it, labels on one line at 320px.

**UI-12 Know the list is full before typing** · S · Haiku
- In "Add people" (admin) show "13 of 14 · 1 place left" above the form and limit the number of blocks to the places left (count waiting additions as taken, same as `queueAddMany`). When full, hide the form and say "This list is full. Remove someone first."
- Done when: no "family list is full" refusals in the screens fixture flow; text fits on one line at 360px.

### Phase 3: members helping themselves (release 1.17.0)

**UI-13 Help after a failed sign-in** · M · Sonnet
- After a failed member sign-in, show under the error: "Need help? WhatsApp an admin" (button) opening WhatsApp with "Sawubona, I cannot sign in to the member page. My BP number is {typed BP}." to the society's help number (new society setting `helpCell`, set in admin Settings; hide the button if empty).
- Keep the error message exactly as it is (never say which detail was wrong).
- Server: in `memberSignIn`, count the failure reason in the day's usage doc as one of `failNoMember`, `failCell`, `failCode`, `failBlocked` (counts only, no BP). Used by UI-19.
- Done when: integration test checks the counters move and the reply message is unchanged for all four reasons.

**UI-14 Invite links fill in the BP number** · S · Sonnet
- Invite and new-code WhatsApp messages link to `{memberUrl}/?bp=0101`. The member page reads `bp` from the address (digits only, max 6), fills the BP field, and removes it from the address bar with `history.replaceState`.
- Never put the cellphone or the code in the link.
- Done when: unit test for the link builder; opening `/?bp=0101` shows BP-0101 filled in.

**UI-15 Member pay page: shorter and clearer** · M · Sonnet
- When the member owes exactly one thing, skip the checkbox list and show it as a line with the amount.
- Collapse "Pay ahead (optional)" behind a link "Pay ahead for later contributions".
- Make "Copy" buttons at least 44px; put "Reference: BP-0101" in bold above the bank details as the most important line.
- Done when: the pay page at 360px is under 2,000px with the fixture and the screens check shows no small targets there.

**UI-16 Report a death: bigger targets** · S · Haiku
- The date choices, "Take a photo" / "Choose from phone" and the confirm tick must be 44px+ (the screens check finds 4 small targets).
- Done when: zero small targets on `m-report-in`.

### Phase 4: analytics for the owner (release 1.18.0)

**UI-17 Fix and keep "How the app is doing"** · S · Haiku (after UI-01)
- Rename to "Insights" and show it to the owner (`S.me.owner`) only; other admins keep the existing summary.

**UI-18 Count page views (anonymous)** · M · Sonnet
- Member and admin pages send one small event per screen opened: `{ fn: 'trackView', data: { sid, screen } }`, batched (send at most every 30 seconds and on `pagehide` with `keepalive`).
- Server: `trackView` increments `usage/{day}.views.{m|a}.{screen}` (screen name from a fixed allow-list; ignore anything else). No BP, no email, no device id. Rate-limit per IP like other public actions.
- Done when: integration test increments a counter and rejects an unknown screen name; the privacy notice text still holds (counts only) and is updated if the wording needs it.

**UI-19 Insights page for the owner** · L · Sonnet
Sections, each a card with one number or a simple bar chart (reuse `barsSvg`):
1. **Members using the app:** signed in ever / last 7 days / today, as a share of active members, with a 4-week trend.
2. **Sign-in health:** success rate this week; failure reasons from UI-13 (no such member / cellphone does not match / wrong code / blocked) with a hint per reason (for example "Cellphone does not match: update the member's number").
3. **Self-service:** payments sent by members vs recorded by admins, per week; death reports sent online.
4. **Funnels this week:** opened Pay → sent proof; opened Report → sent request (from UI-18 counts).
5. **Most used screens:** top 8 member screens and top 8 admin screens, 7 days.
6. **Admin workload:** per admin, per day: approvals, payments confirmed, cash recorded, family changes keyed (from the `log` collection); median hours from proof sent to confirmed; oldest item waiting in To do.
7. **Busy hours:** admin actions by hour of day (South African time).
8. **Top refusals:** the five most common refused messages this week, from `errors`.
- Server: one `adminInsights` action (owner only), computed from `usage`, `log`, `errors`, `payments`, `members`, `seen`. No names in the reply except admin names in the workload card.
- Done when: integration test for the owner-only check and the shape of the reply; the screens check covers the page at 320px.

**UI-20 Weekly summary for the owner** · S · Haiku
- Add four lines to the weekly WhatsApp summary (`adminWeekly`): members who signed in this week, sign-in success rate, share of payments sent by members, items still waiting.

## 5. Suggested order

1. UI-01, UI-02 (bugs) → 1.14.4
2. UI-03, UI-04, UI-05, UI-06, UI-12, UI-16 → 1.15.0
3. UI-07, UI-08, UI-10 → 1.16.0; UI-09 and UI-11 as 1.16.x
4. UI-13, UI-14, UI-15 → 1.17.0
5. UI-17 to UI-20 → 1.18.0

Each PR: run the unit tests (`npm test --prefix tests`), the screens check at 320 and 360, and describe what the owner should look at on his phone.

## 6. Not in this plan (decide later)

- Automatic bank-feed reconciliation (would be 2.0.0, see the earlier discussion).
- isiZulu text for members.
- Statement import screen (upload the Capitec file instead of pasting).
