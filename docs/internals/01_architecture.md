# Architecture

Neuron stores the plan for a class separately from the shifts people work. A schedule can explain
why a meeting was planned, but only the stored shift can tell a calendar, a coverage request or a
reminder worker whether that meeting still takes place. Regenerating a published calendar from
today's rules would lose manual cancellations and could detach attendance from its history.

## Class and shift visibility

Class lists, selectors, direct links, shifts, coverage requests, attendance alerts,
coverage schedule-conflict checks, and direct shift/coverage mutations require both a
published class and a published term, keeping legacy drafts with stored shifts hidden
from non-editors and live operational views. Class editors can read drafts and schedule
volunteer assignments, including ended schedules. Viewing hidden terms requires the
separate `terms:view-unpublished` permission.

Assigned instructors receive shift volunteer contacts from shift details, and volunteers
receive shift volunteer contacts from shift and coverage details only when they are on that
shift's [effective roster](./02_schedule-lifecycle.md#staffing-and-history). Leaving a
schedule keeps past shifts readable, and joining one doesn't open them. Unrelated viewers receive an omitted roster (`undefined`)
rather than an empty list; when browsing open coverage they see the requester's display
identity without email alongside the shift details. Replaced volunteers receive an omitted
shift roster while retaining their own coverage handoff details. Administrators can view all
shift rosters.

## Ownership boundaries

