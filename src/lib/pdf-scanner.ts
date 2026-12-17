import zlib from "node:zlib";
import { MAX_CV_SIZE_BYTES } from "@/lib/constants";

export type PdfScanErrorCode =
  | "INVALID_PDF_FORMAT"
  | "PDF_TOO_LARGE"
  | "INVALID_PDF_HEADER"
  | "MISSING_PDF_EOF"
  | "POLYGLOT_PDF_DETECTED"
  | "PDF_ENCRYPTED"
  | "PDF_EMBEDDED_FILE"
  | "PDF_DANGEROUS_ACTION"
  | "PDF_MALFORMED_STREAM"
  | "PDF_UNSUPPORTED_OBJSTM"
  | "PDF_OBJSTM_BOMB_OR_CORRUPT";

export type PdfScanResult =
  | { safe: true }
  | { safe: false; code: PdfScanErrorCode; reason: string };

const PDF_HEADER_MAGIC = Buffer.from("%PDF-", "ascii");
const PDF_OBJSTM_MAX_BYTES = 2 * 1024 * 1024;
const PDF_EOF_TAIL_BYTES = 2048;
const PDF_POLYGLOT_HEAD_BYTES = 1024;

// Matched on structural PDF tokens outside literal strings (where `/` always starts a PDF Name).
const PDF_DANGEROUS_ACTION_REGEX =
  /\/(?:JavaScript|JS|Launch|RichMedia|XFA|OpenAction|AA|GoToR|SubmitForm|ImportData)(?=$|[\s<[\](){}>/%])/;
const PDF_DANGEROUS_URI_REGEX =
  /\/URI\s*\(\s*(?:javascript|data|vbscript)\s*:/i;
const PDF_HEX_URI_REGEX = /\/URI\s*<([0-9a-fA-F\s]+)>/gi;
const PDF_ENCRYPT_REGEX = /\/Encrypt(?=$|[\s<[\](){}>/%])/;
const PDF_EMBEDDED_FILE_REGEX = /\/EmbeddedFile(?=$|[\s<[\](){}>/%])/;
const PDF_OBJSTM_REGEX = /\/ObjStm(?=$|[\s<[\](){}>/%])/;
const PDF_FILTER_REGEX = /\/Filter(?=$|[\s<[\](){}>/%])/;
const PDF_FLATE_ONLY_FILTER_REGEX =
  /\/Filter\s*(?:\/FlateDecode(?=$|[\s<[\](){}>/%])|\[\s*\/FlateDecode\s*\])/;
const PDF_HIDDEN_OBJECT_IN_STREAM_REGEX =
  /\bendobj\b|(?:^|[\r\n])\s*\d+\s+\d+\s+obj\b/;
const POLYGLOT_HTML_REGEX = /<(?:script|html|svg|iframe|object|embed)\b/i;

interface ObjStreamRef {
  decodedDict: string;
  dataStart: number;
  dataEnd: number;
}

interface ScanState {
  structuralParts: string[];
  structuralWithStringsParts: string[];
  objStreams: ObjStreamRef[];
  dictStack: number[];
  lastDictRange: { startPartIdx: number; endPartIdx: number } | null;
  precededByDictEnd: boolean;
  malformedStream: boolean;
}

function isPdfWhitespace(code: number): boolean {
  return (
    code === 0x00 ||
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0c ||
    code === 0x0d ||
    code === 0x20
  );
}

function decodePdfHexNames(text: string): string {
  return text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  );
}

function skipPdfComment(raw: string, startIdx: number): number {
  let i = startIdx + 1;
  while (i < raw.length && raw.charCodeAt(i) !== 0x0a && raw.charCodeAt(i) !== 0x0d) {
    i += 1;
  }
  return i;
}

function consumePdfWhitespace(raw: string, startIdx: number): number {
  let i = startIdx + 1;
  while (i < raw.length && isPdfWhitespace(raw.charCodeAt(i))) {
    i += 1;
  }
  return i;
}

function consumePdfLiteralString(
  raw: string,
  startIdx: number
): { endIdx: number; terminated: boolean } {
  let i = startIdx + 1;
  let depth = 1;
  while (i < raw.length && depth > 0) {
    const c = raw.charCodeAt(i);
    if (c === 0x5c) {
      // Skip backslash-escaped character (\\, \(, \), octal/continuation)
      i += 2;
      continue;
    }
    if (c === 0x28) {
      depth += 1;
    } else if (c === 0x29) {
      depth -= 1;
    }
    i += 1;
  }
  return { endIdx: Math.min(i, raw.length), terminated: depth === 0 };
}

