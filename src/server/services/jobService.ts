import { createHash } from "crypto";
import { sql, type SQL } from "drizzle-orm";
import type { Transaction } from "@/server/db";
import { asValue } from "awilix";
import {
  PgBoss,
  type Job,
  type Schedule,
  type Db as PgBossDatabase,
} from "pg-boss";

import type { env as environment } from "@/env";
import type { NeuronContainer } from "@/server/api/di-container";
import { instantToJSDate } from "@/server/lib/temporal";
import {
  isKnownJobName,
  isRegisteredJobName,
  jobsByName,
  registeredJobs,
  type JobPayload,
  type KnownJobName,
  type RunnableJobName,
} from "../jobs/registry";
import type {
  JobRetryOptions,
  RegisteredJob,
  RunJobOptions,
} from "../jobs/types";

export interface IJobService {
  start(): Promise<void>;
  stop(): Promise<void>;
  run<TJobName extends RunnableJobName>(
    jobName: TJobName,
    data?: JobPayload<TJobName>,
    options?: RunJobOptions,
  ): Promise<string | null>;
  unschedule(
    jobName: RunnableJobName,
    options?: { correlationId?: string },
  ): Promise<void>;
  cancelJob(jobName: RunnableJobName, jobId: string): Promise<void>;
}

type SharedBossState = {
  boss?: PgBoss;
  isStarted: boolean;
  isWorkersRegistered: boolean;
  registeredWorkerQueues: Set<string>;
  pendingWorkerRegistrations: Map<string, Promise<void>>;
  recurringQueuesByJob: Map<KnownJobName, Set<string>>;
  startPromise?: Promise<void>;
};

type GlobalWithBoss = typeof globalThis & {
  __neuronPgBossState?: SharedBossState;
};

const globalWithBoss = globalThis as GlobalWithBoss;
const sharedBossState: SharedBossState = globalWithBoss.__neuronPgBossState ?? {
  isStarted: false,
  isWorkersRegistered: false,
  registeredWorkerQueues: new Set<string>(),
  pendingWorkerRegistrations: new Map<string, Promise<void>>(),
  recurringQueuesByJob: new Map<KnownJobName, Set<string>>(),
};

globalWithBoss.__neuronPgBossState = sharedBossState;
sharedBossState.registeredWorkerQueues ??= new Set<string>();
sharedBossState.pendingWorkerRegistrations ??= new Map<string, Promise<void>>();
sharedBossState.recurringQueuesByJob ??= new Map<KnownJobName, Set<string>>();

export class JobService implements IJobService {
  private readonly container: NeuronContainer;
  private readonly env: typeof environment;
  private boss: PgBoss;

  constructor({
    container,
    env,
  }: {
    container: NeuronContainer;
    env: typeof environment;
  }) {
    this.container = container;
    this.env = env;
    this.boss = this.getOrCreateBoss();
  }

  async start(): Promise<void> {
    if (sharedBossState.isStarted) {
      this.boss = this.getOrCreateBoss();
      return;
    }

    if (!sharedBossState.startPromise) {
      const bootstrapPromise = this.bootstrap().finally(() => {
        if (sharedBossState.startPromise === bootstrapPromise) {
          sharedBossState.startPromise = undefined;
        }
      });
      sharedBossState.startPromise = bootstrapPromise;
    }

    await sharedBossState.startPromise;
    this.boss = this.getOrCreateBoss();
  }

  async stop(): Promise<void> {
    const pendingStart = sharedBossState.startPromise;
    if (pendingStart) {
      try {
        await pendingStart;
      } catch {
        // Ignore startup failures during shutdown.
      }
    }

    const boss = sharedBossState.boss;
    try {
      if (boss && sharedBossState.isStarted) {
        await boss.stop();
      }
    } finally {
      sharedBossState.boss = undefined;
      sharedBossState.isStarted = false;
      sharedBossState.isWorkersRegistered = false;
      sharedBossState.registeredWorkerQueues.clear();
      sharedBossState.pendingWorkerRegistrations.clear();
      sharedBossState.recurringQueuesByJob.clear();
      sharedBossState.startPromise = undefined;
    }
  }

  async run<TJobName extends RunnableJobName>(
    jobName: TJobName,
    data?: JobPayload<TJobName>,
    options?: RunJobOptions,
  ): Promise<string | null> {
    await this.start();
    return this.runWithStartedBoss(jobName, data, options);
  }

