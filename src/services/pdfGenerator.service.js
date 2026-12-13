// src/services/pdfGenerator.service.js
const fs = require("fs");
const path = require("path");
const env = require("../config/env");
const { getCityLabel, getPositionLabel, getWorkingFormLabel } = require("../utils/labels");

let pdfDocumentPromise = null;

/**
 * Lazy-load PDFKit qua ESM dynamic import để tương thích đồng thời với:
 * - pdfkit@0.21+ (kéo fontkit v3 pure ESM, không thể require() trong Jest 29 CJS VM)
 * - Node 22+ & Vercel Serverless (specifier tĩnh "pdfkit" giúp NFT trace đủ dependency)
 */
function loadPdfDocument() {
  if (!pdfDocumentPromise) {
    pdfDocumentPromise = import("pdfkit")
      .then((mod) => mod.default || mod.PDFDocument || mod)
      .catch((err) => {
        pdfDocumentPromise = null;
        throw err;
      });
  }
  return pdfDocumentPromise;
}

const NOTICE_PERIOD_LABELS = {
  immediate: "Có thể nhận việc ngay",
  "2_weeks": "Sau 2 tuần",
  "1_month": "Sau 1 tháng",
  negotiable: "Thương lượng",
};

const REGULAR_FONT_PATH = path.join(__dirname, "../assets/fonts/Roboto-Regular.ttf");
const BOLD_FONT_PATH = path.join(__dirname, "../assets/fonts/Roboto-Bold.ttf");

/**
 * Loại bỏ dấu tiếng Việt an toàn khi xuất PDF với standard Helvetica font (fallback)
 */
