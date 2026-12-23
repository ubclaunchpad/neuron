import { Temporal } from "@/lib/temporal";
import { z } from "zod";

export const TemporalInstant = z.custom<Temporal.Instant>(
  (val): val is Temporal.Instant => val instanceof Temporal.Instant,
  "Invalid Temporal.Instant",
);