  private transactionDb(transaction: Transaction): PgBossDatabase {
    return {
      executeSql: async (text, values = []) => {
        // pg-boss supplies parameterized SQL. Bind each $n through Drizzle's
        // public SQL API; never interpolate values or access ORM internals.
        const chunks: SQL[] = [];
        let offset = 0;
        for (const match of text.matchAll(/\$(\d+)/g)) {
          chunks.push(sql.raw(text.slice(offset, match.index)));
          const index = Number(match[1]) - 1;
          if (index < 0 || index >= values.length)
            throw new Error("Invalid pg-boss SQL parameter");
          chunks.push(sql`${sql.param(values[index])}`);
          offset = match.index! + match[0].length;
        }
        chunks.push(sql.raw(text.slice(offset)));
        const rows = await transaction.execute(sql.join(chunks, sql.raw("")));
        // postgres-js returns a flat RowList, not node-postgres's { rows } shape.
        return { rows: Array.from(rows) };
      },
    };
  }

  async unschedule(
    jobName: RunnableJobName,
    options?: { correlationId?: string },
  ): Promise<void> {
    this.getJobDefinition(jobName);
    await this.start();

    const correlationId = options?.correlationId;
    if (correlationId !== undefined) {
      const queueName = this.getQueueName(jobName, correlationId);
      await this.boss.unschedule(queueName);
      this.removeRecurringQueue(jobName, queueName);
      return;
    }

    const trackedQueues = sharedBossState.recurringQueuesByJob.get(jobName);
    const schedules = await this.getSchedules();
    const discoveredQueueNames = schedules
      .map((schedule) => schedule.name)
      .filter((name) => isJobQueueName(name, jobName));
    const queueNames = new Set<string>([
      jobName,
      ...(trackedQueues ?? []),
      ...discoveredQueueNames,
    ]);

    const results = await Promise.allSettled(
      [...queueNames].map(async (queueName) => this.boss.unschedule(queueName)),
    );
    const errors = results
      .filter(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected",
      )
      .map((result) => result.reason);

    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(
        errors,
        `${errors.length} unschedule calls failed`,
      );
    }

