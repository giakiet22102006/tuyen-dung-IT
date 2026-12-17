"use client";

import * as React from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  getBrowserRealtimeClient,
  getRealtimeClientConfig,
  REALTIME_TOKEN_REFRESH_INTERVAL_MS,
  syncRealtimeAuth,
} from "@/lib/realtime-client";

export interface UseRealtimeChannelOptions {
  topic: string | null;
  events: readonly string[];
  onEvent: (event: string, payload: Record<string, unknown>) => void;
  onPoll?: () => void | Promise<void>;
  pollIntervalMs?: number;
  enabled?: boolean;
}

export interface UseRealtimeChannelState {
  mode: "supabase" | "polling" | "idle";
  connected: boolean;
}

const DEFAULT_POLL_INTERVAL_MS = 5_000;

/**
 * Subscribes to a private Supabase Realtime Broadcast channel using a 15m Better Auth ES256 JWT
 * (auto-refreshed every 12m). When NEXT_PUBLIC_SUPABASE_URL / ANON_KEY are unset or token auth
 * is unavailable, gracefully falls back to visibility-aware polling (default 5s).
 */
export function useRealtimeChannel({
  topic,
  events,
  onEvent,
  onPoll,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  enabled = true,
}: UseRealtimeChannelOptions): UseRealtimeChannelState {
  const [connected, setConnected] = React.useState(false);
  const [fallbackToPolling, setFallbackToPolling] = React.useState(false);

  const onEventRef = React.useRef(onEvent);
  const onPollRef = React.useRef(onPoll);

  React.useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  React.useEffect(() => {
    onPollRef.current = onPoll;
  }, [onPoll]);

  const eventsKey = events.join("\u0000");
  const hasSupabaseConfig = getRealtimeClientConfig() !== null;
  const isActive = enabled && Boolean(topic);

  const mode: "supabase" | "polling" | "idle" = !isActive
    ? "idle"
    : hasSupabaseConfig && !fallbackToPolling
      ? "supabase"
      : "polling";

  React.useEffect(() => {
    if (!isActive || !topic || mode !== "supabase") {
      return;
    }

    const client = getBrowserRealtimeClient();
    if (!client) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    const subscribedEvents = eventsKey ? eventsKey.split("\u0000") : [];

    async function connect(): Promise<void> {
      const authed = await syncRealtimeAuth(client!, controller.signal);
      if (cancelled) {
        return;
      }
      if (!authed) {
        setConnected(false);
        setFallbackToPolling(true);
        return;
      }

      const nextChannel = client!.channel(topic!, {
        config: { private: true },
      });

      for (const eventName of subscribedEvents) {
        nextChannel.on("broadcast", { event: eventName }, (message) => {
          const payload =
            message && typeof message.payload === "object" && message.payload !== null
              ? (message.payload as Record<string, unknown>)
              : {};
          onEventRef.current(eventName, payload);
        });
      }

      nextChannel.subscribe((status) => {
        if (cancelled) {
          return;
        }
        setConnected(status === "SUBSCRIBED");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setFallbackToPolling(true);
        }
      });

      channel = nextChannel;

      refreshTimer = setInterval(() => {
        void syncRealtimeAuth(client!, controller.signal);
      }, REALTIME_TOKEN_REFRESH_INTERVAL_MS);
    }

    void connect();

    return () => {
      cancelled = true;
      controller.abort();
      if (refreshTimer !== null) {
        clearInterval(refreshTimer);
      }
      if (channel) {
        void client.removeChannel(channel);
      }
      setConnected(false);
    };
  }, [isActive, topic, mode, eventsKey]);

  React.useEffect(() => {
    if (!isActive || !topic || mode !== "polling") {
      return;
    }

    let inFlight = false;

    const triggerPoll = () => {
      const pollFn = onPollRef.current;
      if (!pollFn || inFlight) {
        return;
      }
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      inFlight = true;
      Promise.resolve(pollFn())
        .catch(() => {
          // Swallow transient polling errors; next visible tick retries cleanly.
        })
        .finally(() => {
          inFlight = false;
        });
    };

    const intervalId = setInterval(triggerPoll, Math.max(1_000, pollIntervalMs));

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        triggerPoll();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      clearInterval(intervalId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [isActive, topic, mode, pollIntervalMs]);

  return {
    mode,
    connected: mode === "supabase" ? connected : false,
  };
}
