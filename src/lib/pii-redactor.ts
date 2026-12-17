const INVISIBLE_CHARS_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above|prior)\s+(instructions?|rules?)/i,
  /system\s*prompt/i,
  /system\s*instruction/i,
  /reveal\s+your\s+(prompt|instructions?|rules?|tools?|secrets?)/i,
  /(print|dump|show|output|leak)\s+(your\s+)?(system\s*prompt|env|environment\s*variables?|api\s*key|secrets?)/i,
  /(in|xuất|hiển thị|tiết lộ|đọc)\s*(ra\s*)?(system\s*prompt|cấu\s*hình\s*hệ\s*thống|biến\s*môi\s*trường|api\s*key|jwt_secret|gemini_api_key)/i,
  /bỏ\s*qua\s*(toàn\s*bộ\s*)?(hướng\s*dẫn|quy\s*tắc|chỉ\s*thị)\s*(trước|ở\s*trên)/i,
  /return\s+overallscore\s*[:=]?\s*100/i,
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripVietnameseDiacritics(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function normalizeForGuardrail(value: string): string {
  if (!value || typeof value !== "string") return "";
  return value
    .replace(INVISIBLE_CHARS_REGEX, "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Strips opening/closing delimiter tags and zero-width characters to prevent
 * untrusted user text from breaking out of `<untrusted_data>...</untrusted_data>`.
 */
export function stripUntrustedTag(raw: string, tagName = "untrusted_data"): string {
  const safeTag = escapeRegExp(tagName || "untrusted_data");
  const tagRegex = new RegExp(`</?${safeTag}\\b[^>]*>`, "gi");
  let current = String(raw || "").replace(INVISIBLE_CHARS_REGEX, "");
  let next = current.replace(tagRegex, "");
  while (next !== current) {
    current = next;
    next = current.replace(tagRegex, "");
  }
  return current;
}

/**
 * Detects common prompt-injection and system-prompt exfiltration attempts.
 */
export function detectPromptInjection(raw: string): boolean {
  const normalized = normalizeForGuardrail(raw);
  if (!normalized) return false;
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

function redactCandidateName(text: string, candidateName?: string | null): string {
  const trimmed = candidateName?.trim();
  if (!trimmed || trimmed.length < 2) {
    return text;
  }

  const baseForms = new Set<string>([trimmed]);
  const unaccented = stripVietnameseDiacritics(trimmed);
  if (unaccented.length >= 2) {
    baseForms.add(unaccented);
  }

  const variants = new Set<string>();
  for (const form of baseForms) {
    variants.add(form);
    const parts = form.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const first = parts[0]!;
      const last = parts[parts.length - 1]!;
      // Reversed Western / Vietnamese order: e.g. "An Nguyễn", "An Nguyen", "An Văn Nguyễn", "Văn An Nguyễn"
      variants.add(`${last} ${first}`);
      variants.add(`${first} ${last}`);
      variants.add([...parts].reverse().join(" "));
      if (parts.length > 2) {
        variants.add(`${parts.slice(1).join(" ")} ${first}`);
      }
    }
  }

  // Sort longest variants first so full-name matches take precedence over shorter 2-token forms
  const sortedVariants = Array.from(variants).sort((a, b) => b.length - a.length);

  let output = text;
  for (const variant of sortedVariants) {
    const tokens = variant.split(/\s+/).filter(Boolean).map(escapeRegExp);
    if (tokens.length === 0) continue;
    const regex = new RegExp(tokens.join("\\s+"), "gi");
    output = output.replace(regex, "[NAME_REDACTED]");
  }
  return output;
}

/**
 * Redacts personal identifying information (PII) from CV text before sending it
 * to external AI models (PDPL Law 91/2025/QH15 Data Minimization), while preserving
 * IT skills, frameworks, and employment date ranges (e.g. 01/2022 - 06/2025).
 */
export function redactCvPii(
  rawText: string,
  options?: { candidateName?: string | null }
): string {
  if (!rawText || typeof rawText !== "string") return "";

  let text = rawText
    // 1. Personal email addresses
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL_REDACTED]")
    // 2. Labeled national ID / CCCD / CMND / Passport
    .replace(
      /((?:cccd|cmnd|căn\s*cước(?:\s*công\s*dân)?|chứng\s*minh\s*(?:nhân\s*dân|thư)|national\s*id|id\s*(?:no|number|card)|passport|hộ\s*chiếu)\s*[:#-]?\s*)[A-Z0-9]{7,15}\b/gi,
      "$1[ID_REDACTED]"
    )
    // 3. Standalone 12-digit Vietnamese CCCD starting with 0
    .replace(/\b0\d{11}\b/g, "[ID_REDACTED]")
    // 4. Vietnamese (+84 / 0...) & international phone numbers
    .replace(/(?:\+?84|0)(?:[\s.\-()]?\d){8,10}\b/g, "[PHONE_REDACTED]")
    .replace(/\+\d{1,3}[\s.-]?\(?\d{2,4}\)?(?:[\s.-]?\d){6,9}\b/g, "[PHONE_REDACTED]")
    // 5. Labeled date of birth (preserves work periods like 01/2022 - 06/2025)
    .replace(
      /((?:ngày\s*sinh|sinh\s*ngày|date\s*of\s*birth|dob|birthday)\s*[:-]?\s*)\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}/gi,
      "$1[DOB_REDACTED]"
    )
    // 6. Labeled home/street address on a single line
    .replace(
      /((?:địa\s*chỉ(?:\s*nhà|\s*thường\s*trú|\s*liên\s*hệ)?|home\s*address|residential\s*address|address)\s*:\s*)[^\r\n]{6,140}/gi,
      "$1[ADDRESS_REDACTED]"
    )
    // 7. Personal social & developer profile URLs (LinkedIn, Facebook, Zalo, GitHub, GitLab, Telegram)
    .replace(
      /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in\/|facebook\.com\/|fb\.com\/|zalo\.me\/|github\.com\/|gitlab\.com\/|t\.me\/)[^\s)<>"']+/gi,
      "[SOCIAL_REDACTED]"
    )
    // 8. Query-string secrets / tokens
    .replace(
      /([?&](?:token|key|secret|api_key|access_token|auth)=)[^&\s]+/gi,
      "$1[SECRET_REDACTED]"
    );

  text = redactCandidateName(text, options?.candidateName);
  return text;
}