    sharedBossState.recurringQueuesByJob.delete(jobName);
  }

  async cancelJob(jobName: RunnableJobName, jobId: string): Promise<void> {
    this.getJobDefinition(jobName);
    await this.start();
    await this.boss.cancel(jobName, jobId);
  }

  private async runWithStartedBoss<TJobName extends KnownJobName>(
    jobName: TJobName,
    data?: JobPayload<TJobName>,
    options?: RunJobOptions,
  ): Promise<string | null> {
    const definition = this.getJobDefinition(jobName);
    const mergedOptions = mergeRetryOptions(definition.retryOpts, options);
    if (mergedOptions?.cron !== undefined) {
      const { cron, correlationId, startAt, endAt, ...scheduleOptions } =
        mergedOptions;
      const queueName = this.getQueueName(jobName, correlationId);

      await this.ensureWorkerRegistered(queueName, definition);

      await this.boss.schedule(
        queueName,
        cron,
        (data ?? null) as object | null,
        {
          ...scheduleOptions,
          ...(startAt !== undefined
            ? { startAt: instantToJSDate(startAt) }
            : {}),
          ...(endAt !== undefined ? { endAt: instantToJSDate(endAt) } : {}),
        },
      );
      this.trackRecurringQueue(jobName, queueName);
      return null;
    }

    const {
      transaction,
      idempotencyKey,
      runAt,
      startAfter = runAt,
      ...queueOptions
    } = mergedOptions ?? {};
    const pgBossStartAfter = toPgBossStartAfter(startAfter);
    const db = transaction ? this.transactionDb(transaction) : undefined;
    const digest =
      idempotencyKey !== undefined
        ? createHash("sha256")
            .update(`${jobName}:${idempotencyKey}`)
            .digest("hex")
            .slice(0, 32)
        : undefined;
    const id = digest
      ? `${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20)}`
      : undefined;
    const jobId = await this.boss.send(
      jobName,
      (data ?? null) as object | null,
      {
        ...queueOptions,
        ...(db ? { db } : {}),
        ...(id ? { id } : {}),
        ...(pgBossStartAfter !== undefined
          ? { startAfter: pgBossStartAfter }
          : {}),
      },
    );
    if (jobId !== null || !db) return jobId;

    // A transactional caller needs either a new job, proof of deduplication, or throttling.
    if (id !== undefined) {
      const [existing] = await this.boss.findJobs(jobName, { id, db });
      if (existing) {
        return null;
      }
    }
    if (
      queueOptions.singletonSeconds !== undefined ||
      queueOptions.singletonMinutes !== undefined ||
      queueOptions.singletonHours !== undefined ||
      queueOptions.singletonDays !== undefined
    ) {
      return null;
    }
    throw new Error(`Could not enqueue required job: ${jobName}`);
  }

  private async bootstrap(): Promise<void> {
    if (sharedBossState.isStarted) return;

    // Capture the boss instance locally and sync this.boss so that all
    // instance methods (work, send, getSchedules, etc.) use the new instance
    // after a stop() -> start() cycle. Without this, this.boss still refers
    // to the stopped instance created in the constructor.
    const boss = this.getOrCreateBoss();
    this.boss = boss;

    try {
      await boss.start();

      if (!sharedBossState.isWorkersRegistered) {
        await this.registerWorkers();
        await this.registerWorkersForPersistedCorrelationSchedules();
        sharedBossState.isWorkersRegistered = true;
      }
      await this.registerStartupSchedules();

      sharedBossState.isStarted = true;
    } catch (error) {
      sharedBossState.isStarted = false;
      sharedBossState.isWorkersRegistered = false;
      sharedBossState.registeredWorkerQueues.clear();
      sharedBossState.pendingWorkerRegistrations.clear();
      sharedBossState.recurringQueuesByJob.clear();
      sharedBossState.boss = undefined;

      // Use the locally captured reference — sharedBossState.boss is already
      // cleared above and this.boss may have been reassigned. Skip graceful
      // drain: active handlers may be blocked on this bootstrap via start().
      await boss.stop({ graceful: false }).catch(() => undefined);
      // pg-boss's stop() is a no-op when start() itself rejected, and can fail
      // before closing its pool. Close the pool so each retry doesn't leak one.
      // Known limitation (pg-boss 12.15): if start() fails after its internal
      // components started, their timers are not cleared; pg-boss has no public
      // way to unwind a half-started instance. Under `next start`, register()
      // fails fast so the process exits; in `next dev`, lazy retries can leak.
      try {
        const db = boss.getDb() as Partial<{
          opened: boolean;
          close: () => Promise<void>;
        }>;
        if (db.opened) await db.close?.();
      } catch {
        // Ignore shutdown failures while handling bootstrap failures.
      }

      throw error;
    }
  }

  private async registerWorkers(): Promise<void> {
    for (const definition of registeredJobs) {
      await this.ensureWorkerRegistered(definition.name, definition);
    }
  }

  private async registerStartupSchedules(): Promise<void> {
    for (const definition of registeredJobs) {
      const startup = definition.startup;
      if (!startup) continue;
      const options: RunJobOptions =
        startup.cron !== undefined
          ? { ...startup.options, cron: startup.cron }
          : (startup.options ?? {});
      await this.runWithStartedBoss(
        definition.name as KnownJobName,
        startup.data,
        options,
      );
    }
  }

  private async registerWorkersForPersistedCorrelationSchedules(): Promise<void> {
    const schedules = await this.getSchedules();

    for (const definition of registeredJobs) {
      const jobName = definition.name;
      const matchingQueueNames = new Set(
        schedules
          .map((schedule) => schedule.name)
          .filter((queueName) => isJobQueueName(queueName, jobName)),
      );

      for (const queueName of matchingQueueNames) {
        if (isCorrelatedQueueName(queueName, jobName)) {
          await this.ensureWorkerRegistered(queueName, definition);
        }
        this.trackRecurringQueue(jobName, queueName);
      }
    }
  }

  private getJobDefinition(jobName: string) {
    if (!isKnownJobName(jobName)) {
      throw new Error(`Unknown job name: ${jobName}`);
    }
    if (!isRegisteredJobName(jobName)) {
      throw new Error(
        `Job is not registered in ${this.env.NODE_ENV}: ${jobName}`,
      );
    }
    return jobsByName.get(jobName)!;
  }

  private getQueueName(jobName: KnownJobName, correlationId?: string): string {
    if (correlationId === undefined) return jobName;
    const normalized = correlationId.trim();
    if (!normalized) {
      throw new Error("correlationId must be a non-empty string.");
    }
    return `${getCorrelatedQueuePrefix(jobName)}${normalized}`;
  }

  private async ensureWorkerRegistered(
    queueName: string,
    definition: RegisteredJob<any>,
  ): Promise<void> {
    if (sharedBossState.registeredWorkerQueues.has(queueName)) return;

    const existingRegistration =
      sharedBossState.pendingWorkerRegistrations.get(queueName);
    if (existingRegistration) {
      await existingRegistration;
      return;
    }

    const registrationPromise = (async () => {
      const queueOptions = Object.fromEntries(
        Object.entries(definition.retryOpts ?? {}).filter(
          ([, value]) => value !== undefined,
        ),
      );
      if (await this.boss.getQueue(queueName)) {
        if (Object.keys(queueOptions).length > 0) {
          await this.boss.updateQueue(queueName, queueOptions);
        }
      } else {
        await this.boss.createQueue(queueName, queueOptions);
      }

      const worker = async (job: Job | Job[]) => {
        const jobItems = Array.isArray(job) ? job : [job];

        for (const jobItem of jobItems) {
          const scope = this.container.createScope();
          scope.register({
            headers: asValue(new Headers()),
            session: asValue(undefined),
          });

          try {
            await definition.handler(
              definitionPayload(definition, jobItem?.data),
              {
                container: scope,
                cradle: scope.cradle,
              },
            );
          } catch (error) {
            console.error(
              `[pg-boss] job ${queueName} failed (id=${jobItem?.id ?? "unknown"})`,
              error,
            );
            throw error;
          } finally {
            await scope.dispose().catch((disposeError) => {
              console.error(
                `[pg-boss] scope disposal failed for job ${queueName}`,
                disposeError,
              );
            });
          }
        }
      };

      if (definition.workOptions) {
        await this.boss.work(queueName, definition.workOptions as any, worker);
      } else {
        await this.boss.work(queueName, worker);
      }

      sharedBossState.registeredWorkerQueues.add(queueName);
    })();

    sharedBossState.pendingWorkerRegistrations.set(
      queueName,
      registrationPromise,
    );
    try {
      await registrationPromise;
    } finally {
      sharedBossState.pendingWorkerRegistrations.delete(queueName);
    }
  }

  private getOrCreateBoss(): PgBoss {
    if (!sharedBossState.boss) {
      const boss = new PgBoss({
        connectionString: this.env.DATABASE_URL,
        schema: "pgboss",
        migrate: true,
      });
      boss.on("error", (error) => {
        console.error("[pg-boss] error:", error);
      });
      sharedBossState.boss = boss;
    }
    return sharedBossState.boss;
  }

  private async getSchedules(): Promise<Schedule[]> {
    return this.boss.getSchedules();
  }

  private trackRecurringQueue(jobName: KnownJobName, queueName: string): void {
    const queues =
      sharedBossState.recurringQueuesByJob.get(jobName) ?? new Set();
    queues.add(queueName);
    sharedBossState.recurringQueuesByJob.set(jobName, queues);
  }

  private removeRecurringQueue(jobName: KnownJobName, queueName: string): void {
    const queues = sharedBossState.recurringQueuesByJob.get(jobName);
    if (!queues) return;
    queues.delete(queueName);
    if (queues.size === 0) {
      sharedBossState.recurringQueuesByJob.delete(jobName);
    }
  }
}

