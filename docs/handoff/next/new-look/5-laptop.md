# 2.98.0: proper laptop layouts, both sites

**Why (the owner, 26 Dec 2026):** "big screen or laptop looks not proper, like small screen just enlarged". True at 1440 px: buttons
about 965 px wide, names far left and amounts far right, a hole beside Checks and Approvals on To do, one long column.

**The layouts (pictures `5-laptop-*.jpg`; To do and the member pages show today on top, new below)**
- **Admin To do:** logo in the left menu, no top strip. Left: the next thing to do with its details and slip, then Also waiting in two
  columns. Right: Approvals and Checks, then the open contribution. Keep the red "Names do not match" chip, which the drawing leaves out.
- **The left menu** (`5-laptop-menu.jpg`; the owner, 26 Dec: "the left drawer could be a bit different"). Suggested: **A, navy**, with the logo
  on top, a gold pill on the open page, the pages of To do under it with their counts, a gold zigzag edge, and who is signed in with Sign out
  at the bottom. B is the same in white, C is slim. **Ask the owner A, B or C if they have not said.** The other laptop pictures still show the
  old white menu. Show each admin only the pages their role may open, with the counts To do already has. Below 1100 px use the slim one.
- **Admin lists** (Approvals, Payments to check, Support requests, Possible doubles, Find, Families to pay): the list on the left
  (about 400 px), the opened one on the right, buttons at the bottom right.
- **Member Home:** a menu at the top; what you owe on the left, the tiles on the right.
- **Member Pay:** the three steps side by side: what you owe, the bank account, send your slip (drop or choose a file).
- **Everywhere:** buttons as wide as their words, amounts near their names, forms at most about 560 px, text lines at most about 75 letters.

**Take care**
- Phones do not change at all: compare pictures at 320, 360 and 390 px before and after.
- The present wide rules start at 900 px (`style.css`, both sites). Use two panes only where both fit (about 1100 px); between 900 and
  1100 px keep one column with the menu, but with the button and width rules.
- **Two-admin rules:** showing a row in the right pane is not "opening" it. The second admin must still open the slip and the bank line
  before Confirm, and nothing may count as opened because it was shown first by itself.
- Back, refresh and links must work with the pane open (CI has a Back navigation check). The keyboard keys on Payments to check stay.
- The grieving family's quiet Home stays quiet: no extra tiles or menu items there.
- New member words (the drop area, the menu) need all four languages.
- Build in parts if it gets big: widths and buttons first, then To do and the lists, then the member site.
- Send the owner pictures of the real pages at 1280 and 1440 px, with made-up data, before merging: this one is about looks.
