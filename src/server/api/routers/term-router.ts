import { hasPermission } from "@/lib/auth/extensions/permissions";
import {
  CreateTermInput,
  TermIdInput,
  UpdateTermInput,
} from "@/models/api/term";
import { authorizedProcedure } from "@/server/api/procedures";
import { createTRPCRouter } from "@/server/api/trpc";
import type { TRPCContext } from "@/server/api/trpc-context";
import { TRPCError } from "@trpc/server";

/** create and update only require terms:create; publishing through either
 * also needs terms:publish, matching the publish procedure. */
function assertCanPublish(ctx: TRPCContext, published: boolean | undefined) {
  if (
    published &&
    !hasPermission({
      user: ctx.currentSessionService.requireUser(),
      permission: { terms: ["publish"] },
    })
  ) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
}

export const termRouter = createTRPCRouter({
  all: authorizedProcedure({ permission: { terms: ["view"] } }).query(
    async ({ ctx }) => {
      const terms = await ctx.termService.getAllTerms();
      return terms;
    },
  ),
  byId: authorizedProcedure({ permission: { terms: ["view"] } })
    .input(TermIdInput)
    .query(async ({ input, ctx }) => {
      const term = await ctx.termService.getTerm(input.termId);
      return term;
    }),
  current: authorizedProcedure({ permission: { terms: ["view"] } }).query(
    async ({ ctx }) => {
      return await ctx.termService.getCurrentTerm();
    },
  ),
  create: authorizedProcedure({ permission: { terms: ["create"] } })
    .input(CreateTermInput)
    .mutation(async ({ input, ctx }) => {
      assertCanPublish(ctx, input.published);
      const id = await ctx.termService.createTerm(input);
      return id;
    }),
  preview: authorizedProcedure({ permission: { terms: ["create"] } })
    .input(UpdateTermInput)
    .mutation(({ ctx, input }) => {
      assertCanPublish(ctx, input.published);
      return ctx.termService.previewTerm(input);
    }),
  update: authorizedProcedure({ permission: { terms: ["create"] } })
    .input(UpdateTermInput)
    .mutation(async ({ input, ctx }) => {
      assertCanPublish(ctx, input.published);
      await ctx.termService.updateTerm(input);
    }),
  delete: authorizedProcedure({ permission: { terms: ["delete"] } })
    .input(TermIdInput)
    .mutation(async ({ input, ctx }) => {
      await ctx.termService.deleteTerm(input.termId);
    }),
  publish: authorizedProcedure({ permission: { terms: ["publish"] } })
    .input(TermIdInput)
    .mutation(async ({ input, ctx }) => {
      await ctx.termService.publishTerm(input.termId);
    }),
  unpublish: authorizedProcedure({ permission: { terms: ["publish"] } })
    .input(TermIdInput)
    .mutation(async ({ input, ctx }) => {
      await ctx.termService.unpublishTerm(input.termId);
    }),
});
