-- 2.63.1: indexes that match how the app reads (doc_query), instead of one it never used.
--
-- docs_data_idx (gin, jsonb_path_ops) only helps "@>" / "@?" queries. doc_query filters with "data #> '{field}' = value", so the
-- index was never used: 0 scans on the live database between 13 Nov and 24 Dec 2026, while it took 9.6 MB (more than the table's
-- data) and had to be updated on every write. It is dropped.
--
-- The two filters the app sends most are a collection's status ("payments to check", "active members", "approvals waiting") and a
-- member's BP number (a member's payments and credit lines). These btree indexes on (parent, field) match doc_query's
-- "parent = ... and data #> '{status}' = ..." exactly, so Postgres reads only the matching rows (EXPLAIN on invented data 3x
-- today's size: a Bitmap Index Scan on docs_parent_status_idx for the to-check payments, an Index Scan on docs_parent_bp_idx for
-- one member's payments and for the "in" lists of BP numbers).
--
-- Not "concurrently": migrations are applied inside a transaction, where that is not allowed. The table is about 21 MB, so the
-- indexes are built in well under a second; writes wait for that moment only.

drop index if exists public.docs_data_idx;
create index if not exists docs_parent_status_idx on public.docs (parent, (data #> '{status}'));
create index if not exists docs_parent_bp_idx on public.docs (parent, (data #> '{bp}'));
