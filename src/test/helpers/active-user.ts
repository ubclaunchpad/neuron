import type { user } from "@/server/db/schema";

type NewUser = typeof user.$inferInsert;

/** An active, verified user to insert, with an email address of their own. */
export function activeUser(
  id: string,
  role: NonNullable<NewUser["role"]>,
  fullName: `${string} ${string}`,
  overrides?: Partial<NewUser>,
): NewUser {
  const [name, lastName] = fullName.split(" ") as [string, string];
  return {
    id,
    name,
    lastName,
    email: `${id}@test.com`,
    role,
    status: "active",
    emailVerified: true,
    ...overrides,
  };
}
