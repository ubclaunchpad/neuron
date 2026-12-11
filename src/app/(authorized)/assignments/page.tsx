import { requirePermission } from "@/lib/auth/guard";
import { redirect } from "next/navigation";

export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission({ permission: { classes: ["update"] } });
  const params = await searchParams;
  if (typeof params.term !== "string") redirect("/classes");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value))
      value.forEach((entry) => query.append(key, entry));
    else if (value !== undefined) query.set(key, value);
  }
  redirect(`/classes/assignments?${query.toString()}`);
}
