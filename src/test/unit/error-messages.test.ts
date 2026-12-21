import { TRPCClientError } from "@trpc/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
  TRPC_ERROR_CODES_BY_KEY,
  type TRPC_ERROR_CODE_KEY,
} from "@trpc/server/rpc";
import { describe, expect, it } from "vitest";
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
      "Failed to update term",
      NeuronErrorCodes.INTERNAL_SERVER_ERROR,
    );
  }),
  badRequest: trpc.procedure.query(() => {
    throw new NeuronError(
      "You already have a coverage request for this shift.",
      NeuronErrorCodes.BAD_REQUEST,
    );
  }),
});

async function serverMessage(path: keyof typeof router._def.procedures) {
  const response = await fetchRequestHandler({
    endpoint: "/api",
    req: new Request(`http://localhost/api/${path}`),
    router,
    createContext: () => ({}) as never,
  });
  const body = (await response.json()) as {
    error: { json: { message: string } };
  };
  return body.error.json.message;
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
  it("hides the message of unexpected internal errors", async () => {
    await expect(serverMessage("crash")).resolves.toBe(
      "Something went wrong. Try again.",
    );
  });

  it("keeps messages of errors thrown as NeuronError", async () => {
    await expect(serverMessage("knownInternal")).resolves.toBe(
      "Failed to update term",
    );
    await expect(serverMessage("badRequest")).resolves.toBe(
      "You already have a coverage request for this shift.",
    );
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

  it("keeps client-side messages and falls back for unknown values", () => {
    expect(
      getUserFacingErrorMessage(new Error("Email or password is incorrect.")),
    ).toBe("Email or password is incorrect.");
    expect(getUserFacingErrorMessage("boom")).toBe(GENERIC_ERROR_MESSAGE);
  });
});