- **Web UI.** Next.js routes gate access to pages. The [class editor](../../src/components/classes/edit/class-edit-view.tsx)
  and [term editor](../../src/components/classes/list/content/term-form/term-form-dialog.tsx)
  own unsaved input and the revision it came from. They ask the server for the consequences of a
  change. See [Web UI](./03_web-ui.md#editing-and-review).
- **Contracts and permissions.** [Zod schemas](../../src/models/api) validate inputs at the tRPC
  boundary. The [class router](../../src/server/api/routers/class-router.ts) and
  [term router](../../src/server/api/routers/term-router.ts) authorize previews and writes.
  Combining a term edit with publication also requires permission to publish, even at preview.
- **Domain services.** [ClassService](../../src/server/services/entity/classService.ts) owns
  schedules, staffing and class publication. [TermService](../../src/server/services/entity/termService.ts)
  owns the shared calendar. Both use [ShiftService](../../src/server/services/entity/shiftService.ts)
  to move or cancel shifts. An automatic cancellation records the same history and notification
  intent as a manual one.
- **PostgreSQL and workers.** Drizzle transactions commit domain changes and the work they
  require. [JobService](../../src/server/services/jobService.ts) gives pg-boss the caller's
  transaction. Workers pick up the jobs after commit.

## Publication and identity

Publishing a class materializes its shifts. Publishing a term changes visibility. Hiding a term
leaves every published class and its shifts intact. This distinction matters when deciding whether
an administrator can still change term dates or delete a class.

The [shift key](../../src/server/db/schema/shift.ts) is the schedule ID and local date, including
cancelled rows. Repeating publication keeps an existing shift ID. A class and start time cannot
identify a retry because two independent schedules may deliberately meet at the same time.
A published schedule can change its time but never its days, so the date in the key stays put.
See [schedule lifecycle](./02_schedule-lifecycle.md#after-publication).

## Review and commit

A preview runs the same planning code as a save. It makes no writes and releases its locks before
the editor shows the result. Two things can change while the review is open.

- **The plan changed.** The class or term revision identifies the editor's starting point. The
  server requires it to change a published class's shifts. Without it, retrying an addition could
  create a second schedule.
- **The shifts changed.** A manual cancellation can leave the class revision untouched. The server
  recomputes the [shift impact](../../src/server/services/entity/scheduleChanges.ts) under lock. An
  edit that moves, creates or cancels shifts requires a matching preview, including which shifts, their new
  times, coverage versions, attendance and whether people get an email. The editors wait for a
  fresh read before capturing their starting revision. Later background refreshes leave unsaved
  edits intact.

Deploy the review requirement with both editors. Even adding a holiday can cancel a shift.
An older editor cannot submit the review for that cancellation. Reload an open editor after
deployment before making those changes.

Update the [assignment workers](../../src/server/jobs/definitions/notify-schedule-assignment.job.ts)
before enabling the new editors. Older workers reject schedule changes and instructor jobs. Update
the [notification](../../src/server/jobs/definitions/process-notification.job.ts) and
[email](../../src/server/jobs/definitions/send-email.job.ts) workers with them. Older ones don't know
about moved shifts and drop those notices.
Before rolling back, pause new edits and let the compatible workers finish queued assignments
and retries. Check failed jobs too. An email about a time change may be a volunteer’s only notice.

Reminders are recorded by shift and start time. Someone reminded in the hour before this deploy can
get that reminder once more. A page left open through it must be reloaded before covering a shift.

Migrations `0015` to `0019` ship in one release. `0019` drops two schedule columns that `0015` added,
so no released server reads them or queued a job that depends on them. An unreleased build between
the two does. Stop it before migrating, and don't roll back to it.

The browser client drops empty arrays from every request. Give a list in an input a default, or
let `null` mean empty when leaving it out means “unchanged”.

The server checks schedule and holiday IDs against the owning class or term. If the same ID
appears in both the edits and deletions, reject the whole request. Applying the operations in
array order would make the result depend on how the client assembled the request.

A published class edit commits its moved, cancelled and new shifts with its assignments. The
term editor also saves and publishes a term in one transaction.
[Saving a draft class and publishing it](../../src/components/classes/edit/hooks/use-class-upsert.ts)
are separate requests. If publication fails after the draft saves, reopen that draft to retry.
Bulk publication also commits per class, so one failed class can be retried without replaying
successful ones.

## Lock order and activity

Class operations lock the term for sharing before locking the class for update. Term edits and
deletion take an exclusive row lock on the term. This lets different classes publish concurrently
while keeping each publication on one calendar. [Assignment delivery](../../src/server/services/entity/classQueries.ts)
takes shared locks in the same parent order before reading the schedule.

Lock affected shifts in ID order within each time change, cancellation or staffing edit. Read attendance and
coverage in a fresh statement after acquiring those locks. A check-in can commit while the edit
waits, and a join taken before the wait can miss that activity. The
concurrency tests for [schedules](../../src/test/integration/effective-schedules.test.ts) and
[staffing](../../src/test/integration/shift-staffing.test.ts) pause one transaction inside the
operation and verify where the other connection blocks.

## Work after commit

A successful save means the required jobs were recorded. Email delivery and file deletion can
still be pending. Enqueue failures roll back with the edit, including jobs already written in the
transaction. The [delivery tests](../../src/test/integration/durable-domain-events.test.ts)
exercise this boundary with pg-boss.

- The [reminder scan](../../src/server/jobs/definitions/enqueue-shift-notification-checks.job.ts)
  looks ahead over a rolling horizon. A cancellation can occur after the scan, after fan-out or
  before an email retry. [Delivery policies](../../src/server/notifications/delivery-policies.ts)
  suppress reminders for cancelled shifts. Before sending email, they also check that the
  recipient still belongs to the effective roster. A reminder belongs to a start time, so a shift
  that moves gets another one and the old one is dropped.
- The [assignment worker](../../src/server/jobs/definitions/notify-schedule-assignment.job.ts)
  checks publication, membership and recipient status again. It describes the unstarted, live
  shifts as they are then, with a line for each stretch at one time. Release database locks before
  contacting the mail server.
- A class image can still be in use elsewhere. The [cleanup worker](../../src/server/jobs/definitions/delete-image.job.ts)
  checks class and user references again before deleting the old file.

## Time zones

The program owns the scheduling zone, [America/Vancouver](../../src/lib/constants.ts). Weekly
availability is written in it. Nobody can change it from settings.

Term and holiday dates are calendar dates without a zone. They're matched against each meeting's
local date in its schedule's zone, so a holiday on January 25 cancels the January 25 meeting of a
Tokyo class, even though that meeting is on January 24 in Vancouver.

Each schedule has its own zone, stored as the `TZID` of its rule. Its wall times and its meetings'
local dates are in that zone, so a class taught from Toronto can meet at 6 PM Toronto time all
year. "Today" for a new schedule's first shift or a cancellation is read there too. The schedule
form defaults to the display zone of the person adding it. Schedules from before this field existed
were all saved in the scheduling zone. Changing a schedule's zone could put a meeting on another
day, so publishing settles it along with the days.

Each person has a display zone: the one saved in their profile, otherwise their browser's. It
decides how an instant looks and which day a shift is grouped under. It never decides what gets
stored. See [Web UI](./03_web-ui.md#dates-and-time-zones) for how components read it.

- **Convert in Node, never in SQL.** Node and PostgreSQL carry separate copies of the time zone
  rules. British Columbia stopped changing its clocks in 2026, and a database image that predates
  the change still puts a Vancouver winter class an hour early. Filter by a shift's local time after
  loading it, as [coverage matching](../../src/server/services/entity/coverageService.ts) does.
- **Availability means Vancouver time.** Someone who enters Monday 10 AM while in Toronto is
  available at 10 AM in Vancouver. Converting would move every volunteer's week whenever they
  travelled. Coverage matching reads each shift's instant in Vancouver, whatever its schedule's
  zone. The form and the members export name the zone.
- **Email has no browser to ask.** It uses the saved zone, otherwise the scheduling zone, and
  always names the one it used. Notification jobs carry the shift's instant. The
  [registry](../../src/server/notifications/registry.ts) turns it into text for each recipient, and
  the [email worker](../../src/server/jobs/definitions/send-email.job.ts) reads their zone again
  before sending. In-app notifications keep the text they were created with. Jobs also carry the
  text the previous release reads, for an old server still running during a deploy or rollback.
- **Schedule and assignment text stays in the schedule's zone.** It describes a recurring wall
  time, which has no single equivalent in a zone that changes its clocks. Class screens name the
  zone when it differs from the viewer's, and shift details add the class's own time.
- **The admin dashboard shows the program's day.** Its cards query today in Vancouver and format
  the times in the admin's display zone. An admin elsewhere sees that date and zone instead of
  "today".

A browser also has its own rules. An out-of-date one can show a Vancouver time an hour off even
when the server is right. The fix is a browser or system update.

See [time zone data](../operations/development.md#time-zone-data) for keeping Node current.

## Reading the schedule

A published schedule [describes itself from its live shifts](../../src/server/services/entity/scheduleEdit.ts).
It shows the time of its next shift, or of its last one when none are left. A time change planned
for later stays out of lists until it starts, and only the editor mentions it. A schedule shows a
last day only when someone cancelled the rest. Explicit dates list the shifts still live.

The [class list](../../src/models/class.ts) omits schedules with no shift from today on. A
published class with none left shows “No upcoming schedules”. Class details fall back to ended
schedules when nothing else is left. The editor lists them read-only.
[Coverage eligibility](../../src/server/services/entity/coverageQueries.ts) and class
notifications also skip them.

The [list query](../../src/server/services/entity/classService.ts) skips staffing and holiday
details. One more query reads the date and times of every live shift in the listed schedules, and
only the summary leaves the server. It converts those instants [in Node](#time-zones).

Filter out cancelled shifts in [schedule windows](../../src/server/services/entity/shiftService.ts)
and [coverage lists](../../src/server/services/entity/coverageService.ts) before pagination.
The calendar and dashboard then show only meetings that take place. Direct lookups still resolve
historical links. Both the requester and the covering volunteer can see who cancelled their
meeting and why, even after the handoff closes.
[Class saves](../../src/components/classes/use-refresh-class-queries.ts) and
[term saves](../../src/components/classes/list/content/term-form/term-form-provider.tsx)
refresh class, term, shift and coverage queries. The calendar also caches months under
`shift-range` outside tRPC. Invalidating only the router leaves those months stale.
[Month cursors](../../src/lib/shift-months.ts) are Vancouver months in both the browser and the
server. Resolving either side in UTC or the browser's time zone drops evening shifts at month end.

See the [glossary](./00_glossary.md) for shared terms and the [repository guide](../../AGENTS.md#verifying)
for verification.
