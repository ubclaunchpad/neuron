import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const port = z.coerce.number().int().min(0).max(65535);

// Without a scheme, "localhost:9000" would otherwise pass as a URL.
const httpUrl = z.url({
  protocol: /^https?$/,
  error: "Must be a URL starting with http:// or https://",
});

/** @param {string | undefined} url */
const isLocal = (url) =>
  !url ||
  ["localhost", "127.0.0.1", "[::1]"].includes(URL.parse(url)?.hostname ?? "");

export const env = createEnv({
  /**
   * Server-side env vars
   */
  server: {
    DATABASE_URL: z.url(),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32)
      .refine(
        (secret) =>
          !secret.startsWith("local-development-only") ||
          (isLocal(process.env.NEURON_BASE_URL) &&
            isLocal(process.env.BETTER_AUTH_URL)),
        "This is the public example secret. Generate one with ./gen-pass.sh.",
      ),
    NEURON_BASE_URL: httpUrl,
    SMTP_HOST: z.string(),
    SMTP_PORT: port,
    SMTP_USER: z.string(),
    SMTP_PASS: z.string(),
    MAIL_FROM: z.string(),
    REDIS_URL: z.url(),
    MINIO_ROOT_USER: z.string(),
    MINIO_ROOT_PASSWORD: z.string(),
    MINIO_HOST: z.string(),
    MINIO_PORT: port.optional(),
    MINIO_BUCKET: z.string(),
    MINIO_USE_SSL: z.string().transform((val) => val === "true"),
    FILES_BASE_URL: httpUrl,
    FILES_BUCKET: z.string(),

    // Sentry / Bugsink
    SENTRY_DSN: z.string().url(),
  },

  /**
   * Client-side env vars (must start with NEXT_PUBLIC_)
   */
  client: {},

  /**
   * Raw runtime env mapping
   */
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    NEURON_BASE_URL: process.env.NEURON_BASE_URL,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    MAIL_FROM: process.env.MAIL_FROM,
    REDIS_URL: process.env.REDIS_URL,
    MINIO_ROOT_USER: process.env.MINIO_ROOT_USER,
    MINIO_ROOT_PASSWORD: process.env.MINIO_ROOT_PASSWORD,
    MINIO_HOST: process.env.MINIO_HOST,
    MINIO_PORT: process.env.MINIO_PORT,
    MINIO_BUCKET: process.env.MINIO_BUCKET,
    MINIO_USE_SSL: process.env.MINIO_USE_SSL,

    FILES_BASE_URL: process.env.FILES_BASE_URL,
    FILES_BUCKET: process.env.FILES_BUCKET,

    SENTRY_DSN: process.env.SENTRY_DSN,
  },

  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});
