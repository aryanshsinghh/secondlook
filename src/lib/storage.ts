import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "@/lib/config";

/**
 * File storage for request attachments.
 *
 * - `local`: files on disk under UPLOAD_DIR. Right for development and for
 *   single-server self-hosting with a persistent volume.
 * - `s3`: any S3-compatible bucket (AWS S3, Cloudflare R2, MinIO, Backblaze).
 *
 * Files are never served from a public URL: downloads go through
 * /api/files/[id], which checks that the viewer is allowed to see the request.
 */

export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

/** Extensions we accept. Anything executable or scriptable in a browser is left out. */
export const ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "xlsx",
  "xls",
  "xlsm",
  "csv",
  "tsv",
  "ods",
  "numbers",
  "docx",
  "doc",
  "odt",
  "pages",
  "txt",
  "md",
  "rtf",
  "pptx",
  "ppt",
  "key",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "json",
  "yaml",
  "yml",
  "xml",
  "sql",
  "ipynb",
  "py",
  "js",
  "ts",
  "tsx",
  "jsx",
  "go",
  "rs",
  "java",
  "rb",
  "php",
  "css",
  "zip",
  "fig",
  "sketch",
]);

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

export function sanitizeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "file";
  const clean = base
    .replace(/[^\w.\- ()]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return clean || "file";
}

export function newStorageKey(filename: string): string {
  const now = new Date();
  const ext = extensionOf(filename);
  return `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}${ext ? `.${ext}` : ""}`;
}

function assertSafeKey(key: string): void {
  if (!/^[A-Za-z0-9/_.\-]+$/.test(key) || key.includes("..") || key.startsWith("/")) {
    throw new Error("Invalid storage key");
  }
}

function localDriver(): StorageDriver {
  const root = path.resolve(/*turbopackIgnore: true*/ process.cwd(), getConfig().storage.uploadDir);
  const resolve = (key: string) => {
    assertSafeKey(key);
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error("Invalid storage key");
    return full;
  };
  return {
    async put(key, data) {
      const full = resolve(key);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, data);
    },
    async get(key) {
      try {
        return await fs.readFile(resolve(key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await fs.rm(resolve(key), { force: true });
    },
  };
}

function s3Driver(): StorageDriver {
  const { s3 } = getConfig().storage;
  if (!s3.bucket || !s3.accessKeyId || !s3.secretAccessKey) {
    throw new Error("STORAGE_DRIVER=s3 requires S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY");
  }
  const base = s3.endpoint ? `${s3.endpoint.replace(/\/+$/, "")}/${s3.bucket}` : `https://${s3.bucket}.s3.${s3.region}.amazonaws.com`;
  const clientPromise = import("aws4fetch").then(
    ({ AwsClient }) =>
      new AwsClient({
        accessKeyId: s3.accessKeyId!,
        secretAccessKey: s3.secretAccessKey!,
        region: s3.region,
        service: "s3",
      }),
  );
  const url = (key: string) => {
    assertSafeKey(key);
    return `${base}/${key}`;
  };
  return {
    async put(key, data, contentType) {
      const client = await clientPromise;
      const res = await client.fetch(url(key), {
        method: "PUT",
        body: new Uint8Array(data),
        headers: { "Content-Type": contentType },
      });
      if (!res.ok) throw new Error(`S3 upload failed with ${res.status}: ${(await res.text()).slice(0, 200)}`);
    },
    async get(key) {
      const client = await clientPromise;
      const res = await client.fetch(url(key));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`S3 download failed with ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    async delete(key) {
      const client = await clientPromise;
      const res = await client.fetch(url(key), { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error(`S3 delete failed with ${res.status}`);
    },
  };
}

let driver: StorageDriver | undefined;

export function getStorage(): StorageDriver {
  if (!driver) driver = getConfig().storage.driver === "s3" ? s3Driver() : localDriver();
  return driver;
}

/** Test helper. */
export function setStorageForTests(next: StorageDriver | undefined): void {
  driver = next;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
