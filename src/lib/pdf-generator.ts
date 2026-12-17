import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

export interface ProfilePdfWorkExperience {
  company: string;
  role: string;
  period?: string | null;
  summary?: string | null;
}

export interface ProfilePdfProject {
  name: string;
  role?: string | null;
  techStack?: string | null;
  summary?: string | null;
}

export interface ProfilePdfEducation {
  school: string;
  degree?: string | null;
  period?: string | null;
}

export interface ProfilePdfInput {
  fullName: string;
  headline?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  githubUrl?: string | null;
  linkedinUrl?: string | null;
  portfolioUrl?: string | null;
  summary?: string | null;
  skills?: readonly string[];
  workExperience?: readonly ProfilePdfWorkExperience[];
  projects?: readonly ProfilePdfProject[];
  education?: readonly ProfilePdfEducation[];
  certificates?: readonly string[];
  languages?: readonly string[];
}

const FONT_REGULAR_PATH = path.join(process.cwd(), "src/assets/fonts/Roboto-Regular.ttf");
const FONT_BOLD_PATH = path.join(process.cwd(), "src/assets/fonts/Roboto-Bold.ttf");

function renderSectionHeading(doc: PDFKit.PDFDocument, title: string): void {
  doc.moveDown(0.75);
  doc
    .font("Roboto-Bold")
    .fontSize(11)
    .fillColor("#1d4ed8")
    .text(title.toUpperCase());
  const y = doc.y + 2;
  doc
    .strokeColor("#e7e5e4")
    .lineWidth(0.75)
    .moveTo(doc.page.margins.left, y)
    .lineTo(doc.page.width - doc.page.margins.right, y)
    .stroke();
  doc.moveDown(0.45);
  doc.font("Roboto-Regular").fontSize(10).fillColor("#0f172a");
}

function renderExperienceAndProjects(doc: PDFKit.PDFDocument, input: ProfilePdfInput): void {
  if (input.workExperience && input.workExperience.length > 0) {
    renderSectionHeading(doc, "Kinh nghiệm làm việc");
    for (const exp of input.workExperience) {
      const header = exp.period ? `${exp.role} — ${exp.company} (${exp.period})` : `${exp.role} — ${exp.company}`;
      doc.font("Roboto-Bold").fontSize(10).fillColor("#0f172a").text(header);
      if (exp.summary) {
        doc.font("Roboto-Regular").fontSize(9.5).fillColor("#334155").text(exp.summary);
      }
      doc.moveDown(0.35);
    }
  }

  if (input.projects && input.projects.length > 0) {
    renderSectionHeading(doc, "Dự án nổi bật");
    for (const proj of input.projects) {
      const titleLine = proj.role ? `${proj.name} (${proj.role})` : proj.name;
      doc.font("Roboto-Bold").fontSize(10).fillColor("#0f172a").text(titleLine);
      if (proj.techStack) {
        doc.font("Roboto-Regular").fontSize(9).fillColor("#1d4ed8").text(`Công nghệ: ${proj.techStack}`);
      }
      if (proj.summary) {
        doc.font("Roboto-Regular").fontSize(9.5).fillColor("#334155").text(proj.summary);
      }
      doc.moveDown(0.35);
    }
  }
}

function renderEducationAndExtras(doc: PDFKit.PDFDocument, input: ProfilePdfInput): void {
  if (input.education && input.education.length > 0) {
    renderSectionHeading(doc, "Học vấn");
    for (const edu of input.education) {
      const parts = [edu.school, edu.degree, edu.period].filter(Boolean);
      doc.font("Roboto-Regular").fontSize(10).fillColor("#0f172a").text(`• ${parts.join(" — ")}`);
    }
  }

  if (input.certificates && input.certificates.length > 0) {
    renderSectionHeading(doc, "Chứng chỉ");
    for (const cert of input.certificates) {
      doc.font("Roboto-Regular").fontSize(10).fillColor("#0f172a").text(`• ${cert}`);
    }
  }

  if (input.languages && input.languages.length > 0) {
    renderSectionHeading(doc, "Ngoại ngữ");
    doc.font("Roboto-Regular").fontSize(10).fillColor("#0f172a").text(input.languages.join(" · "));
  }
}

/**
 * Generates a clean Vietnamese-Unicode IT CV PDF from structured candidate profile data
 * using bundled Roboto TTF fonts (no external network or system font dependency).
 */
export async function generateCandidateProfilePdf(input: ProfilePdfInput): Promise<Buffer> {
  if (!fs.existsSync(FONT_REGULAR_PATH) || !fs.existsSync(FONT_BOLD_PATH)) {
    throw new Error("Missing bundled Roboto TTF fonts in src/assets/fonts.");
  }

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      info: {
        Title: `CV - ${input.fullName}`,
        Author: input.fullName,
        Creator: "VN.ITJobs v2",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("Roboto-Regular", FONT_REGULAR_PATH);
    doc.registerFont("Roboto-Bold", FONT_BOLD_PATH);

    doc.font("Roboto-Bold").fontSize(20).fillColor("#0f172a").text(input.fullName);
    if (input.headline) {
      doc.font("Roboto-Regular").fontSize(12).fillColor("#1d4ed8").text(input.headline);
    }

    const contactParts = [input.email, input.phone, input.location].filter(Boolean);
    if (contactParts.length > 0) {
      doc.moveDown(0.35);
      doc.font("Roboto-Regular").fontSize(9.5).fillColor("#475569").text(contactParts.join("  |  "));
    }

    const linkParts = [input.githubUrl, input.linkedinUrl, input.portfolioUrl].filter(Boolean);
    if (linkParts.length > 0) {
      doc.font("Roboto-Regular").fontSize(9).fillColor("#475569").text(linkParts.join("  |  "));
    }

    if (input.summary) {
      renderSectionHeading(doc, "Giới thiệu");
      doc.font("Roboto-Regular").fontSize(10).fillColor("#1e293b").text(input.summary);
    }

    if (input.skills && input.skills.length > 0) {
      renderSectionHeading(doc, "Kỹ năng chuyên môn");
      doc.font("Roboto-Regular").fontSize(10).fillColor("#0f172a").text(input.skills.join(", "));
    }

    renderExperienceAndProjects(doc, input);
    renderEducationAndExtras(doc, input);

    doc.end();
  });
}
