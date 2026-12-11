import { VolunteerAssignmentsView } from "@/components/schedule/assignments/volunteer-assignments-view";
import { createAssignmentPreview } from "@/components/schedule/assignments/assignment-preview-data";
import { USE_FAKE_VOLUNTEERS } from "@/components/schedule/assignments/assignment-config";
import { requirePermission } from "@/lib/auth/guard";
import { ssrApi } from "@/trpc/server";
import { notFound, redirect } from "next/navigation";

export default async function ClassAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    term?: string | string[];
    category?: string | string[];
  }>;
}) {
  await requirePermission({ permission: { classes: ["update"] } });
  const params = await searchParams;
  if (typeof params.term !== "string") redirect("/classes");

  const terms = await ssrApi.term.all();
  const term = terms.find((item) => item.id === params.term);
  if (!term) notFound();

  const data = await ssrApi.assignment.schedules({ termId: term.id });
  const initialData = USE_FAKE_VOLUNTEERS
    ? {
        ...createAssignmentPreview(data.schedules),
        termId: term.id,
        assignedInfo: {},
      }
    : data;
  const returnCategory =
    typeof params.category === "string" &&
    /^category-[a-z0-9_-]+$/.test(params.category)
      ? params.category
      : undefined;

  return (
    <VolunteerAssignmentsView
      key={term.id}
      initialData={initialData}
      termName={term.name}
      returnCategory={returnCategory}
    />
  );
}
