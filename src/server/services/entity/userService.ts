import type {
  CreateInstructorInput,
  UpdateInstructorInput,
} from "@/models/api/instructor";
import type { CreateUserInput, ListUsersInput } from "@/models/api/user";
import { Role, UserStatus } from "@/models/interfaces";
import type { ListResponse } from "@/models/list-response";
import { buildUser, type User } from "@/models/user";
import type { Drizzle, Transaction } from "@/server/db";
import { isUniqueViolation } from "@/server/db/errors";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { IJobService } from "@/server/services/jobService";
import { renderVolunteerApproved } from "@/server/emails/templates/volunteer-approved";
import { renderVolunteerReactivated } from "@/server/emails/templates/volunteer-reactivated";
import { renderVolunteerDeactivated } from "@/server/emails/templates/volunteer-deactivated";
import { normalizeEmail } from "@/utils/emailUtils";
import {
  buildSimilarityExpression,
  getNextCursor,
  getPagination,
} from "@/utils/searchUtils";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { session } from "../../db/schema/auth";
import { instructorToShift, shift } from "../../db/schema/shift";
import { user } from "../../db/schema/user";
import { assertAllFound } from "./assert-all-found";
import {
  assertDirectProvisionRole,
  provisionUser,
} from "./accountProvisioning";

export interface IUserService {
  getUsersForRequest(listRequest: ListUsersInput): Promise<ListResponse<User>>;
  getInstructorsForRequest(
    listRequest: ListUsersInput,
  ): Promise<ListResponse<User>>;
  getUsers(ids: string[]): Promise<User[]>;
  getInstructor(id: string): Promise<User>;
  getUser(id: string): Promise<User>;
  verifyVolunteer(
    id: string,
    options?: { requireUnverified?: boolean },
  ): Promise<string>;
  rejectVolunteer(id: string): Promise<string>;
  deactivateUser(id: string): Promise<string>;
  getVerificationRequestCount(): Promise<number>;
  createUser(input: CreateUserInput): Promise<User>;
  createInstructor(input: CreateInstructorInput): Promise<User>;
  updateInstructor(input: UpdateInstructorInput): Promise<User>;
  deleteInstructor(id: string): Promise<string>;
}

export class UserService implements IUserService {
  private readonly db: Drizzle;
  private readonly jobService: IJobService;

  constructor({ db, jobService }: { db: Drizzle; jobService: IJobService }) {
    this.db = db;
    this.jobService = jobService;
  }

  async getUsersForRequest(
    listRequest: ListUsersInput,
  ): Promise<ListResponse<User>> {
    const { perPage, offset, rolesToInclude, statusesToInclude } =
      getPagination(listRequest);
    const query = listRequest.search?.trim();
    const similarity = query
      ? buildSimilarityExpression([user.name, user.lastName, user.email], query)
      : undefined;

    const rows = await this.db
      .select({
        totalRecords: sql<number>`count(*) over()`.mapWith(Number),
        ...getTableColumns(user),
      })
      .from(user)
      .where(
        and(
          similarity && gt(similarity, 0.4),
          rolesToInclude?.length
            ? inArray(user.role, rolesToInclude)
            : undefined,
          statusesToInclude?.length
            ? inArray(user.status, statusesToInclude)
            : undefined,
        ),
      )
      .orderBy(
        ...(similarity
          ? [desc(similarity), asc(user.id)]
          : [asc(user.lastName), asc(user.name), asc(user.id)]),
      )
      .limit(perPage)
      .offset(offset);

    const total = rows[0]?.totalRecords ?? 0;

    return {
      data: rows.map((d) => buildUser(d)),
      total,
      nextCursor: getNextCursor(offset, rows.length, total),
    };
  }

  async getInstructorsForRequest(
    listRequest: ListUsersInput,
  ): Promise<ListResponse<User>> {
    return this.getUsersForRequest({
      ...listRequest,
      rolesToInclude: ["instructor"] as Array<"instructor">,
    });
  }

  async getUsers(ids: string[]): Promise<User[]> {
    if (ids.length === 0) return [];

    const data = await this.db.select().from(user).where(inArray(user.id, ids));

    assertAllFound("User", ids, data);

    return data.map((d) => buildUser(d));
  }

  async getUser(id: string): Promise<User> {
    return await this.getUsers([id]).then(([user]) => user!);
  }

  async getInstructor(id: string): Promise<User> {
    const instructor = await this.getUser(id);

    if (instructor.role !== "instructor") throw notAnInstructor();

    return instructor;
  }

  // any -> active (or unverified -> active when requireUnverified is set)
  async verifyVolunteer(
    id: string,
    { requireUnverified = false }: { requireUnverified?: boolean } = {},
  ): Promise<string> {
    return this.db.transaction(async (tx) => {
      const existing = await lockUser(tx, id);
      if (!existing) throw userNotFound(id);
      if (requireUnverified && existing.status !== UserStatus.unverified) {
        throw alreadyReviewed();
      }
      if (existing.status === UserStatus.active) {
        return id;
      }
      const isFirstApproval = existing.status === UserStatus.unverified;
      const render = isFirstApproval
        ? renderVolunteerApproved
        : renderVolunteerReactivated;
      const subject = isFirstApproval
        ? "Welcome to BC BWP"
        : "Your Account Has Been Reactivated";
      const { html, text } = await render({ volunteerName: existing.name });
      await tx
        .update(user)
        .set({ status: UserStatus.active })
        .where(eq(user.id, id));
      await this.jobService.run(
        "jobs.send-email",
        { to: existing.email, subject, text, html },
        { transaction: tx },
      );
      return id;
    });
  }

