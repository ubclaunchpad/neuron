import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";

/** Throws NOT_FOUND naming the first requested ID that has no row. */
export function assertAllFound(
  entity: string,
  ids: string[],
  rows: { id: string }[],
): void {
  if (rows.length === ids.length) return;
  const found = new Set(rows.map((row) => row.id));
  throw new NeuronError(
    `Could not find ${entity} with id ${ids.find((id) => !found.has(id))}`,
    NeuronErrorCodes.NOT_FOUND,
  );
}