function toAscii(str) {
  if (!str) return "";
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function capText(val, maxLen) {
  if (val === undefined || val === null) return "";
  const str = String(val);
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function hasUnicodeFonts() {
  try {
    return fs.existsSync(REGULAR_FONT_PATH) && fs.existsSync(BOLD_FONT_PATH);
  } catch {
    return false;
  }
}

function createPdfRenderContext(doc, useUnicode) {
  let fontRegular = "Helvetica";
  let fontBold = "Helvetica-Bold";
  if (useUnicode) {
    doc.registerFont("VN-Regular", REGULAR_FONT_PATH);
    doc.registerFont("VN-Bold", BOLD_FONT_PATH);
    fontRegular = "VN-Regular";
    fontBold = "VN-Bold";
  }

  const txt = (val) => (useUnicode ? String(val || "") : toAscii(val || ""));

  function ensureSpace(minHeight = 60) {
    if (doc.y + minHeight > doc.page.height - 56) {
      doc.addPage();
    }
  }

  function drawSection(titleText) {
    ensureSpace(70);
    doc.moveDown(0.5);
    const y = doc.y;
    doc.rect(40, y, 515, 22).fill("#EEF2F6");
    doc.fillColor("#000071").fontSize(10.5).font(fontBold);
    const heading = useUnicode ? titleText.toLocaleUpperCase("vi-VN") : toAscii(titleText).toUpperCase();
    doc.text(heading, 48, y + 5, { width: 500 });
    doc.y = y + 28;
  }

  return { doc, txt, useUnicode, fontRegular, fontBold, ensureSpace, drawSection };
}

function renderHeaderBanner(ctx, profile, safeCandidateName) {
  const { doc, txt, useUnicode, fontRegular, fontBold } = ctx;
  const rawFullName = safeCandidateName || (useUnicode ? "Ứng viên IT" : "UNG VIEN IT");
  const fullName = txt(rawFullName);
  const displayName = useUnicode ? fullName.toLocaleUpperCase("vi-VN") : fullName.toUpperCase();
  const title = txt(capText(profile.title || "Software Engineer", 150));
  const expYears = profile.yearsOfExperience
    ? txt(capText(`${profile.yearsOfExperience} năm kinh nghiệm`, 60))
    : "";
  const level = profile.level
    ? txt(capText(`Cấp bậc: ${getPositionLabel(profile.level)}`, 60))
    : "";

  // 1. Header Banner
  doc.rect(40, 36, 515, 70).fill("#000071");
  doc.fillColor("#FFFFFF").fontSize(19).font(fontBold);
  doc.text(displayName, 55, 48, { width: 485 });

  const subtitleParts = [title, level, expYears].filter(Boolean);
  doc.fillColor("#9FDB7C").fontSize(11).font(fontRegular);
  doc.text(subtitleParts.join("  |  "), 55, 76, { width: 485 });
}

function buildContactEntries(txt, candidate, profile) {
  const pairs = [
    ["Email", capText(candidate?.email || "", 254)],
    [txt("Điện thoại"), capText(candidate?.phone || "", 30)],
    [txt("Khu vực"), profile.preferredCity ? capText(getCityLabel(profile.preferredCity), 100) : ""],
    [txt("Hình thức"), profile.preferredWorkingForm ? capText(getWorkingFormLabel(profile.preferredWorkingForm), 60) : ""],
    [
      txt("Nhận việc"),
      profile.noticePeriod && NOTICE_PERIOD_LABELS[profile.noticePeriod]
        ? capText(NOTICE_PERIOD_LABELS[profile.noticePeriod], 60)
        : "",
    ],
    ["GitHub", capText(profile.githubUrl || "", 300)],
    ["LinkedIn", capText(profile.linkedinUrl || "", 300)],
    ["Portfolio", capText(profile.portfolioUrl || "", 300)],
  ];
  return pairs.filter(([, val]) => Boolean(val)).map(([label, val]) => `${label}: ${txt(val)}`);
}

function renderContactBar(ctx, candidate, profile) {
  const { doc, txt, fontRegular } = ctx;
  const contactText = buildContactEntries(txt, candidate, profile).join("   |   ");
  doc.fontSize(8.5).font(fontRegular);
  const contactHeight = Math.max(24, doc.heightOfString(contactText, { width: 495 }) + 12);
  const contactTop = 112;
  doc.rect(40, contactTop, 515, contactHeight).fill("#F3F4F6");
  doc.fillColor("#374151").fontSize(8.5).font(fontRegular);
  doc.text(contactText, 50, contactTop + 6, { width: 495, align: "center" });
  doc.y = contactTop + contactHeight + 10;
}

function renderHeaderAndContacts(ctx, candidate, profile, safeCandidateName) {
  renderHeaderBanner(ctx, profile, safeCandidateName);
  renderContactBar(ctx, candidate, profile);
}

function renderSummaryAndSkills(ctx, profile) {
  const { doc, txt, fontRegular, fontBold, drawSection } = ctx;
  const safeBio = typeof profile.bio === "string" ? capText(profile.bio.trim(), 2000) : "";
  if (safeBio) {
    drawSection("1. Giới thiệu bản thân (Summary)");
    doc.fillColor("#1F2937").fontSize(9.5).font(fontRegular);
    doc.text(txt(safeBio), 45, doc.y, { width: 505, lineGap: 3 });
  }

  const skills = Array.isArray(profile.skills)
    ? profile.skills.filter(Boolean).slice(0, 50).map((s) => capText(s, 60))
    : [];
  if (skills.length > 0) {
    drawSection("2. Kỹ năng chuyên môn (Technical Skills)");
    doc.fillColor("#1F2937").fontSize(9.5).font(fontBold);
    doc.text(txt("Công nghệ & Kiến thức chuyên môn: "), 45, doc.y, { continued: true, width: 505 });
    doc.font(fontRegular).text(txt(skills.join(", ")));
  }
}

function renderWorkExperience(ctx, profile) {
  const { doc, txt, fontRegular, fontBold, ensureSpace, drawSection } = ctx;
  const works = Array.isArray(profile.workExperience) ? profile.workExperience : [];
  const validWorks = works.filter((w) => w && (w.company || w.position)).slice(0, 20);
  if (validWorks.length === 0) return;

  drawSection("3. Kinh nghiệm làm việc (Work Experience)");
  validWorks.forEach((w) => {
    ensureSpace(55);
    doc.fillColor("#111827").fontSize(10).font(fontBold);
    const comp = txt(capText(w.company || "Công ty IT", 150));
    const pos = txt(capText(w.position || "Developer", 150));
    const startStr = txt(capText(w.startDate || "", 40));
    const endStr = w.isCurrent ? txt("Hiện tại") : txt(capText(w.endDate || "", 40));
    const period = [startStr, endStr].filter(Boolean).join(" - ");

    doc.text(`${pos} @ ${comp}`, 45, doc.y, { continued: Boolean(period), width: 505 });
    if (period) {
      doc.font(fontRegular).fillColor("#6B7280").fontSize(9).text(`  (${period})`);
    }
    if (typeof w.description === "string" && w.description.trim()) {
      doc.fillColor("#374151").fontSize(9.2).font(fontRegular);
      doc.text(txt(capText(w.description.trim(), 1500)), 55, doc.y + 2, { width: 495, lineGap: 2 });
    }
    doc.moveDown(0.5);
  });
}

function renderFeaturedProjects(ctx, profile) {
  const { doc, txt, fontRegular, fontBold, ensureSpace, drawSection } = ctx;
  const projects = Array.isArray(profile.projects) ? profile.projects : [];
  const validProjects = projects.filter((p) => p && p.name).slice(0, 20);
  if (validProjects.length === 0) return;

  drawSection("4. Dự án tiêu biểu (Projects)");
  validProjects.forEach((p) => {
    ensureSpace(55);
    doc.fillColor("#111827").fontSize(10).font(fontBold);
    doc.text(`• ${txt("Dự án")}: ${txt(capText(p.name, 150))}`, 45, doc.y, { width: 505 });
    if (p.role || p.techStack || p.link) {
      doc.fillColor("#4B5563").fontSize(9).font(fontRegular);
      const meta = [
        p.role ? `${txt("Vai trò")}: ${txt(capText(p.role, 120))}` : null,
        p.techStack ? `Tech Stack: ${txt(capText(p.techStack, 300))}` : null,
        p.link ? `Link: ${txt(capText(p.link, 300))}` : null,
      ].filter(Boolean);
      doc.text(meta.join(" | "), 55, doc.y + 1, { width: 495 });
    }
    if (typeof p.description === "string" && p.description.trim()) {
      doc.fillColor("#374151").fontSize(9.2).font(fontRegular);
      doc.text(txt(capText(p.description.trim(), 1500)), 55, doc.y + 2, { width: 495, lineGap: 2 });
    }
    doc.moveDown(0.45);
  });
}

function renderEducationAndCerts(ctx, profile) {
  const { doc, txt, fontRegular, fontBold, ensureSpace, drawSection } = ctx;
  const edu = (Array.isArray(profile.education) ? profile.education : [])
    .filter((e) => e && e.school)
    .slice(0, 10);
  const certs = (Array.isArray(profile.certificates) ? profile.certificates : [])
    .filter((c) => c && c.name)
    .slice(0, 20);
  if (edu.length === 0 && certs.length === 0) return;

  drawSection("5. Học vấn & Chứng chỉ (Education & Certifications)");
  edu.forEach((e) => {
    ensureSpace(30);
    doc.fillColor("#111827").fontSize(9.5).font(fontBold);
    doc.text(`• ${txt(capText(e.school, 150))}`, 45, doc.y, { continued: true, width: 505 });
    const majorPart = txt(capText(e.major || "Công nghệ thông tin", 150));
    const yearPart = e.gradYear ? ` (${txt(capText(e.gradYear, 30))})` : "";
    doc.font(fontRegular).fillColor("#4B5563").text(` — ${majorPart}${yearPart}`);
    doc.moveDown(0.25);
  });
  certs.forEach((c) => {
    ensureSpace(30);
    doc.fillColor("#111827").fontSize(9.5).font(fontBold);
    doc.text(`• ${txt("Chứng chỉ")}: ${txt(capText(c.name, 150))}`, 45, doc.y, { continued: true, width: 505 });
    const metaParts = [
      c.organization ? txt(capText(c.organization, 150)) : "",
      c.year ? txt(capText(c.year, 30)) : "",
    ].filter(Boolean);
    doc.font(fontRegular).fillColor("#4B5563").text(metaParts.length ? ` (${metaParts.join(" - ")})` : "");
    doc.moveDown(0.25);
  });
}

function renderLanguages(ctx, profile) {
  const { doc, txt, fontRegular, fontBold, ensureSpace, drawSection } = ctx;
  const languages = (Array.isArray(profile.languages) ? profile.languages : [])
    .filter((l) => l && (l.name || l.level))
    .slice(0, 15);
  if (languages.length === 0) return;

  drawSection("6. Ngoại ngữ (Languages)");
  languages.forEach((lang) => {
    ensureSpace(26);
    doc.fillColor("#111827").fontSize(9.5).font(fontBold);
    const nameStr = txt(capText(lang.name || "Ngoại ngữ", 80));
    const levelStr = lang.level ? txt(capText(lang.level, 80)) : "";
    doc.text(`• ${nameStr}`, 45, doc.y, { continued: Boolean(levelStr), width: 505 });
    if (levelStr) {
      doc.font(fontRegular).fillColor("#4B5563").text(` — ${levelStr}`);
    }
    doc.moveDown(0.2);
  });
}

function renderFooter(ctx) {
  const { doc, txt, fontRegular, ensureSpace } = ctx;
  const appHost = String(env.APP_URL || "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  doc.moveDown(1);
  ensureSpace(24);
  doc.fillColor("#9CA3AF").fontSize(8).font(fontRegular);
  doc.text(
    txt(`Hồ sơ được tạo tự động từ VN.ITJobs Profile Builder (${appHost})`),
    40,
    doc.y,
    { align: "center", width: 515 }
  );
}

/**
 * Sinh buffer file PDF chuẩn từ hồ sơ IT Profile của Ứng viên
 * Hỗ trợ font TrueType Unicode tiếng Việt (Roboto), fallback về Helvetica + toAscii nếu thiếu font
 * @param {Object} candidate - Đối tượng Candidate từ Mongoose
 * @param {string} jobTitle - Tên công việc ứng tuyển (tùy chọn)
 * @returns {Promise<Buffer>}
 */
async function generateItProfilePdf(candidate, jobTitle = "") {
  const PDFDocument = await module.exports.loadPdfDocument();
  return new Promise((resolve, reject) => {
    try {
      const useUnicode = hasUnicodeFonts();
      const safeCandidateName = capText(candidate?.fullName, 120);
      const safeJobTitle = capText(jobTitle, 200);

      // compress: false để giữ bảng XRef cổ điển tương thích tốt với cả trình duyệt lẫn pdf-parse (AI Screening).
      // Truyền trực tiếp font TrueType khi có sẵn để pdfkit không nạp mặc định '#standard-fonts/Helvetica'
      // qua dynamic createRequire (tránh lỗi HTTP 500 do bundler bỏ sót trên Vercel Serverless).
      const docOptions = {
        size: "A4",
        compress: false,
        margins: { top: 36, bottom: 44, left: 40, right: 40 },
        info: {
          Title: `CV - ${safeCandidateName || "Candidate"}`,
          Author: safeCandidateName || "VN.ITJobs Candidate",
          Subject: `IT Profile for ${safeJobTitle || "Developer"}`,
        },
      };
      if (useUnicode) {
        docOptions.font = REGULAR_FONT_PATH;
      }
      const doc = new PDFDocument(docOptions);

      const buffers = [];
      doc.on("data", (chunk) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", (err) => reject(err));

      const ctx = createPdfRenderContext(doc, useUnicode);
      const profile = candidate?.itProfile || {};

      renderHeaderAndContacts(ctx, candidate, profile, safeCandidateName);
      renderSummaryAndSkills(ctx, profile);
      renderWorkExperience(ctx, profile);
      renderFeaturedProjects(ctx, profile);
      renderEducationAndCerts(ctx, profile);
      renderLanguages(ctx, profile);
      renderFooter(ctx);

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  generateItProfilePdf,
  loadPdfDocument,
  toAscii,
  capText,
};
