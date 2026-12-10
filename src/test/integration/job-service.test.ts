import { UserService } from "@/server/services/entity/userService";
import { NotificationService } from "@/server/services/notificationService";
import type { IJobService } from "@/server/services/jobService";
import { MockPreferenceService } from "../mocks/mock-notification-services";
import { notification, notificationEvent, user } from "@/server/db/schema";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/server/db/schema";
import type { PgBoss } from "pg-boss";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  createContainer,
  asValue,
  InjectionMode,
  type AwilixContainer,
} from "awilix";
import { sql } from "drizzle-orm";
import { env } from "@/env";
import { getTestDb } from "../test-db";
import { JobService } from "@/server/services/jobService";
import type {
  JobRuntimeContext,
  RegisteredJob,
  RunJobOptions,
} from "@/server/jobs/types";

// Loose interface so test job names and payloads bypass the strict
// RunnableJobName / JobPayload generic constraints.
interface TestableJobService {
  start(): Promise<void>;
  stop(): Promise<void>;
  run(
    jobName: string,
    data?: unknown,
    options?: RunJobOptions,
  ): Promise<string | null>;
  unschedule(
    jobName: string,
    options?: { correlationId?: string },
  ): Promise<void>;
}

// Test job definitions (hoisted for vi.mock)

type TestPayload = { message: string };

const { testJob, noRetryOptsJob, failingJob, emailJob, handlerCalls } =
  vi.hoisted(() => {
    const handlerCalls: {
      payload: TestPayload;
      context: JobRuntimeContext;
    }[] = [];

    const testJob: RegisteredJob<TestPayload> = {
      name: "jobs.integration-test",
      retryOpts: { retryLimit: 0 },
      handler: async (payload: TestPayload, context: JobRuntimeContext) => {
        handlerCalls.push({ payload, context });
      },
    };

    const noRetryOptsJob: RegisteredJob<TestPayload> = {
      name: "jobs.integration-test-no-retry",
      handler: async (payload: TestPayload, context: JobRuntimeContext) => {
        handlerCalls.push({ payload, context });
      },
    };

    const failingJob: RegisteredJob<TestPayload> = {
      name: "jobs.integration-test-fail",
      retryOpts: { retryLimit: 0 },
      handler: async () => {
        throw new Error("Intentional test failure");
      },
    };

    const emailJob: RegisteredJob<{
      to: string;
      subject: string;
      text: string;
      html?: string;
    }> = {
      name: "jobs.send-email",
      retryOpts: { retryLimit: 0 },
      handler: async () => {},
    };
    return { testJob, noRetryOptsJob, failingJob, emailJob, handlerCalls };
  });

// Mock the job registry so JobService sees our test jobs

vi.mock("@/server/jobs/registry", () => {
  const jobs: RegisteredJob<any>[] = [
    testJob,
    noRetryOptsJob,
    failingJob,
    emailJob,
  ];
  const byName = new Map(jobs.map((j) => [j.name, j]));
  const knownNames: Set<string> = new Set(jobs.map((j) => j.name));

  return {
    registeredJobs: jobs,
    jobsByName: byName,
    isKnownJobName: (name: string): boolean => knownNames.has(name),
    isRegisteredJobName: (name: string): boolean => knownNames.has(name),
  };
});

// Helpers

const testEnv = { ...env, NODE_ENV: "development" as const };

function createJobTestContainer(): AwilixContainer {
  const container = createContainer({
    injectionMode: InjectionMode.PROXY,
    strict: false,
  });

  container.register({
    env: asValue(testEnv),
    container: asValue(container),
    db: asValue(getTestDb()),
    session: asValue(undefined),
    headers: asValue(new Headers()),
  });

  return container;
}