const CORRELATED_QUEUE_SEPARATOR = "/";

function getCorrelatedQueuePrefix(jobName: KnownJobName): string {
  return `${jobName}${CORRELATED_QUEUE_SEPARATOR}`;
}

function isCorrelatedQueueName(
  queueName: string,
  jobName: KnownJobName,
): boolean {
  return queueName.startsWith(getCorrelatedQueuePrefix(jobName));
}

function isJobQueueName(queueName: string, jobName: KnownJobName): boolean {
  return queueName === jobName || isCorrelatedQueueName(queueName, jobName);
}

function toPgBossStartAfter(
  value: Temporal.Instant | Temporal.Duration | undefined,
): Date | number | undefined {
  if (value === undefined) return undefined;
  if (value instanceof Temporal.Instant) return instantToJSDate(value);

  const seconds = value.total({ unit: "seconds" });
  if (seconds < 0) {
    throw new RangeError("Job startAfter duration must be non-negative");
  }
  return seconds;
}

function mergeRetryOptions<TOptions extends JobRetryOptions>(
  defaults: JobRetryOptions | undefined,
  options: TOptions | undefined,
): TOptions | undefined {
  if (!defaults && !options) return undefined;
  return {
    ...(defaults ?? {}),
    ...Object.fromEntries(
      Object.entries(options ?? {}).filter(([, value]) => value !== undefined),
    ),
  } as TOptions;
}

function definitionPayload<TPayload>(
  _definition: { name: KnownJobName },
  payload: unknown,
): TPayload {
  return payload as TPayload;
}
