import { describe, expect, it } from "vitest";
import { isLocalDevelopment } from "../../../scripts/seed/guard";

const local = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://postgres:password@localhost:5432/neuron",
  MINIO_HOST: "localhost",
  NEURON_BASE_URL: "http://localhost:3000",
} as const;

describe("isLocalDevelopment", () => {
  it.each([
    ["the default environment", {}],
    ["loopback addresses", { DATABASE_URL: "postgresql://u:p@127.0.0.1/n" }],
    ["IPv6 loopback", { DATABASE_URL: "postgresql://u:p@[::1]:5432/n" }],
  ])("accepts %s", (_, override) => {
    expect(isLocalDevelopment({ ...local, ...override })).toBe(true);
  });

  it.each([
    ["production mode", { NODE_ENV: "production" as const }],
    ["a remote database", { DATABASE_URL: "postgresql://u:p@db.test/n" }],
    [
      "a host parameter that overrides the address",
      { DATABASE_URL: "postgresql://u:p@localhost/n?host=db.test" },
    ],
    [
      "several database hosts",
      { DATABASE_URL: "postgresql://u:p@localhost,db.test/n" },
    ],
    ["remote storage", { MINIO_HOST: "files.test" }],
    ["a deployed app", { NEURON_BASE_URL: "https://neuron.test" }],
  ])("refuses %s", (_, override) => {
    expect(isLocalDevelopment({ ...local, ...override })).toBe(false);
  });
});
