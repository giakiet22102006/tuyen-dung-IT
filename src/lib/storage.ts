import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { CV_SIGNED_URL_TTL_SECONDS } from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import { buildSupabaseServerHeaders } from "@/lib/supabase-headers";

const SUPABASE_TIMEOUT_MS = 15_000;
const MAX_STORAGE_ERROR_DETAIL_CHARS = 200;

async function createSupabaseStorageError(operation: string, response: Response): Promise<Error> {
  let detail = "";
  try {
    const rawText = await response.text();
    detail = rawText.replace(/\s+/g, " ").trim().slice(0, MAX_STORAGE_ERROR_DETAIL_CHARS);
  } catch {
    detail = "";
  }

  if (detail) {
    return new Error(`Supabase ${operation} failed (${response.status}): ${detail}`);
  }
  return new Error(`Supabase ${operation} failed (${response.status}).`);
}

export interface SignedPrivateUrlResult {
  url: string;
  mode: "supabase" | "local";
}

function assertSafeStorageKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key || key.length > 512) {
    throw new Error("Invalid storage key.");
  }
  if (
    key.includes("\0") ||
    key.includes("\\") ||
    key.includes(":") ||
    key.startsWith("/") ||
    key.endsWith("/")
  ) {
    throw new Error("Invalid storage key: path traversal or absolute path is forbidden.");
  }

  const segments = key.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") {
      throw new Error("Invalid storage key: traversal segments are forbidden.");
    }
  }
  return segments.join("/");
}

function getSupabaseConfig(): {
  url: string;
  serviceRoleKey: string;
  bucket: string;
} | null {
  const env = getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return {
    url: env.SUPABASE_URL.replace(/\/+$/, ""),
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    bucket: env.SUPABASE_CV_BUCKET,
  };
}

function getLocalStorageRoot(): string {
  const env = getServerEnv();
  return path.resolve(
    /*turbopackIgnore: true*/
    env.LOCAL_CV_STORAGE_DIR ?? path.join(process.cwd(), "storage/private/cv")
  );
}

function resolveLocalPath(key: string): string {
  const safeKey = assertSafeStorageKey(key);
  const root = getLocalStorageRoot();
  const target = path.resolve(root, safeKey);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error("Storage path escaped private root directory.");
  }
  return target;
}

function encodeStoragePath(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function signLocalPayload(key: string, expires: string): string {
  const secret = getServerEnv().BETTER_AUTH_SECRET;
  return crypto.createHmac("sha256", secret).update(`${key}:${expires}`).digest("hex");
}

export async function putPrivateObject(
  key: string,
  body: Buffer,
  contentType: string
): Promise<void> {
  const safeKey = assertSafeStorageKey(key);
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/${encodeURIComponent(supabase.bucket)}/${encodeStoragePath(safeKey)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey, {
        "Content-Type": contentType,
        "x-upsert": "true",
      }),
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw await createSupabaseStorageError("storage upload", response);
    }
    return;
  }

  const filePath = resolveLocalPath(safeKey);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, body);
}

export async function getPrivateObject(key: string): Promise<Buffer | null> {
  const safeKey = assertSafeStorageKey(key);
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/${encodeURIComponent(supabase.bucket)}/${encodeStoragePath(safeKey)}`;
    const response = await fetch(endpoint, {
      method: "GET",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw await createSupabaseStorageError("storage read", response);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  const filePath = resolveLocalPath(safeKey);
  try {
    return await fs.readFile(/*turbopackIgnore: true*/ filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

export async function copyPrivateObject(sourceKey: string, destKey: string): Promise<void> {
  const safeSource = assertSafeStorageKey(sourceKey);
  const safeDest = assertSafeStorageKey(destKey);
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/copy`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({
        bucketId: supabase.bucket,
        sourceKey: safeSource,
        destinationKey: safeDest,
      }),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw await createSupabaseStorageError("storage copy", response);
    }
    return;
  }

  const srcPath = resolveLocalPath(safeSource);
  const dstPath = resolveLocalPath(safeDest);
  await fs.mkdir(path.dirname(dstPath), { recursive: true });
  await fs.copyFile(srcPath, dstPath);
}