  // unverified -> rejected
  async rejectVolunteer(id: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      const existing = await lockUser(tx, id);
      if (!existing) throw userNotFound(id);
      if (existing.status !== UserStatus.unverified) {
        throw alreadyReviewed();
      }
      await tx
        .update(user)
        .set({ status: UserStatus.rejected })
        .where(eq(user.id, id));

      return id;
    });
  }

  // active -> inactive
  async deactivateUser(id: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      const existing = await lockUser(tx, id);
      if (existing?.status !== UserStatus.active) {
        throw new NeuronError(
          "This account isn't active.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
      const { html, text } = await renderVolunteerDeactivated({
        volunteerName: existing.name,
      });
      await tx
        .update(user)
        .set({ status: UserStatus.inactive })
        .where(eq(user.id, id));
      await tx.delete(session).where(eq(session.userId, id));
      await this.jobService.run(
        "jobs.send-email",
        {
          to: existing.email,
          subject: "Your Account Has Been Deactivated",
          text,
          html,
        },
        { transaction: tx },
      );
      return id;
    });
  }

  async getVerificationRequestCount(): Promise<number> {
    const [row] = await this.db
      .select({
        totalRecords: count(),
      })
      .from(user)
      .where(eq(user.status, UserStatus.unverified));

    return row?.totalRecords ?? 0;
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const role = assertDirectProvisionRole(input.role);

    try {
      const createdUser = await provisionUser(this.db, {
        name: input.name,
        lastName: input.lastName,
        email: input.email,
        role,
        status: UserStatus.active,
        emailVerified: false,
      });

      return buildUser(createdUser);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new NeuronError(
          "A user with this email already exists",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
      throw error;
    }
  }

  async createInstructor(input: CreateInstructorInput): Promise<User> {
    return this.createUser({
      name: input.firstName,
      lastName: input.lastName,
      email: input.email,
      role: Role.instructor,
    });
  }

  async updateInstructor(input: UpdateInstructorInput): Promise<User> {
    const [existing] = await this.db
      .select({ role: user.role })
      .from(user)
      .where(eq(user.id, input.instructorId));
    assertInstructor(input.instructorId, existing);

    const { firstName, lastName, email } = input;
    if (
      firstName === undefined &&
      lastName === undefined &&
      email === undefined
    ) {
      throw new NeuronError(
        "At least one field must be provided to update an instructor",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    try {
      const [updatedUser] = await this.db
        .update(user)
        .set({
          name: firstName,
          lastName,
          email: email === undefined ? undefined : normalizeEmail(email),
        })
        .where(eq(user.id, input.instructorId))
        .returning();

      if (!updatedUser) {
        throw new NeuronError(
          "Failed to update instructor",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );
      }

      return buildUser(updatedUser);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new NeuronError(
          "An instructor with this email already exists",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
      throw error;
    }
  }

  async deleteInstructor(id: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      // The lock also holds off new assignments until this commits.
      assertInstructor(id, await lockUser(tx, id));

      // Deleting the account would also erase them from these shifts.
      const [recorded] = await tx
        .select({ id: shift.id })
        .from(instructorToShift)
        .innerJoin(shift, eq(shift.id, instructorToShift.shiftId))
        .where(
          and(
            eq(instructorToShift.instructorUserId, id),
            or(shift.canceled, lte(shift.startAt, Temporal.Now.instant())),
          ),
        )
        .limit(1);
      if (recorded) {
        throw new NeuronError(
          "This instructor has past or cancelled shifts. Deactivate their account instead.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      await tx.delete(user).where(eq(user.id, id));
      return id;
    });
  }
}

async function lockUser(tx: Transaction, id: string) {
  const [existing] = await tx
    .select({
      role: user.role,
      status: user.status,
      name: user.name,
      email: user.email,
    })
    .from(user)
    .where(eq(user.id, id))
    .for("update");
  return existing;
}

function userNotFound(id: string) {
  return new NeuronError(
    `Could not find user with id ${id}`,
    NeuronErrorCodes.NOT_FOUND,
  );
}

function alreadyReviewed() {
  return new NeuronError(
    "This account request has already been reviewed.",
    NeuronErrorCodes.CONFLICT,
  );
}

function assertInstructor(id: string, existing?: { role: string }) {
  if (!existing) {
    throw new NeuronError(
      `Could not find instructor with id ${id}`,
      NeuronErrorCodes.NOT_FOUND,
    );
  }
  if (existing.role !== Role.instructor) throw notAnInstructor();
}

function notAnInstructor() {
  return new NeuronError(
    "This user isn't an instructor.",
    NeuronErrorCodes.BAD_REQUEST,
  );
}
