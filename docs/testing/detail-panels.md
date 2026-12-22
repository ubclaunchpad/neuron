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
  transform/filter, and access to toolbar actions. Scroll the detail body;
  its header stays pinned. On desktop, independently scroll and focus the page
  without dismissing details.
- On mobile, Tab and Shift+Tab must stay within the panel. Open a tooltip, menu,
  or confirmation and press Escape. Repeat with the shift cancellation form
  and its nested confirmation. Base UI owns focus behavior and restoration;
  there is no application-specific destination when a control disappears.
- Install the fixture in `navigation` mode before opening details. It delays
  detail responses and blocks all mutations. Once the initial detail loads:

  ```js
  globalThis.assertNavigation = detailFixture.captureNavigation("class");
  ```

  Use `"shift"` or `"request"` in the other contexts. Click Next and call
  `assertNavigation()` during the loading skeleton and after the record loads.
  Repeat with Previous and cached records. The assertion checks DOM identity
  for both navigation buttons and Close; replacement buttons fail the test.
  The shell should retain those controls through error/unavailable states too.
- Expand a description and scroll its body. Navigate to another record. Its
  expansion state and body scroll reset while navigation stays mounted.
- Exercise publication, cancellation and deletion using their fixture modes.
  Verify the resulting state and access to remaining actions. No specific
  focus destination is required when a control or its record disappears.
- Close ordinary details and open a detail deep link. Open/close the mobile
  navigation drawer afterward; its Sheet overlay must still work.

The unit suite uses Node and does not provide DOM/browser tests; this fixture
and procedure supplement it rather than claiming browser behavior is covered
by the unit suite. Volunteer-only action successes require a volunteer session.
