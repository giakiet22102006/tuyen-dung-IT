/**
 * Formats a raw numeric salary input string with Vietnamese dot thousand separators
 * (e.g. "45000000" -> "45.000.000") while stripping non-digit characters.
 */
export function formatSalaryInput(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) {
    return "";
  }
  const digits = String(raw).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!digits) {
    return "";
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Parses a formatted or raw salary input string into a positive integer.
 * Returns null for empty, zero, or invalid inputs.
 */
export function parseSalaryInput(raw: string): number | null {
  const cleaned = raw.replace(/[.,\s_]/g, "");
  if (!cleaned) {
    return null;
  }
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}
