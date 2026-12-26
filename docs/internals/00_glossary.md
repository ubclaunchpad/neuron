# Glossary

Shared terms in Neuron. See [architecture](./01_architecture.md) for ownership and
[schedule lifecycle](./02_schedule-lifecycle.md) for the rules that govern changes.

## Classes and calendars

| Term       | Meaning                                                                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Term       | A calendar shared by a group of classes. It supplies default dates, holidays and a visibility setting.                                    |
| Class      | The activity people attend. The database calls it a `course`. A class can have several schedules.                                         |
| Schedule   | One meeting pattern, its wall times, date bounds, holidays and staffing. A Monday and Wednesday class can have two schedules.             |
| Occurrence | One meeting produced by applying a schedule's rule, bounds and exclusions to a local date.                                                |
| Shift      | The stored meeting with its own ID and start and end instants. Attendance, coverage and cancellation refer to this ID.                    |
| Holiday    | An inclusive range of dates excluded for one schedule or a whole term, matched against each meeting's local date. Stored as a `blackout`. |
| Local date | A calendar day in the scheduling zone, or a meeting's day in its schedule zone.                                                           |
| Wall time  | The time on the local clock, such as 10 AM. Its UTC offset depends on the date.                                                           |
| Instant    | A point in time. Neuron compares instants to decide whether a shift has started.                                                          |

## Time zones

| Term            | Meaning                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Scheduling zone | The program's [time zone](../../src/lib/constants.ts), America/Vancouver. Availability and the program's day are written in it. |
| Schedule zone   | The zone one schedule's wall times are in. It defaults to the display zone of whoever adds the schedule.                        |
| Display zone    | The time zone one person sees times in: the one they saved, otherwise their browser's.                                          |

## Publication and changes

| Term                 | Meaning                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| Draft class          | An editable plan awaiting publication.                                                                         |
| Class publication    | The operation that turns eligible occurrences into shifts.                                                     |
| Term publication     | The setting that makes a term visible to volunteers and instructors.                                           |
| Effective date       | The first local day affected by a replacement, ending or addition in a published class edit.                   |
| Successor            | A new schedule that takes over from a particular schedule on the effective date.                               |
| Independent schedule | An additional meeting pattern with its own staffing and history, even if its times match another schedule.     |
| Recurrence anchor    | The date from which an interval is counted. An every-other-week rule can keep its anchor across a time change. |
| Revision             | The saved version of a class or term that an editor started from.                                              |
| Shift impact         | The shifts a proposed edit would cancel, create or keep cancelled.                                             |

## Staffing and delivery

| Term                      | Meaning                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Assignment                | A volunteer or instructor attached to a schedule, and to each of its shifts that had yet to start.                                                                             |
| Preferred volunteer count | The staffing target for a schedule. Actual assignments can differ.                                                                                                             |
| Coverage request          | A volunteer's request for someone else to take a particular shift.                                                                                                             |
| Availability              | A volunteer's answer for one term: weekly times and an optional hours limit. No answer means they haven't replied yet; an empty week means they aren't volunteering that term. |
| Cancelled coverage        | A request or accepted handoff closed because the shift was cancelled. Both people stay on record.                                                                              |
| Effective roster          | The volunteers responsible for a shift after applying resolved coverage to the volunteers planned for it.                                                                      |
| Cancellation              | A recorded change to a shift that keeps its identity, reason and history.                                                                                                      |
| Fan-out                   | The step that turns one notification event into work for individual recipients.                                                                                                |
| Rolling horizon           | A moving time window for finding shifts that need reminders or checks for missing attendance.                                                                                  |
