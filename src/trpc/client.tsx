"use client";

import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { httpBatchLink, isTRPCClientError, loggerLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import { useState } from "react";
import { superjson } from "./superjson";
import cleanDeep from "clean-deep";
import type { SuperJSONResult, SuperJSONValue } from "superjson";

import { createQueryClient } from "./query-client";
import type { AppRouter, RouterInputs, RouterOutputs } from "./types";

let clientQueryClientSingleton: QueryClient | undefined = undefined;
const getQueryClient = () => {
  if (typeof window === "undefined") {
    // Server: always make a new query client
    return createQueryClient();
  }
  // Browser: use singleton pattern to keep the same query client
  clientQueryClientSingleton ??= createQueryClient();

  return clientQueryClientSingleton;
};

export const clientApi = createTRPCReact<AppRouter>();

export function TRPCReactProvider(props: { children: React.ReactNode }) {
  const queryClient = getQueryClient();

  const [trpcClient] = useState(() =>
    clientApi.createClient({
      links: [
        loggerLink({
          enabled: (op) => {
            if (
              process.env.NODE_ENV !== "development" ||
              op.direction !== "down"
            ) {
              return false;
            }

            if (isTRPCClientError<AppRouter>(op.result)) {
              const code = op.result.data?.code;
              return code === "INTERNAL_SERVER_ERROR";
            }

            return true;
          },
        }),
        httpBatchLink({
          transformer: {
            deserialize: (object: SuperJSONResult) =>
              superjson.deserialize<unknown>(object),
            serialize: (object: SuperJSONValue) => {
              const cleaned = cleanDeep(object, {
                nullValues: false,
                emptyStrings: false,
              });
              return superjson.serialize(cleaned);
            },
          },
          url: getBaseUrl() + "/api",
          headers: () => {
            const headers = new Headers();
            headers.set("x-trpc-source", "nextjs-react");
            return headers;
          },
        }),
      ],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <clientApi.Provider client={trpcClient} queryClient={queryClient}>
        {props.children}
      </clientApi.Provider>
    </QueryClientProvider>
  );
}

function getBaseUrl() {
  if (typeof window !== "undefined") return window.location.origin;

  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;

  return `http://localhost:${process.env.PORT ?? 3000}`;
}
