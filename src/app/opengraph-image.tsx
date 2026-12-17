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

export default async function OpenGraphImage() {
  const fonts = await loadOgFonts();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#FAFAF8",
          color: "#0F172A",
          fontFamily: fonts ? "VNITJobsSans, sans-serif" : "sans-serif",
          padding: "48px 56px",
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "10px",
                backgroundColor: "#1D4ED8",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "20px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
              }}
            >
              VN
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  fontSize: "26px",
                  fontWeight: 700,
                  color: "#0F172A",
                  letterSpacing: "-0.02em",
                }}
              >
                VN.ITJobs
              </span>
              <span style={{ fontSize: "14px", color: "#526074" }}>vnitjobs.me</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              backgroundColor: "#ECFDF5",
              border: "1px solid #A7F3D0",
              borderRadius: "999px",
              padding: "8px 18px",
              color: "#065F46",
              fontSize: "16px",
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: "9px",
                height: "9px",
                borderRadius: "999px",
                backgroundColor: "#059669",
              }}
            />
            <span>Phase 1 Free Beta · Miễn phí 100%</span>
          </div>
        </div>

        {/* Main editorial card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#FFFFFF",
            border: "1px solid #E7E5E4",
            borderRadius: "16px",
            padding: "40px 44px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              alignSelf: "flex-start",
              backgroundColor: "#EFF6FF",
              borderRadius: "8px",
              padding: "6px 14px",
              color: "#1D4ED8",
              fontSize: "15px",
              fontWeight: 700,
              marginBottom: "20px",
            }}
          >
            NỀN TẢNG TUYỂN DỤNG IT MINH BẠCH & MINI-ATS
          </div>

          <div
            style={{
              fontSize: "48px",
              fontWeight: 700,
              lineHeight: 1.18,
              letterSpacing: "-0.025em",
              color: "#0F172A",
            }}
          >
            Tuyển dụng IT minh bạch mức lương và tốc độ phản hồi thật.
          </div>

          <div
            style={{
              fontSize: "22px",
              lineHeight: 1.45,
              color: "#334155",
              marginTop: "18px",
            }}
          >
            Doanh nghiệp xác minh tên miền · Công khai lương Gross/Net chuẩn 2026 · Chỉ số SLA
            phản hồi CV 90 ngày.
          </div>
        </div>

        {/* Bottom signal pillars */}
        <div
          style={{
            display: "flex",
            gap: "16px",
          }}
        >
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              gap: "12px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E7E5E4",
              borderRadius: "12px",
              padding: "16px 20px",
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: "#059669",
              }}
            />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                Verified Domain
              </span>
              <span style={{ fontSize: "14px", color: "#526074" }}>
                Xác thực doanh nghiệp IT
              </span>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              gap: "12px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E7E5E4",
              borderRadius: "12px",
              padding: "16px 20px",
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: "#1D4ED8",
              }}
            />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                Gross / Net 2026
              </span>
              <span style={{ fontSize: "14px", color: "#526074" }}>
                Luật Thuế TNCN 109/2025
              </span>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              gap: "12px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E7E5E4",
              borderRadius: "12px",
              padding: "16px 20px",
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: "#059669",
              }}
            />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                SLA Phản hồi 90d
              </span>
              <span style={{ fontSize: "14px", color: "#526074" }}>
                Đo thực tế từ Mini-ATS
              </span>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts ? { fonts } : {}),
    }
  );
}
