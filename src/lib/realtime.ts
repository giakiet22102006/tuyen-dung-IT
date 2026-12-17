import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { buildSupabaseServerHeaders } from "@/lib/supabase-headers";

export interface BroadcastRealtimeInput {
  topic: string;
  event: string;
  payload: Record<string, unknown>;
}

export interface BroadcastRealtimeResult {
  delivered: boolean;
  mode: "supabase" | "local-noop";
  status?: number;
  error?: string;
}

const BROADCAST_TIMEOUT_MS = 5_000;

/**
 * Publishes a private Supabase Realtime Broadcast message using the Service Role key.
 * Always await after PostgreSQL transaction commit on Vercel Serverless.
 * Gracefully degrades to `local-noop` when Supabase env vars are unset (local Docker / CI).
 * Never throws unhandled errors so post-commit side effects cannot fail committed mutations.
 */
export async function broadcastRealtimeEvent(
  input: BroadcastRealtimeInput
): Promise<BroadcastRealtimeResult> {
  const env = getServerEnv();

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { delivered: false, mode: "local-noop" };
  }

  const endpoint = `${env.SUPABASE_URL.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: buildSupabaseServerHeaders(env.SUPABASE_SERVICE_ROLE_KEY, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({
        messages: [
          {
            topic: input.topic,
            event: input.event,
            payload: input.payload,
            private: true,
          },
        ],
      }),
      signal: AbortSignal.timeout(BROADCAST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      logger.warn(
        {
          topic: input.topic,
          event: input.event,
          status: response.status,
          errorPreview: errorText.slice(0, 200),
        },
        "Supabase Realtime broadcast returned non-OK status"
      );
      return {
        delivered: false,
        mode: "supabase",
        status: response.status,
        error: `HTTP ${response.status}`,
      };
    }

    return {
      delivered: true,
      mode: "supabase",
      status: response.status,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown broadcast error";
    logger.warn(
      { err: error, topic: input.topic, event: input.event },
      "Supabase Realtime broadcast request failed"
    );
    return {
      delivered: false,
      mode: "supabase",
      error: message,
    };
  }
}
