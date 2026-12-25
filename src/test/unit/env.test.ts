import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    ["unedited", {}],
    [
      "on another loopback address",
      { NEURON_BASE_URL: "http://127.0.0.1:3001" },
    ],
  ])("accepts .env.example %s", async (_, override) => {
    for (const [name, value] of Object.entries(override)) {
      vi.stubEnv(name, value);
    }
    await expect(import("@/env")).resolves.toBeDefined();
  });

  it.each([
    [
      "the public example secret on a deployed app",
      { NEURON_BASE_URL: "https://neuron.test" },
    ],
    [
      "the public example secret on a host that only looks local",
      { NEURON_BASE_URL: "http://localhost.neuron.test" },
    ],
    [
      "the public example secret when only the auth URL is deployed",
      { BETTER_AUTH_URL: "https://neuron.test" },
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
