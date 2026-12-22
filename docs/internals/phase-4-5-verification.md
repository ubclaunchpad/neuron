# Phase 4.5 verification

Base: `refactor/shared-detail-asides` at `b1242228`. Review scope is the diff
against that branch, preserving Phase 4.1. No server permissions, check-in
windows, mutation invalidations, or aside lifecycle logic changed.

## Design decisions

- Schedule and coverage cards respond to available container width, including
  dashboard columns and open detail panels. Narrow rows stack time above content;
  class titles can use two lines. Day groups use the page gutter once.
- Check-in shares one mutation across dashboard, schedule and aside.
  Compact status badges distinguish completed attendance from an upcoming window.
  The dashboard uses a full-surface blue action that transitions to a soft green
  checked-in tile. It retains timing and coverage guidance, links to shift
  details, and puts check-in before the lists on smaller screens. Tablet cards
  stack rather than squeezing two columns beside navigation.
- Shared buttons and toggles provide 44px minimum coarse-pointer targets. Tables
  expose a named, focusable scroll region and highlight rows containing focus.
- Member rows put status and actions below identity when space is limited. Search
  and toolbar actions wrap, and member action menus include the member's name.
- Dashboard and coverage query errors offer a shared retry state. Coverage queries
  with inline errors suppress duplicate global error toasts.

## Browser verification

Used the running Next development server and shared browser tools with the local
services from the existing development environment. Environment values were not
printed or committed. The browser had an existing admin session; a separate
incognito session used a disposable volunteer, schedule and two shifts.

- Dashboard and schedule detail layout checked at widths 320, 390, 768, 1024,
  1440 and 1920px. Document scroll width did not exceed viewport width. Detail
  headers did not overflow; mobile details used the slide-over and wider details
  used the complementary panel.
- Checked expanded and collapsed desktop navigation, mobile drawer opening and
  Escape dismissal, detail panel open/closed, next-shift navigation, and mobile
  focus returning to the surviving aside after a mutation removes its trigger.
- At 320px, checked coverage rows, wrapped coverage tabs, filter chooser,
  take-shift confirmation and its disabled confirm action before acknowledgement.
  Cancelled that confirmation; did not take an existing volunteer's real shift.
- At 320px, checked member identities and actions, empty search results, clearing
  search and focus returning to the input.

Real server state changes on disposable fixtures: check-in, coverage request,
and confirmed withdrawal. Check-in refreshed dashboard status, upcoming row and
schedule details without a page reload. Withdrawal restored the request action
and updated the timeline. Disposable fixture records were removed after testing.

Simulated conditions: delayed the real check-in request by 1.5 seconds to inspect
its disabled button, spinner and “Checking in…” label. Injected a browser fetch
failure for coverage queries to inspect the inline retry state, then restored
fetch and retried successfully. These were browser-only simulations, not service
outages. No simulated mutation was counted as a real server state change.

## Checks and limits

Required checks: Next route type generation, lint, TypeScript, Drizzle migration
check, formatting, UTC unit tests and production build. Lint retains seven
pre-existing warnings; the warning budget and legacy allowlist are unchanged.
Unit suite: 26 files, 291 tests passed.

Browser resizing changes CSS viewport size, not device hardware or user agent.
Physical touch devices, coarse-pointer media behavior, screen-reader output and
other browser engines were not exercised. Table scrolling was reviewed in source;
no feature with a populated wide table was available in the inspected screens.
Integration tests were not run because they reset a dedicated test database.
Real late/absent/excused attendance, server outages, and take-shift submission
were not exercised; existing eligibility/status unit tests passed.

## Full-surface check-in and Cover refinement

Coverage entry actions now use the shared outlined “+ Cover” button across
lists, dashboard and asides; the confirmation uses the same treatment and keeps
both required acknowledgements.

A real local check-in confirmed the full-surface tile's blue-to-green transition,
icon pulse and checkmark drawing. The focused button survived success, and
repeated pointer/Enter activation after success issued no duplicate requests.
The mutation response drives success while related query invalidations finish.
Loading a previously checked-in shift does not replay the celebration.

A simulated connection failure left the tile actionable with “Try again”; the
subsequent real request succeeded. An added 1.1-second browser delay made the
pending state visible in the recording. Verified the tile and document did not
overflow at 320, 390, 768, 1024, 1440 and 1920px. Motion uses reduced-motion media
variants; the browser's reduced-motion preference itself was not emulated.
