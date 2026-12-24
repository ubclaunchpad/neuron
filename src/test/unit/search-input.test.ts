import { describe, expect, it } from "vitest";
import {
  applyLocalSearchInput,
  clearSearchState,
  createSearchInputState,
  markSearchPublished,
  reconcileExternalQuery,
} from "@/components/ui/search-input";

describe("SearchInput state synchronization", () => {
  it("handles rapid a -> b -> a external URL navigation without scheduling stale publishes", () => {
    let state = createSearchInputState("a");

    // External navigation to "b"
    state = reconcileExternalQuery(state, "b");
    expect(state).toEqual({
      syncedQuery: "b",
      draft: "b",
      isDirty: false,
      pendingPublished: [],
    });

    // Rapid external navigation back to "a" within debounce window
    state = reconcileExternalQuery(state, "a");
    expect(state).toEqual({
      syncedQuery: "a",
      draft: "a",
      isDirty: false,
      pendingPublished: [],
    });
  });

  it("preserves keystrokes typed while async URL state acknowledges a published value", () => {
    let state = createSearchInputState("");

    // User types "y" and debounce publishes it
    state = applyLocalSearchInput(state, "y");
    expect(state.isDirty).toBe(true);
    state = markSearchPublished(state, "y");
    expect(state.isDirty).toBe(false);
    expect(state.pendingPublished).toEqual(["y"]);

    // User types "o" before URL echoes "y"
    state = applyLocalSearchInput(state, "yo");
    expect(state.draft).toBe("yo");
    expect(state.isDirty).toBe(true);

    // URL echoes "y" -> must not wipe "o"
    state = reconcileExternalQuery(state, "y");
    expect(state).toEqual({
      syncedQuery: "y",
      draft: "yo",
      isDirty: true,
      pendingPublished: [],
    });
  });

  it("cancels pending local edits when external navigation arrives", () => {
    let state = createSearchInputState("initial");
    state = applyLocalSearchInput(state, "typing");
    expect(state.isDirty).toBe(true);

    state = reconcileExternalQuery(state, "navigated");
    expect(state).toEqual({
      syncedQuery: "navigated",
      draft: "navigated",
      isDirty: false,
      pendingPublished: [],
    });
  });

  it("clears immediately and only publishes when committed query is non-empty", () => {
    // Clearing before first publish skips redundant onQueryChange("")
    let uncommitted = createSearchInputState("");
    uncommitted = applyLocalSearchInput(uncommitted, "abc");
    const firstClear = clearSearchState(uncommitted);
    expect(firstClear.shouldPublish).toBe(false);
    expect(firstClear.state.draft).toBe("");
    expect(firstClear.state.isDirty).toBe(false);

    // Clearing after a synced query publishes "" and tracks acknowledgment
    const committed = createSearchInputState("yoga");
    const secondClear = clearSearchState(committed);
    expect(secondClear.shouldPublish).toBe(true);
    expect(secondClear.state.draft).toBe("");
    expect(secondClear.state.isDirty).toBe(false);
    expect(secondClear.state.pendingPublished).toEqual([""]);

    const afterAck = reconcileExternalQuery(secondClear.state, "");
    expect(afterAck.syncedQuery).toBe("");
    expect(afterAck.pendingPublished).toEqual([]);
  });
});
