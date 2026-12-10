import { customType } from "drizzle-orm/pg-core";

/**
 * PostgreSQL `timestamp with time zone` mapped to Node.js 26 built-in `Temporal.Instant`.
 *
 * Use ``.default(sql`now()`)`` instead of `.defaultNow()` (which `customType` does not expose).
 */
export const instant = customType<{
  data: Temporal.Instant;
  driverData: Date | string;
}>({
  dataType() {
    return "timestamp with time zone";
  },
  fromDriver(value) {
    return typeof value === "string"
      ? Temporal.Instant.from(value)
      : value.toTemporalInstant();
  },
  toDriver(value) {
    return value.toString();
  },
});
