import { NextResponse } from "next/server";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  const origin = (getServerEnv().APP_URL || APP_URL_DEFAULT).replace(/\/+$/, "");

  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /workspace",
    "Disallow: /candidate",
    "Disallow: /auth",
    "Disallow: /api/",
    "Content-Signal: ai-train=no, search=yes, ai-input=yes",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    `Agentmap: ${origin}/.well-known/ai-catalog.json`,
    "",
  ].join("\n");

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
