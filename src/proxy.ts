import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { sanitizeNextPath } from "@/lib/safe-redirect";

const AUTH_REQUIRED_PREFIXES = ["/candidate", "/workspace", "/admin"] as const;
const NOINDEX_PREFIXES = ["/admin", "/workspace", "/candidate", "/auth"] as const;
const NOINDEX_HEADER_VALUE = "noindex, nofollow";

function matchesRoutePrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Next.js 16 Edge/Node proxy gate.
 * Performs ONLY a synchronous session-cookie presence check (zero DB queries).
 * Authoritative RBAC, tenant isolation, and 2FA enforcement live in src/features/auth/guards.ts.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const requiresAuth = matchesRoutePrefix(pathname, AUTH_REQUIRED_PREFIXES);
  const requiresNoIndex = matchesRoutePrefix(pathname, NOINDEX_PREFIXES);

  if (requiresAuth && !getSessionCookie(request)) {
    const nextPath = sanitizeNextPath(`${pathname}${search}`, "/");
    const signInUrl = new URL("/auth/sign-in", request.url);
    signInUrl.searchParams.set("next", nextPath);

    const redirectResponse = NextResponse.redirect(signInUrl, 307);
    if (requiresNoIndex) {
      redirectResponse.headers.set("X-Robots-Tag", NOINDEX_HEADER_VALUE);
    }
    return redirectResponse;
  }

  const response = NextResponse.next();
  if (requiresNoIndex) {
    response.headers.set("X-Robots-Tag", NOINDEX_HEADER_VALUE);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
