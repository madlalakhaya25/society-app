# Money pages: one pattern

## Why they are hard to scan (measured on 360 x 740)
- **Height.** Bank vs app 4.4 screens, Approvals 4.1, Claude's proposals 3.9, Money 2.4.
- **Text before the work.** Approvals opens with about 90 words, a count and an empty action card; no row is on the first screen.
- **Repeats.** Bank vs app is nine or more cards of the same shape to open one by one. Fix the money repeats some of them and ends in three dashed "go elsewhere" cards. Approval can happen in five places.
- **Competing filled buttons.** "Accept ticked" and "Confirm ticked" show with nothing ticked; statement and reminder pages have one filled button per row.
- **Tick boxes.** A row that cannot be ticked keeps a blank 44 px gutter, so text looks oddly indented. (Test screenshots show every row blank only because their data has no `tick` field.) Proposals adds another kind of tick.
- **Rows differ.** Codes lead (Q-0002 P-0102 BP-0104); links, filled buttons, outline buttons and folds all act as "open".

## One pattern

**1. Page head.** Round 44 px back button and title on one line. `aria-label="Back to Money"`. Reuse `.back`.

**2. Summary.** At most one `.card`: the figure that matters and its date.

**3. One main action.** One filled `.btn` on a page at rest (Upload a statement, Record a payment), or none. Opening a row or ticking moves the filled button there; the page one becomes `.btn.alt`.

**4. Filters.** `.chips .chip2` with counts, one scrolling line. Approvals uses `.tabs` with `.tc`: For me, With others, Done (let them wrap at 320 px).

**5. Groups.** A `.sec` heading that says what to do, with a count: "Say whose money it is". One `.card` of rows per group, no card per row or per tool.

**6. Row** (`.mrow .mbody .mhead`), whole row tappable:
- line 1: what is wrong, in plain words;
- right: amount (`.amt`);
- line 2, small grey (`.mdesc .muted`): who, date, then the code;
- state only if not obvious (`.apchip`);
- a chevron means "open me".

**7. Opened row.** Opens in place, one at a time, navy border. Evidence first in a `.fix` box with `.kv` (bank line, reference, slip, why). Then one filled button, up to two `.btn.alt`, red `.btn.bad` for reject, and one line saying who must act next. Reasons, tap-twice and limits stay.

**8. Ticked rows.** Only rows where no money moves have a box (`.bgtick`), in their own group, so there is never an empty gutter. Money rows open one at a time. A sticky bar above the navigation appears only when something is ticked: count, "Turn down", "Confirm 3". Accept and Confirm stay separate steps; if both are ticked show both, Confirm filled. Evidence must still be shown on the row before Confirm, as now.

**9. Empty.** `.empty` with `.eic.ok`: "Nothing waiting for you." One link to With others.

**10. Help.** One `details.fold` "How this works" at the bottom. Rules that block an action are said at the button.

## Where things go
- **Money:** Money in (open contribution, record, remind), Families (to pay, paid ahead), Bank and fixes (the list, approvals, reference reminders), Books (ledger, closed). Today's totals move into the ledger.
- **Bank and fixes:** one upload (PDF, CSV inside). Groups by job: Say whose money it is, Record it, Find the bank line, Write it in the books, Undo a double. Cash batches, explained lines, old ties, passed checks and other tools sit in folds at the end. Every old screen name opens the matching group, and Back keeps working.
- **Approvals:** the other four places become doors to it.
- Limited admins see no money, as now. No beads on these lists (the header strip is the one detail).

## Decide before building
1. **Bulk confirm of money rows.** Today up to 10 opened money rows can be confirmed in one tap. This plan drops that. It is a rule change and the owner's call; if kept, those rows get a box only after opening.
2. **"Done" tab.** Today done rows last only for the visit. A lasting list may need the server to send it.
