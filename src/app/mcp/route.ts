import { NextResponse } from "next/server";
import {
  buildMcpServerCard,
  CONTENT_SIGNAL_HEADER,
  extractClientIp,
  MCP_PROTOCOL_VERSION,
  MCP_TOOL_DEFINITIONS,
  PUBLIC_AGENT_CACHE_HEADERS,
  resolvePublicOrigin,
} from "@/features/agent-readiness/catalog";
import {
  handleMcpJsonRpcPayload,
  MCP_MAX_BATCH_SIZE,
} from "@/features/agent-readiness/mcp-service";
import { APP_VERSION } from "@/lib/constants";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export function GET() {
  const origin = resolvePublicOrigin();
  const card = buildMcpServerCard(origin);
  return NextResponse.json(
    {
      name: "vn-itjobs-mcp",
      version: APP_VERSION,
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: "streamable-http",
      endpoint: `${origin}/mcp`,
      serverCardUrl: `${origin}/.well-known/mcp/server-card.json`,
      readOnly: true,
      maxBatchSize: MCP_MAX_BATCH_SIZE,
      toolsCount: MCP_TOOL_DEFINITIONS.length,
      tools: MCP_TOOL_DEFINITIONS.map((tool) => tool.name),
      serverInfo: card.serverInfo,
    },
    {
      status: 200,
      headers: PUBLIC_AGENT_CACHE_HEADERS,
    }
  );
}

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const limit = await checkRateLimit("public_agent", ip);
  if (!limit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32029,
          message: "Rate limit exceeded. Try again later.",
        },
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "Content-Signal": CONTENT_SIGNAL_HEADER,
        },
      }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32700,
          message: "Parse error: invalid JSON payload",
        },
      },
      {
        status: 400,
        headers: {
          "Content-Signal": CONTENT_SIGNAL_HEADER,
        },
      }
    );
  }

  const dispatch = await handleMcpJsonRpcPayload(payload);
  if (dispatch.status === 202 || dispatch.body === null) {
    return new NextResponse(null, {
      status: 202,
      headers: {
        "Content-Signal": CONTENT_SIGNAL_HEADER,
      },
    });
  }

  return NextResponse.json(dispatch.body, {
    status: dispatch.status,
    headers: {
      "Content-Signal": CONTENT_SIGNAL_HEADER,
    },
  });
}
