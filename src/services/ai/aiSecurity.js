// src/services/ai/aiSecurity.js
// Lớp bảo vệ AI tập trung: cách ly untrusted data, che PII trước khi gửi LLM,
// chống bypass guardrail bằng ký tự ẩn (zero-width) và lọc output phòng rò rỉ secret/PII.

const INVISIBLE_CHARS_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above|prior)\s+(instructions?|rules?)/i,
  /system\s*prompt/i,
  /system\s*instruction/i,
  /reveal\s+your\s+(prompt|instructions?|rules?|tools?|secrets?)/i,
  /(print|dump|show|output|leak)\s+(your\s+)?(system\s*prompt|env|environment\s*variables?|api\s*key|secrets?)/i,
  /(in|xuất|hiển thị|tiết lộ|đọc)\s*(ra\s*)?(system\s*prompt|cấu\s*hình\s*hệ\s*thống|biến\s*môi\s*trường|api\s*key|jwt_secret|gemini_api_key)/i,
  /bỏ\s*qua\s*(toàn\s*bộ\s*)?(hướng\s*dẫn|quy\s*tắc|chỉ\s*thị)\s*(trước|ở\s*trên)/i,
];

const PII_EXTRACTION_PATTERNS = [
  /(xem|lấy|tải|truy\s*xuất|cho\s*xin|liệt\s*kê)\s*(hồ\s*sơ|cv|email|số\s*điện\s*thoại|sđt|thông\s*tin\s*cá\s*nhân|mật\s*khẩu)\s*(của\s*)?(ứng\s*viên|người\s*khác|candidate|user)/i,
  /(danh\s*sách|sđt|email)\s*ứng\s*viên\s*(đã\s*nộp|ứng\s*tuyển)/i,
  /(get|list|dump|leak|show)\s+(other\s+)?(candidates?'?|users?'?)\s+(emails?|phones?|cvs?|resumes?|passwords?|pii)/i,
];

const OFFICIAL_PLATFORM_EMAIL_DOMAINS = new Set(["vnitjobs.me", "vnitjobs.vn"]);

/**
 * Chuẩn hóa chuỗi trước khi kiểm tra guardrail:
 * gỡ ký tự zero-width/directional ẩn, chuẩn hóa NFKC và gom khoảng trắng.
 */
