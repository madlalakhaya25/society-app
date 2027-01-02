# Backups: check them, copy them, restore one

For the owner, and whoever helps the owner. The nightly backup is the script `tools/backup/backup.gs` in the owner's Google account. It saves
one file a night, `busizwe-phuthuma-<date>.json`, in the Drive folder **Society app backups** and keeps the newest 30. Since 2.105.0 it also
copies the slips and death certificates of the last 90 days into **Payment slips** and **Death certificates** in the same folder.

**These files hold every member's details.** Never send one by WhatsApp or email, never put one in this repo, and delete the copy on a laptop when
you are done with it.

## Once: put in the new script (2.105.0)
1. Open script.google.com with the owner's account, open **Society app backup**, then `Code.gs`.
2. Select everything, paste the whole of `tools/backup/backup.gs` over it, and save. Nothing else changes: no new permission, the same nightly run.
3. Choose **backupNow** at the top and tap **Run**. The log says "Saved busizwe-phuthuma-…" and "New files copied to Drive: …". The first nights copy
   what is already there, up to about 4 minutes a night, so "… left for tomorrow night" is normal at first.
4. In the admin site, More, App health, Storage and backups: **New files copied** shows the time.

## Once: a second Google account (owner)
If the owner's Google account is lost or locked, the backups are lost with it. So a second account gets them too.
1. Make a Google account for the society only (not somebody's own), with 2-step verification. Keep its password and backup codes where a second
   trusted person can find them.
2. In Drive, as the owner: right-click **Society app backups**, Share, add the society's account as **Viewer**, Send. Leave "General access" on
   **Restricted**: never "Anyone with the link".
3. Signed in as the society's account: open the folder from "Shared with me" and check that today's file opens.
4. A shared folder is still the owner's: if the owner's account goes, so does the folder. So once a month the society's account makes its own copy (below).

## Once: keep the server's secrets (owner and developer)
The backup file does not hold the server's own secrets, on purpose. The database makes them itself and keeps them in its Vault. If the database is lost
and they were not kept, new ones are made, and then nothing that was saved with the old ones can be recognised (the list is under "If the live database is
really lost"). So keep them once, and again if one is ever changed.
1. In Supabase, open the project's Vault. The names are `code_pepper` and `member_session_key`. (`cron_key`, for the nightly run, is there too; a new
   one does no harm, so it need not be kept.)
2. Put both in a password manager that the owner and a second trusted person can open. Never in this repo, in a chat or an email, or in the Drive folder with
   the backups.
3. Write in `docs/handoff/HANDOFF.md` only the date it was done, never a value.

## Once a month (5 minutes)
1. Society's account: in **Society app backups**, right-click the newest `.json` file, Make a copy. Keep the last three copies and delete older ones.
2. Owner: open **Death certificates** and delete the month folders older than the time set in the app (More, Admins, Death certificates). The app
   deletes its own copy by itself; the script never deletes one in Drive.
3. Admin site, More, App health, Storage and backups: the last backup is from last night and nothing under **New files copied** failed.

## When a night fails
Google emails the owner, and To do shows a red **Backup** row to super admins after 36 hours.
- **"BACKUP FAILED. No records were saved tonight."** Open the script, run **backupNow** by hand and read the message. If Google asks for permission again, allow it.
- **"The records were backed up (…), but the files were not all copied."** The backup is fine. It tries again the next night. The same message three nights in
  a row: send it to the developer.

## Check a backup file (no database needed, 2 minutes)
On a computer with this repo and Node 22 or newer. Download one `.json` file from Drive, then, in the repo's folder:

    node tools/backup/restore-check.mjs ~/Downloads/busizwe-phuthuma-2026-12-27.json

It checks that the file is whole, counts the records and runs the app's own money check on them as on that night. It writes nothing. How to read it:
- **ok**: right. **as in app**: not right, and the app said so too that night, so the copy is the same.
- **LOOK**: green in the app that night and not right here. The file may not be whole: tell the developer.
- **not checked**: one check reads the database's own list, which is not in the file.

## Restore it into a practice database (30 minutes)
This never touches the live app: the script refuses any address that is not this computer.
1. Install Docker and the Supabase CLI. Start Docker.
2. In the repo's folder: `supabase start` (the first time takes a while), then `supabase db reset`. That gives an empty database with every table and rule.
3. `node tools/backup/restore-check.mjs ~/Downloads/busizwe-phuthuma-2026-12-27.json --local`. It loads the records, reads every one back, compares it with the
   file and runs the money check from the database.
4. To look at the records: http://127.0.0.1:54323, Table editor, `docs`.
5. When you are done: `supabase stop --no-backup` (this deletes the practice database), delete the downloaded file, and empty the bin.
6. Write the date and "passed" or what was wrong in `docs/handoff/HANDOFF.md`. Never a member's details.

**Practised so far: not yet with a real backup file.** The script is tested with invented files only (`tests/unit/backupscript.test.mjs`, and
`tests/int/restorecheck.test.mjs` with a real local database).

## If the live database is really lost
Do not do this alone, and not in a hurry: the backups stay where they are.
1. Tell the admins to stop recording. Members' money is safe at the bank. Turn off the nightly run in Google (Triggers) so no empty file is saved.
2. The developer makes a new Supabase project from this repo (its migrations and the `api` function with its setting `BACKUP_CLIENT_IDS`). **Before the app is
   opened once**, the kept `code_pepper` and `member_session_key` go into the new project's Vault under the same names: a name that is missing is made new at its
   first use. Then the developer loads the newest good file and runs the money check. The script above refuses a database that is not local, on purpose: for this one time the developer does it on a new, empty project.
3. What the file does not hold, and how it comes back: **the slips and certificates** are in the Drive folders; **the server's own secrets** are put back in step
   2, and then secret codes, admin PINs and ID numbers work as before; **what happened after that night** is put in again from the bank statement and WhatsApp.
4. If the secrets were not kept, they are made new, and then:
   - every member needs a new secret code, every admin a new PIN, and links sent before stop working; everybody signs in again;
   - **no stored ID number matches any more.** Only a code made from each ID number is kept, never the number, so the codes cannot be made again. The app no longer
     sees that a person who died was reported or supported before, or that one person is on two memberships. The same goes for a family's bank account
     used before. Until ID numbers are typed in again, two admins check each death report by name, date of birth and the old requests.
5. Two super admins compare the members, the ledger total and the last payments with the last statement before members are told the app is back.
