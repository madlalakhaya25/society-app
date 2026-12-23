# Working on this repo

## Handoff (always)
- Read `docs/handoff/HANDOFF.md` before starting: what is live, what is in progress, open items and owner decisions.
- Update it in the same pull request as every change, and after work outside the repo (a vote, a post, a money check)
  in a small PR of its own. Replace what is out of date; keep it short. Tell agents you start to do the same.

## Commits and pull requests
- No AI attribution anywhere: no `Co-Authored-By` lines, no session links, no "Generated with" notes in commit messages, pull request titles or descriptions, or issues.
- Use a feature branch and a pull request for every change; wait for CI to pass before merging (rebase merge). Use a squash merge instead when the branch has commits by anyone other than the owner, or a merge commit: a squash merge is credited to the owner.
- Commit as the owner: before the first commit in a new clone or worktree, run `git config user.name "Khaya Madlala"` and `git config user.email "144236210+madlalakhaya25@users.noreply.github.com"` (or set `GIT_AUTHOR_*` and `GIT_COMMITTER_*`). Never commit as Claude or noreply@anthropic.com. Tell agents to do the same.

## Releases
- Bump the version in `supabase/functions/api/lib/version.js`, `web/member/backend.js` and `web/admin/backend.js` (all three the same) and add an entry to `CHANGELOG.md`.
- New member-facing text needs translations in `web/member/lang/` (zu, xh, st, tn), or the unit tests fail.
- Run the unit tests (`npm test --prefix tests`) before opening the pull request. Do not run the screens check or the Back navigation check locally: CI runs them (and the integration tests and walk-throughs) on every pull request. Only look at screenshots by eye when a change is about how pages look.

## Data
- Never put real member data in the repo, tests or screenshots; test data is invented.

## Agents, skills and models (pick automatically, no need to ask)
Match the request to a row and use that agent (in `.claude/agents/`) without waiting to be told. Each agent already sets its model
and effort and loads the skills it needs. Simple one-line answers can be done directly.

| The request is about | Agent | Model · effort |
|---|---|---|
| A post, announcement, reminder or marketing for members or new members | `member-comms` | Sonnet · medium |
| A death, grief, hardship, a complaint, or a member who cannot pay | `bereavement-care` | Opus · high |
| Steps, procedures or messages for admins | `admin-comms` | Sonnet · medium |
| Rules, money flow, holds, waiting periods, growth, "come up with options" | `strategist` | Opus · high |
| Checking anything before it is posted or sent | `fact-checker` | Sonnet · high |
| Numbers from the live data (aggregates only) | `data-analyst` | Sonnet · medium |
| A bank statement against the app: uncaptured payments, which line went where | `money-checker` | Opus · high |
| Translating member text (zu, xh, st, tn) | `translator` | Sonnet · medium |
| "Can members/admins do X?" about the app | `app-explainer` | Haiku · low |
| Changing the app (web/, supabase/, tests/) | `app-developer` | Opus · high |

Skills (in `.claude/skills/`): `society-facts` (checked facts and words to avoid, load before writing anything people read),
`whatsapp-message`, `letterhead-post` (themed pictures and Status videos with `tools/posts/`), `safe-data-query`, `release`.

Usual chains: a member post = `member-comms` (+ `letterhead-post`) then `fact-checker`; a rule change = `strategist`, then
`member-comms` for the announcement, then `fact-checker`; a feature = `app-developer`, then `translator` for new member text.