function consumePdfToken(raw: string, startIdx: number): number {
  let i = startIdx + 1;
  while (i < raw.length) {
    const c = raw.charCodeAt(i);
    if (
      c === 0x25 ||
      c === 0x28 ||
      c === 0x29 ||
      c === 0x3c ||
      c === 0x3e ||
      isPdfWhitespace(c)
    ) {
      break;
    }
    i += 1;
  }
  return i;
}

function findStreamDataStart(raw: string, afterIdx: number): number {
  if (raw.charCodeAt(afterIdx) === 0x0d && raw.charCodeAt(afterIdx + 1) === 0x0a) {
    return afterIdx + 2;
  }
  if (raw.charCodeAt(afterIdx) === 0x0a) {
    return afterIdx + 1;
  }
  return -1;
}

function recordObjStreamIfNeeded(state: ScanState, dataStart: number, dataEnd: number): void {
  if (!state.lastDictRange) return;
  const dictText = state.structuralParts
    .slice(state.lastDictRange.startPartIdx, state.lastDictRange.endPartIdx)
    .join("");
  const decodedDict = decodePdfHexNames(dictText);
  if (PDF_OBJSTM_REGEX.test(decodedDict)) {
    state.objStreams.push({ decodedDict, dataStart, dataEnd });
  }
}

function tryConsumePdfStream(raw: string, startIdx: number, state: ScanState): number {
  if (!state.precededByDictEnd || !raw.startsWith("stream", startIdx)) return -1;

  const afterIdx = startIdx + 6;
  const dataStart = findStreamDataStart(raw, afterIdx);
  if (dataStart === -1) return -1;

  const endIdx = raw.indexOf("endstream", dataStart);
  if (endIdx !== -1) {
    // Fail-closed if raw content between stream..endstream swallows indirect object boundaries
    const rawStreamContent = raw.slice(dataStart, endIdx);
    if (PDF_HIDDEN_OBJECT_IN_STREAM_REGEX.test(rawStreamContent)) {
      state.malformedStream = true;
    }

    recordObjStreamIfNeeded(state, dataStart, endIdx);
    state.structuralParts.push(" ");
    state.structuralWithStringsParts.push(" ");
    state.precededByDictEnd = false;
    state.lastDictRange = null;
    return endIdx + 9;
  }

  // Unterminated stream -> retain remainder so dangerous actions cannot bypass scan
  state.structuralParts.push("stream");
  state.structuralWithStringsParts.push("stream");
  state.precededByDictEnd = false;
  state.lastDictRange = null;
  return afterIdx;
}

/**
 * Linear O(N) comment- & literal-string-aware PDF structural scanner (zero backtracking).
 * Strips binary stream payloads while tracking /ObjStm blocks for fail-closed inspection.
 * Never lets `(<<)` or `(stream)` inside literal strings corrupt `dictStack`, and strips
 * safe `https?://` URLs ONLY inside literal string contents (never across structural tokens).
 */
