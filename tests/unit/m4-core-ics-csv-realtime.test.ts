import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_DOMAIN,
  ATS_CHAT_MAX_LENGTH,
  ATS_CHAT_READONLY_DAYS_AFTER_CLOSE,
  DEFAULT_INTERVIEW_INVITE_EXPIRY_DAYS,
  DEFAULT_INTERVIEW_MIN_NOTICE_HOURS,
  DEFAULT_OFFER_EXPIRY_DAYS,
  MAX_OFFER_EXPIRY_DAYS,
  REJECTION_REASON_CODES,
  REJECTION_REASON_LABELS,
} from "@/lib/constants";
import { CSV_UTF8_BOM, escapeCsvCell, serializeCsv } from "@/lib/csv";
import {
  renderApplicationRejectedEmail,
  renderInterviewCancelledEmail,
  renderInterviewConfirmedEmail,
  renderInterviewInviteEmail,
  renderInterviewReminderEmail,
  renderOfferRespondedEmail,
  renderOfferSentEmail,
  renderOfferWithdrawnEmail,
} from "@/lib/email-templates";
import { getClientEnv } from "@/lib/env";
import {
  escapeIcsText,
  foldIcsLine,
  formatIcsUtcTimestamp,
  generateInterviewIcs,
} from "@/lib/ics";
import { sendEmail } from "@/lib/mail";
import { checkRateLimit, resetInMemoryRateLimitStore } from "@/lib/rate-limit";
import { broadcastRealtimeEvent } from "@/lib/realtime";

function unfoldIcs(ics: string): string {
  return ics.replace(/\r\n /g, "");
}

