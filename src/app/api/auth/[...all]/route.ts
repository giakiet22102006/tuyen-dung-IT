import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { db } from "@/db";
import { users } from "@/db/schema";
import { auth, revokeUserSecondarySessions } from "@/lib/auth";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

const handlers = toNextJsHandler(auth);

function normalizeAuthPath(requestUrl: string): string {
  return new URL(requestUrl).pathname.replace(/\/+/g, "/").replace(/\/+$/, "").toLowerCase();
}

function isBlockedOrganizationEndpoint(normalizedPath: string): boolean {
  return (
    normalizedPath === "/api/auth/organization" ||
    normalizedPath.startsWith("/api/auth/organization/")
  );
}

async function checkInactiveSessionUser(request: Request): Promise<Response | null> {
  const normalizedPath = normalizeAuthPath(request.url);
  const isTokenPath = normalizedPath === "/api/auth/token";
  const isGetSessionPath = normalizedPath === "/api/auth/get-session";

  if (!isTokenPath && !isGetSessionPath) {
    return null;
  }

  let sessionResult: Awaited<ReturnType<typeof auth.api.getSession>> = null;
  try {
    sessionResult = await auth.api.getSession({ headers: request.headers });
  } catch {
    return null;
  }

  const userId = sessionResult?.user?.id;
  if (!userId) {
    return null;
  }

  const [dbUser] = await db
    .select({
      id: users.id,
      deletedAt: users.deletedAt,
      bannedAt: users.bannedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (dbUser && dbUser.deletedAt === null && dbUser.bannedAt === null) {
    return null;
  }

  // Always await secondaryStorage session revocation before responding (Serverless-safe)
  await revokeUserSecondarySessions(userId);

  if (isTokenPath) {
    return NextResponse.json(
      {
        error: "Account is no longer active or has been suspended",
        code: "ACCOUNT_INACTIVE",
      },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(null, { status: 200, headers: NO_STORE_HEADERS });
}

function wrapAuthHandler(handler: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const normalizedPath = normalizeAuthPath(request.url);
    if (isBlockedOrganizationEndpoint(normalizedPath)) {
      return NextResponse.json(
        { error: "Not found", code: "ENDPOINT_DISABLED" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const inactiveResponse = await checkInactiveSessionUser(request);
    if (inactiveResponse) {
      return inactiveResponse;
    }

    return handler(request);
  };
}

export const GET = wrapAuthHandler(handlers.GET);
export const POST = wrapAuthHandler(handlers.POST);
export const PATCH = wrapAuthHandler(handlers.PATCH);
export const PUT = wrapAuthHandler(handlers.PUT);
export const DELETE = wrapAuthHandler(handlers.DELETE);
