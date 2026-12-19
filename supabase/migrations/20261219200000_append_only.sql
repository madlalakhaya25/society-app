-- 2.31.0, the checks and controls release: the money ledger and the activity log are append-only, in the database itself.
--
-- A row of societies/{sid}/ledger/... or societies/{sid}/log/... can be added, never changed or deleted: not by the app, not by
-- Claude, not by anyone with the server key. A mistake in the ledger is put right with a new entry (for example the correction
-- entry for a paid date, ledger.paidDateCorrection), as the app has always done for undone payments.
--
-- Checked before this was added (2.31.0): nothing in the app or the robot updates or deletes these rows. The ledger is written
-- only with "create" (one entry per payment, payout, refund, other money or correction; a second create of the same id fails),
-- the log only with new documents. The one place that edited a ledger entry (the paid-date fix) now adds a correction entry.
--
-- Inserts are never blocked. doc_commit's "set" or "merge" on a ledger or log path that already exists turns into an update and
-- is refused, so the whole commit is undone (all or nothing) and the server answers with an error.
-- Only the database owner (a migration) can drop this trigger.

create or replace function public.docs_append_only()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.path ~ '^societies/[^/]+/(ledger|log)/[^/]+$' then
    raise exception using errcode = 'U0A01', message = 'append-only: ' || old.path || ' cannot be changed or deleted',
      hint = 'Ledger entries and log lines are only ever added. Put a mistake right with a new entry.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;

revoke all on function public.docs_append_only() from public, anon, authenticated;

drop trigger if exists docs_append_only on public.docs;
create trigger docs_append_only
  before update or delete on public.docs
  for each row execute function public.docs_append_only();
