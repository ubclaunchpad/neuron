import { VolunteerAssignmentsView } from "@/components/schedule/assignments/volunteer-assignments-view";
import { createAssignmentPreview } from "@/components/schedule/assignments/assignment-preview-data";
import { USE_FAKE_VOLUNTEERS } from "@/components/schedule/assignments/assignment-config";
import { requirePermission } from "@/lib/auth/guard";
import { ssrApi } from "@/trpc/server";
import { notFound } from "next/navigation";

export default async function AssignmentsPage() {
  await requirePermission({ permission: { classes: ["update"] } });
  const terms = await ssrApi.term.all();
  const term = terms.find((item) => item.name === "Winter 2027");
  if (!term) notFound();

  const data = await ssrApi.assignment.schedules({ termId: term.id });
  const initialData = USE_FAKE_VOLUNTEERS
    ? {
        ...createAssignmentPreview(data.schedules),
        termId: term.id,
        assignedInfo: {},
      }
    : data;
  return <VolunteerAssignmentsView key={term.id} initialData={initialData} />;
}
