# Detail panel browser regression

Use a separate frontend with the demo environment and its own runtime base URL.
Do not use integration tests or real mutations to exercise these surfaces.

Before the Base UI change, the class aside measured 448 px on desktop and 390 px
at a 390 px viewport. Expanded navigation left a 624 px page at 1280 px; collapsed
navigation left 776 px. The page reflowed through margin, with no background
filter or transform. Mobile used a manual Tab loop and inert siblings. Escape
closed the confirmation before the aside. The navigation drawer used Sheet's
normal tinted overlay. These observations were recorded before editing source.

## Safe response fixtures

Evaluate [detail-panel-fixture.mjs](../../src/test/browser/detail-panel-fixture.mjs)
in the browser (omit its `export` keyword when pasting into the console), then:

```js
globalThis.detailFixture = installDetailPanelFixture("cancel");
```

Install after page navigation and after source edits settle. A reload removes
console fixtures. Confirm through `detailFixture.confirm(selector)` in the same
evaluation that checks `globalThis.detailFixture` exists. This makes a missing
fixture fail before the confirmation is clicked. The fixture blocks unexpected
mutations and synthesizes successful responses for the selected operation.
Read responses still use seeded data. Reload between modes.

## Scenarios

Repeat class, shift and coverage details at desktop width with expanded and
collapsed navigation, then at 390 px. Allow the 200 ms slide transition to finish
before measuring. Check the page with the aside closed as well.

- Check fixed edge position, unchanged page reflow, no backdrop or background
  transform/filter, and access to every toolbar action. Scroll the detail body;
  its header stays pinned. On desktop, independently scroll and focus the page
  without dismissing details.
- On mobile, Tab and Shift+Tab must wrap within the panel. Open a tooltip, menu,
  or confirmation and press Escape: close the top interaction before details.
  Repeat with the shift cancellation form and its nested confirmation.
- Navigate previous/next through delayed detail responses. Focus stays on the
  surviving panel during the skeleton and returns to the same direction when
  details load, or the available direction/Close at an endpoint.
- In `publish` mode, publish a class with schedules. Its controls disappear;
  focus remains in details. `detailFixture.assertFocus("page-aside")` checks it.
- In `cancel` mode, open a shift cancellation form and its confirmation. Confirm
  with `[data-slot="alert-dialog-action"]`. After the refreshed cancellation
  removes its original control, `detailFixture.assertFocus("Close aside")`
  must pass. Cancelling the form instead restores its original trigger.
- In `delete` mode, delete a class. Confirm with
  `[role="alertdialog"] button:last-child`. The fixture empties the list to
  remove the opener and replace the create control with the empty-state action.
  `detailFixture.assertFocus("page-header-title")` must pass after closing.
- Close ordinary details and confirm focus returns to the original row. Open a
  detail deep link without a row opener and confirm the page heading receives
  focus on close. Open/close the mobile navigation drawer afterward; its Sheet
  overlay and focus behavior must still work.

The refactor was checked with the seeded admin session in all three contexts,
including fixture cancellation, deletion, publication and delayed navigation.
Volunteer-only take-shift/request-coverage successes still need a volunteer
session check. The unit suite uses Node and does not provide DOM/browser tests;
this fixture and procedure supplement it rather than claiming browser behavior
is covered by the unit suite.
