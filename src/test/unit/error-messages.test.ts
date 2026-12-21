import { TRPCClientError } from "@trpc/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
  TRPC_ERROR_CODES_BY_KEY,
  type TRPC_ERROR_CODE_KEY,
} from "@trpc/server/rpc";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/error-messages";
import { trpc } from "@/server/api/trpc";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import {
  GENERIC_ERROR_MESSAGE,
  getUserFacingErrorMessage,
} from "@/trpc/error-message";
import type { AppRouter } from "@/trpc/types";

const router = trpc.router({
  crash: trpc.procedure.query(() => {
    throw new Error('Failed query: select * from "user" where id = $1');
  }),
  knownInternal: trpc.procedure.query(() => {
    throw new NeuronError(
      "Error getting presigned PUT URL",
      NeuronErrorCodes.INTERNAL_SERVER_ERROR,
    );
  }),
  internalValidation: trpc.procedure.query(() => {
    z.object({ internalSetting: z.string() }).parse({});
  }),
  inputValidation: trpc.procedure.input(z.string()).query(() => "ok"),
  forbidden: trpc.procedure.query(() => {
    throw new NeuronError(
      "Ask an admin for access.",
      NeuronErrorCodes.FORBIDDEN,
    );
  }),
  notFound: trpc.procedure.query(() => {
    throw new NeuronError(
      "Notification not found.",
      NeuronErrorCodes.NOT_FOUND,
    );
  }),
  badRequest: trpc.procedure.query(() => {
    throw new NeuronError(
      "You already have a coverage request for this shift.",
      NeuronErrorCodes.BAD_REQUEST,
    );
  }),
});

async function serverError(path: keyof typeof router._def.procedures) {
  const response = await fetchRequestHandler({
    endpoint: "/api",
    req: new Request(`http://localhost/api/${path}`),
    router,
    createContext: () => ({}) as never,
  });
  const body = (await response.json()) as {
    error: {
      json: {
        message: string;
        data: { zodError: { fieldErrors: Record<string, string[]> } | null };
      };
    };
  };
  return body.error.json;
}

// Mirrors what the client receives after the server's errorFormatter runs.
function clientError(
  message: string,
  code: TRPC_ERROR_CODE_KEY,
  zodError: {
    formErrors: string[];
    fieldErrors: Record<string, string[]>;
  } | null = null,
) {
  return new TRPCClientError<AppRouter>(message, {
    result: {
      error: {
        message,
        code: TRPC_ERROR_CODES_BY_KEY[code],
        data: { code, zodError, httpStatus: 400 },
      },
    },
  });
}

describe("server error formatting", () => {
  it.each(["crash", "knownInternal", "internalValidation"] as const)(
    "hides internal details for %s",
    async (path) => {
      const error = await serverError(path);
      expect(error.message).toBe(GENERIC_ERROR_MESSAGE);
      expect(error.data.zodError).toBeNull();
    },
  );

  it("keeps actionable domain messages", async () => {
    expect((await serverError("badRequest")).message).toBe(
      "You already have a coverage request for this shift.",
    );
    expect((await serverError("forbidden")).message).toBe(
      "Ask an admin for access.",
    );
    expect((await serverError("notFound")).message).toBe(
      "Notification not found.",
    );
  });

  it("keeps validation details for rejected input", async () => {
    const error = await serverError("inputValidation");
    expect(error.data.zodError).not.toBeNull();
  });
});

describe("getUserFacingErrorMessage", () => {
  it("shows server messages written for users", () => {
    expect(
      getUserFacingErrorMessage(
        clientError(
          "You already have a coverage request for this shift.",
          "BAD_REQUEST",
        ),
      ),
    ).toBe("You already have a coverage request for this shift.");
  });

  it("replaces not-found messages that name record ids", () => {
    expect(
      getUserFacingErrorMessage(
        clientError("Could not find Term with id 9b1c", "NOT_FOUND"),
      ),
    ).toBe("This item no longer exists. Refresh to see the latest.");
  });

  it("replaces input validation details", () => {
    expect(
      getUserFacingErrorMessage(
        clientError('[{"code":"too_small"}]', "BAD_REQUEST", {
          formErrors: [],
          fieldErrors: { email: ["Invalid email"] },
        }),
      ),
    ).toBe("Some details aren't valid. Check them and try again.");
  });

  it("explains errors thrown without a message", () => {
    expect(
      getUserFacingErrorMessage(clientError("FORBIDDEN", "FORBIDDEN")),
    ).toBe("You don't have permission to do that.");
    expect(
      getUserFacingErrorMessage(
        clientError("INTERNAL_SERVER_ERROR", "INTERNAL_SERVER_ERROR"),
      ),
    ).toBe(GENERIC_ERROR_MESSAGE);
  });

  it("reports requests that never reached the API", () => {
    expect(
      getUserFacingErrorMessage(new TRPCClientError("Failed to fetch")),
    ).toBe("Couldn't reach Neuron. Check your connection and try again.");
  });

  it.each([
    "Failed to fetch",
    "Load failed",
    "NetworkError when attempting to fetch resource.",
  ])("explains browser connection failures: %s", (message) => {
    expect(getUserFacingErrorMessage(new TypeError(message))).toBe(
      CONNECTION_ERROR_MESSAGE,
    );
  });

  it("hides programming TypeErrors without blaming the connection", () => {
    expect(
      getUserFacingErrorMessage(
        new TypeError("Cannot read properties of undefined"),
      ),
    ).toBe(GENERIC_ERROR_MESSAGE);
  });

  it("does not ask users to fix validation errors caused by server failures", () => {
    expect(
      getUserFacingErrorMessage(
        clientError(GENERIC_ERROR_MESSAGE, "INTERNAL_SERVER_ERROR", {
          formErrors: [],
          fieldErrors: { internalSetting: ["Required"] },
        }),
      ),
    ).toBe(GENERIC_ERROR_MESSAGE);
  });

  it("keeps client-side messages and falls back for unknown values", () => {
    expect(
      getUserFacingErrorMessage(new Error("Email or password is incorrect.")),
    ).toBe("Email or password is incorrect.");
    expect(getUserFacingErrorMessage("boom")).toBe(GENERIC_ERROR_MESSAGE);
  });
});
