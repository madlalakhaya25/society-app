# Society documents

The society's own documents, kept with the app so they move with it. They were made in Claude (claude.ai) and exported on 3 December 2026.

None of these hold member data. Left out on purpose, because the repo never holds real member data: the money record (payments to named admins) and the minutes for the claim C-0002 payout. Keep those in the society's own files.

| File | What it is |
|---|---|
| `Busizwe Phuthuma Constitution (draft for admin review).md` | Constitution, first draft for the admins. The logo was left out of the export. |
| `Busizwe Phuthuma constitution (draft 2).md` | Constitution, second draft |
| `Busizwe Phuthuma - POPIA privacy policy and admin procedures.md` | Privacy (POPIA) policy and how admins handle member data |
| `Busizwe Phuthuma app - ownership and licence agreement.md` | Who owns the app, the society's licence, and payments to the developer (clause 4.1) |
| `Payment and licence note - Busizwe Phuthuma app.md` | Note on the R5,000 setup payment of 23 November 2026 (draft for the committee) |
| `Busizwe Phuthuma - Membership and Claims Admin Proposal.md` | Proposal for running membership and claims. A diagram was left out of the export. |
| `Busizwe Phuthuma - Dependents Registration Plan.md` | Plan for registering family members. A diagram was left out of the export. |
| `Society App 2.0 Prototype.html` | Clickable prototype of the next app (made-up sample data). Open it in a browser. |
| `designs/Busizwe Phuthuma advert/` | The advert: design source (`project/`) and logo (`_blob/`) |
| `designs/Busizwe Phuthuma infographics/` | Member infographics in English, isiZulu, isiXhosa, Sesotho and Setswana, and admin ones: design source and images |
| `budget-2026-12/` | Claude Pro budget request and invoice INV-003 (R1,100 for December 2026 and January 2027: Claude Pro 2 × R400 and VerifyNow death certificate checks 2 × R150), and the minutes of 3 December 2026 approving them. `make.cjs` rebuilds both PDFs (`node make.cjs`, needs Playwright). |

The design folders are raw source: each board is a `*.dc.html` file for Claude's Design viewer, so they do not show as finished pages in a browser on their own. Images in `_blob/` are named `<id>.<ext>`; the boards refer to them as `/_blob/<id>`.

Earlier payments to the developer, for the invoice numbers: INV-001 R5,000 (23 Nov 2026) and INV-002 R1,000 (26 Nov 2026), the setup fee for the member app.
