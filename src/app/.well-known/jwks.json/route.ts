import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Exposes Better Auth's ES256 JSON Web Key Set for Supabase Custom OIDC verification.
 */
export async function GET(): Promise<NextResponse> {
  const jwks = await auth.api.getJwks();
  return NextResponse.json(jwks, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
