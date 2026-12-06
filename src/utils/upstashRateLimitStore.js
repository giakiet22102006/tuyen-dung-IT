// src/utils/upstashRateLimitStore.js
const logger = require("./logger");

/**
 * Distributed Rate-Limit Store for express-rate-limit v8 backed by Upstash Redis REST API.
 * Uses Node 22 native fetch + AbortSignal.timeout(2000) and fails open gracefully on Redis outage
 * so a transient Redis/network failure never causes 500s on serverless instances.
 */
class UpstashRateLimitStore {
  /**
   * @param {Object} options
   * @param {string} options.url Upstash Redis REST URL
   * @param {string} options.token Upstash Redis REST Token
   * @param {string} [options.prefix="rl:"] Key prefix unique per limiter
   * @param {number} [options.timeoutMs=2000] HTTP timeout in milliseconds
   */
  constructor({ url, token, prefix = "rl:", timeoutMs = 2000, maxEntries = 10000 } = {}) {
    this.url = String(url || "").replace(/\/+$/, "");
    this.token = String(token || "");
    this.prefix = prefix;
    this.timeoutMs = timeoutMs;
    this.maxEntries = maxEntries;
    this.windowMs = 60 * 1000;
    this.localKeys = false;
    this._fallbackHits = new Map();
  }

  /**
   * Prune expired local fallback entries and cap map size to prevent unbounded memory growth.
   * @param {number} now
   */
  _pruneFallback(now) {
    for (const [k, entry] of this._fallbackHits.entries()) {
      if (entry.resetAt <= now) {
        this._fallbackHits.delete(k);
      }
    }
    while (this._fallbackHits.size >= this.maxEntries) {
      const oldestKey = this._fallbackHits.keys().next().value;
      if (oldestKey === undefined) break;
      this._fallbackHits.delete(oldestKey);
    }
  }

  /**
   * Called by express-rate-limit v8 during middleware initialization.
   * @param {Object} options
   */
  init(options) {
    if (options && typeof options.windowMs === "number" && options.windowMs > 0) {
      this.windowMs = options.windowMs;
    }
  }

  /**
   * Execute a Redis pipeline via Upstash REST API.
   * @param {Array<Array<string|number>>} commands
   * @returns {Promise<Array<{result?: any, error?: string}>>}
   */
  async _pipeline(commands) {
    const response = await fetch(`${this.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Upstash REST HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!Array.isArray(data)) {
      throw new Error("Invalid Upstash pipeline response");
    }

    return data;
  }

  /**
   * Increment hit counter for a key and ensure TTL is set.
   * Fails open on any Redis/network error.
   * @param {string} key
   * @returns {Promise<{ totalHits: number, resetTime: Date }>}
   */
  async increment(key) {
    const fullKey = `${this.prefix}${key}`;
    const now = Date.now();

    try {
      const results = await this._pipeline([
        ["INCR", fullKey],
        ["PEXPIRE", fullKey, this.windowMs, "NX"],
        ["PTTL", fullKey],
      ]);

      if (results[0]?.error) {
        throw new Error(results[0].error);
      }

      const totalHits = Number(results[0]?.result);
      if (!Number.isFinite(totalHits)) {
        throw new Error("Invalid INCR result from Upstash");
      }

      let pttl = Number(results[2]?.result);
      if (!Number.isFinite(pttl) || pttl < 0) {
        await this._pipeline([["PEXPIRE", fullKey, this.windowMs]]);
        pttl = this.windowMs;
      }

      const resetTime = new Date(now + Math.max(0, pttl));
      return { totalHits, resetTime };
    } catch (err) {
      logger.warn({ err, prefix: this.prefix }, "[RateLimit:Upstash] Fail-open to local in-memory fallback");
      const existing = this._fallbackHits.get(fullKey);
      let entry;
      if (!existing || existing.resetAt <= now) {
        if (this._fallbackHits.size >= this.maxEntries) {
          this._pruneFallback(now);
        }
        entry = { totalHits: 1, resetAt: now + this.windowMs };
      } else {
        entry = { totalHits: existing.totalHits + 1, resetAt: existing.resetAt };
      }
      this._fallbackHits.set(fullKey, entry);
      return {
        totalHits: entry.totalHits,
        resetTime: new Date(entry.resetAt),
      };
    }
  }

  /**
   * Decrement hit counter for a key (used when skipSuccessfulRequests/skipFailedRequests is enabled).
   * @param {string} key
   */
  async decrement(key) {
    const fullKey = `${this.prefix}${key}`;
    const existing = this._fallbackHits.get(fullKey);
    if (existing) {
      if (existing.resetAt <= Date.now() || existing.totalHits <= 1) {
        this._fallbackHits.delete(fullKey);
      } else {
        this._fallbackHits.set(fullKey, {
          totalHits: existing.totalHits - 1,
          resetAt: existing.resetAt,
        });
      }
    }
    try {
      await this._pipeline([["DECR", fullKey]]);
    } catch (err) {
      logger.warn({ err, prefix: this.prefix }, "[RateLimit:Upstash] decrement failed");
    }
  }

  /**
   * Reset hit counter for a key.
   * @param {string} key
   */
  async resetKey(key) {
    const fullKey = `${this.prefix}${key}`;
    this._fallbackHits.delete(fullKey);
    try {
      await this._pipeline([["DEL", fullKey]]);
    } catch (err) {
      logger.warn({ err, prefix: this.prefix }, "[RateLimit:Upstash] resetKey failed");
    }
  }
}

module.exports = UpstashRateLimitStore;
