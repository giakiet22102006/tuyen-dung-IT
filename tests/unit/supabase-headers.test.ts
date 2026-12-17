// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import {
  copyPrivateObject,
  createSignedPrivateUrl,
  deletePrivateObject,
  getPrivateObject,
  putPrivateObject,
} from "@/lib/storage";
import {
  buildSupabaseServerHeaders,
  isCompactJwtKey,
  normalizeSupabaseKey,
} from "@/lib/supabase-headers";

const SAMPLE_JWT_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signaturePayload123";
const SAMPLE_SECRET_KEY = "sb_secret_staging_opaque_key_2026_abcdef";

describe("buildSupabaseServerHeaders", () => {
  it("attaches both apikey and Authorization Bearer for legacy 3-segment JWT keys", () => {
    const headers = buildSupabaseServerHeaders(SAMPLE_JWT_KEY, {
      "Content-Type": "application/json",
    });

    expect(isCompactJwtKey(SAMPLE_JWT_KEY)).toBe(true);
    expect(headers).toEqual({
      "Content-Type": "application/json",
      apikey: SAMPLE_JWT_KEY,
      Authorization: `Bearer ${SAMPLE_JWT_KEY}`,
    });
  });

  it("attaches only apikey and omits Authorization Bearer for modern sb_secret_ keys", () => {
    const headers = buildSupabaseServerHeaders(SAMPLE_SECRET_KEY, {
      "Content-Type": "application/pdf",
      "x-upsert": "true",
    });

    expect(isCompactJwtKey(SAMPLE_SECRET_KEY)).toBe(false);
    expect(headers).toEqual({
      "Content-Type": "application/pdf",
      "x-upsert": "true",
      apikey: SAMPLE_SECRET_KEY,
    });
    expect("Authorization" in headers).toBe(false);
  });

  it("trims whitespace and strips wrapping single or double quotes for both key formats", () => {
    expect(normalizeSupabaseKey(`  "${SAMPLE_SECRET_KEY}" \r\n`)).toBe(SAMPLE_SECRET_KEY);
    expect(normalizeSupabaseKey(`  '${SAMPLE_JWT_KEY}'  `)).toBe(SAMPLE_JWT_KEY);
    expect(normalizeSupabaseKey(`  '" ${SAMPLE_SECRET_KEY} "'  `)).toBe(SAMPLE_SECRET_KEY);

    const secretHeaders = buildSupabaseServerHeaders(`  "${SAMPLE_SECRET_KEY}"  `);
    expect(secretHeaders).toEqual({ apikey: SAMPLE_SECRET_KEY });
    expect("Authorization" in secretHeaders).toBe(false);

    const jwtHeaders = buildSupabaseServerHeaders(` '${SAMPLE_JWT_KEY}'\n`);
    expect(jwtHeaders).toEqual({
      apikey: SAMPLE_JWT_KEY,
      Authorization: `Bearer ${SAMPLE_JWT_KEY}`,
    });
  });

  it("rejects empty or whitespace/quote-only keys and malformed dot segments", () => {
    expect(() => buildSupabaseServerHeaders("   ")).toThrow("Supabase server API key is empty.");
    expect(() => buildSupabaseServerHeaders('""')).toThrow("Supabase server API key is empty.");
    expect(() => buildSupabaseServerHeaders(" '' ")).toThrow("Supabase server API key is empty.");

    // Malformed dotted string with empty segments is not treated as a valid Compact JWS
    const malformed = buildSupabaseServerHeaders("a..b");
    expect(malformed).toEqual({ apikey: "a..b" });
    expect("Authorization" in malformed).toBe(false);
  });
});

describe("storage.ts and realtime.ts Supabase server headers integration", () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalBucket = process.env.SUPABASE_CV_BUCKET;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;

    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;

    if (originalBucket === undefined) delete process.env.SUPABASE_CV_BUCKET;
    else process.env.SUPABASE_CV_BUCKET = originalBucket;
  });

  it("uses buildSupabaseServerHeaders across all 5 storage operations without Bearer for sb_secret_ keys", async () => {
    process.env.SUPABASE_URL = "https://demo-project.supabase.co/";
    process.env.SUPABASE_SERVICE_ROLE_KEY = `  "${SAMPLE_SECRET_KEY}"  `;
    process.env.SUPABASE_CV_BUCKET = "private-cvs";

    const fetchMock = vi
      .fn()
      // 1. putPrivateObject
      .mockResolvedValueOnce(new Response(JSON.stringify({ Key: "private-cvs/a.pdf" }), { status: 200 }))
      // 2. getPrivateObject
      .mockResolvedValueOnce(new Response(Buffer.from("%PDF-1.7\n%%EOF"), { status: 200 }))
      // 3. copyPrivateObject
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "copied" }), { status: 200 }))
      // 4. deletePrivateObject
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      // 5. createSignedPrivateUrl
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ signedURL: "/object/sign/private-cvs/a.pdf?token=xyz" }), {
          status: 200,
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    await putPrivateObject("candidates/u1/cv.pdf", Buffer.from("%PDF-1.7\n%%EOF"), "application/pdf");
    const body = await getPrivateObject("candidates/u1/cv.pdf");
    expect(body?.toString("latin1")).toContain("%PDF-1.7");
    await copyPrivateObject("candidates/u1/cv.pdf", "snapshots/app1/cv.pdf");
    await deletePrivateObject("candidates/u1/cv.pdf");
    const signed = await createSignedPrivateUrl("snapshots/app1/cv.pdf", 120);

    expect(signed).toEqual({
      url: "https://demo-project.supabase.co/storage/v1/object/sign/private-cvs/a.pdf?token=xyz",
      mode: "supabase",
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);

    for (const [, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      const headers = init.headers as Record<string, string>;
      expect(headers.apikey).toBe(SAMPLE_SECRET_KEY);
      expect("Authorization" in headers).toBe(false);
    }
  });

  it("includes compact truncated error text (<= 200 chars) on non-OK storage responses without leaking keys", async () => {
    process.env.SUPABASE_URL = "https://demo-project.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = SAMPLE_SECRET_KEY;

    const longBody = `{"statusCode":"400","error":"InvalidJWT","message":"${"x".repeat(300)}"}`;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(longBody, { status: 400 })));

    let caught: Error | null = null;
    try {
      await putPrivateObject("candidates/u1/fail.pdf", Buffer.from("%PDF-1.7"), "application/pdf");
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught?.message).toContain("Supabase storage upload failed (400): ");
    expect(caught?.message).toContain("InvalidJWT");
    expect(caught?.message).not.toContain(SAMPLE_SECRET_KEY);

    const detailPart = caught?.message.split("Supabase storage upload failed (400): ")[1] ?? "";
    expect(detailPart.length).toBeLessThanOrEqual(200);
  });

  it("sends apikey without Authorization in broadcastRealtimeEvent for modern sb_secret_ keys", async () => {
    process.env.SUPABASE_URL = "https://demo-project.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = ` '${SAMPLE_SECRET_KEY}' `;

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await broadcastRealtimeEvent({
      topic: "app:11111111-1111-4111-8111-111111111111",
      event: "message_created",
      payload: { id: "m1" },
    });

    expect(result).toEqual({ delivered: true, mode: "supabase", status: 202 });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers).toEqual({
      "Content-Type": "application/json",
      apikey: SAMPLE_SECRET_KEY,
    });
    expect("Authorization" in headers).toBe(false);
  });
});
