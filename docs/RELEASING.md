# Releasing

Versions follow Semantic Versioning: 1.x.0 for new features, 1.x.y for fixes only.

1. Change the number in three places: `supabase/functions/api/lib/version.js`, and `VERSION` in `web/admin/backend.js` and `web/member/backend.js` (the two files are identical copies).
2. Add a section at the top of `CHANGELOG.md` headed `## [x.y.z] - date`, in plain words.
3. `npm test --prefix tests` checks that all four agree. Open a pull request; merge when CI is green.
4. After the sites and server are live, tag it: `git tag vX.Y.Z <merge commit> && git push origin vX.Y.Z`, then create a GitHub release from the tag using the changelog text.
