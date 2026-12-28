import { env } from "@/env";
import { NEURON_TIMEZONE } from "@/lib/constants";
import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Only a safe default for code that forgets to name a zone. Name one:
    // the scheduling zone for class times, the display zone for people.
    process.env.TZ = NEURON_TIMEZONE;

    Sentry.init({
      dsn: env.SENTRY_DSN,
      tracesSampleRate: 1.0,
      environment: env.NODE_ENV,
    });

    if (process.env.NEXT_PHASE === "phase-production-build") return;

    const { migrate } = await import("@/server/db/migrate");
    await migrate();

    const { getRootContainer } = await import("@/server/api/di-container");
    await getRootContainer().cradle.jobService.start();
  }
}
