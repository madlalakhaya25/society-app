# Switch-over night

Moving Busizwe Phuthuma from the old Google Sheets app to the new app. Takes about 15 minutes.

## Before (any time that day)

1. In the old app's Apps Script project (opened from the member Sheet), add `tools/old-app/switchover.gs` as a new
   file and make the four one-line additions listed at the top of it. Save, then
   Deploy > Manage deployments > edit > Version: New version > Deploy. Nothing changes for anyone yet.
2. Check `migrate.gs` is in the project too, and run `migrateDryRun()` once. Every line in the log should start with OK.

## Switch-over

1. Run `switchOver()`. The old member and admin pages now show "We have moved" with the new link, and nothing more
   can be sent there. The final copy runs straight after. Read the log: every count line should start with OK.
2. In the family-list Google Form, turn off Accepting responses.
3. Open the new admin page and check the home numbers (active members, fee paid, waiting list) match the log.
4. Repoint the short links in the TinyURL account:
   - tinyurl.com/busizwephuthuma → https://society-app-a8c32.web.app
   - tinyurl.com/busizweadmin → https://society-app-a8c32-admin.web.app
5. Open both short links on a phone to check them.
6. Post the welcome message in the members' WhatsApp group.

## If something goes wrong

Run `undoSwitchOver()` to open the old app again, and point the short links back. Nothing in the Sheet was changed
by the switch-over, so the old app carries on exactly as before.