describe("M4 constants and client env", () => {
  it("exports all M4 ATS constants and Vietnamese rejection labels", () => {
    expect(ATS_CHAT_MAX_LENGTH).toBe(2_000);
    expect(ATS_CHAT_READONLY_DAYS_AFTER_CLOSE).toBe(14);
    expect(DEFAULT_OFFER_EXPIRY_DAYS).toBe(7);
    expect(MAX_OFFER_EXPIRY_DAYS).toBe(30);
    expect(DEFAULT_INTERVIEW_MIN_NOTICE_HOURS).toBe(4);
    expect(DEFAULT_INTERVIEW_INVITE_EXPIRY_DAYS).toBe(7);
    expect(REJECTION_REASON_CODES).toEqual([
      "skills_mismatch",
      "experience_gap",
      "culture_fit",
      "salary_mismatch",
      "position_filled",
      "knockout_failed",
      "other",
    ]);
    for (const code of REJECTION_REASON_CODES) {
      expect(REJECTION_REASON_LABELS[code].length).toBeGreaterThan(3);
    }
  });

  it("parses optional NEXT_PUBLIC_SUPABASE_* in client env", () => {
    const emptyParsed = getClientEnv({
      NEXT_PUBLIC_APP_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
    });
    expect(emptyParsed.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(emptyParsed.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBeUndefined();

    const populated = getClientEnv({
      NEXT_PUBLIC_APP_URL: "https://vnitjobs.me",
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-value",
    });
    expect(populated.NEXT_PUBLIC_SUPABASE_URL).toBe("https://demo.supabase.co");
    expect(populated.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe("anon-key-value");
  });
});

describe("RFC 5545 iCalendar generator (src/lib/ics.ts)", () => {
  it("formats UTC timestamps and escapes special ICS characters", () => {
    const dt = new Date(Date.UTC(2026, 4, 15, 7, 30, 5));
    expect(formatIcsUtcTimestamp(dt)).toBe("20260515T073005Z");
    expect(escapeIcsText("Line 1; with, comma\\slash\r\nLine 2")).toBe(
      "Line 1\\; with\\, comma\\\\slash\\nLine 2"
    );
  });

  it("folds lines strictly to <= 75 UTF-8 octets without corrupting multi-byte Vietnamese chars", () => {
    const longVietnameseLine =
      "SUMMARY:Phỏng vấn kỹ thuật Senior Backend Engineer — Hệ thống phân tán, kiến trúc vi dịch vụ tại TP. Hồ Chí Minh";
    const folded = foldIcsLine(longVietnameseLine);
    const physicalLines = folded.split("\r\n");

    expect(physicalLines.length).toBeGreaterThan(1);
    for (const physicalLine of physicalLines) {
      expect(Buffer.byteLength(physicalLine, "utf8")).toBeLessThanOrEqual(75);
      expect(physicalLine).not.toContain("\uFFFD");
    }
    expect(unfoldIcs(folded)).toBe(longVietnameseLine);
  });

  it("generates METHOD:REQUEST and METHOD:CANCEL ICS payloads with CRLF, UID, SEQUENCE, ORGANIZER, and ATTENDEES", () => {
    const startAt = new Date(Date.UTC(2026, 5, 20, 2, 0, 0));
    const endAt = new Date(Date.UTC(2026, 5, 20, 3, 0, 0));
    const dtStamp = new Date(Date.UTC(2026, 5, 18, 10, 0, 0));

    const requestIcs = generateInterviewIcs({
      uid: "round-123@vnitjobs.me",
      sequence: 1,
      method: "REQUEST",
      summary: "Phỏng vấn Kỹ thuật, Vòng 1; Backend",
      description: "Chuẩn bị bài tập System Design.\nLink: https://meet.google.com/abc-defg-hij",
      location: "Google Meet, Online",
      startAt,
      endAt,
      dtStamp,
      organizerName: 'HR "TechViet" Labs',
      organizerEmail: "hr@techviet.vn",
      attendees: [
        { name: "Nguyễn Minh", email: "dev.minh@example.com" },
        { name: "Trần Tech Lead", email: "techlead@techviet.vn" },
      ],
    });

    expect(requestIcs.endsWith("\r\n")).toBe(true);
    // Ensure no bare LF exists
    expect(requestIcs.replace(/\r\n/g, "")).not.toContain("\n");
    for (const line of requestIcs.split("\r\n")) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }

    const unfolded = unfoldIcs(requestIcs);
    expect(unfolded).toContain("METHOD:REQUEST\r\n");
    expect(unfolded).toContain("STATUS:CONFIRMED\r\n");
    expect(unfolded).toContain("UID:round-123@vnitjobs.me\r\n");
    expect(unfolded).toContain("SEQUENCE:1\r\n");
    expect(unfolded).toContain("DTSTAMP:20260618T100000Z\r\n");
    expect(unfolded).toContain("DTSTART:20260620T020000Z\r\n");
    expect(unfolded).toContain("DTEND:20260620T030000Z\r\n");
    expect(unfolded).toContain("SUMMARY:Phỏng vấn Kỹ thuật\\, Vòng 1\\; Backend\r\n");
    expect(unfolded).toContain("ORGANIZER;CN=\"HR 'TechViet' Labs\":mailto:hr@techviet.vn\r\n");
    expect(unfolded).toContain("mailto:dev.minh@example.com\r\n");
    expect(unfolded).toContain("mailto:techlead@techviet.vn\r\n");

    const cancelIcs = generateInterviewIcs({
      uid: "round-123@vnitjobs.me",
      sequence: 2,
      method: "CANCEL",
      summary: "Phỏng vấn Kỹ thuật",
      description: "Hủy lịch phỏng vấn",
      location: "Online",
      startAt,
      endAt,
      dtStamp,
      organizerName: "HR TechViet",
      organizerEmail: "hr@techviet.vn",
      attendees: [{ name: "Nguyễn Minh", email: "dev.minh@example.com" }],
    });

    const unfoldedCancel = unfoldIcs(cancelIcs);
    expect(unfoldedCancel).toContain("METHOD:CANCEL\r\n");
    expect(unfoldedCancel).toContain("STATUS:CANCELLED\r\n");
    expect(unfoldedCancel).toContain("SEQUENCE:2\r\n");
  });
});

describe("OWASP Excel Formula Injection safe CSV (src/lib/csv.ts)", () => {
  it("prefixes apostrophe for dangerous raw and trimmed formula cells before RFC 4180 quoting", () => {
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(1,2)")).toBe("\"'@SUM(1,2)\"");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(escapeCsvCell("\r=1+1")).toBe("\"'\\r=1+1\"".replace("\\r", "\r"));
    expect(escapeCsvCell("   =HYPERLINK(\"https://evil.com\",\"Click\")")).toBe(
      "\"'   =HYPERLINK(\"\"https://evil.com\"\",\"\"Click\"\")\""
    );
    expect(escapeCsvCell('Nguyễn "Minh", Senior')).toBe('"Nguyễn ""Minh"", Senior"');
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("serializes UTF-8 BOM CSV with Vietnamese diacritics intact", () => {
    const csv = serializeCsv(
      ["Họ tên", "Email", "Ghi chú"],
      [
        ["Nguyễn Văn An", "an@example.com", "=CMD|'/C calc'!A0"],
        ["Trần Thị Bình", "binh@example.com", "Kỹ năng tốt, phù hợp"],
      ]
    );

    expect(csv.startsWith(CSV_UTF8_BOM)).toBe(true);
    expect(csv).toContain("Nguyễn Văn An,an@example.com,'=CMD|'/C calc'!A0");
    expect(csv).toContain('Trần Thị Bình,binh@example.com,"Kỹ năng tốt, phù hợp"');
  });
});

describe("Server Realtime Broadcast (src/lib/realtime.ts)", () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalUrl === undefined) {
      delete process.env.SUPABASE_URL;
    } else {
      process.env.SUPABASE_URL = originalUrl;
    }
    if (originalKey === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
    }
  });

  it("gracefully returns local-noop when Supabase env vars are unset", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const result = await broadcastRealtimeEvent({
      topic: "app:11111111-1111-4111-8111-111111111111",
      event: "message_created",
      payload: { id: "msg-1" },
    });

    expect(result).toEqual({ delivered: false, mode: "local-noop" });
  });

  it("posts private broadcast payload with Service Role JWT headers when configured", async () => {
    const legacyJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig123";
    process.env.SUPABASE_URL = "https://project.supabase.co/";
    process.env.SUPABASE_SERVICE_ROLE_KEY = legacyJwt;

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await broadcastRealtimeEvent({
      topic: "app:11111111-1111-4111-8111-111111111111",
      event: "message_created",
      payload: { bodyPlain: "Xin chào" },
    });

    expect(result).toEqual({ delivered: true, mode: "supabase", status: 202 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://project.supabase.co/realtime/v1/api/broadcast");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      apikey: legacyJwt,
      Authorization: `Bearer ${legacyJwt}`,
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [
        {
          topic: "app:11111111-1111-4111-8111-111111111111",
          event: "message_created",
          payload: { bodyPlain: "Xin chào" },
          private: true,
        },
      ],
    });
  });

  it("never throws when Supabase Realtime returns HTTP error or rejects", async () => {
    process.env.SUPABASE_URL = "https://project.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network down")));

    const result = await broadcastRealtimeEvent({
      topic: "round:22222222-2222-4222-8222-222222222222",
      event: "slot_taken",
      payload: { optionId: "opt-1" },
    });

    expect(result.delivered).toBe(false);
    expect(result.mode).toBe("supabase");
    expect(result.error).toContain("Network down");
  });
});

