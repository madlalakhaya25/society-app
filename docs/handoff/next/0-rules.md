# Rules for every build of 24 Dec 2026
- Read CLAUDE.md, docs/handoff/HANDOFF.md (sections 1 to 6) and the society-facts, release and safe-data-query skills. The owner's decisions stand: no rule, amount, hold or waiting period changes.
- Commit as the owner (git config is set; check: Khaya Madlala, 144236210+madlalakhaya25@users.noreply.github.com). No AI attribution anywhere. Commit after every finished piece. Do NOT push, open a PR, or touch claude/* branches.
- Never write to the live database; live reads are counts only. Test data is invented.
- Test first. Unit tests for every pure rule, tests/int for every new or changed server call; break each guard on purpose once to see its test fail. `npm test --prefix tests` must pass.
  Never run the screens check or the Back check. You may open single pages yourself with made-up data on your own port at 360 px (deviceScaleFactor 1) and look at them.
- Member text: plain English, about Grade 6, words from society-facts; add zu, xh, st, tn drafts, and list each new sentence in your final message for the translator and the fact-checker.
- Reuse the pure rules that exist; amounts with rand(); every changing action writes a log line (logwords test). Small functions, comments that say why.
- One release at a time: look at the open pull requests first. Do not bump the version, write CHANGELOG or HANDOFF while another release is open: put
  draft text for both in your final message; the lead adds them when rebasing.
- Do not start other agents.
- Final message, at most 250 words: what is built, the checks and their results, new sentences, draft CHANGELOG lines, what is uncertain or left out.
