import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_DOMAIN } from "@/lib/constants";
import {
  escapeHtml,
  renderOrgInviteEmail,
  renderOtpEmail,
} from "@/lib/email-templates";
import { sendEmail } from "@/lib/mail";
import {
  checkRateLimit,
  resetInMemoryRateLimitStore,
} from "@/lib/rate-limit";
import { createBetterAuthSecondaryStorage } from "@/lib/redis";

describe("email templates and escapeHtml", () => {
  it("escapes HTML special characters exactly once", () => {
    const raw = `<script>alert('x' & "y")</script>`;
    const escaped = escapeHtml(raw);
    expect(escaped).toBe(
      "&lt;script&gt;alert(&#39;x&#39; &amp; &quot;y&quot;)&lt;/script&gt;"
    );
    expect(escaped).not.toContain("&amp;amp;");
    expect(escaped).not.toContain("<script>");
  });

  it("renders OTP email with escaped purpose, OTP code, and vnitjobs.me domain", () => {
    const result = renderOtpEmail({
      otp: "482910",
      purpose: `Đăng nhập <img src=x onerror=alert(1)> & xác thực`,
      expiresMinutes: 10,
    });

    expect(result.subject).toContain("482910");
    expect(result.html).toContain("482910");
    expect(result.html).toContain(APP_DOMAIN);
    expect(result.html).not.toContain("<img");
    expect(result.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(result.html).toContain("&amp; xác thực");
    expect(result.html).not.toContain("&amp;amp;");
    expect(result.text).toContain("482910");
    expect(result.text).toContain(APP_DOMAIN);
  });

  it("renders org invite email with XSS escaping and no double-escaping", () => {
    const result = renderOrgInviteEmail({
      orgName: `R&D <script>evil()</script> Labs`,
      inviterName: `Nguyễn "Admin" <A>`,
      roleLabel: "HR Recruiter",
      acceptUrl: "https://vnitjobs.me/auth/accept-invite?token=abc&org=rd",
    });

    expect(result.html).toContain(APP_DOMAIN);
    expect(result.html).not.toContain("<script>");
    expect(result.html).toContain("R&amp;D &lt;script&gt;evil()&lt;/script&gt; Labs");
    expect(result.html).not.toContain("&amp;amp;");
    expect(result.html).toContain("Nguyễn &quot;Admin&quot; &lt;A&gt;");
    expect(result.html).toContain(
      `href="https://vnitjobs.me/auth/accept-invite?token=abc&amp;org=rd"`
    );
    expect(result.text).toContain("R&D");
    expect(result.text).toContain(APP_DOMAIN);
  });
});

describe("sendEmail dev-log fallback", () => {
  it("logs and returns dev-log mode when RESEND_API_KEY is not configured", async () => {
    const originalKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;

    try {
      const result = await sendEmail({
        to: "dev.minh@example.com",
        subject: "Test OTP",
        html: "<p>Hello</p>",
        text: "Hello",
      });

      expect(result.mode).toBe("dev-log");
      expect(result.id).toMatch(/^dev-/);
    } finally {
      if (originalKey !== undefined) {
        process.env.RESEND_API_KEY = originalKey;
      }
    }
  });
});

describe("createBetterAuthSecondaryStorage local TTL fallback", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("supports set, get, delete, and expires entries after TTL", async () => {
    vi.useFakeTimers();
    const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
    const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    try {
      const storage = createBetterAuthSecondaryStorage();

      await storage.set("session:1", "payload-1", 5);
      expect(await storage.get("session:1")).toBe("payload-1");

      vi.advanceTimersByTime(4_999);
      expect(await storage.get("session:1")).toBe("payload-1");

      vi.advanceTimersByTime(2);
      expect(await storage.get("session:1")).toBeNull();

      await storage.set("session:2", "payload-2", 60);
      expect(await storage.get("session:2")).toBe("payload-2");
      await storage.delete("session:2");
      expect(await storage.get("session:2")).toBeNull();
    } finally {
      if (originalUrl !== undefined) {
        process.env.UPSTASH_REDIS_REST_URL = originalUrl;
      }
      if (originalToken !== undefined) {
        process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
      }
    }
  });
});

describe("checkRateLimit sliding window fallback", () => {
  afterEach(() => {
    resetInMemoryRateLimitStore();
    vi.useRealTimers();
  });

  it("blocks requests once the auth bucket limit is exceeded and resets after window", async () => {
    vi.useFakeTimers();
    const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
    const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    try {
      const key = "127.0.0.1";
      let lastResult = await checkRateLimit("auth", key);
      expect(lastResult.allowed).toBe(true);

      // Exhaust remaining quota in auth bucket (10 requests per 60s)
      for (let i = 1; i < 10; i += 1) {
        lastResult = await checkRateLimit("auth", key);
        expect(lastResult.allowed).toBe(true);
      }
      expect(lastResult.remaining).toBe(0);

      // 11th request must be blocked
      const blocked = await checkRateLimit("auth", key);
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.resetAt).toBeGreaterThan(Date.now());

      // Advancing past 60s window allows requests again
      vi.advanceTimersByTime(60_001);
      const afterWindow = await checkRateLimit("auth", key);
      expect(afterWindow.allowed).toBe(true);
    } finally {
      if (originalUrl !== undefined) {
        process.env.UPSTASH_REDIS_REST_URL = originalUrl;
      }
      if (originalToken !== undefined) {
        process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
      }
    }
  });
});
