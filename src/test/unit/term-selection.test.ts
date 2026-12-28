import { describe, expect, it } from "vitest";
import { selectTerm } from "@/components/classes/list/utils/term-selection";

const next = { id: "next" };
const current = { id: "current-term" };
const previous = { id: "previous" };
const terms = [next, current, previous];

const select = (input: Partial<Parameters<typeof selectTerm>[0]>) =>
  selectTerm({
    requestedId: null,
    classTermId: undefined,
    terms,
    isFetchingTerms: false,
    currentTerm: current,
    isFetchingCurrentTerm: false,
    ...input,
  });

describe("classes page term selection", () => {
  it("follows the current term without pinning it in the URL", () => {
    expect(select({})).toEqual({ termId: current.id, param: null });
  });

  it("keeps a requested term that exists, even while the list refreshes", () => {
    expect(select({ requestedId: previous.id, isFetchingTerms: true })).toEqual(
      { termId: previous.id, param: previous.id },
    );
  });

  it("keeps showing the current term while it refetches", () => {
    expect(select({ isFetchingCurrentTerm: true })).toEqual({
      termId: current.id,
      param: null,
    });
  });

  it("clears an empty term from the URL", () => {
    expect(select({ requestedId: "" })).toEqual({
      termId: current.id,
      param: null,
    });
    expect(select({ requestedId: "", terms: [] })).toEqual({
      termId: null,
      param: null,
    });
  });

  it("falls back to the first term when there is no current term", () => {
    expect(select({ currentTerm: null })).toEqual({
      termId: next.id,
      param: null,
    });
  });

  describe("when the requested term is missing", () => {
    it("selects the current term and corrects the URL", () => {
      expect(select({ requestedId: "missing" })).toEqual({
        termId: current.id,
        param: current.id,
      });
    });

    it("waits for a refreshing list, which may include the term", () => {
      const input = { requestedId: "added", isFetchingTerms: true };
      expect(select(input)).toBeUndefined();
      expect(
        select({ requestedId: "added", terms: [{ id: "added" }, ...terms] }),
      ).toEqual({ termId: "added", param: "added" });
    });

    it("waits for the current term instead of settling on the first", () => {
      expect(
        select({
          requestedId: "missing",
          currentTerm: undefined,
          isFetchingCurrentTerm: true,
        }),
      ).toBeUndefined();
    });

    it("waits out a refetch rather than pin an outdated current term", () => {
      expect(
        select({ requestedId: "missing", isFetchingCurrentTerm: true }),
      ).toBeUndefined();
      expect(select({ requestedId: "missing", currentTerm: previous })).toEqual(
        { termId: previous.id, param: previous.id },
      );
    });

    it("clears the URL when there are no terms", () => {
      expect(
        select({ requestedId: "missing", terms: [], currentTerm: undefined }),
      ).toEqual({ termId: null, param: null });
    });
  });

  describe("after the selected term is deleted", () => {
    it("selects the current term", () => {
      expect(
        select({ requestedId: next.id, terms: [current, previous] }),
      ).toEqual({ termId: current.id, param: current.id });
    });

    it.each([current.id, null])(
      "ignores a cached current term that was the one deleted (URL: %s)",
      (requestedId) => {
        const remaining = { requestedId, terms: [next, previous] };
        expect(
          select({ ...remaining, isFetchingCurrentTerm: true }),
        ).toBeUndefined();
        expect(select({ ...remaining, currentTerm: next })).toEqual({
          termId: next.id,
          param: requestedId && next.id,
        });
      },
    );

    it.each([current.id, null])(
      "selects nothing once the last term is gone (URL: %s)",
      (requestedId) => {
        // The disabled current-term query keeps its last result.
        expect(select({ requestedId, terms: [] })).toEqual({
          termId: null,
          param: null,
        });
      },
    );

    it("waits for the list when the current term's refetch lands first", () => {
      expect(
        select({
          terms: [current],
          isFetchingTerms: true,
          currentTerm: null,
        }),
      ).toBeUndefined();
    });
  });

  describe("with a class open", () => {
    it.each([null, current.id, "missing"])(
      "switches to the class's term (URL: %s)",
      (requestedId) => {
        expect(select({ requestedId, classTermId: previous.id })).toEqual({
          termId: previous.id,
          param: previous.id,
        });
      },
    );

    it("leaves the URL alone when the class is in the selected term", () => {
      expect(select({ classTermId: current.id })).toEqual({
        termId: current.id,
        param: null,
      });
    });

    it("ignores a cached class whose term is gone", () => {
      expect(
        select({ requestedId: previous.id, classTermId: "deleted" }),
      ).toEqual({ termId: previous.id, param: previous.id });
    });
  });
});
