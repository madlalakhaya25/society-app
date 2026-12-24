# Build 4 "My own pay link" (new branch from main, after builds 1 to 3). The owner said yes on 24 Dec 2026.
Read docs/reviews/2026-12-ideas.md, member journey idea 2. When an admin taps WhatsApp for one member (To do > On hold, Remind today), the message carries a private link for that member.
- The link opens one page with no BP number or code to type: first name, amount open, bank details, BP number as the reference with Copy, Send the proof, "I will pay on...", "I need help".
- The owner said yes to showing first name, BP number and amount without a code. Nothing about the family, no leaving, no change of details. Works 14 days; an admin can replace it.
- Start from the buddy page (lib/buddy.js, ?buddy=): its proof already goes through every check. A member's own link must not use up the one buddy help in 6 months.
- The link never signs anybody in. Guessing, forwarding, expiry, a member who left or paid meanwhile, and rate limits need tests, and a separate security review before it goes live.
