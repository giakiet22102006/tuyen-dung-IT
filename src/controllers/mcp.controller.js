// src/controllers/mcp.controller.js
const env = require("../config/env");
const logger = require("../utils/logger");
const { TOOLS_MANIFEST, executeTool } = require("../services/aiTools.service");

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = {
  name: "vn-itjobs-mcp",
  version: "1.0.0",
  description: "Model Context Protocol (MCP) Server for VN.ITJobs - Vietnam's Leading IT Job Board & Developer Career Platform",
};

const MAX_BATCH_SIZE = 10;
const SSE_TIMEOUT_MS = 25 * 1000;
const MAX_SSE_PER_IP = 3;
const MAX_TOTAL_SSE = 50;

const activeSseByIp = new Map();
let activeSseTotal = 0;

function normalizeRpcId(id) {
  return id !== undefined ? id : null;
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: normalizeRpcId(id), result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: normalizeRpcId(id), error: { code, message } };
}

async function handleToolsCall(id, params) {
  if (!params || !params.name) {
    return rpcError(id, -32602, "Invalid params: 'name' is required for tools/call");
  }

  try {
    const data = await executeTool(params.name, params.arguments || {});
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    });
  } catch (err) {
    logger.error({ err, tool: params.name }, "MCP tool error");
    const errText =
      env.NODE_ENV === "production"
        ? `Lỗi thực thi công cụ (${params.name}).`
        : `Lỗi thực thi công cụ (${params.name}): ${err.message}`;
    return rpcResult(id, {
      isError: true,
      content: [{ type: "text", text: errText }],
    });
  }
}

const RPC_METHOD_HANDLERS = {
  initialize: (id) =>
    rpcResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
    }),
  "notifications/initialized": (id) => rpcResult(id, {}),
  ping: (id) => rpcResult(id, {}),
  "tools/list": (id) => rpcResult(id, { tools: TOOLS_MANIFEST }),
  "tools/call": (id, params) => handleToolsCall(id, params),
};

/**
 * Xử lý yêu cầu JSON-RPC 2.0 cho MCP Protocol
 */
async function handleJsonRpc(reqBody) {
  if (!reqBody || typeof reqBody !== "object" || Array.isArray(reqBody)) {
    return rpcError(null, -32600, "Invalid Request: JSON-RPC payload must be an object");
  }

  const { id, method, params, jsonrpc } = reqBody;
  if (jsonrpc !== undefined && jsonrpc !== "2.0") {
    return rpcError(id, -32600, "Invalid Request: jsonrpc version must be '2.0'");
  }
  if (typeof method !== "string" || !method.trim()) {
    return rpcError(id, -32600, "Invalid Request: 'method' must be a non-empty string");
  }

  // JSON-RPC notification (không có id) => không trả body, caller trả 202 Accepted
  if (method.startsWith("notifications/") && id === undefined) {
    return null;
  }

  const handler = RPC_METHOD_HANDLERS[method];
  if (!handler) {
    return rpcError(id, -32601, `Method not found: ${method}`);
  }
  return handler(id, params);
}

/**
 * Controller cho /mcp (Streamable HTTP / JSON-RPC 2.0)
 */
const postMcp = async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object") {
    return res
      .status(400)
      .json(rpcError(null, -32700, "Parse error: Request body must be a JSON object"));
  }

  // Handle single request or bounded batch array (chặn Batch Amplification DoS)
  if (Array.isArray(body)) {
    if (body.length === 0) {
      return res
        .status(400)
        .json(rpcError(null, -32600, "Invalid Request: batch array cannot be empty"));
    }
    if (body.length > MAX_BATCH_SIZE) {
      return res
        .status(400)
        .json(
          rpcError(
            null,
            -32600,
            `Invalid Request: batch size exceeds maximum allowed (${MAX_BATCH_SIZE})`
          )
        );
    }
    const results = await Promise.all(body.map((item) => handleJsonRpc(item)));
    const responses = results.filter((r) => r !== null);
    // Batch chỉ gồm notification => 202 Accepted, không body
    if (responses.length === 0) return res.status(202).end();
    return res.json(responses);
  }

  const response = await handleJsonRpc(body);
  if (response === null) return res.status(202).end();
  return res.json(response);
};

