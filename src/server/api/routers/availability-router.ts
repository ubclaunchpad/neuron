import {
  ExportAvailabilityInput,
  SaveAvailabilityInput,
} from "@/models/api/availability";
import { TermIdInput } from "@/models/api/term";
import { authorizedProcedure } from "@/server/api/procedures";
import { createTRPCRouter } from "@/server/api/trpc";

export const availabilityRouter = createTRPCRouter({
  /** The signed-in volunteer's answer for a term. */
  mine: authorizedProcedure({
    permission: { "volunteer-profile": ["view"] },
  })
    .input(TermIdInput)
    .query(async ({ input, ctx }) => {
      const currentUser = ctx.currentSessionService.requireUser();
      return await ctx.availabilityService.getAvailability(
        currentUser.id,
        input.termId,
      );
    }),
  termsNeedingAnswer: authorizedProcedure({
    permission: { "volunteer-profile": ["view"] },
  }).query(async ({ ctx }) => {
    const currentUser = ctx.currentSessionService.requireUser();
    return await ctx.availabilityService.getTermsNeedingAnswer(currentUser.id);
  }),
  save: authorizedProcedure({
    permission: { "volunteer-profile": ["update"] },
  })
    .input(SaveAvailabilityInput)
    .mutation(async ({ input, ctx }) => {
      const currentUser = ctx.currentSessionService.requireUser();
      await ctx.availabilityService.saveAvailability(currentUser.id, input);
    }),
  export: authorizedProcedure({ permission: { users: ["view"] } })
    .input(ExportAvailabilityInput)
    .query(async ({ input, ctx }) => {
      return await ctx.availabilityService.getVolunteersForExport(input);
    }),
});
