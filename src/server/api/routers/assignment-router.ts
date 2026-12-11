import {
  AssignmentCandidatesInput,
  AssignmentSchedulesInput,
  SetAssignedInput,
} from "@/models/api/assignment";
import { authorizedProcedure } from "@/server/api/procedures";
import { createTRPCRouter } from "@/server/api/trpc";

const assignmentProcedure = authorizedProcedure({
  permission: { classes: ["update"] },
});

export const assignmentRouter = createTRPCRouter({
  schedules: assignmentProcedure
    .input(AssignmentSchedulesInput)
    .query(({ input, ctx }) => ctx.assignmentService.schedules(input.termId)),
  candidates: assignmentProcedure
    .input(AssignmentCandidatesInput)
    .query(({ input, ctx }) => ctx.assignmentService.candidates(input)),
  setAssigned: assignmentProcedure
    .input(SetAssignedInput)
    .mutation(({ input, ctx }) => ctx.assignmentService.setAssigned(input)),
});
