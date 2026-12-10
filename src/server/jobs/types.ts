import type { WorkOptions } from "pg-boss";
import type { Transaction } from "@/server/db";
import type { NeuronContainer, NeuronCradle } from "@/server/api/di-container";

export type JobName = `jobs.${string}`;

export interface JobRetryOptions {
  retryLimit?: number;
  retryDelay?: number;
  retryBackoff?: boolean;
}

interface SharedJobOptions extends JobRetryOptions {
  singletonKey?: string;
  singletonSeconds?: number;
  singletonMinutes?: number;
  singletonHours?: number;
  singletonDays?: number;
  expireInSeconds?: number;
}

type OneOffJobOptions = SharedJobOptions & {
  cron?: never;
  correlationId?: never;
  startAt?: never;
  endAt?: never;
  tz?: never;
  /** Insert the job in the caller's PostgreSQL transaction. */
  transaction?: Transaction;
  /** Any supplied key, including an empty string, maps to a stable job ID while pg-boss retains it. */
  idempotencyKey?: string;
} & (
    | { runAt: Temporal.Instant; startAfter?: never }
    | { runAt?: never; startAfter?: Temporal.Instant | Temporal.Duration }
  );

type RecurringJobOptions = SharedJobOptions & {
  cron: string;
  // Logical identifier used to target specific schedule instances.
  correlationId?: string;
  startAt?: Temporal.Instant;
  endAt?: Temporal.Instant;
  tz?: string;
  runAt?: never;
  startAfter?: never;
  transaction?: never;
  idempotencyKey?: never;
};

export type RunJobOptions = OneOffJobOptions | RecurringJobOptions;

/** Options forwarded verbatim to `PgBoss.work`. */
export type WorkRegistrationOptions = WorkOptions;

export interface JobRuntimeContext {
  container: NeuronContainer;
  cradle: NeuronCradle;
}

type StartupRecurringOptions = Omit<RecurringJobOptions, "cron">;
type StartupOneOffOptions = Omit<OneOffJobOptions, "runAt" | "transaction"> & {
  runAt?: never;
  transaction?: never;
};

export type StartupSchedule<TPayload extends object> =
  | {
      cron: string;
      data?: TPayload;
      options?: StartupRecurringOptions;
    }
  | {
      cron?: undefined;
      data?: TPayload;
      options?: StartupOneOffOptions;
    };

export interface RegisteredJob<
  TPayload extends object = Record<string, unknown>,
> {
  name: JobName;
  retryOpts?: JobRetryOptions;
  workOptions?: WorkRegistrationOptions;
  startup?: StartupSchedule<TPayload>;
  handler: (payload: TPayload, context: JobRuntimeContext) => Promise<void>;
}
