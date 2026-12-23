import {
  defaultShouldDehydrateQuery,
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";
import { toast } from "sonner";
import { getUserFacingErrorMessage } from "./error-message";
import { superjson } from "./superjson";
import { forceLogout } from "@/lib/auth/logout";
import type { AppRouter } from "./types";

const unauthorized = (error: unknown) =>
  isTRPCClientError<AppRouter>(error) && error.data?.code === "UNAUTHORIZED";

const serviceUnavailable = (error: unknown) =>
  isTRPCClientError<AppRouter>(error) &&
  error.data?.code === "SERVICE_UNAVAILABLE";

const shouldRetry = (attempt: number, error: unknown) => {
  if (isTRPCClientError<AppRouter>(error)) {
    const code = error.data?.code;
    if (
      code === "TOO_MANY_REQUESTS" ||
      code === "GATEWAY_TIMEOUT" ||
      code === "TIMEOUT" ||
      code === "SERVICE_UNAVAILABLE" ||
      code === "INTERNAL_SERVER_ERROR"
    ) {
      return attempt < 3;
    }
  }
  return false;
};

const handleError = (error: unknown, suppressToast?: boolean) => {
  if (unauthorized(error)) {
    void forceLogout();
    return;
  }
  if (!suppressToast && serviceUnavailable(error)) {
    toast.error("Service temporarily unavailable", {
      id: "service-unavailable",
      description: "Please try again shortly.",
    });
    return;
  }
  if (!suppressToast) {
    toast.error(getUserFacingErrorMessage(error));
  }
};

export const createQueryClient = () =>
  new QueryClient({
    mutationCache: new MutationCache({
      onError: (error, _1, _2, mutation) =>
        handleError(error, mutation.meta?.suppressToast === true),
    }),
    queryCache: new QueryCache({
      onError: (error, query) =>
        handleError(error, query.meta?.suppressToast === true),
    }),
    defaultOptions: {
      queries: {
        // With SSR, we usually want to set some default staleTime
        // above 0 to avoid refetching immediately on the client
        staleTime: 30 * 1000,
        retry: (attempt, error) => {
          if (unauthorized(error)) return false;
          return shouldRetry(attempt, error);
        },
        retryDelay: (attempt) => 1000 * 2 ** attempt,
        meta: { suppressToast: false },
      },
      dehydrate: {
        serializeData: superjson.serialize,
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
      },
      hydrate: {
        deserializeData: superjson.deserialize,
      },
    },
  });
