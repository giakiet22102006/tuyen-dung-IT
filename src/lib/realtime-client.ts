"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getClientEnv } from "@/lib/env";

export const REALTIME_TOKEN_REFRESH_INTERVAL_MS = 12 * 60 * 1000;

export interface RealtimeClientConfig {
  url: string;
  anonKey: string;
}

let cachedClient: { key: string; client: SupabaseClient } | null = null;

/**
 * Returns browser Supabase Realtime config when public env vars are set,
 * or null in local Docker / CI environments (triggering polling fallback).
 */
export function getRealtimeClientConfig(): RealtimeClientConfig | null {
  try {
    const env = getClientEnv();
    if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      return null;
    }
    return {
      url: env.NEXT_PUBLIC_SUPABASE_URL,
      anonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    };
  } catch {
    return null;
  }
}

/**
 * Returns a shared browser SupabaseClient configured exclusively for Realtime Private Broadcast
 * (no Supabase Auth session persistence; auth is provided via Better Auth ES256 JWT).
 */
export function getBrowserRealtimeClient(): SupabaseClient | null {
  const config = getRealtimeClientConfig();
  if (!config) {
    return null;
  }

  const cacheKey = `${config.url}::${config.anonKey}`;
  if (cachedClient && cachedClient.key === cacheKey) {
    return cachedClient.client;
  }

  const client = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  cachedClient = { key: cacheKey, client };
  return client;
}

/**
 * Mints a short-lived (15m) ES256 JWT from the Better Auth realtime token endpoint.
 */
export async function fetchRealtimeToken(signal?: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch("/api/realtime/token", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { token?: unknown };
    return typeof data.token === "string" && data.token.length > 0 ? data.token : null;
  } catch {
    return null;
  }
}

/**
 * Fetches a fresh ES256 JWT and updates Supabase Realtime socket authentication.
 */
export async function syncRealtimeAuth(
  client: SupabaseClient,
  signal?: AbortSignal
): Promise<boolean> {
  const token = await fetchRealtimeToken(signal);
  if (!token) {
    return false;
  }
  await client.realtime.setAuth(token);
  return true;
}

/**
 * Resets cached browser client (for unit tests).
 */
export function resetBrowserRealtimeClient(): void {
  cachedClient = null;
}
