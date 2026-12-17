import { NextResponse } from "next/server";
import {
  CONTENT_SIGNAL_HEADER,
  extractClientIp,
  resolvePublicOrigin,
} from "@/features/agent-readiness/catalog";
import { formatPublicJobForAgent } from "@/features/agent-readiness/mcp-service";
import { searchPublicJobs } from "@/features/jobs/queries";
import { parseJobSearchParams } from "@/features/jobs/schemas";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function searchParamsToRecord(
  params: URLSearchParams
): Record<string, string | string[] | undefined> {
  const record: Record<string, string | string[] | undefined> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    record[key] = all.length > 1 ? all : all[0];
  }
  return record;
}

export async function GET(request: Request) {
  const ip = extractClientIp(request);
  const limit = await checkRateLimit("public_agent", ip);
  if (!limit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { success: false, error: "Rate limit exceeded." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "Content-Signal": CONTENT_SIGNAL_HEADER,
        },
      }
    );
  }

  const url = new URL(request.url);
  const filters = parseJobSearchParams(searchParamsToRecord(url.searchParams));
  const result = await searchPublicJobs(filters);
  const origin = resolvePublicOrigin();

  return NextResponse.json(
    {
      success: true,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      appliedFilters: result.appliedFilters,
      items: result.items.map((item) => formatPublicJobForAgent(item, origin)),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        "Content-Signal": CONTENT_SIGNAL_HEADER,
      },
    }
  );
}
