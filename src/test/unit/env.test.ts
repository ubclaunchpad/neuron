import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("env", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("SKIP_ENV_VALIDATION", "");
    for (const [name, value] of Object.entries(
      parse(readFileSync(".env.example")),
    )) {
      vi.stubEnv(name, value);
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("accepts .env.example unedited", async () => {
    await expect(import("@/env")).resolves.toBeDefined();
  });

  it.each([
    [
      "the public example secret on a deployed app",
      { NEURON_BASE_URL: "https://neuron.test" },
    ],
    ["a file URL without a scheme", { FILES_BASE_URL: "localhost:9000" }],
  ])("refuses %s", async (_, override) => {
    for (const [name, value] of Object.entries(override)) {
      vi.stubEnv(name, value);
    }
    await expect(import("@/env")).rejects.toThrow(
      "Invalid environment variables",
    );
  });
});