async function waitForHandlerCalls(
  count = 1,
  timeoutMs = 10_000,
  intervalMs = 100,
): Promise<void> {
  const start = Date.now();
  while (handlerCalls.length < count) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(
        `Timed out waiting for handler calls. Expected ${count}, got ${handlerCalls.length}`,
      );
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

describe("JobService", () => {
  let container: AwilixContainer;
  let jobService: TestableJobService;

  beforeEach(() => {
    container = createJobTestContainer();
    jobService = new JobService({
      container: container as any,
      env: testEnv,
    }) as unknown as TestableJobService;
    handlerCalls.length = 0;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    try {
      await jobService.stop();
    } catch {
      // Ignore stop errors during cleanup
    }

    const db = getTestDb();
    await db.execute(sql`DROP SCHEMA IF EXISTS pgboss CASCADE`);
  });

  const boss = () => (jobService as unknown as { boss: PgBoss }).boss;

  describe("transactional enqueue", () => {
    it("commits application state and job together, invisible to workers until commit", async () => {
      await jobService.start();
      const userId = randomUUID();
      let id: string | null = null;
      try {
        await getTestDb().transaction(async (transaction) => {
          await transaction.insert(user).values({
            id: userId,
            name: "Transaction",
            lastName: "Test",
            email: `${userId}@test.com`,
            role: "volunteer",
            status: "active",
          });
          id = await jobService.run(
            "jobs.integration-test",
            { message: "committed" },
            { transaction },
          );
          expect(id).toBeTypeOf("string");
          expect(
            await boss().findJobs("jobs.integration-test", { id: id! }),
          ).toHaveLength(0);
          expect(handlerCalls).toHaveLength(0);
        });
        await waitForHandlerCalls();
        expect(handlerCalls[0]?.payload.message).toBe("committed");
        expect(
          await getTestDb().select().from(user).where(eq(user.id, userId)),
        ).toHaveLength(1);
      } finally {
        await getTestDb().delete(user).where(eq(user.id, userId));
      }
    });

    it("rolls back both application state and the job", async () => {
      await jobService.start();
      const userId = randomUUID();
      let id: string | null = null;
      await expect(
        getTestDb().transaction(async (transaction) => {
          await transaction.insert(user).values({
            id: userId,
            name: "Rollback",
            lastName: "Test",
            email: `${userId}@test.com`,
            role: "volunteer",
            status: "active",
          });
          id = await jobService.run(
            "jobs.integration-test",
            { message: "rolled back" },
            { transaction },
          );
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(
        await getTestDb().select().from(user).where(eq(user.id, userId)),
      ).toHaveLength(0);
      expect(
        await boss().findJobs("jobs.integration-test", { id: id! }),
      ).toHaveLength(0);
      expect(handlerCalls).toHaveLength(0);
    });

    it("rolls back application state when enqueue fails", async () => {
      await jobService.start();
      vi.spyOn(boss(), "send").mockRejectedValueOnce(
        new Error("enqueue unavailable"),
      );
      const userId = randomUUID();
      await expect(
        getTestDb().transaction(async (transaction) => {
          await transaction.insert(user).values({
            id: userId,
            name: "Failure",
            lastName: "Test",
            email: `${userId}@test.com`,
            role: "volunteer",
            status: "active",
          });
          await jobService.run(
            "jobs.integration-test",
            { message: "not queued" },
            { transaction },
          );
        }),
      ).rejects.toThrow("enqueue unavailable");
      expect(
        await getTestDb().select().from(user).where(eq(user.id, userId)),
      ).toHaveLength(0);
    });

    it.each(["same-event", ""])(
      "uses native job IDs for supplied key %j",
      async (idempotencyKey) => {
        await jobService.start();
        await getTestDb().transaction(async (transaction) => {
          const options = {
            transaction,
            idempotencyKey,
            startAfter: Temporal.Duration.from({ hours: 1 }),
            retryLimit: 0,
          };
          expect(
            await jobService.run(
              "jobs.integration-test",
              { message: "first" },
              options,
            ),
          ).toBeTypeOf("string");
          expect(
            await jobService.run(
              "jobs.integration-test",
              { message: "duplicate" },
              options,
            ),
          ).toBeNull();
        });
        expect(
          await jobService.run(
            "jobs.integration-test",
            { message: "retry" },
            {
              idempotencyKey,
              startAfter: Temporal.Duration.from({ hours: 1 }),
            },
          ),
        ).toBeNull();
        expect(await boss().findJobs("jobs.integration-test")).toHaveLength(1);
        const [enqueued] = await boss().findJobs("jobs.integration-test");
        await boss().fail("jobs.integration-test", enqueued!.id, {
          message: "failed delivery",
        });
        expect(
          (
            await boss().findJobs("jobs.integration-test", { id: enqueued!.id })
          )[0]?.state,
        ).toBe("failed");
        expect(
          await getTestDb().transaction((transaction) =>
            jobService.run(
              "jobs.integration-test",
              { message: "replayed intent" },
              {
                transaction,
                idempotencyKey,
                startAfter: Temporal.Duration.from({ hours: 1 }),
              },
            ),
          ),
        ).toBeNull();
        expect(await boss().findJobs("jobs.integration-test")).toHaveLength(1);
      },
    );

    it("allows transactional singletonSeconds throttling without throwing or rolling back", async () => {
      await jobService.start();
      const userId = randomUUID();
      try {
        await getTestDb().transaction(async (transaction) => {
          await transaction.insert(user).values({
            id: userId,
            name: "Throttle",
            lastName: "Test",
            email: `${userId}@test.com`,
            role: "volunteer",
            status: "active",
          });
          const first = await jobService.run(
            "jobs.integration-test",
            { message: "first" },
            {
              transaction,
              singletonKey: "throttle-key",
              singletonSeconds: 60,
              startAfter: Temporal.Duration.from({ hours: 1 }),
            },
          );
          const throttled = await jobService.run(
            "jobs.integration-test",
            { message: "throttled" },
            {
              transaction,
              singletonKey: "throttle-key",
              singletonSeconds: 60,
              startAfter: Temporal.Duration.from({ hours: 1 }),
            },
          );
          expect(first).toBeTypeOf("string");
          expect(throttled).toBeNull();
        });
        expect(
          await getTestDb().select().from(user).where(eq(user.id, userId)),
        ).toHaveLength(1);
        expect(await boss().findJobs("jobs.integration-test")).toHaveLength(1);
      } finally {
        await getTestDb().delete(user).where(eq(user.id, userId));
      }
    });

    it("registers jobs with omitted retryOpts across repeated start() calls", async () => {
      await jobService.start();
      await jobService.stop();

      jobService = new JobService({
        container: container as any,
        env: testEnv,
      }) as unknown as TestableJobService;
      await jobService.start();

      const id = await jobService.run("jobs.integration-test-no-retry", {
        message: "no-retry-opts",
      });
      expect(id).toBeTypeOf("string");
    });
  });

  describe("transactional email producers", () => {
    it("rolls back account approval if pg-boss enqueue fails", async () => {
      await jobService.start();
      const id = randomUUID();
      await getTestDb()
        .insert(user)
        .values({
          id,
          name: "Approval",
          lastName: "Test",
          email: `${id}@test.com`,
          role: "volunteer",
          status: "unverified",
        });
      const service = new UserService({
        db: getTestDb(),
        jobService: jobService as unknown as IJobService,
      });
      try {
        vi.spyOn(boss(), "send").mockRejectedValueOnce(
          new Error("queue unavailable"),
        );
        await expect(service.verifyVolunteer(id)).rejects.toThrow(
          "queue unavailable",
        );
        expect(
          (await getTestDb().select().from(user).where(eq(user.id, id)))[0]
            ?.status,
        ).toBe("unverified");
        expect(await boss().findJobs("jobs.send-email")).toHaveLength(0);
      } finally {
        await getTestDb().delete(user).where(eq(user.id, id));
      }
    });

    it("serializes duplicate account transitions before enqueueing", async () => {
      await jobService.start();
      const id = randomUUID();
      await getTestDb()
        .insert(user)
        .values({
          id,
          name: "Concurrent",
          lastName: "Test",
          email: `${id}@test.com`,
          role: "volunteer",
          status: "unverified",
        });
      const connection = postgres(env.DATABASE_URL, { max: 4 });
      const service = new UserService({
        db: drizzle(connection, { schema }),
        jobService: jobService as unknown as IJobService,
      });
      try {
        await Promise.all([
          service.verifyVolunteer(id),
          service.verifyVolunteer(id),
        ]);
        expect(await boss().findJobs("jobs.send-email")).toHaveLength(1);
        const results = await Promise.allSettled([
          service.deactivateUser(id),
          service.deactivateUser(id),
        ]);
        expect(
          results.filter((result) => result.status === "fulfilled"),
        ).toHaveLength(1);
        expect(await boss().findJobs("jobs.send-email")).toHaveLength(2);
      } finally {
        await connection.end();
        await getTestDb().delete(user).where(eq(user.id, id));
      }
    });

    it.each([true, false])(
      "commits fan-out atomically and deduplicates retries (in-app: %s)",
      async (inApp) => {
        await jobService.start();
        const id = randomUUID();
        await getTestDb()
          .insert(user)
          .values({
            id,
            name: "Fanout",
            lastName: "Test",
            email: `${id}@test.com`,
            role: "volunteer",
            status: "active",
          });
        const preferences = new MockPreferenceService();
        vi.spyOn(preferences, "getPreferencesForRecipients").mockResolvedValue(
          new Map([
            [
              id,
              new Map([
                ["in_app", inApp],
                ["email", true],
              ]),
            ],
          ]),
        );
        const service = new NotificationService({
          db: getTestDb(),
          jobService: jobService as unknown as IJobService,
          preferenceService: preferences,
        });
        const params = {
          type: "shift.cancelled",
          audience: { kind: "user" as const, userId: id },
          context: {
            shiftId: randomUUID(),
            className: "Class",
            shiftDate: "Jul 15",
            cancelReason: "Test",
            cancelledByName: "Admin",
          },
          idempotencyKey: inApp ? randomUUID() : "",
        };
        try {
          const send = vi
            .spyOn(boss(), "send")
            .mockRejectedValueOnce(new Error("queue unavailable"));
          await expect(service.processNotification(params)).rejects.toThrow(
            "queue unavailable",
          );
          expect(
            await getTestDb()
              .select()
              .from(notificationEvent)
              .where(eq(notificationEvent.eventKey, params.idempotencyKey)),
          ).toHaveLength(0);
          await service.processNotification(params);
          await service.processNotification(params);
          expect(
            await getTestDb()
              .select()
              .from(notification)
              .where(eq(notification.userId, id)),
          ).toHaveLength(inApp ? 1 : 0);
          expect(
            await getTestDb()
              .select()
              .from(notificationEvent)
              .where(eq(notificationEvent.eventKey, params.idempotencyKey)),
          ).toHaveLength(1);
          expect(send).toHaveBeenCalledTimes(2);
          expect(await boss().findJobs("jobs.send-email")).toHaveLength(1);
        } finally {
          await getTestDb()
            .delete(notificationEvent)
            .where(eq(notificationEvent.eventKey, params.idempotencyKey));
          await getTestDb().delete(user).where(eq(user.id, id));
        }
      },
    );
  });

  // Start / stop lifecycle

  describe("start/stop lifecycle", () => {
    it("starts pg-boss and becomes operational", async () => {
      await jobService.start();
      const id = await jobService.run("jobs.integration-test", {
        message: "hello",
      });
      expect(id).toBeTypeOf("string");
    });

    it("stop resets all global state", async () => {
      await jobService.start();
      await jobService.stop();

      const state = (globalThis as any).__neuronPgBossState;
      expect(state.isStarted).toBe(false);
      expect(state.isWorkersRegistered).toBe(false);
      expect(state.boss).toBeUndefined();
      expect(state.startPromise).toBeUndefined();
    });

    it("multiple concurrent start calls are idempotent", async () => {
      await Promise.all([
        jobService.start(),
        jobService.start(),
        jobService.start(),
      ]);
      // Should not throw — only one bootstrap runs
      const id = await jobService.run("jobs.integration-test", {
        message: "concurrent",
      });
      expect(id).toBeTypeOf("string");
    });

    it("multiple concurrent first sends on a cold service all await full initialization", async () => {
      const results = await Promise.all([
        jobService.run("jobs.integration-test", { message: "cold-1" }),
        jobService.run("jobs.integration-test", { message: "cold-2" }),
        jobService.run("jobs.integration-test", { message: "cold-3" }),
      ]);

      expect(results).toHaveLength(3);
      for (const id of results) {
        expect(id).toBeTypeOf("string");
        expect(id).toBeTruthy();
      }

      await waitForHandlerCalls(3);
      expect(handlerCalls.map((call) => call.payload.message).sort()).toEqual([
        "cold-1",
        "cold-2",
        "cold-3",
      ]);
    });

    it("restart after stop works", async () => {
      await jobService.start();
      await jobService.stop();

      // Need a fresh instance after stop since boss reference is cleared
      jobService = new JobService({
        container: container as any,
        env: testEnv,
      }) as unknown as TestableJobService;
      await jobService.start();

      const id = await jobService.run("jobs.integration-test", {
        message: "restarted",
      });
      expect(id).toBeTypeOf("string");
    });

    it("recovers pending delayed jobs after an idle restart without user traffic", async () => {
      await jobService.run(
        "jobs.integration-test",
        { message: "reminder-pending-across-restart" },
        { startAfter: Temporal.Duration.from({ seconds: 5 }) },
      );

      // Shut down before the delayed job becomes eligible
      await jobService.stop();
      expect(handlerCalls).toHaveLength(0);

      // Cold/idle restart: only start() runs, no user request calls run()
      jobService = new JobService({
        container: container as any,
        env: testEnv,
      }) as unknown as TestableJobService;
      await jobService.start();

      await waitForHandlerCalls(1);
      expect(handlerCalls).toHaveLength(1);
      expect(handlerCalls[0]!.payload).toEqual({
        message: "reminder-pending-across-restart",
      });
    });

    it("recovers persisted regular and correlated schedules after an idle restart", async () => {
      // Yearly cron so the timekeeper cannot fire during the test.
      await jobService.run(
        "jobs.integration-test",
        { message: "regular-cron" },
        { cron: "0 0 1 1 *" },
      );
      await jobService.run(
        "jobs.integration-test",
        { message: "corr-a" },
        { cron: "0 0 1 1 *", correlationId: "tenant-a" },
      );
      await jobService.run(
        "jobs.integration-test",
        { message: "corr-b" },
        { cron: "0 0 1 1 *", correlationId: "tenant-b" },
      );

      // Simulate process shutdown (clears all in-memory worker & queue tracking state)
      await jobService.stop();

      // Simulate cold/idle restart: only start() is called, no user request calls run()
      jobService = new JobService({
        container: container as any,
        env: testEnv,
      }) as unknown as TestableJobService;
      await jobService.start();

      const state = (
        globalThis as unknown as {
          __neuronPgBossState: {
            boss: {
              send: (name: string, data: unknown) => Promise<string | null>;
              getSchedules: () => Promise<{ name: string }[]>;
            };
            registeredWorkerQueues: Set<string>;
            recurringQueuesByJob: Map<string, Set<string>>;
          };
        }
      ).__neuronPgBossState;

      // All persisted schedules, regular and correlated, are tracked again.
      expect(
        [
          ...(state.recurringQueuesByJob.get("jobs.integration-test") ?? []),
        ].sort(),
      ).toEqual([
        "jobs.integration-test",
        "jobs.integration-test/tenant-a",
        "jobs.integration-test/tenant-b",
      ]);

      // Correlated workers must have been recovered without traffic
      expect(state.registeredWorkerQueues.has("jobs.integration-test")).toBe(
        true,
      );
      expect(
        state.registeredWorkerQueues.has("jobs.integration-test/tenant-a"),
      ).toBe(true);
      expect(
        state.registeredWorkerQueues.has("jobs.integration-test/tenant-b"),
      ).toBe(true);

      // Recovered workers consume jobs sent to the regular and correlated queues.
      await state.boss.send("jobs.integration-test", {
        message: "from-regular-after-restart",
      });
      await state.boss.send("jobs.integration-test/tenant-a", {
        message: "from-correlated-after-restart",
      });

      await waitForHandlerCalls(2);
      expect(handlerCalls.map((call) => call.payload.message).sort()).toEqual([
        "from-correlated-after-restart",
        "from-regular-after-restart",
      ]);

      // Targeted unschedule removes only tenant-a after restart
      await jobService.unschedule("jobs.integration-test", {
        correlationId: "tenant-a",
      });
      const remainingAfterTargeted = (await state.boss.getSchedules()).map(
        (s) => s.name,
      );
      expect(remainingAfterTargeted).not.toContain(
        "jobs.integration-test/tenant-a",
      );
      expect(remainingAfterTargeted).toContain("jobs.integration-test");
      expect(remainingAfterTargeted).toContain(
        "jobs.integration-test/tenant-b",
      );

      // Bulk unschedule removes all remaining regular and correlated schedules after restart
      await jobService.unschedule("jobs.integration-test");
      const remainingAfterBulk = (await state.boss.getSchedules()).map(
        (s) => s.name,
      );
      expect(remainingAfterBulk).not.toContain("jobs.integration-test");
      expect(remainingAfterBulk).not.toContain(
        "jobs.integration-test/tenant-b",
      );
    });
  });

  describe("run - one-off jobs", () => {
    it("returns a job ID string", async () => {
      const id = await jobService.run("jobs.integration-test", {
        message: "one-off",
      });
      expect(id).toBeTypeOf("string");
      expect(id).toBeTruthy();
    });

    it("sends job with payload data", async () => {
      const id = await jobService.run("jobs.integration-test", {
        message: "with-payload",
      });
      expect(id).toBeTruthy();
    });

    it("sends job with startAfter delay", async () => {
      const id = await jobService.run(
        "jobs.integration-test",
        { message: "delayed" },
        {
          startAfter: Temporal.Duration.from({ hours: 1 }),
          retryLimit: undefined,
          retryDelay: undefined,
          retryBackoff: undefined,
          expireInSeconds: undefined,
        },
      );
      expect(id).toBeTypeOf("string");
    });

    it("sends job with runAt option", async () => {
      const future = Temporal.Now.instant().add({ minutes: 1 });
      const id = await jobService.run(
        "jobs.integration-test",
        { message: "scheduled" },
        { runAt: future },
      );
      expect(id).toBeTypeOf("string");
      const [job] = await boss().findJobs("jobs.integration-test", { id: id! });
      expect(job?.startAfter.getTime()).toBe(future.epochMilliseconds);
    });

    it("sends job with Temporal.Instant startAfter option", async () => {
      const future = Temporal.Now.instant().add({ minutes: 2 });
      const id = await jobService.run(
        "jobs.integration-test",
        { message: "scheduled-instant" },
        { startAfter: future },
      );
      expect(id).toBeTypeOf("string");
      const [job] = await boss().findJobs("jobs.integration-test", { id: id! });
      expect(job?.startAfter.getTime()).toBe(future.epochMilliseconds);
    });

    it("rejects negative or calendar-unit Temporal.Duration startAfter options", async () => {
      await expect(
        jobService.run(
          "jobs.integration-test",
          { message: "negative-duration" },
          { startAfter: Temporal.Duration.from({ seconds: -1 }) },
        ),
      ).rejects.toThrow(RangeError);

      await expect(
        jobService.run(
          "jobs.integration-test",
          { message: "calendar-duration" },
          { startAfter: Temporal.Duration.from({ months: 1 }) },
        ),
      ).rejects.toThrow(RangeError);
    });
  });

  describe("run - recurring (cron) jobs", () => {
    it("schedules cron job and returns null", async () => {
      const result = await jobService.run(
        "jobs.integration-test",
        { message: "cron" },
        { cron: "0 * * * *" },
      );
      expect(result).toBeNull();
    });

    it("schedules cron job with correlationId", async () => {
      const result = await jobService.run(
        "jobs.integration-test",
        { message: "cron-corr" },
        { cron: "0 * * * *", correlationId: "tenant-1" },
      );
      expect(result).toBeNull();
    });
  });

  describe("unschedule", () => {
    it("unschedules a previously scheduled cron job by name", async () => {
      await jobService.run(
        "jobs.integration-test",
        { message: "to-unsched" },
        { cron: "0 * * * *" },
      );

      await expect(
        jobService.unschedule("jobs.integration-test"),
      ).resolves.toBeUndefined();
    });

    it("unschedules by correlationId", async () => {
      await jobService.run(
        "jobs.integration-test",
        { message: "corr-unsched" },
        { cron: "0 * * * *", correlationId: "tenant-2" },
      );

      await expect(
        jobService.unschedule("jobs.integration-test", {
          correlationId: "tenant-2",
        }),
      ).resolves.toBeUndefined();
    });

    it("throws for unknown job name", async () => {
      await expect(jobService.unschedule("jobs.nonexistent")).rejects.toThrow(
        "Unknown job name",
      );
    });
  });

  describe("worker execution", () => {
    it("handler receives correct payload", async () => {
      await jobService.start();
      await jobService.run("jobs.integration-test", {
        message: "test-payload",
      });

      await waitForHandlerCalls(1);

      expect(handlerCalls).toHaveLength(1);
      expect(handlerCalls[0]!.payload).toEqual({ message: "test-payload" });
    });

    it("handler receives scoped DI container", async () => {
      await jobService.start();
      await jobService.run("jobs.integration-test", {
        message: "di-check",
      });

      await waitForHandlerCalls(1);

      expect(handlerCalls[0]!.context).toHaveProperty("container");
      expect(handlerCalls[0]!.context).toHaveProperty("cradle");
    });
  });

  describe("error handling", () => {
    it("throws for unknown job name on run()", async () => {
      await expect(jobService.run("jobs.does-not-exist")).rejects.toThrow(
        "Unknown job name",
      );
    });

    it("throws for unknown job name on unschedule()", async () => {
      await expect(
        jobService.unschedule("jobs.does-not-exist"),
      ).rejects.toThrow("Unknown job name");
    });
  });
});
