import { initTRPC } from "@trpc/server";
import { superjson } from "@/trpc/superjson";
import { ZodError } from "zod";
import { GENERIC_ERROR_MESSAGE } from "@/lib/error-messages";
import type { TRPCContext } from "./trpc-context";

/**
 * 1. INITIALIZATION
 *
 * This is where the tRPC API is initialized, connecting the context and transformer. We also parse
 * ZodErrors so that you get type safety on the frontend if your procedure fails due to validation
 * errors on the backend.
 */
export const trpc = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    // Internal errors can contain infrastructure details even when explicitly
    // thrown as NeuronError. The route's onError retains the original for logs.
    const internal = error.code === "INTERNAL_SERVER_ERROR";
    return {
      ...shape,
      message: internal ? GENERIC_ERROR_MESSAGE : shape.message,
      data: {
        ...shape.data,
        zodError:
          error.code === "BAD_REQUEST" && error.cause instanceof ZodError
            ? error.cause.flatten()
            : null,
      },
    };
  },
});

/**
 * Create a server-side caller.
 *
 * @see https://trpc.io/docs/server/server-side-calls
 */
export const createCallerFactory = trpc.createCallerFactory;

/**
 * 2. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 *
 * These are the pieces you use to build your tRPC API. You should import these a lot in the
 * "/src/server/api/routers" directory.
 */

/**
 * This is how you create new routers and sub-routers in your tRPC API.
 *
 * @see https://trpc.io/docs/router
 */
export const createTRPCRouter = trpc.router;

/**
 * This is how you create new middleware in your tRPC API.
 *
 * @see https://trpc.io/docs/router
 */
export const createTRPCMiddleware = trpc.middleware;
