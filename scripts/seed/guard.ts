import type { env } from "@/env";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Seeded accounts have a public password and `--reset` deletes everything, so
 * both must only ever touch a development machine. The app URL also catches a
 * checkout on a server whose own database is local.
 */
export function isLocalDevelopment(
  config: Pick<
    typeof env,
    "NODE_ENV" | "DATABASE_URL" | "MINIO_HOST" | "NEURON_BASE_URL"
  >,
): boolean {
  const database = new URL(config.DATABASE_URL);
  return (
    config.NODE_ENV !== "production" &&
    // Some clients, including the one pg-boss uses, connect to this instead.
    !database.searchParams.has("host") &&
    [
      database.hostname,
      config.MINIO_HOST,
      new URL(config.NEURON_BASE_URL).hostname,
    ].every((host) => LOOPBACK_HOSTS.has(host))
  );
}