function openSseStream(req, res) {
  const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
  const ipCount = activeSseByIp.get(clientIp) || 0;
  if (ipCount >= MAX_SSE_PER_IP || activeSseTotal >= MAX_TOTAL_SSE) {
    return res.status(429).json(rpcError(null, -32000, "Too many concurrent SSE connections"));
  }

  activeSseByIp.set(clientIp, ipCount + 1);
  activeSseTotal += 1;

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("event: endpoint\ndata: /mcp\n\n");

  const keepAliveTimer = setInterval(() => {
    if (!res.writableEnded) res.write(": ping\n\n");
  }, 15000);
  if (typeof keepAliveTimer.unref === "function") keepAliveTimer.unref();

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(keepAliveTimer);
    clearTimeout(closeTimer);
    activeSseTotal = Math.max(0, activeSseTotal - 1);
    const current = activeSseByIp.get(clientIp) || 0;
    if (current <= 1) {
      activeSseByIp.delete(clientIp);
    } else {
      activeSseByIp.set(clientIp, current - 1);
    }
  };

  const closeTimer = setTimeout(() => {
    cleanup();
    if (!res.writableEnded) res.end();
  }, SSE_TIMEOUT_MS);
  if (typeof closeTimer.unref === "function") closeTimer.unref();

  req.on("close", cleanup);
  res.on("close", cleanup);
  return undefined;
}

const getMcp = (req, res) => {
  const accept = req.get("accept") || "";
  // Support Streamable HTTP / Server-Sent Events (SSE) handshake với concurrency cap, timeout & cleanup chống cạn kiệt socket
  if (accept.includes("text/event-stream")) {
    return openSseStream(req, res);
  }

  return res.json({
    status: "ok",
    server: SERVER_INFO,
    protocolVersion: PROTOCOL_VERSION,
    transport: "Streamable HTTP (POST /mcp or GET /mcp with Accept: text/event-stream)",
    manifest: "/.well-known/mcp",
    toolsAvailable: TOOLS_MANIFEST.map((t) => t.name),
  });
};

/**
 * Controller cho /.well-known/mcp/server-card.json (SEP-1649), /.well-known/mcp.json và /.well-known/mcp
 */
const getMcpManifest = (req, res) => {
  const baseUrl = String(env.APP_URL || "https://tuyen-dung-it.vercel.app").replace(/\/+$/, "");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=3600");

  return res.json({
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server-card.schema.json",
    protocolVersion: PROTOCOL_VERSION,
    mcpVersion: PROTOCOL_VERSION,
    name: SERVER_INFO.name,
    version: SERVER_INFO.version,
    description: SERVER_INFO.description,
    serverInfo: {
      name: SERVER_INFO.name,
      title: "VN.ITJobs MCP Server",
      version: SERVER_INFO.version,
      description: SERVER_INFO.description,
    },
    transport: {
      type: "streamable-http",
      url: `${baseUrl}/mcp`,
      endpoint: "/mcp",
    },
    endpoints: {
      streamableHttp: `${baseUrl}/mcp`,
      sse: `${baseUrl}/mcp`,
    },
    authentication: {
      required: false,
    },
    capabilities: {
      tools: {
        listChanged: false,
      },
    },
    tools: TOOLS_MANIFEST.map((tool) => ({
      name: tool.name,
      description: tool.description,
    })),
  });
};

const getActiveSseStats = () => ({
  total: activeSseTotal,
  byIp: Object.fromEntries(activeSseByIp),
});

module.exports = {
  postMcp,
  getMcp,
  getMcpManifest,
  TOOLS_MANIFEST,
  executeTool,
  MAX_BATCH_SIZE,
  SSE_TIMEOUT_MS,
  MAX_SSE_PER_IP,
  MAX_TOTAL_SSE,
  getActiveSseStats,
};
