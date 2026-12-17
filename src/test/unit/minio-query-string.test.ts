/**
 * Regression coverage for `minio@8.0.7` + `query-string@10` (`pnpm.overrides`).
 *
 * `query-string@10` only has a default export, but `minio@8.0.7` imports it as a
 * namespace (`import * as qs` / `_interopRequireWildcard(require(...))`), so
 * `qs.stringify` was `undefined` and every presigned URL request failed with
 * `TypeError: qs.stringify is not a function`. `patches/minio+8.0.7.patch`
 * rewrites those imports; these tests use the real (un-mocked) `minio` package.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as Minio from "minio";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ImageService } from "@/server/services/imageService";

const nodeRequire = createRequire(import.meta.url);
const minioCjsEntry = nodeRequire.resolve("minio");
const queryStringEntry = createRequire(minioCjsEntry).resolve("query-string");

type MinioModule = typeof Minio;

const clientOptions = {
  endPoint: "localhost",
  port: 9000,
  useSSL: false,
  accessKey: "testadmin",
  secretKey: "testpassword",
  // A fixed region skips the network bucket-region lookup.
  region: "us-east-1",
};

const requestDate = new Date("2026-01-02T03:04:05.000Z");

async function expectPresignedUrlsWork(minio: MinioModule) {
  const client = new minio.Client(clientOptions);

  const putUrl = new URL(
    await client.presignedUrl("PUT", "neuron", "avatar.png", 300),
  );
  expect(putUrl.pathname).toBe("/neuron/avatar.png");
  expect(putUrl.searchParams.get("X-Amz-Expires")).toBe("300");
  expect(putUrl.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);

  const getUrl = new URL(
    await client.presignedUrl(
      "GET",
      "neuron",
      "avatar.png",
      60,
      { "response-content-type": "image/png" },
      requestDate,
    ),
  );
  expect(getUrl.searchParams.get("response-content-type")).toBe("image/png");
  expect(getUrl.searchParams.get("X-Amz-Date")).toBe("20260102T030405Z");
}

function expectTaggingHeaderWorks(minio: MinioModule) {
  const destination = new minio.CopyDestinationOptions({
    Bucket: "neuron",
    Object: "avatar.png",
    UserTags: { owner: "neuron", note: "a b" },
  });

  expect(destination.getHeaders()["X-Amz-Tagging"]).toBe(
    "note=a%20b&owner=neuron",
  );
}

describe("minio with query-string@10", () => {
  it("resolves query-string@10, which only has a default export", () => {
    const pkg = JSON.parse(
      fs.readFileSync(
        path.join(path.dirname(queryStringEntry), "package.json"),
        "utf8",
      ),
    ) as { version: string };
    expect(pkg.version).toMatch(/^10\./);

    // Load via Node's native `require(esm)` (as minio's CJS build does) rather
    // than Vite, whose interop would copy default-export members onto it.
    const queryString = nodeRequire(queryStringEntry) as Record<
      string,
      unknown
    > & { default: { stringify: unknown } };
    expect(queryString).not.toHaveProperty("stringify");
    expect(typeof queryString.default.stringify).toBe("function");
  });

  describe("ESM build (dist/esm)", () => {
    it("generates presigned URLs", async () => {
      await expectPresignedUrlsWork(Minio);
    });

    it("stringifies object tags in helpers", () => {
      expectTaggingHeaderWorks(Minio);
    });
  });

  describe("CJS build (dist/main)", () => {
    const minioCjs = nodeRequire("minio") as MinioModule;

    it("loads the CommonJS entry point", () => {
      expect(minioCjsEntry).toMatch(/dist[\\/]main[\\/]minio\.js$/);
    });

    it("generates presigned URLs", async () => {
      await expectPresignedUrlsWork(minioCjs);
    });

    it("stringifies object tags in helpers", () => {
      expectTaggingHeaderWorks(minioCjs);
    });
  });
});

describe("ImageService.getPresignedUrl with the real minio client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a signed PUT URL for a generated object key", async () => {
    // Stub only the network calls; URL signing runs through real minio code.
    vi.spyOn(Minio.Client.prototype, "bucketExists").mockResolvedValue(true);
    vi.spyOn(Minio.Client.prototype, "setBucketPolicy").mockResolvedValue();
    vi.spyOn(Minio.Client.prototype, "getBucketRegionAsync").mockResolvedValue(
      "us-east-1",
    );

    const { url, key } = await new ImageService().getPresignedUrl("png");

    expect(key).toMatch(/^[0-9a-f-]{36}\.png$/);
    const parsed = new URL(url);
    expect(parsed.pathname).toBe(`/neuron-test/${key}`);
    expect(parsed.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(parsed.searchParams.get("X-Amz-Signature")).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });
});
