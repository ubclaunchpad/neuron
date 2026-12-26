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

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

function xorshift(value: number) {
  value ^= value << 13;
  value ^= value >> 17;
  value ^= value << 5;

  return value;
}

function hashSeed(seed: string) {
  let hash = 0;

  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    hash = xorshift(hash);
  }

  return hash;
}

/** Deterministically maps an entity label or identifier to a semantic accent CSS variable. */
export function getEntityAccentColor(seed = ""): EntityAccentToken {
  const value = xorshift(hashSeed(seed) || 1);
  const fraction = (value - INT32_MIN) / (INT32_MAX - INT32_MIN);

  return (
    ENTITY_ACCENT_TOKENS[Math.floor(fraction * ENTITY_ACCENT_TOKENS.length)] ??
    ENTITY_ACCENT_TOKENS[0]
  );
}