describe("Mail attachments and M4 rate-limit buckets", () => {
  afterEach(() => {
    resetInMemoryRateLimitStore();
    vi.useRealTimers();
  });

  it("supports ICS attachments in sendEmail dev-log mode", async () => {
    const originalKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;

    try {
      const result = await sendEmail({
        to: "dev.minh@example.com",
        subject: "Xác nhận lịch phỏng vấn",
        html: "<p>Đã chốt lịch</p>",
        text: "Đã chốt lịch",
        attachments: [
          {
            filename: "interview.ics",
            content: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
            contentType: "text/calendar",
          },
        ],
      });
      expect(result.mode).toBe("dev-log");
      expect(result.id).toMatch(/^dev-/);
    } finally {
      if (originalKey !== undefined) {
        process.env.RESEND_API_KEY = originalKey;
      }
    }
  });

  it("enforces ats_chat (30/60s) and ats_export (10/3600s) rate-limit buckets", async () => {
    vi.useFakeTimers();
    const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
    const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    try {
      for (let i = 0; i < 30; i += 1) {
        const res = await checkRateLimit("ats_chat", "user-1");
        expect(res.allowed).toBe(true);
      }
      expect((await checkRateLimit("ats_chat", "user-1")).allowed).toBe(false);

      for (let i = 0; i < 10; i += 1) {
        const res = await checkRateLimit("ats_export", "org-1");
        expect(res.allowed).toBe(true);
      }
      expect((await checkRateLimit("ats_export", "org-1")).allowed).toBe(false);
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

describe("M4 email templates single-escape XSS safety", () => {
  const xssPayload = `R&D <script>alert("xss")</script> 'test'`;
  const escapedSnippet = "R&amp;D &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &#39;test&#39;";

  it("escapes XSS once without double-escaping across all 8 M4 renderers", () => {
    const renderedList = [
      renderApplicationRejectedEmail({
        candidateName: xssPayload,
        orgName: "TechViet & Co",
        jobTitle: "Senior <Go> Dev",
        reasonLabel: "Kỹ năng chưa phù hợp",
        notePlain: `Note ${xssPayload}\nDòng 2`,
        detailUrl: "javascript:alert(1)",
      }),
      renderInterviewInviteEmail({
        candidateName: xssPayload,
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        roundTitle: `Vòng 1 ${xssPayload}`,
        expiresAtLabel: "20/06/2026 17:00",
        minNoticeHours: 4,
        slotCount: 3,
        pickSlotUrl: "https://vnitjobs.me/candidate/applications/1?a=1&b=2",
      }),
      renderInterviewConfirmedEmail({
        recipientName: xssPayload,
        candidateName: "Nguyễn Minh",
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        roundTitle: "Vòng 1",
        scheduledTimeLabel: "21/06/2026 09:00",
        locationLabel: "Google Meet",
        meetingLink: "https://meet.google.com/abc-defg-hij",
        notesPlain: xssPayload,
        detailUrl: "/candidate/applications/1",
      }),
      renderInterviewCancelledEmail({
        recipientName: xssPayload,
        candidateName: "Nguyễn Minh",
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        roundTitle: "Vòng 1",
        scheduledTimeLabel: "21/06/2026 09:00",
        reasonPlain: xssPayload,
        detailUrl: "/candidate/applications/1",
      }),
      renderInterviewReminderEmail({
        recipientName: xssPayload,
        candidateName: "Nguyễn Minh",
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        roundTitle: "Vòng 1",
        reminderWindowLabel: "còn 2 giờ",
        scheduledTimeLabel: "21/06/2026 09:00",
        locationLabel: "Online",
        meetingLink: "https://meet.google.com/abc-defg-hij",
        detailUrl: "/candidate/applications/1",
      }),
      renderOfferSentEmail({
        candidateName: xssPayload,
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        salarySummary: "45.000.000 VND Gross",
        startDateLabel: "01/07/2026",
        expiresAtLabel: "28/06/2026",
        benefitsSummaryPlain: xssPayload,
        notesPlain: "Chào mừng bạn",
        offerUrl: "https://vnitjobs.me/candidate/applications/1",
      }),
      renderOfferRespondedEmail({
        recipientName: xssPayload,
        candidateName: "Nguyễn Minh",
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        decision: "accepted",
        responseNotePlain: xssPayload,
        workspaceUrl: "https://vnitjobs.me/workspace/techviet-labs/applicants",
      }),
      renderOfferWithdrawnEmail({
        candidateName: xssPayload,
        orgName: "TechViet & Co",
        jobTitle: "Senior Dev",
        reasonPlain: xssPayload,
        detailUrl: "https://vnitjobs.me/candidate/applications/1",
      }),
    ];

    for (const rendered of renderedList) {
      expect(rendered.html).toContain(APP_DOMAIN);
      expect(rendered.html).toContain(escapedSnippet);
      expect(rendered.html).not.toContain("<script>");
      expect(rendered.html).not.toContain("&amp;amp;");
      expect(rendered.html).not.toContain("javascript:alert");
      expect(rendered.text).toContain(APP_DOMAIN);
      expect(rendered.text).toContain("R&D");
    }
  });
});
