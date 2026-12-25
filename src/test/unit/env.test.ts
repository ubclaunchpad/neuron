import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deployed = {
  NEURON_BASE_URL: "https://neuron.test",
  BETTER_AUTH_URL: "https://neuron.test",
};

function loadEnv(override: Record<string, string>) {
  for (const [name, value] of Object.entries(override)) vi.stubEnv(name, value);
  return import("@/env");
}

describe("env", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Vitest sets every required variable, which would hide missing ones.
    for (const name of Object.keys(process.env)) vi.stubEnv(name, undefined);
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

  it.each([
    ["the unedited .env.example", {}],
    ["another loopback address", { NEURON_BASE_URL: "http://127.0.0.1:3001" }],
    [
      "a deployed app with its own secret",
      { ...deployed, BETTER_AUTH_SECRET: "a".repeat(32) },
    ],
  ])("accepts %s", async (_, override) => {
    await expect(loadEnv(override)).resolves.toBeDefined();
  });

  it.each([
    ["the example secret on a deployed app", "BETTER_AUTH_SECRET", deployed],
    [
      "the example secret on a host that only looks local",
      "BETTER_AUTH_SECRET",
      { NEURON_BASE_URL: "http://localhost.neuron.test" },
    ],
    [
      "the example secret when only the auth URL is deployed",
      "BETTER_AUTH_SECRET",
      { BETTER_AUTH_URL: deployed.BETTER_AUTH_URL },
    ],
    [
      "a file URL without a scheme",
      "FILES_BASE_URL",
      { FILES_BASE_URL: "localhost:9000" },
    ],
    [
      "an app URL without a scheme",
      "NEURON_BASE_URL",
      { NEURON_BASE_URL: "localhost:3001" },
    ],
  ])("refuses %s", async (_, variable, override) => {
    await expect(loadEnv(override)).rejects.toThrow(
      "Invalid environment variables",
    );
    expect(
      inspect(vi.mocked(console.error).mock.calls, { depth: 6 }),
    ).toContain(variable);
  });
});
