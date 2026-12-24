# Taking over: the work the owner said yes to on 24 Dec 2026
Any model or profile can carry on from here. Read `../HANDOFF.md`, then `0-rules.md`, then the brief. Check the open pull requests for how far each one is.

| Order | Release | Brief | Branch | Build with | Review with |
|---|---|---|---|---|---|
| 1 | 2.76.0 stop a wrongly approved request, certificates 6 months, privacy notice | done (`1a-finish-2.76.0.md`), PR #316 waits for the review | `ccr-55b08aec-bvr0fh` | done | Opus · high (review of the last two fixes) |
| 2 | The way back, for families on hold | `1-the-way-back.md` | `ccr-55b08aec-bvr0fh-way-back` | Opus · high (it promises days) | Opus · high (days), Sonnet (words) |
| 3 | The admins' day | `2-the-admins-day.md` | `ccr-55b08aec-bvr0fh-admins-day` | Opus · high (the confirm of money) | Opus · high |
| 4 | Quiet Home and bead cloth | `3-quiet-home-and-bead-cloth.md` | not started, after 2 | Sonnet · medium | Opus · medium (right words in every state) |
| 5 | Each member's own pay link | `4-own-pay-link.md` | not started, after 2 | Opus · high (security) | Opus · high, a separate security review |

## Which model for which size
| Work | Model · effort |
|---|---|
| Money, holds, days of support, who may do what, security, and the review of those | Opus · high |
| Pages, pictures, messages, translations, fact-checks, numbers from the data | Sonnet · medium |
| A quick question about the app, a list, a version number, a small text change | Haiku · low |

One agent per release, not several on the same files. Never the biggest model for a small job. The reviewer is never the one who built it.

## To finish any of them
1. Bring the branch up to the latest main; take the next free version number (three files) and write CHANGELOG and HANDOFF.
2. `npm test --prefix tests`; new member text through `translator`, then `fact-checker`; the review in the table; fix what it finds.
3. Remove the branch's `docs/handoff/build-*.md` and "WIP" commit words, mark the pull request ready, wait for all checks, rebase merge, watch "Test and deploy", ping the API for the version.
