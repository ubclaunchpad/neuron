import { env } from "@/env";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type { Session } from "@/lib/auth";
import { getRootContainer } from "@/server/api/di-container";
import {
  MigrationsFolder,
  MigrationsSchema,
  MigrationsTable,
} from "@/server/db/migration-config";
import type { IImageService } from "@/server/services/imageService";
import { asValue } from "awilix";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readFile } from "node:fs/promises";
import { buildTerms, SEED_PASSWORD, seedEmail } from "./data";
import { isLocalDevelopment } from "./guard";
import { clearDatabase, isEmpty, seedDatabase } from "./seed";

function refuse(message: string): never {
  console.error(message);
  process.exit(1);
}

async function uploadImage(
  imageService: IImageService,
  name: string,
): Promise<string> {
  const image = await readFile(
    new URL(`./images/${name}.webp`, import.meta.url),
  );
  const { url, key } = await imageService.getPresignedUrl("webp");
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "image/webp" },
    body: image,
  });
  if (!response.ok) {
    throw new Error(`Could not store ${name}.webp: ${response.status}`);
  }
  return key;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  if (args.some((arg) => arg !== "--reset")) {
    refuse("Usage: pnpm db:seed [--reset]");
  }
  const reset = args.includes("--reset");

  if (!isLocalDevelopment(env)) {
    refuse(
      "Refusing to seed: this only runs in development, with DATABASE_URL, MINIO_HOST, and NEURON_BASE_URL all pointing at this machine.",
    );
  }
  const databaseName = new URL(env.DATABASE_URL).pathname.slice(1);

  const now = Temporal.Now.zonedDateTimeISO(NEURON_TIMEZONE);
  const scope = getRootContainer().createScope();
  scope.register({ session: asValue<Session | undefined>(undefined) });
  const { db, termService, classService, imageService } = scope.cradle;

  if (!reset && !(await isEmpty(db))) {
    refuse(
      `Database "${databaseName}" already has data. To delete all of it and start again, run: pnpm db:seed --reset`,
    );
  }

  // First, so a missing image or unreachable MinIO fails before the database
  // changes.
  const images = new Map<string, string>();
  for (const { image } of buildTerms(now).flatMap(({ classes }) => classes)) {
    if (image && !images.has(image)) {
      images.set(image, await uploadImage(imageService, image));
    }
  }

  await migrate(db, {
    migrationsFolder: MigrationsFolder,
    migrationsSchema: MigrationsSchema,
    migrationsTable: MigrationsTable,
  });
  if (reset) {
    console.log(`Deleting everything in "${databaseName}"`);
    await clearDatabase(db);
  }

  await seedDatabase({
    db,
    termService,
    classService,
    images,
    now,
  });

  console.log(`Seeded "${databaseName}". Every password is ${SEED_PASSWORD}`);
  for (const key of ["admin", "instructor", "volunteer"]) {
    console.log(`  ${seedEmail(key)}`);
  }
}

// The app's shared connection stays open, so exit explicitly.
main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
