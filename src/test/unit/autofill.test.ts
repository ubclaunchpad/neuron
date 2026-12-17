import { describe, expect, it } from "vitest";
import { autofillProps } from "@/lib/autofill";

describe("autofillProps", () => {
  it("keeps fields with a real autocomplete token fillable", () => {
    expect(autofillProps("current-password")).toEqual({
      autoComplete: "current-password",
    });
  });

  it.each(["email", "tel"])(
    "keeps %s inputs without a token fillable",
    (type) => {
      expect(autofillProps(undefined, type)).toEqual({ autoComplete: type });
    },
  );

  it("lets an explicit off opt an email input out", () => {
    expect(autofillProps("off", "email")).toMatchObject({
      "data-1p-ignore": "true",
    });
  });

  it.each([undefined, "off"])(
    "marks %s fields as app data for password managers",
    (autoComplete) => {
      expect(autofillProps(autoComplete)).toMatchObject({
        autoComplete: "off",
        "data-1p-ignore": "true",
      });
    },
  );
});
