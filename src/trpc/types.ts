import type { inferRouterOutputs } from "@trpc/server";
import type { appRouter } from "@/server/api/root";

export type AppRouter = typeof appRouter;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
