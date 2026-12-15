// src/utils/httpHelpers.js
// Helpers HTTP & chuẩn hóa chuỗi dùng chung cho controllers, middlewares, services
const sanitizeHtml = require("./sanitizeHtml");
const { htmlToPlainText } = require("./securityHelpers");

/**
 * Kiểm tra request có yêu cầu/gửi payload JSON hay không (XHR, Accept JSON, hoặc Content-Type JSON).
 */
function wantsJson(req, { checkContentType = true } = {}) {
  if (!req) return false;
  const accept = req.headers && typeof req.headers.accept === "string" ? req.headers.accept : "";
  const isJsonBody = checkContentType && typeof req.is === "function" && Boolean(req.is("application/json"));
  return Boolean(req.xhr || accept.includes("application/json") || isJsonBody);
}

/**
 * Cắt gọn và trim chuỗi đầu vào một cách an toàn theo giới hạn độ dài.
 */
function boundString(value, maxLen = 500) {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

/**
 * Làm sạch đầu vào người dùng về plain-text an toàn:
 * Sanitize trước để gỡ thẻ nguy hiểm (<script>...</script>) cùng nội dung bên trong,
 * sau đó giải mã sang plain-text 1 lần để tầng template escapeHtml() đúng 1 lần (chống double-escape).
 */
function cleanPlainText(raw, maxLen = 5000) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return "";
  return htmlToPlainText(sanitizeHtml(trimmed));
}

/**
 * Loại bỏ dấu "/" ở cuối URL (chuẩn hóa APP_URL trước khi ghép path).
 */
function stripTrailingSlash(url) {
  return String(url || "").replace(/\/+$/, "");
}

module.exports = {
  wantsJson,
  boundString,
  cleanPlainText,
  stripTrailingSlash,
};
