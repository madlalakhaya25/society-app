# Performance review, 24 Dec 2026 (main at 2.63.0)

Read-only review. No code, data or settings were changed. Live data was read for sizes, counts and timings only (no member data).

## How it was measured
- **Database and server:** Supabase project `aobqjeejzbsyxapeykwn`: `pg_stat_statements` (since 20 Nov, 34 days), `pg_stat_user_tables`/`indexes`,
  table and index sizes, the cron jobs, the last 24 h of edge function logs (timings, status codes, regions). `doc_query` was timed
  inside the database on the real collections (only row counts and byte sizes were returned).
- **Sites:** the live hosts (`society-app-a8c32.web.app`, `-admin.web.app`) are **blocked by this session's network proxy**, so the
  exact `origin/main` build was stamped like the predeploy step (`tools/stamp.mjs`) and served locally with Firebase-like headers
  (`no-cache` + ETag on html/js/css, 1 h on the rest, brotli). Chrome (Playwright), 360 × 740 px, **slow 3G = 400 ms RTT, 400 kbit/s
  up and down, CPU slowed 4×** (a cheap Android). Signed-out pages only; page-view counts and problem reports were dropped before
  they left the browser, so nothing was written to live data. Re-check on the live hosts once the host is allowed.

## Headline numbers
| | Member sign-in page | Admin sign-in page |
|---|---|---|
| First visit, the page itself | **124 KB, 22 requests** | **327 KB, 70 requests** |
| First visit incl. the service worker install | **236 KB, 39 requests** (all 19 shell files fetched twice) | **616 KB, 135 requests** (67 files twice) |
| First paint / LCP (slow 3G) | FCP 1.6 s, **LCP 4.0 s** | FCP 1.7 s (loader), **page loaded 9.2 s** |
| Repeat visit (from the phone's copy) | ~1 KB, LCP 0.16 s | ~1 KB, 0.23 s |
| After a release (one small file changed) | **119 KB, 20 files re-downloaded** | **308 KB, 68 files** |
| JS loaded before anything shows | 15 modules, 81 KB br (276 KB raw), 2 import levels | 63 modules, 276 KB br (900 KB raw), **5 import levels** |

Releases: 82 commits on 23 Dec, 36 versions that day. Every release makes every installed phone re-download the whole shell (above).

**Database:** 19,467 rows; `public.docs` 21 MB (heap 9.2 MB, **indexes 12 MB, of which the GIN index is 9.6 MB and has never been
used**); whole DB 39 MB of the free plan's 500 MB. Files: 701, **168 MB** (slips average 263 KB). Statement timeout 8 s (authenticator role).

| Collection | Rows | Growth | Note |
|---|---|---|---|
| log | 10,897 | ~160/day (1,132 in 7 days) | append-only by design; Log page sorts the whole collection |
| views (private/limits) | 1,587 | ~200/week | never trimmed |
| ledger | 1,056 | ~70/week | |
| payments | 975 (1.1 MB JSON) | ~500/month (Nov 416, Dec 555) | read whole by ~20 server call sites |
| members | 829 rows (367 real, 1.08 MB JSON) | slow | read whole by ~20 call sites |
| statementLines | 820 | 241/week | |
| errors | 665 | ~135/week | never trimmed |
| robotCalls | 610 | ~140/week | never trimmed |
| stats/roster (1 doc, 88 KB) | **version 18,014** | ~530 rewrites/day | hot row, see S1 |
| society doc (1 doc) | **version 18,017** | ~530 rewrites/day | hot row, see S1 |

**Slowest queries (since 20 Nov):** `doc_query` 96,207 calls, mean 43 ms, **max 7.5 s**, 69 min total (the biggest DB cost);
`doc_commit` 53,031, mean 19 ms, **max 7.9 s**; `doc_get` 213,908, mean 3.6 ms; `server_secret` 16,172 (once per cold start), mean
18 ms, max 2.6 s. Table: 77,711 updates, only **284 HOT (0.4 %)**. Edge function, last 24 h: 4,823 POSTs, **p50 421 ms, p90 1.66 s,
p99 9.9 s**; ~370 cold starts (boot ~65 ms); **holdCheck p50 6.6 s, max 15 s, 3 × 503 in 24 h**; 219 calls (4.5 %) still served from
Paris (eu-west-3, p50 583 ms) instead of Ireland.

---

## Top 10 (ranked by impact ÷ effort)

### Server and database
| # | Finding | Impact | Effort | Risk |
|---|---|---|---|---|
| S1 | Every member write rewrites the 88 KB roster and the society doc, even when nothing changed | High: hot rows serialise all member writes; 46 % of all updates | S | Low–Med |
| S2 | The 15-minute hold check does ~6–15 s of work every run, even when nothing is due; 3 × 503 a day | High | S–M | Low |
| S3 | The 9.6 MB GIN index is never used, blocks HOT updates and is rewritten on every write; real filters have no index | Med–High | S | Low |
| S4 | Sending a slip reads all to-check + confirmed payments (1.05 MB) and **will fail at 5,000** (~Aug 2027) | High (later), Med now | S–M | Low |
| S5 | Member Home = 6–8 server calls in 2 waves, each ~420 ms from SA, each re-reading the member doc | High for members on slow data | M | Med |

### Sites
| # | Finding | Impact | Effort | Risk |
|---|---|---|---|---|
| W1 | Service worker downloads the whole shell twice on first visit, and all of it again after every release | High (data cost, 36 releases/day) | M | Med |
| W2 | Slips: shrink only above 700 KB, to 1400 px q0.82, sent as base64 JSON; avg 263 KB stored, ~350 KB uploaded; storage fills the free 1 GB in ~5–6 months | High | S | Low–Med |
| W3 | Admin sign-in loads 63 modules over 5 import levels: 9.2 s on slow 3G | Med (admins) | S (preload) / M (lazy) | Low |
| W4 | No long caching for the 8.5 MB OCR libraries, videos and icons (Firebase default 1 h; OCR not kept by the service worker) | Med (admins) | S | Low |
| W5 | App icons are 536 KB (icon-512 380 KB) | Low–Med (install, Add to Home screen) | S | None |

---

## Server and database: details

### S1. Every member transaction rewrites the roster and the society doc (hot rows)
- **Where:** `supabase/functions/api/lib/adminauth.js:78-93` (`withMember` always does `tx.set(mRef, member)` and `roster.put`);
  `lib/roster.js:26-33` (`put` rewrites the whole `stats/roster` list and merges `counts` with `at: new Date()` into the society doc).
- **Evidence:** `stats/roster` (88 KB text, 20 KB stored) at version 18,014 and the society doc at 18,017 after 34 days: ~36,000 of the
  table's 77,711 updates. Every `withMember`/`withTwoMembers` transaction reads both, so any two member writes at the same time conflict
  (version check) or wait on the same advisory lock in `doc_commit`; `doc_commit` max 7.9 s. Every rewrite also re-indexes the 88 KB
  roster in the GIN index (thousands of entries) — see S3. Many of these transactions change nothing (S2).
- **Impact:** slow confirms and "The system is busy" retries when admins confirm while members give help; a likely contributor to the
  To do timeouts; members' society doc changes all day, so nothing about it can be cached.
- **Fix:** (1) in `withMember`, snapshot the member (`JSON.stringify`) before `fn` and skip all writes when it is unchanged and `fn`
  queued no writes; (2) in `roster.put`, skip when the member's `entry()` is unchanged; write `counts` only when the numbers change
  (no `at`, or keep `at` only on change). Later: replace the roster doc with a server-side read (an RPC that projects the fields), so
  there is no global row at all.
- **Effort:** S (1–2), L (later). **Risk:** low–medium: a test that money paths still save, and that `saveCreditMoves` still runs when
  credit changed.

### S2. The hold check every 15 minutes is expensive and sometimes fails
- **Where:** cron job 5 `*/15` → `lib/daily.js:90` `holdCheck` → `lib/adminmembers.js:482` `maybeApplyHolds` → `applyHolds` (`:432-480`),
  `extraArrearsHolds` (`:388`), `lib/admincalls.js:586-610` `applyCredit`.
- **Evidence:** pg_net calls: 107 in 24 h, **p50 6.6 s, max 14.9 s**, 694 s of function time a day (15 % of all function time), and
  **three runs returned 503 after ~4 s** (06:15, 06:45, 09:15 UTC on 23 Dec). Hours with no users still show p50 6–7.6 s. Per run it reads
  all active members twice, payments to check twice, the society doc three times, the calls twice, and for each of the 2 open calls
  `applyCredit` opens a **transaction for every active member with credit and any kept-owing contribution** (78 have credit, 34 have
  arrears), even when the credit cannot pay anything — each one rewrites the member, roster and society doc (S1).
- **Impact:** holds can be applied late when a run fails; a 6–15 s burst of DB work four times an hour, overlapping admins' To do loads.
- **Fix:** in `applyCredit`, run the pure check first (would `payKeptFromCredit`/`payFromCredit` pay anything?) and open a transaction
  only for those; read members, payments to check, society and calls once per run and pass them down; skip the run when nothing changed
  since the last one (largest `updated_at` of members/payments/calls kept in `private/holdcheck`). With S1 the no-op runs write nothing.
- **Effort:** S–M. **Risk:** low (the rules are pure and already tested; keep the transaction re-checks).

### S3. Unused GIN index; real filters unindexed
- **Where:** `supabase/migrations/20261120150000_documents.sql:20` (`docs_data_idx gin (data jsonb_path_ops)`); `doc_query` filters
  with `data #> '{f}' = '…'::jsonb` (`:61`), which `jsonb_path_ops` cannot use.
- **Evidence:** `docs_data_idx` 9.6 MB (more than the 9.2 MB heap), **0 scans since 20 Nov** (Supabase advisor says the same). HOT
  updates 0.4 %. `docs_parent_idx` 94,652 scans reading 27 M tuples (~290 rows per query: every filter reads the whole collection).
  DB-side times today are small (members 52 ms, payments 59 ms, log top-400 37 ms), so this is mostly write cost and headroom.
- **Fix:** one migration: `drop index docs_data_idx;` and add btree expression indexes matching `doc_query`'s text exactly:
  `(parent, (data #> '{status}'))`, `(parent, (data #> '{bp}'))`, optionally `(parent, (data #> '{open}'))`. Check with `EXPLAIN` that the
  planner uses them. For the Log page, a dedicated read ordered by `updated_at desc` (log rows are never updated) with an index on
  `(parent, updated_at desc)`.
- **Effort:** S. **Risk:** low (drop is reversible; build the new ones `concurrently`).

### S4. Sending a slip reads every payment, and will break at 5,000
- **Where:** `lib/member.js:213` (`payments where status in [to-check, confirmed] .limit(LEDGER_MAX)`) and `lib/store.js:126-128`
  (a single read that comes back with 5,000 rows throws "Too many rows").
- **Evidence:** 917 such payments now, 1.05 MB of JSON fetched from PostgREST and decoded in the function on **every slip** just to
  compare 16-character picture hashes. Payments grow ~500 a month → 5,000 around **August 2027**, after which **every member's slip upload
  fails**. 19 other server sites read whole `payments`/`members` (1.1 MB each) per call; they page correctly (`ledger.readAll`) but the
  edge function's 2 s CPU limit gets closer as they grow.
- **Fix:** add an optional `fields` list to `doc_query` (`select path, jsonb_build_object(...)`) and use it here (`no, bp, amount, phash,
  fileHash, status`) — ~20× less data; use `readAll` (paged) instead of `limit(LEDGER_MAX)`; later keep phashes in one small doc. Use the
  same projection in the other whole-collection readers (alerts, doubles, usage, nightly check).
- **Effort:** S–M. **Risk:** low.

### S5. Member Home: many calls, two waves, the same doc read again and again
- **Where:** `web/member/app.js:229-234` (`readAcct`: open calls, own payments, closed calls), `:748-760` (`loadMe`: society, member),
  then `:544-550` `memberBoost` (Help to finish is ON), `:623` `memberHold` (99 members have a hold record), `:518` `memberRequests`;
  server `lib/app.js:140-150` `memberStillValid` reads the member doc on every call; `memberBoost`/`memberHold` read society + member again.
- **Evidence:** a signed-in Home is 6–8 POSTs: 5 in parallel, then 1–3 more after the first answers. From South Africa a call is
  **p50 421 ms, p90 1.66 s** (OPTIONS alone p50 488 ms, min 187 ms: most of it is the trip to Ireland), so Home waits 2 round trips plus
  slow-3G latency; the member doc is read ~7 times per Home.
- **Fix:** one `memberHome` action that returns the society (member view), the member (member view), open and closed calls, own payments,
  and the boost/hold/request lines, using the same `hide()` rules in `reads.js`; keep the old reads for other screens.
- **Effort:** M. **Risk:** medium (privacy filters must stay identical: reuse `hideForMember`, add a unit test comparing both paths).

### Other server and database items (smaller)
- **Admin To do polling** (`web/admin/todo.js:624`, every 30 s; full `loadTodo` every 60 s) calls **`adminDoubles` every minute per full
  admin** (`web/admin/shell.js:123`), which reads every payment page by page. Being handled with the To do timeouts (known); worth checking
  that the fix also takes `adminDoubles` out of the 60 s poll.
- **Edge region:** 219 calls a day (4.5 %) still run in Paris (eu-west-3), p50 583 ms vs 421 ms. Find which client sends them without
  `forceFunctionRegion` (old installed version, buddy page, or another caller). S.
- **Cold starts:** ~370 a day; each new worker asks the vault for its secrets (`server_secret`, 16,172 calls, mean 18 ms, max 2.6 s) and,
  for Google admins, Supabase Auth (`adminFromToken`). Could move `member_session_key`/`code_pepper`/`cron_key` to function secrets. S, low value.
- **Retention:** `views` (private/limits, 1,587), `errors` (665), `robotCalls` (610) are never trimmed; `adminInsights` reads `errors`
  whole (`lib/usage.js:125-131`). Delete older than 90 days nightly. S.
- **Nightly check** (`dailyCheck`, 22:00 UTC) took ~10 s; pg_net times out at 20 s and the function has a 2 s CPU limit. Fine today;
  watch it as payments grow (projection from S4 helps).
- **CORS preflight:** only ~5 % of calls (Max-Age 86400; Chrome caps it at 2 h). Fine.

## Sites: details

### W1. Service worker: everything twice on first visit, everything again on every release
- **Where:** `web/member/sw.js:7-8` and `web/admin/sw.js` (`caches.open(V).then(c => c.addAll(SHELL))`), `tools/stamp.mjs` (one fingerprint for
  the whole folder), `firebase.json` (`no-cache` on js/css/html).
- **Evidence (local copy of main):** first visit: member 39 server hits / 236 KB (the 19 shell files twice), admin 135 / 616 KB (67 twice).
  A release changing one small file: member 20 files / 119 KB, admin 68 files / 308 KB, all full 200s (no 304s). 36 versions on 23 Dec.
- **Impact:** members pay ~120 KB of data the first time they open the app after each release, admins ~300 KB; on a phone opened
  several times a day during a busy release day that adds up, and each new version shows "New version ready".
- **Fix:** have `stamp.mjs` write a per-file hash list into `sw.js`; on install, copy each unchanged file from the previous cache and fetch
  only changed ones (`cache: 'reload'`); on the very first install, use `new Request(url, { cache: 'force-cache' })` so files the page
  just loaded are not fetched again. Also group member-facing releases where possible.
- **Effort:** M. **Risk:** medium (a broken service worker strands phones): keep the 'dev' path, cover it in `tests/ui`.

### W2. Slip photos: bigger than needed on members' data and storage
- **Where:** `web/member/app.js:197-208` (`shrink` only when `f.size > 700e3`; 1400 px, JPEG 0.82; sent as base64 inside JSON).
- **Evidence:** storage: 562 JPEG slips 145 MB (avg 263 KB, max 673 KB), 83 PNG 18 MB (avg 222 KB, PNGs under 700 KB are sent as they
  are). Base64 adds a third: ~350 KB per slip upload. Storage 168 MB after ~5 weeks (~150 MB a month) → the free plan's 1 GB in
  ~5–6 months unless the archive script removes old slips.
- **Fix:** shrink every image over ~250 KB (PNG screenshots too) to ~1280 px long side, JPEG ~0.72 (expect 100–150 KB); try it on invented
  sample slips with "Read the proof" (tesseract) and Claude's reading before shipping. Optionally send the file as a binary body.
- **Effort:** S. **Risk:** low–medium (readability of small print; the phash is taken from the image before shrinking, so copy checks keep working).

### W3. Admin site loads everything before the sign-in form
- **Where:** `web/admin/app.js:7-31` imports 24 modules statically, which import the rest: 63 modules, 5 levels (e.g. app → shell → todo →
  todoitems → …).
- **Evidence:** first visit 327 KB / 70 requests, loaded after **9.2 s** on slow 3G (member: 4.0 s). The biggest: `todoitems.js` 30 KB br,
  `members.js` 18 KB, `todo.js` 15 KB, `payouts.js` 12 KB, `more.js` 11 KB.
- **Fix:** step 1 (S): `stamp.mjs` writes `<link rel="modulepreload">` for every eager module into `index.html`, so the browser asks for all
  of them at once (5 waits → 1). Step 2 (M): `import()` on first use for screens most admins rarely open: Money/Bank vs app (`bankgap`,
  `bankfix`, `bankacts`, `bankcsv`, `bankrepair`, `reconcile`, `moneycheck`), `fixmoney`, `pictures`, `payouts`, `super`, `week`, `calls`, `more`.
- **Effort:** S / M. **Risk:** low.

### W4. Long caching for files that never change
- **Where:** `firebase.json` (only html/js/css headers set; everything else gets Firebase's default 1 h); `web/admin/sw.js` does not keep
  `/vendor/` or `/how/`.
- **Evidence:** OCR libraries 8.5 MB (`tesseract-core-lstm.wasm.js` 3.8 MB, `eng.traineddata.gz` 2.9 MB, `pdf.worker.min.mjs` 1.4 MB);
  how-to videos 0.4–2.0 MB each (24 MB admin, 8 MB member). After an hour they are revalidated, and a phone that evicted its cache
  downloads the 9 MB again on the next "Read the proof".
- **Fix:** headers `public, max-age=31536000, immutable` for `/vendor/**` (the folder names already carry versions; rename on upgrade) and
  `max-age=604800` for `/how/**`, icons and `logo.jpg`.
- **Effort:** S. **Risk:** low (a changed video must get a new file name or wait up to a week).

### W5. App icons
- **Where:** `web/*/icon-512.png` 380 KB, `icon-192.png` 80 KB, `apple-touch-icon.png` 76 KB (both sites).
- **Evidence:** a 128-colour PNG of the same pictures is 109 / 23 / 20 KB (−70 %); a careful export (oxipng/pngquant) likely less.
- **Fix:** recompress; keep sizes. **Effort:** S. **Risk:** none (check by eye).

### What is already good
- No web fonts (system fonts). Videos: 360 × 720, H.264 + AAC, ~95 kbit/s, `preload="none"` (audio at ~40 kbit/s could go to 24–32 kbit/s).
- Member site: 2 import levels, languages loaded only when needed, repeat visits served by the service worker in ~0.15 s, photos already
  shrunk when large, reads already shared between Home and the invite flow, the society read de-duplicated.
- Member DOM ~900 elements (all screens in one page); fine on cheap phones.

## Known, handled elsewhere
Admin To do timeouts (57014) when `adminTodoMore`, `adminAlerts`, `adminDoubles`, `adminDuplicates` run together (seen 23 Dec 18:33, 19:11,
19:23 UTC; requests 18–25 s); `adminPayHistory` once. S1 (hot roster/society rows), S2 (hold check bursts) and S3 (GIN rewrite cost) are
likely contributors to those timeouts as well; the 60 s poll calling `adminDoubles` is noted above.