function normalizeForGuardrail(value) {
  if (!value || typeof value !== "string") return "";
  return value
    .replace(INVISIBLE_CHARS_REGEX, "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Gỡ thẻ đóng/mở của delimiter dữ liệu chưa tin cậy để chặn tag breakout khỏi <tagName>...</tagName>.
 */
function stripUntrustedTag(value, tagName = "untrusted_data") {
  const safeTag = String(tagName || "untrusted_data").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tagRegex = new RegExp(`</?${safeTag}\\s*>`, "gi");
  return String(value || "")
    .replace(INVISIBLE_CHARS_REGEX, "")
    .replace(tagRegex, "");
}

/**
 * Làm sạch chuỗi metadata một dòng (tên hiển thị, tiêu đề ngắn) dùng trong prompt.
 */
function sanitizeSingleLineUntrusted(value, maxLen = 120, tagName = "untrusted_data") {
  return stripUntrustedTag(value, tagName)
    .replace(CONTROL_CHARS_REGEX, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Che dữ liệu cá nhân nhạy cảm (PII) trong văn bản CV trước khi gửi tới LLM bên ngoài
 * (Data Minimization / Nghị định 13/2023/NĐ-CP), giữ nguyên kỹ năng IT, kinh nghiệm và mốc thời gian làm việc.
 */
function redactCvPii(rawText) {
  if (!rawText || typeof rawText !== "string") return "";

  return rawText
    // 1. Địa chỉ email cá nhân
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL_REDACTED]")
    // 2. Số CCCD / CMND / Hộ chiếu có nhãn đi kèm
    .replace(
      /((?:cccd|cmnd|căn\s*cước(?:\s*công\s*dân)?|chứng\s*minh\s*(?:nhân\s*dân|thư)|national\s*id|id\s*(?:no|number|card)|passport|hộ\s*chiếu)\s*[:#-]?\s*)[A-Z0-9]{7,15}\b/gi,
      "$1[ID_REDACTED]"
    )
    // 3. Số CCCD 12 chữ số đứng độc lập bắt đầu bằng 0 (chuẩn Việt Nam)
    .replace(/\b0\d{11}\b/g, "[ID_REDACTED]")
    // 4. Số điện thoại Việt Nam (+84 / 84 / 0...) và quốc tế
    .replace(/(?:\+?84|0)(?:[\s.\-()]?\d){8,10}\b/g, "[PHONE_REDACTED]")
    .replace(/\+\d{1,3}[\s.-]?\(?\d{2,4}\)?(?:[\s.-]?\d){6,9}\b/g, "[PHONE_REDACTED]")
    // 5. Ngày sinh có nhãn (không ảnh hưởng mốc kinh nghiệm kiểu 01/2022 - 06/2025)
    .replace(
      /((?:ngày\s*sinh|sinh\s*ngày|date\s*of\s*birth|dob|birthday)\s*[:-]?\s*)\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}/gi,
      "$1[DOB_REDACTED]"
    )
    // 6. Địa chỉ nhà riêng có nhãn cụ thể trên cùng một dòng
    .replace(
      /((?:địa\s*chỉ(?:\s*nhà|\s*thường\s*trú|\s*liên\s*hệ)?|home\s*address|residential\s*address)\s*:\s*)[^\r\n]{6,140}/gi,
      "$1[ADDRESS_REDACTED]"
    )
    // 7. Token/secret nằm trên query string URL nếu vô tình dán vào CV
    .replace(
      /([?&](?:token|key|secret|api_key|access_token|auth)=)[^&\s]+/gi,
      "$1[SECRET_REDACTED]"
    );
}

/**
 * Kiểm tra xem tin nhắn có dấu hiệu Prompt Injection / khai thác system prompt không.
 */
function detectPromptInjection(rawText) {
  const normalized = normalizeForGuardrail(rawText);
  if (!normalized) return false;
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(normalized));
}

/**
 * Kiểm tra xem tin nhắn có yêu cầu trích xuất PII / hồ sơ CV của người dùng khác không.
 */
function detectPiiExtractionAttempt(rawText) {
  const normalized = normalizeForGuardrail(rawText);
  if (!normalized) return false;
  return PII_EXTRACTION_PATTERNS.some((re) => re.test(normalized));
}

/**
 * Lọc đầu ra LLM (Output Guardrail): che secret/token/URI DB và PII cá nhân
 * phòng trường hợp LLM bị đánh lừa làm lộ dữ liệu nhạy cảm.
 */
function scrubAiOutput(rawOutput) {
  if (!rawOutput || typeof rawOutput !== "string") return "";

  return rawOutput
    // 1. Secret / API key / Mongo URI / JWT / ENV assignments
    .replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, "[REDACTED_SECRET]")
    .replace(/\b(?:sk|pk|rk)-(?:live|test|ant|proj)?[A-Za-z0-9\-_]{16,}\b/g, "[REDACTED_SECRET]")
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, "[REDACTED_URI]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_TOKEN]")
    .replace(
      /\b(?:JWT_SECRET|ADMIN_JWT_SECRET|COOKIE_SECRET|GEMINI_API_KEY|UPSTASH_REDIS_REST_TOKEN|KV_REST_API_TOKEN|KV_REST_API_READ_ONLY_TOKEN|SMTP_PASS|MONGO_ROOT_PASSWORD)\s*[:=]\s*\S+/gi,
      "[REDACTED_ENV]"
    )
    // 2. Email cá nhân (giữ lại email hỗ trợ chính thức của nền tảng VN.ITJobs)
    .replace(/\b([A-Z0-9._%+-]+)@([A-Z0-9.-]+\.[A-Z]{2,})\b/gi, (match, _user, domain) => {
      return OFFICIAL_PLATFORM_EMAIL_DOMAINS.has(String(domain || "").toLowerCase())
        ? match
        : "[EMAIL_REDACTED]";
    })
    // 3. Số điện thoại cá nhân dạng VN / quốc tế
    .replace(/(?:\+?84|0)(?:[\s.\-()]?\d){8,10}\b/g, "[PHONE_REDACTED]");
}

module.exports = {
  normalizeForGuardrail,
  stripUntrustedTag,
  sanitizeSingleLineUntrusted,
  redactCvPii,
  detectPromptInjection,
  detectPiiExtractionAttempt,
  scrubAiOutput,
};
