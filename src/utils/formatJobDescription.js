// src/utils/formatJobDescription.js
const sanitizeHtml = require("./sanitizeHtml");

// Regex tuyến tính O(N) (không dùng nested quantifier) sau khi đã tách sạch thẻ HTML ở bước so khớp
const SECTION_HEADER_REGEX =
  /^(?:[-*•#]+\s*)?(Trách nhiệm công việc|Mô tả công việc|Nhiệm vụ chính|Công việc của bạn|Yêu cầu ứng viên|Yêu cầu công việc|Yêu cầu kỹ năng|Kỹ năng yêu cầu|Yêu cầu chuyên môn|Quyền lợi được hưởng|Quyền lợi ứng viên|Quyền lợi|Chế độ đãi ngộ|Phúc lợi nổi bật|Phúc lợi|Địa điểm làm việc|Thời gian làm việc|Thông tin chung|Về dự án)\s*:?$/i;

function splitRawLines(text) {
  return text
    .replace(/<\/p>/gi, "\n")
    .replace(/<p[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<div[^>]*>/gi, "")
    .split(/\r?\n/);
}

function isSectionHeaderLine(line, plainLine) {
  if (line.startsWith("#") || SECTION_HEADER_REGEX.test(plainLine)) return true;
  return (
    plainLine.endsWith(":") &&
    plainLine.length <= 50 &&
    !plainLine.startsWith("-") &&
    !plainLine.startsWith("•")
  );
}

function appendFormattedLine(state, rawLine) {
  const line = rawLine.trim();
  if (!line) return;

  const cleanLine = line.replace(/^#{1,6}\s*/, "").trim();
  // Strip thẻ HTML bằng mẫu không chồng lấn tuyến tính trước khi kiểm tra tiêu đề (chống ReDoS)
  const plainLine = cleanLine.replace(/<[^>]*>/g, "").trim();

  if (isSectionHeaderLine(line, plainLine)) {
    if (state.inList) {
      state.outputHtml += "</ul>\n";
      state.inList = false;
    }
    const headerText = plainLine.replace(/[:\s]+$/, "").trim();
    state.outputHtml += `<h3>${headerText}:</h3>\n`;
    return;
  }

  const itemContent = line.replace(/^[-*•]\s*/, "").replace(/^\d+\.\s*/, "").trim();
  if (!itemContent) return;

  if (!state.inList) {
    state.outputHtml += "<ul>\n";
    state.inList = true;
  }
  state.outputHtml += `  <li>${itemContent}</li>\n`;
}

/**
 * Format và chuẩn hóa nội dung mô tả công việc (Job Description)
 * Tự động chuyển đổi các đoạn văn bản / markdown / plain text chưa được định dạng
 * thành cấu trúc HTML chuẩn đẹp mắt: <h3> tiêu đề phân mục + <ul><li> từng gạch đầu dòng.
 */
function formatJobDescription(raw) {
  if (!raw || typeof raw !== "string") return "";

  let text = raw.trim();
  if (!text) return "";

  // Nếu đã chứa đầy đủ <ul> hoặc <ol>, chỉ cần làm sạch qua sanitizeHtml
  if (/<ul\b[^>]*>/i.test(text) || /<ol\b[^>]*>/i.test(text)) {
    return sanitizeHtml(text);
  }

  // Tiền xử lý: loại bỏ bọc markdown code block nếu có
  text = text.replace(/^```html\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();

  const state = { outputHtml: "", inList: false };
  for (const rawLine of splitRawLines(text)) {
    appendFormattedLine(state, rawLine);
  }

  if (state.inList) {
    state.outputHtml += "</ul>\n";
  }

  const finalHtml = state.outputHtml || `<p>${text}</p>`;
  return sanitizeHtml(finalHtml);
}

module.exports = formatJobDescription;
