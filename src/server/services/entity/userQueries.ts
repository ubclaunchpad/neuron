import { and, eq, inArray } from "drizzle-orm";
import { type Role, UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { user } from "@/server/db/schema/user";

export interface UserRecipient {
  userId: string;
  email: string;
}

export async function isActiveUser(
  db: Drizzle | Transaction,
  userId: string,
): Promise<boolean> {
  const [recipient] = await db
    .select({ status: user.status })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return recipient?.status === UserStatus.active;
}

export async function getActiveUserRecipient(
  db: Drizzle | Transaction,
  userId: string,
): Promise<UserRecipient | undefined> {
  const [result] = await db
    .select({ userId: user.id, email: user.email })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.status, UserStatus.active)))
    .limit(1);
  return result;
}

export async function getActiveUserRecipientsByIds(
  db: Drizzle | Transaction,
  userIds: string[],
): Promise<UserRecipient[]> {
  if (userIds.length === 0) return [];
  return db
    .select({ userId: user.id, email: user.email })
    .from(user)
    .where(and(inArray(user.id, userIds), eq(user.status, UserStatus.active)));
}

export async function getActiveUserRecipientsByRole(
  db: Drizzle | Transaction,
  role: Role,
): Promise<UserRecipient[]> {
  return db
    .select({ userId: user.id, email: user.email })
    .from(user)
    .where(and(eq(user.role, role), eq(user.status, UserStatus.active)));
}

export async function isUserImageReferenced(
  db: Drizzle | Transaction,
  imageKey: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.image, imageKey))
    .limit(1);
  return row !== undefined;
}

export async function lockUserForShare(tx: Transaction, userId: string) {
  const [row] = await tx
    .select({ name: user.name, email: user.email, status: user.status })
    .from(user)
    .where(eq(user.id, userId))
    .for("share");
  return row;
}
