import { Redis } from "@upstash/redis";
import { getServerEnv } from "@/lib/env";

export interface SecondaryStorage {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, ttl?: number) => Promise<void>;
  delete: (key: string) => Promise<void>;
}

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

const MAX_MEMORY_ENTRIES = 10_000;

let cachedRedis: { url: string; token: string; client: Redis } | null = null;

/**
 * Returns a shared Upstash REST Redis client when configured, or null locally/in CI.
 */
export function getRedisClient(): Redis | null {
  const env = getServerEnv();
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    return null;
  }

  if (cachedRedis && cachedRedis.url === url && cachedRedis.token === token) {
    return cachedRedis.client;
  }

  const client = new Redis({ url, token });
  cachedRedis = { url, token, client };
  return client;
}

export function getRedisMode(): "upstash" | "memory-fallback" {
  return getRedisClient() ? "upstash" : "memory-fallback";
}

function pruneExpiredEntries(store: Map<string, MemoryEntry>, now: number): void {
  for (const [entryKey, entry] of store.entries()) {
    if (entry.expiresAt !== null && entry.expiresAt <= now) {
      store.delete(entryKey);
    }
  }
}

/**
 * Better Auth secondaryStorage adapter using Upstash Redis in production
 * and a bounded in-memory TTL Map fallback for local dev/CI.
 */
export function createBetterAuthSecondaryStorage(): SecondaryStorage {
  const memoryStore = new Map<string, MemoryEntry>();

  return {
    async get(key: string): Promise<string | null> {
      const redis = getRedisClient();
      if (redis) {
        const value = await redis.get<string>(key);
        return value ?? null;
      }

      const entry = memoryStore.get(key);
      if (!entry) {
        return null;
      }
      if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
        memoryStore.delete(key);
        return null;
      }
      return entry.value;
    },

    async set(key: string, value: string, ttl?: number): Promise<void> {
      const redis = getRedisClient();
      if (redis) {
        if (ttl !== undefined && ttl > 0) {
          await redis.set(key, value, { ex: Math.ceil(ttl) });
        } else {
          await redis.set(key, value);
        }
        return;
      }

      const now = Date.now();
      if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
        pruneExpiredEntries(memoryStore, now);
      }
      const expiresAt = ttl !== undefined && ttl > 0 ? now + ttl * 1000 : null;
      memoryStore.set(key, { value, expiresAt });
    },

    async delete(key: string): Promise<void> {
      const redis = getRedisClient();
      if (redis) {
        await redis.del(key);
        return;
      }
      memoryStore.delete(key);
    },
  };
}
