# Schedule lifecycle

A draft schedule describes a plan. After publication, changing when a class meets has consequences
for individual shifts. Keep the [shift identities](./01_architecture.md#publication-and-identity)
that attendance, coverage and notifications already use.

## Drafts and publication

A weekday can be a schedule of its own. If a draft changes from Monday, Wednesday and Friday to
Tuesday and Thursday, remove the three old schedules and save the two new ones. Removing a draft
schedule also removes its staffing and holidays. There are no shifts to cancel or notices to send.
An unexpected draft with real shifts needs protection from timing changes, holiday edits and
cascading deletion. Its metadata and assignments can still be corrected.

[Publication](../../src/server/services/entity/classService.ts) resolves each missing bound from
the term independently. Validate the resulting pair both when editing the term and when publishing.
A schedule starting August 15 and inheriting August 31 becomes invalid if the term ends July 31.
The reverse problem occurs when a term starts after a custom end. A valid range with every
meeting excluded by holidays can still publish.

The [occurrence rules](../../src/server/services/entity/scheduleRule.ts) include both bounds and
exclude holidays from either calendar. Explicit dates are exactly the listed dates within those
bounds, counted once each. The yearly rule used to store them must never invent anniversaries.

## Checking an existing calendar

Before rollout, look for future meetings on a holiday or outside the schedule’s inclusive
bounds. Each missing bound inherits its own term date. Review any rows with an administrator
before making changes. Publishing again preserves existing shifts.

```sql
SELECT c.id AS class_id, s.id AS schedule_id, m.id AS shift_id, m.date
FROM shift m
JOIN schedule s ON s.id = m.schedule_id
JOIN course c ON c.id = s.course_id
JOIN term t ON t.id = c.term_id
WHERE c.published AND NOT m.canceled AND m.start_at > now()
  AND (
    m.date NOT BETWEEN coalesce(s.effective_start, t.start_date)
                   AND coalesce(s.effective_end, t.end_date)
    OR EXISTS (
      SELECT 1 FROM blackout b
      WHERE (b.term_id = t.id OR b.schedule_id = s.id)
        AND m.date BETWEEN b.starts_on AND b.ends_on
    )
  )
ORDER BY m.date, m.id;
```

Separately, a term start edited after publication may have shifted the pattern of a schedule
that repeats every few weeks. This second query lists candidates with an inherited start.
Include cancelled meetings when finding the first date because cancelling a meeting does
not move the following weeks. Published shifts keep their dates whatever the rule says, so these
rows only need a look if the weeks were never what the administrator intended.

```sql
SELECT s.id, t.start_date, min(m.date) AS first_meeting, s.rrule
FROM schedule s
JOIN course c ON c.id = s.course_id
JOIN term t ON t.id = c.term_id
JOIN shift m ON m.schedule_id = s.id
WHERE c.published AND s.effective_start IS NULL
  AND s.rrule LIKE '%FREQ=WEEKLY%'
  AND substring(s.rrule FROM 'INTERVAL=([0-9]+)')::integer > 1
GROUP BY s.id, t.start_date
HAVING bool_or(NOT m.canceled AND m.start_at > now());
```

### When time zone rules change

A shift keeps the instant it was published with. If a government changes its clocks afterwards,
new shifts follow the new rule and existing ones stay put, an hour from their schedule's wall time.
Explicit dates are stored as instants too. Reading a rule back
[compares each one with the start time](../../src/server/services/entity/scheduleRule.ts), so a class
near midnight stays on its planned day.

Agree on a correction with the program before moving any of them. Volunteers may have planned
around the time they were shown. Moving a start also affects reminders, coverage matching and
the notices people should receive, so a bare `UPDATE` is not enough.

### When the clocks change

In a zone that changes its clocks, one night a year skips an hour and another repeats one. A meeting
that starts or ends in that hour has no single instant, so drafts and published edits
[refuse it](../../src/server/services/entity/scheduleRule.ts) and name the day. A holiday on a
draft, or moving only the shifts after that day once published, lets the rest through. Extending a
term can bring such a night into a saved draft, which then fails to publish. Vancouver no longer changes its clocks.

## After publication

Publishing turns the plan into shifts. From then on only the shifts change, and a
[published schedule](../../src/server/services/entity/classService.ts) accepts three edits:

- **A new time.** Its upcoming shifts move, all of them or those after a date.
- **Cancelling what remains.** Its upcoming shifts are cancelled, from now on or after a date.
- **Staffing**, including the preferred count. See [staffing and history](#staffing-and-history).

The server refuses edits to its recurrence, time zone, date bounds and own holidays. To change those,
cancel the remaining shifts and add a schedule in the same save. The new one gets the staffing and
holidays entered for it. There is no reliable way to infer which weekday inherited which
volunteers.

We tried letting a schedule change its days by replacing it from an effective date, then by keeping
dated revisions of its rule. Both made admins reason about versions of a schedule, and both needed
rules for which cancelled dates carried over. Volunteers commit to a day of the week, so a new day
is a new commitment.

### Changing the time

A move changes a shift's start and end on the same day. Its ID, staff, coverage and check-ins stay.
Every live, unstarted shift after the chosen date gets the new time, so the latest edit wins over
one planned for later. Giving the later shifts the current time again undoes a planned change. A
time chosen for the shifts after a date is refused if they all run at it already, because it looks
like it delayed a planned change. Shifts someone cancelled keep the time they had.

Wall times and dates are in the schedule's own zone, like when it was published. Compare the new
time with each shift rather than with the stored rule. A schedule with a change planned for next
month already runs at two times. The rule takes the latest time, but it only shows when no live
shift is left to ask.

A covering volunteer stays on a moved shift. So does someone an early check-in kept there after they
left the schedule. Either gets a notice they can't opt out of, because no other email reaches them.
Nobody can undo accepted coverage in the app, so the review asks the admin to check with them.

An open coverage request stays open. Notices still queued for it take the new time, but volunteers
aren't invited again. Accepting one sends back the time the volunteer saw, and
[the server refuses](../../src/server/services/entity/coverageService.ts) if the shift has moved.

### Cancelling the rest

The chosen date is the last day to keep. Without one, every shift that hasn't started is cancelled.
As with a time change, it doesn't have to be a day the schedule meets. An optional reason is saved
on each shift and included in the emails, as it is when cancelling a single shift. `ended_from`
records the first date cancelled, which tells a stopped schedule from one that ran its course. A
schedule can stop again earlier, never later. Add a schedule for later meetings.

### Adding a schedule

A schedule added to a published class creates shifts at once. It starts today unless it has a later
start date or the term hasn't begun, and alternate weeks count from there. Duplicating an
every-other-week schedule sets a start date when the copy would otherwise land on the opposite
weeks. Dates in the past drop out. An addition with nothing left to schedule is refused.

Each of these edits shows a [review](../../src/server/services/entity/scheduleChanges.ts) of the
affected shifts, who is covering them and any early check-ins. For a cancellation it also mentions
the open requests it closes. It doesn't check whether a new time clashes with the covering
volunteer's other shifts. An admin can confirm the change even with activity. A new check-in or
handoff after the preview requires another review, and so does publishing or hiding the term, which
decides who gets an email. A moved shift must still start in the future.

## Cancellations and holidays

[Cancellation](../../src/server/services/entity/shiftService.ts) keeps the meeting and its
attendance, including early check-ins. It changes open and resolved coverage to `cancelled`,
preserves the requester and any covering volunteer, and increments the request version.
The shift lock covers these changes and their notification jobs in one transaction.
Withdrawn requests stay withdrawn. If a volunteer withdrew a request and tried again, show
the cancelled request ahead of the earlier withdrawal.

[Term dates](../../src/server/services/entity/termService.ts) are fixed once any class in the
term is published, even when the term is hidden. Term holidays remain editable. Adding
or extending one cancels affected future shifts and leaves started shifts intact. Removing
a holiday never backfills a published schedule or reverses a cancellation. New schedules and
future publications use the current calendar. A schedule's own holidays settle when it is published.

## Staffing and history

Metadata, staffing and preferred counts can change without touching recurrence or times.
Compare the meaning of a submitted rule. Reordering explicit dates or resubmitting an unchanged
time isn't a change.

A schedule holds the current staff. [Each shift](../../src/server/db/schema/shift.ts) keeps its own
copy of the volunteers and instructors planned for it. We chose this over effective dates on
assignments because published shifts are already rows with their own exceptions.

[A staffing edit](../../src/server/services/entity/shiftService.ts) updates the shifts that have yet
to start when it saves, and emails the affected volunteers.

- **Started and cancelled shifts** keep the staff they had.
- **Early attendance** keeps a removed volunteer on that shift only.
- **Accepted coverage** stands, even if the requester leaves or returns.
- **Open coverage requests** are withdrawn when the requester leaves. The edit may already have
  replaced them.
- **Deleting an instructor** is refused once one of their shifts has started or been cancelled,
  because it would erase them from it. Deactivate the account instead.
- **Cancelling in the same save** happens first, so those shifts keep the old staff.

The [effective roster](../../src/server/services/entity/shiftQueries.ts) is the planned volunteers
with accepted coverage applied. Access, check-in, shift notices and coverage conflicts use it.
Class notices, assignment emails and invitations to cover follow the schedule's current staff.

Staffing history from before migration `0017` is lost. Its
[backfill](../../src/server/db/migrations/0017_shift_staffing.sql) copies current staff to every
existing shift, adds volunteers whose attendance shows they were there, and withdraws open requests
on upcoming shifts from people who had left. Stop the old server first. Its saves would leave shifts
without staff or deadlock with the migration. Rolling the app back leaves the same gap.

When a visible schedule changes its time, the volunteers and instructors who stay on it get one
email with the new time and its first day. Someone added in the same save gets a single email about
all their shifts, which already has the new time. Adding an instructor without changing the time
sends nothing.

Adding a visible schedule emails its instructors and volunteers. See the
[delivery tests](../../src/test/integration/schedule-assignment-notification-job.test.ts).

Cancelling the rest of a schedule sends its staff and admins one summary per schedule. It names the
schedule, since a class can have several. Stopping Monday, Wednesday and Friday can produce three
summaries even if twelve meetings are cancelled.
Each cancelled meeting with coverage or early attendance also sends a date-specific notice to its
participants. This reaches both sides of a handoff even when the substitute has no schedule
assignment. Direct participants always get email. Admins monitoring other people's schedules can
opt out.
Holidays and manual cancellations keep individual shift notices.
A hidden term creates no cancellation notices, including when the same save publishes it. See the
[delivery checks](./01_architecture.md#work-after-commit).

Published classes and terms containing them retain their history. Cancel remaining shifts to stop
future meetings or unpublish a term to hide it. See the [lifecycle tests](../../src/test/integration/effective-schedules.test.ts)
for boundary cases and the [transaction rules](./01_architecture.md#lock-order-and-activity) for
concurrent edits.
