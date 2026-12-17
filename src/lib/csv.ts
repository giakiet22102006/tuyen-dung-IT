export const CSV_UTF8_BOM = "\uFEFF";

export type CsvCellValue = string | number | boolean | Date | null | undefined;

const RAW_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const TRIMMED_FORMULA_PREFIX_RE = /^[=+\-@]/;
const NEEDS_RFC4180_QUOTING_RE = /[",\r\n]/;

function stringifyCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

/**
 * Neutralizes OWASP Excel / Sheets CSV Formula Injection payloads by prefixing `'`
 * when the raw or leading-whitespace-trimmed cell starts with `=`, `+`, `-`, `@`, `\t`, or `\r`,
 * then applies RFC 4180 double-quoting when required.
 */
export function escapeCsvCell(value: CsvCellValue): string {
  const raw = stringifyCsvCell(value);
  if (raw.length === 0) {
    return "";
  }

  const isDangerousFormula =
    RAW_FORMULA_PREFIX_RE.test(raw) || TRIMMED_FORMULA_PREFIX_RE.test(raw.trimStart());
  const safe = isDangerousFormula ? `'${raw}` : raw;

  if (!NEEDS_RFC4180_QUOTING_RE.test(safe)) {
    return safe;
  }

  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Serializes headers and rows into a UTF-8 BOM CSV document safe for Vietnamese characters
 * in Microsoft Excel and resistant to formula injection.
 */
export function serializeCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): string {
  const lines: string[] = [headers.map((header) => escapeCsvCell(header)).join(",")];

  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(","));
  }

  return `${CSV_UTF8_BOM}${lines.join("\r\n")}\r\n`;
}
