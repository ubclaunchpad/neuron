import { TRPCError } from "@trpc/server";

export class NeuronError extends TRPCError {
  constructor(message: string, code: TRPCError["code"], cause?: unknown) {
    super({ message, code, cause });
  }
}

export const NeuronErrorCodes = {
  NOT_FOUND: "NOT_FOUND",
  BAD_REQUEST: "BAD_REQUEST",
  CONFLICT: "CONFLICT",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
  INTERNAL_SERVER_ERROR: "INTERNAL_SERVER_ERROR",
} as const;
