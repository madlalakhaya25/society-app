# The new look: hold timeline, thread icons, pop-ups, clear stops, laptop

The owner chose these designs on 26 Dec 2026. All names and numbers in the pictures are made up. Read `../../HANDOFF.md` and `../0-rules.md` first.

| Order | Release | What | Branch | Picture | State on 26 Dec |
|---|---|---|---|---|---|
| 1 | 2.94.0 | Clear stop and timeline of a support hold, admin and member | `claude/hold-timeline` | `1-hold-timeline.jpg` | being finished in the first profile |
| 2 | 2.95.0 | Bead icons drawn as beads on a thread | `claude/thread-icons` | `2-thread-icons.jpg` (left side, B) | being built in the first profile |
| 3 | 2.96.0 | Navy pop-ups at the bottom | `claude/popups` | `3-pop-ups.jpg` ("New · Navy") | being built in the first profile |
| 4 | 2.97.0 | Seven pages with a clear stop | none yet | `4-pages-*.jpg` | `4-seven-pages.md`, starts when 1 is merged |
| 5 | 2.98.0 | Laptop layout, admin site | `claude/laptop-admin` | `5-laptop-*.jpg` | `5-laptop.md`, being built in the first profile |
| 6 | 2.99.0 | Laptop layout, member site | `claude/laptop-member` | `5-laptop-member-*.jpg` | `5-laptop.md`, being built in the first profile |

## Who does what
- **Changed by the owner on 26 Dec, evening:** the first profile builds and merges 1, 2, 3, 5 and 6. The second profile takes only 4, the
  seven pages; it does **not** build the laptop layouts, whatever an older prompt says. Do not work on a branch the other profile is
  still pushing to: look at its last commit and the open pull requests first.
- If the owner says "take over everything", start from the pushed branches, in the order above. The first profile must have stopped.
- One release at a time, each merged and live before the next. Whoever is second takes the next free version number.

## Decided by the owner
- Hold timeline: the family sees it only after the request is rejected because of the hold, with the reason. Admins see it on the request.
- Icons: threads everywhere, big and small. Not the clean line icons, not the grid with smaller beads.
- Pop-ups: the navy ones. "Build the rest" means the pop-ups and the seven pages.
- Merge when all checks are green, without asking again. Then watch the deploy and tell the owner.

## Colours in the pictures
The pictures use the indigo look (navy #1E2A6E, page #F1F3F9, line #D3D8EA). Never copy those numbers: use the tokens in `theme.css`, so
that every look works. Beads never go on money rows, forms, warnings, deaths, families, name holds, on hold or rejections.
