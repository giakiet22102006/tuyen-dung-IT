import { NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * RFC 8414 / OIDC Discovery document so Supabase Custom OIDC automatically
 * resolves our issuer and Better Auth ES256 JWKS endpoint.
 */
export function GET(): NextResponse {
  const origin = getServerEnv().APP_URL.replace(/\/+$/, "");

  return NextResponse.json(
    {
      issuer: origin,
      jwks_uri: `${origin}/.well-known/jwks.json`,
      id_token_signing_alg_values_supported: ["ES256"],
      subject_types_supported: ["public"],
      response_types_supported: ["id_token"],
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
