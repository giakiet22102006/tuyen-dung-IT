import { NextResponse } from "next/server";
import {
  buildApiCatalog,
  PUBLIC_AGENT_CACHE_HEADERS,
} from "@/features/agent-readiness/catalog";

export const dynamic = "force-dynamic";

export function GET() {
  const payload = JSON.stringify(buildApiCatalog(), null, 2);
  return new NextResponse(payload, {
    status: 200,
    headers: {
      "Content-Type": "application/linkset+json; charset=utf-8",
      ...PUBLIC_AGENT_CACHE_HEADERS,
    },
  });
}
