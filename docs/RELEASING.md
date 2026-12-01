# Releasing

Versions follow Semantic Versioning: 1.x.0 for new features, 1.x.y for fixes only.

1. Change the number in three places: `supabase/functions/api/lib/version.js`, and `VERSION` in `web/admin/backend.js` and `web/member/backend.js` (the two files are identical copies).
2. Add a section at the top of `CHANGELOG.md` headed `## [x.y.z] - date`, in plain words.
3. `npm test --prefix tests` checks that all four agree. Open a pull request; merge when CI is green.
4. After the sites and server are live, tag it: `git tag vX.Y.Z <merge commit> && git push origin vX.Y.Z`, then create a GitHub release from the tag using the changelog text.

## Publishing the sites from a laptop (while GitHub Actions is blocked)
The database and api still deploy through Supabase when main changes. Only the two websites need this.
1. Once: install Node.js LTS; get the code (`git clone https://github.com/madlalakhaya25/society-app.git`, or Code → Download ZIP); in that folder run `npx -y firebase-tools@15.37.0 login` with the Google account that owns the Firebase project.
2. After each merged release: `git pull` (or download the ZIP again), then `npx -y firebase-tools@15.37.0 deploy --project society-app-a8c32 --only hosting`. It ends with "Deploy complete!".
3. Check the version at the bottom of the member site.