function scanPdfStructure(raw: string): {
  structuralText: string;
  structuralWithStrings: string;
  objStreams: ObjStreamRef[];
  malformedStream: boolean;
} {
  const state: ScanState = {
    structuralParts: [],
    structuralWithStringsParts: [],
    objStreams: [],
    dictStack: [],
    lastDictRange: null,
    precededByDictEnd: false,
    malformedStream: false,
  };
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const code = raw.charCodeAt(i);

    if (code === 0x25) {
      i = skipPdfComment(raw, i);
      state.structuralParts.push(" ");
      state.structuralWithStringsParts.push(" ");
      continue;
    }

    if (isPdfWhitespace(code)) {
      const next = consumePdfWhitespace(raw, i);
      const ws = raw.slice(i, next);
      state.structuralParts.push(ws);
      state.structuralWithStringsParts.push(ws);
      i = next;
      continue;
    }

    if (code === 0x28) {
      const { endIdx, terminated } = consumePdfLiteralString(raw, i);
      const literal = raw.slice(i, endIdx);
      if (terminated && literal.length >= 2) {
        const inner = literal.slice(1, -1);
        const sanitizedInner = inner.replace(/https?:\/\/[^\s()<>"]+/gi, " ");
        state.structuralParts.push(" () ");
        state.structuralWithStringsParts.push(`(${sanitizedInner})`);
      } else {
        // Unterminated literal string -> fail-safe by keeping raw content visible to scanner
        state.structuralParts.push(literal);
        state.structuralWithStringsParts.push(literal);
      }
      state.precededByDictEnd = false;
      i = endIdx;
      continue;
    }

    if (code === 0x3c && i + 1 < len && raw.charCodeAt(i + 1) === 0x3c) {
      state.dictStack.push(state.structuralParts.length);
      state.structuralParts.push("<<");
      state.structuralWithStringsParts.push("<<");
      state.precededByDictEnd = false;
      i += 2;
      continue;
    }

    if (code === 0x3e && i + 1 < len && raw.charCodeAt(i + 1) === 0x3e) {
      state.structuralParts.push(">>");
      state.structuralWithStringsParts.push(">>");
      const startPartIdx = state.dictStack.pop();
      if (state.dictStack.length === 0 && startPartIdx !== undefined) {
        state.lastDictRange = { startPartIdx, endPartIdx: state.structuralParts.length };
      }
      state.precededByDictEnd = true;
      i += 2;
      continue;
    }

    const afterStream = tryConsumePdfStream(raw, i, state);
    if (afterStream !== -1) {
      i = afterStream;
      continue;
    }

    if (code === 0x3c || code === 0x3e || code === 0x29) {
      const ch = raw[i] ?? "";
      state.structuralParts.push(ch);
      state.structuralWithStringsParts.push(ch);
      state.precededByDictEnd = false;
      i += 1;
      continue;
    }

    const next = consumePdfToken(raw, i);
    const tok = raw.slice(i, next);
    state.structuralParts.push(tok);
    state.structuralWithStringsParts.push(tok);
    state.precededByDictEnd = false;
    i = next;
  }

  return {
    structuralText: state.structuralParts.join(""),
    structuralWithStrings: state.structuralWithStringsParts.join(""),
    objStreams: state.objStreams,
    malformedStream: state.malformedStream,
  };
}

function hasDangerousHexUri(normalizedWithStrings: string): boolean {
  PDF_HEX_URI_REGEX.lastIndex = 0;
  let match = PDF_HEX_URI_REGEX.exec(normalizedWithStrings);
  while (match !== null) {
    const hex = (match[1] ?? "").replace(/\s+/g, "");
    const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
    const decoded = Buffer.from(padded, "hex").toString("latin1").trim();
    if (/^(?:javascript|data|vbscript)\s*:/i.test(decoded)) {
      return true;
    }
    match = PDF_HEX_URI_REGEX.exec(normalizedWithStrings);
  }
  return false;
}

function checkNormalizedText(
  normalizedStructural: string,
  normalizedWithStrings: string
): PdfScanResult {
  if (PDF_ENCRYPT_REGEX.test(normalizedStructural)) {
    return {
      safe: false,
      code: "PDF_ENCRYPTED",
      reason: "Tệp PDF có mật khẩu hoặc mã hóa (/Encrypt) không được hỗ trợ.",
    };
  }
  if (PDF_EMBEDDED_FILE_REGEX.test(normalizedStructural)) {
    return {
      safe: false,
      code: "PDF_EMBEDDED_FILE",
      reason: "Tệp PDF chứa tệp đính kèm nhúng (/EmbeddedFile) bị từ chối vì lý do bảo mật.",
    };
  }
  if (
    PDF_DANGEROUS_ACTION_REGEX.test(normalizedStructural) ||
    PDF_DANGEROUS_URI_REGEX.test(normalizedWithStrings) ||
    hasDangerousHexUri(normalizedWithStrings)
  ) {
    return {
      safe: false,
      code: "PDF_DANGEROUS_ACTION",
      reason:
        "Tệp PDF chứa mã thực thi hoặc hành động nguy hiểm (/JavaScript, /OpenAction, /Launch, /URI độc hại...).",
    };
  }
  return { safe: true };
}

function decodeSingleObjStream(
  streamBuffer: Buffer,
  decodedDict: string
): { ok: true; text: string } | { ok: false; code: PdfScanErrorCode; reason: string } {
  if (!PDF_FILTER_REGEX.test(decodedDict)) {
    return { ok: true, text: streamBuffer.toString("latin1") };
  }
  if (!PDF_FLATE_ONLY_FILTER_REGEX.test(decodedDict)) {
    return {
      ok: false,
      code: "PDF_UNSUPPORTED_OBJSTM",
      reason: "Bộ lọc nén /ObjStm không được hỗ trợ (fail-closed).",
    };
  }
  try {
    const inflated = zlib.inflateSync(streamBuffer, { maxOutputLength: PDF_OBJSTM_MAX_BYTES });
    if (inflated.length > PDF_OBJSTM_MAX_BYTES) {
      return {
        ok: false,
        code: "PDF_OBJSTM_BOMB_OR_CORRUPT",
        reason: "Khối /ObjStm giải nén vượt giới hạn an toàn 2 MB.",
      };
    }
    return { ok: true, text: inflated.toString("latin1") };
  } catch {
    return {
      ok: false,
      code: "PDF_OBJSTM_BOMB_OR_CORRUPT",
      reason: "Khối /ObjStm bị hỏng hoặc vượt giới hạn giải nén 2 MB (nghi ngờ zip-bomb).",
    };
  }
}

function inspectObjStreams(buffer: Buffer, objStreams: ObjStreamRef[]): PdfScanResult {
  for (const { decodedDict, dataStart, dataEnd } of objStreams) {
    const decoded = decodeSingleObjStream(buffer.subarray(dataStart, dataEnd), decodedDict);
    if (!decoded.ok) {
      return { safe: false, code: decoded.code, reason: decoded.reason };
    }
    const scanned = scanPdfStructure(decoded.text);
    if (scanned.malformedStream) {
      return {
        safe: false,
        code: "PDF_MALFORMED_STREAM",
        reason: "Phát hiện cấu trúc luồng bất thường bên trong khối /ObjStm.",
      };
    }
    const normalizedStructural = decodePdfHexNames(scanned.structuralText);
    const normalizedWithStrings = decodePdfHexNames(scanned.structuralWithStrings);
    const check = checkNormalizedText(normalizedStructural, normalizedWithStrings);
    if (!check.safe) {
      return check;
    }
  }
  return { safe: true };
}

function checkPdfEnvelope(buffer: Buffer): PdfScanResult {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) {
    return {
      safe: false,
      code: "INVALID_PDF_FORMAT",
      reason: "Tệp không phải định dạng PDF hợp lệ.",
    };
  }
  if (buffer.length > MAX_CV_SIZE_BYTES) {
    return {
      safe: false,
      code: "PDF_TOO_LARGE",
      reason: "Tệp PDF vượt quá giới hạn dung lượng 4 MB.",
    };
  }
  if (!buffer.subarray(0, PDF_HEADER_MAGIC.length).equals(PDF_HEADER_MAGIC)) {
    return {
      safe: false,
      code: "INVALID_PDF_HEADER",
      reason: "Tệp không bắt đầu bằng chữ ký chuẩn %PDF-.",
    };
  }

  const tailOffset = Math.max(0, buffer.length - PDF_EOF_TAIL_BYTES);
  if (!buffer.toString("latin1", tailOffset).includes("%%EOF")) {
    return {
      safe: false,
      code: "MISSING_PDF_EOF",
      reason: "Tệp PDF thiếu dấu kết thúc %%EOF hợp lệ.",
    };
  }

  const headText = buffer.toString("latin1", 0, Math.min(buffer.length, PDF_POLYGLOT_HEAD_BYTES));
  if (POLYGLOT_HTML_REGEX.test(headText)) {
    return {
      safe: false,
      code: "POLYGLOT_PDF_DETECTED",
      reason: "Phát hiện nội dung HTML/SVG/Script polyglot ở phần đầu tệp PDF.",
    };
  }

  return { safe: true };
}

