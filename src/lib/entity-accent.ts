import { createPrng } from "@/utils/prngUtils";

export const ENTITY_ACCENT_TOKENS = [
  "var(--entity-accent-1)",
  "var(--entity-accent-2)",
  "var(--entity-accent-3)",
  "var(--entity-accent-4)",
  "var(--entity-accent-5)",
  "var(--entity-accent-6)",
  "var(--entity-accent-7)",
  "var(--entity-accent-8)",
  "var(--entity-accent-9)",
  "var(--entity-accent-10)",
  "var(--entity-accent-11)",
  "var(--entity-accent-12)",
  "var(--entity-accent-13)",
  "var(--entity-accent-14)",
  "var(--entity-accent-15)",
  "var(--entity-accent-16)",
] as const;

export type EntityAccentToken = (typeof ENTITY_ACCENT_TOKENS)[number];

const ENTITY_ACCENT_TOKEN_LIST: EntityAccentToken[] = [...ENTITY_ACCENT_TOKENS];
const DEFAULT_ENTITY_ACCENT: EntityAccentToken = ENTITY_ACCENT_TOKENS[0];

/** Deterministically maps an entity label or identifier to a semantic accent CSS variable. */
export function getEntityAccentColor(
  seed: string | undefined,
): EntityAccentToken {
  return createPrng(seed).pick(ENTITY_ACCENT_TOKEN_LIST, DEFAULT_ENTITY_ACCENT);
}
