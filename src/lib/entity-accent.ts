import { createPrng } from "@/utils/prngUtils";

export type EntityAccentToken =
  | "var(--entity-accent-1)"
  | "var(--entity-accent-2)"
  | "var(--entity-accent-3)"
  | "var(--entity-accent-4)"
  | "var(--entity-accent-5)"
  | "var(--entity-accent-6)"
  | "var(--entity-accent-7)"
  | "var(--entity-accent-8)"
  | "var(--entity-accent-9)"
  | "var(--entity-accent-10)"
  | "var(--entity-accent-11)"
  | "var(--entity-accent-12)"
  | "var(--entity-accent-13)"
  | "var(--entity-accent-14)"
  | "var(--entity-accent-15)"
  | "var(--entity-accent-16)";

const ENTITY_ACCENT_TOKEN_LIST: EntityAccentToken[] = [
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
];

export const ENTITY_ACCENT_TOKENS: readonly EntityAccentToken[] =
  ENTITY_ACCENT_TOKEN_LIST;

const DEFAULT_ENTITY_ACCENT: EntityAccentToken = "var(--entity-accent-1)";

/** Deterministically maps an entity label or identifier to a semantic accent CSS variable. */
export function getEntityAccentColor(
  seed: string | undefined,
): EntityAccentToken {
  return createPrng(seed).pick(ENTITY_ACCENT_TOKEN_LIST, DEFAULT_ENTITY_ACCENT);
}