/**
 * Fail-closed O(N) PDF security scanner for uploaded & generated CVs.
 * Blocks oversized files, polyglot payloads, malformed/hidden-object streams, /Encrypt,
 * /EmbeddedFile, dangerous actions & URI schemes (including #XX hex obfuscation),
 * and /ObjStm zip-bombs (> 2MB) or hidden actions.
 */
export function scanPdfBuffer(buffer: Buffer): PdfScanResult {
  const envelope = checkPdfEnvelope(buffer);
  if (!envelope.safe) {
    return envelope;
  }

  const {
    structuralText: rawStructural,
    structuralWithStrings: rawWithStrings,
    objStreams,
    malformedStream,
  } = scanPdfStructure(buffer.toString("latin1"));

  if (malformedStream) {
    return {
      safe: false,
      code: "PDF_MALFORMED_STREAM",
      reason: "Phát hiện cấu trúc luồng PDF bất thường hoặc đối tượng ẩn giữa stream/endstream.",
    };
  }

  const normalizedStructural = decodePdfHexNames(rawStructural);
  const normalizedWithStrings = decodePdfHexNames(rawWithStrings);

  const structuralCheck = checkNormalizedText(normalizedStructural, normalizedWithStrings);
  if (!structuralCheck.safe) {
    return structuralCheck;
  }

  if (objStreams.length > 0) {
    return inspectObjStreams(buffer, objStreams);
  }

  return { safe: true };
}
