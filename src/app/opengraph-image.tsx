import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "VN.ITJobs — Tuyển dụng IT minh bạch tại Việt Nam";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

// Deep Carbon-Slate / Kinetic Tri-Tone (docs/v2/DESIGN.md §2).
const CARBON_STAGE = "#0B101B";
const STAGE_SURFACE = "#111827";
const STAGE_ELEVATED = "#1A2234";
const HAIRLINE = "rgba(255, 255, 255, 0.10)";
const TEXT = "#FAFAFA";
const TEXT_MUTED = "#A1A1AA";
const EMERALD = "#10B981";
const EMERALD_BRIGHT = "#34D399";
const SKY_BRIGHT = "#38BDF8";
const CORAL_BRIGHT = "#FB923C";

async function loadOgFonts() {
  try {
    const fontsDir = path.join(process.cwd(), "src", "assets", "fonts");
    const [regularData, boldData] = await Promise.all([
      readFile(path.join(fontsDir, "Roboto-Regular.ttf")),
      readFile(path.join(fontsDir, "Roboto-Bold.ttf")),
    ]);

    return [
      {
        name: "VNITJobsSans",
        data: regularData,
        weight: 400 as const,
        style: "normal" as const,
      },
      {
        name: "VNITJobsSans",
        data: boldData,
        weight: 700 as const,
        style: "normal" as const,
      },
    ];
  } catch {
    return undefined;
  }
}

const PILLARS = [
  { title: "Verified Domain", detail: "Xác minh tên miền doanh nghiệp", dotColor: SKY_BRIGHT },
  { title: "Gross / Net 2026", detail: "Luật Thuế TNCN 109/2025", dotColor: EMERALD_BRIGHT },
  { title: "SLA phản hồi 90 ngày", detail: "Đo thực tế từ Mini-ATS", dotColor: CORAL_BRIGHT },
];

export default async function OpenGraphImage() {
  const fonts = await loadOgFonts();

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: CARBON_STAGE,
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          color: TEXT,
          fontFamily: fonts ? "VNITJobsSans, sans-serif" : "sans-serif",
          padding: "52px 60px",
        }}
      >
        {/* Multi-polar atmospheric glow (Emerald + Electric Sky + Warm Coral) */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "radial-gradient(circle at 18% 22%, rgba(16,185,129,0.22), transparent 46%), radial-gradient(circle at 82% 20%, rgba(56,189,248,0.20), transparent 48%), radial-gradient(circle at 52% 92%, rgba(251,146,60,0.14), transparent 44%)",
          }}
        />

        {/* Top tri-tone progress stripe */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "4px",
            backgroundImage: `linear-gradient(90deg, ${EMERALD}, ${SKY_BRIGHT}, ${CORAL_BRIGHT})`,
          }}
        />

        {/* Brand bar with the >_ BrandMark */}
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <svg width="56" height="56" viewBox="0 0 32 32">
              <rect
                x="0.5"
                y="0.5"
                width="31"
                height="31"
                rx="8"
                fill={STAGE_ELEVATED}
                stroke="rgba(56,189,248,0.45)"
              />
              <path
                d="M9.5 10.5 15 16l-5.5 5.5"
                fill="none"
                stroke={TEXT}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <rect x="16.5" y="20" width="7" height="2.6" rx="1.3" fill={EMERALD} />
              <circle cx="23" cy="10" r="2.4" fill={SKY_BRIGHT} />
            </svg>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "30px", fontWeight: 700, letterSpacing: "-0.02em" }}>
                VN.ITJobs
              </span>
              <span style={{ fontSize: "16px", color: TEXT_MUTED }}>vnitjobs.me</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              border: `1px solid ${HAIRLINE}`,
              backgroundColor: STAGE_SURFACE,
              borderRadius: "999px",
              padding: "10px 20px",
              color: EMERALD_BRIGHT,
              fontSize: "17px",
              fontWeight: 700,
            }}
          >
            <div style={{ width: "9px", height: "9px", borderRadius: "999px", backgroundColor: EMERALD }} />
            <span>Free Beta · Miễn phí 100%</span>
          </div>
        </div>

        {/* Headline */}
        <div style={{ position: "relative", display: "flex", flexDirection: "column", maxWidth: "980px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              fontSize: "64px",
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.035em",
              color: TEXT,
            }}
          >
            <span>Việc làm IT công khai lương,&nbsp;</span>
            <span style={{ color: SKY_BRIGHT }}>phản hồi thật.</span>
          </div>
          <div style={{ fontSize: "24px", lineHeight: 1.45, color: TEXT_MUTED, marginTop: "20px" }}>
            Doanh nghiệp xác minh tên miền, lương Gross/Net 2026 rõ ràng và Mini-ATS 3 cột.
          </div>
        </div>

        {/* Signal pillars */}
        <div style={{ position: "relative", display: "flex", gap: "16px" }}>
          {PILLARS.map((pillar) => (
            <div
              key={pillar.title}
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                gap: "14px",
                backgroundColor: STAGE_SURFACE,
                border: `1px solid ${HAIRLINE}`,
                borderRadius: "14px",
                padding: "18px 22px",
              }}
            >
              <div style={{ width: "10px", height: "10px", borderRadius: "999px", backgroundColor: pillar.dotColor }} />
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "18px", fontWeight: 700, color: TEXT }}>{pillar.title}</span>
                <span style={{ fontSize: "15px", color: TEXT_MUTED }}>{pillar.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts ? { fonts } : {}),
    }
  );
}
