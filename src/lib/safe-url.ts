/**
 * Validates that a raw URL string parses as a strict http: or https: URL.
 * Rejects javascript:, data:, vbscript:, file:, protocol-relative, and malformed URLs.
 */
export function toSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
