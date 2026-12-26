# 2.97.0: seven pages with a clear stop

**Why (the owner, 26 Dec 2026):** no generic warnings and errors. About 180 messages use the same box with one line. Each stop should
show at a glance what is wrong, why, and what to do. Reuse the clear stop of 2.94.0 (coloured bar with an icon, soft body, white panel).
Do not make a second component.

| Page | Where today | New (picture) |
|---|---|---|
| Families to pay, not enough seen in the bank | `web/admin/payouts.js`, "Do not pay this at the bank yet" | Amber stop: a bar of the money seen in the bank with a mark at this payment, then Seen, Still to be seen, Can be paid now |
| Families to pay, bank account changed | `payouts.js`, "Check the new account with the family" | Red stop: last 4 digits, old and new side by side, "Phone the family before you approve", the phone button |
| Possible doubles | `web/admin/doubles.js` | The two payments side by side: slip, amount, date, sent by; what is the same is marked; what stays locked |
| A page cannot load, both sites | the red boxes after a failed read | A calm card: "No signal right now. Nothing was changed." and Try again. A server error is not "no signal": say which one it is |
| Member: payment not accepted | Your payments, reasons in `payreasons.js` | Sent, Not accepted, Counted; the reason; the next step |
| Member: a new person waits 30 days | the family list, "Supported from" | A bar from the day added to the day supported, with the days left |
| Member: no signal while sending | the payment kept on the phone | "Kept on this phone", when it is sent, Try now |

**Take care**
- Looks only: no rule, limit, sum, permission or server check changes. Amounts come from the server's answer, never worked out again on the page.
- "Please send this slip again" fits only the unreadable slip. Each reason in the fixed list needs its own heading and next step; "an
  admin will contact you" has no button to send again. Never show a member what an admin typed.
- Undoing a double still needs two admins; the button asks, as now.
- "Nothing was changed" is true for reading a page only. After a failed save, say "Check before you try again" unless the server
  refuses a repeat.
- Member words: "supported", never "covered". New text goes through `translator` (zu, xh, st, tn), then `fact-checker`.
- Colour is never the only sign: icon and words too. Each bar has a text for screen readers.
- After these seven, list the messages that still use the plain box, by page, in HANDOFF. Move them later in small releases.