export async function deletePrivateObject(key: string): Promise<void> {
  const safeKey = assertSafeStorageKey(key);
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/${encodeURIComponent(supabase.bucket)}/${encodeStoragePath(safeKey)}`;
    const response = await fetch(endpoint, {
      method: "DELETE",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (response.status === 404) {
      return;
    }
    if (!response.ok) {
      throw await createSupabaseStorageError("storage delete", response);
    }
    return;
  }

  const filePath = resolveLocalPath(safeKey);
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw err;
  }
}

export async function createSignedPrivateUrl(
  key: string,
  expiresInSeconds: number = CV_SIGNED_URL_TTL_SECONDS
): Promise<SignedPrivateUrlResult> {
  const safeKey = assertSafeStorageKey(key);
  const ttl = Math.max(10, Math.floor(expiresInSeconds));
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/sign/${encodeURIComponent(supabase.bucket)}/${encodeStoragePath(safeKey)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ expiresIn: ttl }),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw await createSupabaseStorageError("signed URL generation", response);
    }

    const data = (await response.json()) as { signedURL?: string };
    if (!data.signedURL) {
      throw new Error("Supabase signed URL response missing signedURL.");
    }

    const fullUrl = data.signedURL.startsWith("http")
      ? data.signedURL
      : `${supabase.url}/storage/v1${data.signedURL.startsWith("/") ? "" : "/"}${data.signedURL}`;

    return { url: fullUrl, mode: "supabase" };
  }

  const expires = String(Math.floor(Date.now() / 1000) + ttl);
  const sig = signLocalPayload(safeKey, expires);
  const url = `/api/storage/signed?key=${encodeURIComponent(safeKey)}&expires=${encodeURIComponent(expires)}&sig=${encodeURIComponent(sig)}`;

  return { url, mode: "local" };
}

export function verifyLocalSignedToken(key: string, expires: string, sig: string): boolean {
  if (!key || !expires || !sig) {
    return false;
  }

  let safeKey: string;
  try {
    safeKey = assertSafeStorageKey(key);
  } catch {
    return false;
  }

  const expiresNum = Number.parseInt(expires, 10);
  if (!Number.isFinite(expiresNum) || String(expiresNum) !== expires) {
    return false;
  }
  if (expiresNum <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expected = signLocalPayload(safeKey, expires);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(sig, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export interface PublicAssetUploadResult {
  url: string;
  mode: "supabase" | "local";
}

function getLocalPublicAssetRoot(bucket: string): string {
  const safeBucket = assertSafeStorageKey(bucket);
  return path.resolve(
    /*turbopackIgnore: true*/
    process.cwd(),
    "public",
    "uploads",
    safeBucket
  );
}

function resolveLocalPublicAssetPath(bucket: string, key: string): string {
  const safeKey = assertSafeStorageKey(key);
  const root = getLocalPublicAssetRoot(bucket);
  const target = path.resolve(root, safeKey);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error("Storage path escaped public uploads root directory.");
  }
  return target;
}

export async function putPublicAsset(
  key: string,
  body: Buffer,
  contentType: string,
  bucketOverride?: string
): Promise<PublicAssetUploadResult> {
  const safeKey = assertSafeStorageKey(key);
  const env = getServerEnv();
  const bucket = assertSafeStorageKey(bucketOverride ?? env.SUPABASE_LOGO_BUCKET);
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(safeKey)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey, {
        "Content-Type": contentType,
        "x-upsert": "true",
        "cache-control": "31536000",
      }),
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw await createSupabaseStorageError("public asset upload", response);
    }

    return {
      url: `${supabase.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeStoragePath(safeKey)}`,
      mode: "supabase",
    };
  }

  const filePath = resolveLocalPublicAssetPath(bucket, safeKey);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, body);

  return {
    url: `/uploads/${encodeURIComponent(bucket)}/${encodeStoragePath(safeKey)}`,
    mode: "local",
  };
}

export async function deletePublicAsset(key: string, bucketOverride?: string): Promise<void> {
  const safeKey = assertSafeStorageKey(key);
  const env = getServerEnv();
  const bucket = assertSafeStorageKey(bucketOverride ?? env.SUPABASE_LOGO_BUCKET);
  const supabase = getSupabaseConfig();

  if (supabase) {
    const endpoint = `${supabase.url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(safeKey)}`;
    const response = await fetch(endpoint, {
      method: "DELETE",
      headers: buildSupabaseServerHeaders(supabase.serviceRoleKey),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (response.status === 404) {
      return;
    }
    if (!response.ok) {
      throw await createSupabaseStorageError("public asset delete", response);
    }
    return;
  }

  const filePath = resolveLocalPublicAssetPath(bucket, safeKey);
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw err;
  }
}

/**
 * Extracts a managed storage key ONLY when the logo URL lives under the
 * configured logo bucket AND belongs strictly to the given organization's prefix (`orgs/<orgId>/`).
 * External URLs and bundled `/logos/companies/*.svg` assets return null and are never deleted.
 */
export function extractManagedLogoStorageKey(
  logoUrl: string | null | undefined,
  orgId: string,
  bucketOverride?: string
): string | null {
  if (!logoUrl) {
    return null;
  }
  const trimmed = logoUrl.trim();
  if (!trimmed) {
    return null;
  }

  const env = getServerEnv();
  const bucket = bucketOverride ?? env.SUPABASE_LOGO_BUCKET;
  const expectedOrgPrefix = `orgs/${orgId}/`;

  const localPrefix = `/uploads/${encodeURIComponent(bucket)}/`;
  if (trimmed.startsWith(localPrefix)) {
    const decoded = decodeURIComponent(trimmed.slice(localPrefix.length));
    return decoded.startsWith(expectedOrgPrefix) ? decoded : null;
  }

  if (env.SUPABASE_URL) {
    const supabasePrefix = `${env.SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/${encodeURIComponent(bucket)}/`;
    if (trimmed.startsWith(supabasePrefix)) {
      const decoded = decodeURIComponent(trimmed.slice(supabasePrefix.length));
      return decoded.startsWith(expectedOrgPrefix) ? decoded : null;
    }
  }

  return null;
}
