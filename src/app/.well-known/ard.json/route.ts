import { NextResponse } from "next/server";
import {
  buildArdDocument,
  PUBLIC_AGENT_CACHE_HEADERS,
} from "@/features/agent-readiness/catalog";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(buildArdDocument(), {
    status: 200,
    headers: PUBLIC_AGENT_CACHE_HEADERS,
  });
}
