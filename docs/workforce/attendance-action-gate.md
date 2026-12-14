# Attendance-gated work actions

Most employee work mutations require a live managed attendance session, the same browser device,
no active break, and no pending continuation confirmation. Server time, the five-minute
disconnect limit, and the session cutoff remain authoritative. Admin actions are exempt.

Employees can update existing tasks (edit, move, report a blocker, submit, review,
contribute, manage attachments, comments and checklist items) under their normal permissions
without checking in. Creation, deletion, archiving, board management and time recording
retain their previous rules, including the separate delegated task-management permission.

Authorized organizers can manage one-off and recurring meetings off duty. Invited users
can join during the scheduled window without a shift or a device cookie. This records
meeting participation only. Live shifts keep device, break, confirmation and cutoff checks
and can still receive meeting protection. Neither exemption starts a shift or a timer.

All workforce HTTP mutations await `assertMutation`. Personal leave, permission, overtime
requests, missing hours, attendance correction, administrative help, letters and payroll
questions remain available off duty, as do reading, password changes and session controls.
Expense and advance submissions require attendance. Operational RPCs also enforce the gate;
task ownership, delegation and review restrictions are checked by their existing commands.

After the regular cutoff, an approved overtime request covering the current instant permits a separate
check-in, ending no later than the approved interval. Friday and paid-holiday check-in
restrictions remain unchanged. Overtime sessions are linked to the request and excluded
from ordinary attendance credit in SQL, dashboard calculations and regular attendance exports.
The existing approved-overtime payroll entry remains the sole financial credit.

Read-only preview: `/card/action-access-preview` (development only). No production writes,
notifications or emails are made by the isolated PGlite tests or preview adapters.

Validation: `node --experimental-transform-types --import ./tests/helpers/register-ts.mjs --test tests/workforce-action-access.test.mjs`
