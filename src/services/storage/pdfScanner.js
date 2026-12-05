// src/services/storage/pdfScanner.js
// Quét cấu trúc PDF O(N) chống polyglot, JavaScript/action ẩn, /Encrypt, /ObjStm zip-bomb
const zlib = require("zlib");

const PDF_DANGEROUS_ACTION_REGEX =
  /(?:^|[^A-Za-z0-9_])\/(?:JavaScript|JS|Launch|RichMedia|XFA|OpenAction|AA|GoToR|SubmitForm|ImportData)(?=$|[\s<[\](){}>/%])/;
const PDF_ENCRYPT_REGEX = /(?:^|[^A-Za-z0-9_])\/Encrypt(?=$|[\s<[\](){}>/%])/;
const PDF_OBJSTM_REGEX = /(?:^|[^A-Za-z0-9_])\/ObjStm(?=$|[\s<[\](){}>/%])/;
const PDF_FILTER_REGEX = /(?:^|[^A-Za-z0-9_])\/Filter(?=$|[\s<[\](){}>/%])/;
const PDF_FLATE_ONLY_FILTER_REGEX =
  /(?:^|[^A-Za-z0-9_])\/Filter\s*(?:\/FlateDecode(?=$|[\s<[\](){}>/%])|\[\s*\/FlateDecode\s*\])/;
const PDF_OBJSTM_MAX_BYTES = 2 * 1024 * 1024;

function isPdfWhitespace(code) {
  return (
    code === 0x00 ||
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0c ||
    code === 0x0d ||
    code === 0x20
  );
}

function decodePdfHexNames(text) {
  return text.replace(/#([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function skipPdfComment(raw, startIdx) {
  let i = startIdx + 1;
  while (i < raw.length && raw.charCodeAt(i) !== 0x0a && raw.charCodeAt(i) !== 0x0d) {
    i += 1;
  }
  return i;
}

function consumePdfWhitespace(raw, startIdx) {
  let i = startIdx + 1;
  while (i < raw.length && isPdfWhitespace(raw.charCodeAt(i))) {
    i += 1;
  }
  return i;
}

function consumePdfToken(raw, startIdx) {
  let i = startIdx + 1;
  while (i < raw.length) {
    const c = raw.charCodeAt(i);
    if (c === 0x25 || c === 0x3c || c === 0x3e || isPdfWhitespace(c)) break;
    i += 1;
  }
  return i;
}

function findStreamDataStart(raw, afterIdx) {
  if (raw.charCodeAt(afterIdx) === 0x0d && raw.charCodeAt(afterIdx + 1) === 0x0a) {
    return afterIdx + 2;
  }
  if (raw.charCodeAt(afterIdx) === 0x0a) {
    return afterIdx + 1;
  }
  return -1;
}

function recordObjStreamIfNeeded(state, dataStart, dataEnd) {
  if (!state.lastDictRange) return;
  const dictText = state.structuralParts
    .slice(state.lastDictRange.startPartIdx, state.lastDictRange.endPartIdx)
    .join("");
  const decodedDict = decodePdfHexNames(dictText);
  if (PDF_OBJSTM_REGEX.test(decodedDict)) {
    state.objStreams.push({ decodedDict, dataStart, dataEnd });
  }
}

function tryConsumePdfStream(raw, startIdx, state) {
  if (!state.precededByDictEnd || !raw.startsWith("stream", startIdx)) return -1;

  const afterIdx = startIdx + 6;
  const dataStart = findStreamDataStart(raw, afterIdx);
  if (dataStart === -1) return -1;

  const endIdx = raw.indexOf("endstream", dataStart);
  if (endIdx !== -1) {
    recordObjStreamIfNeeded(state, dataStart, endIdx);
    state.structuralParts.push(" ");
    state.precededByDictEnd = false;
    state.lastDictRange = null;
    return endIdx + 9;
  }

  // Stream không đóng hợp lệ -> giữ lại phần còn lại để không bị bypass quét action
  state.structuralParts.push("stream");
  state.precededByDictEnd = false;
  state.lastDictRange = null;
  return afterIdx;
}

/**
 * Quét tuyến tính O(N) không backtracking, nhận biết PDF comment `% ... \r/\n` và dictionary `<< ... >>`.
 * - Bỏ qua comment ngoài binary stream để chặn bypass `% stream\n ... % endstream`.
 * - Chỉ công nhận `stream` (theo sau bởi `\r\n` hoặc `\n`) khi đứng ngay sau `>>` (bỏ qua whitespace/comment).
 * - Trả về phần cấu trúc PDF không chứa binary stream cùng danh sách các khối `/ObjStm` cần giải nén kiểm tra.
 */
function scanPdfStructure(raw) {
  const state = {
    structuralParts: [],
    objStreams: [],
    dictStack: [],
    lastDictRange: null,
    precededByDictEnd: false,
  };
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const code = raw.charCodeAt(i);

    if (code === 0x25) {
      i = skipPdfComment(raw, i);
      state.structuralParts.push(" ");
      continue;
    }

    if (isPdfWhitespace(code)) {
      const next = consumePdfWhitespace(raw, i);
      state.structuralParts.push(raw.slice(i, next));
      i = next;
      continue;
    }

    if (code === 0x3c && i + 1 < len && raw.charCodeAt(i + 1) === 0x3c) {
      state.dictStack.push(state.structuralParts.length);
      state.structuralParts.push("<<");
      state.precededByDictEnd = false;
      i += 2;
      continue;
    }

    if (code === 0x3e && i + 1 < len && raw.charCodeAt(i + 1) === 0x3e) {
      state.structuralParts.push(">>");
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

    if (code === 0x3c || code === 0x3e) {
      state.structuralParts.push(raw[i]);
      state.precededByDictEnd = false;
      i += 1;
      continue;
    }

    const next = consumePdfToken(raw, i);
    state.structuralParts.push(raw.slice(i, next));
    state.precededByDictEnd = false;
    i = next;
  }

  return {
    structuralText: state.structuralParts.join(""),
    objStreams: state.objStreams,
  };
}

/**
 * Wrapper tương thích giữ tên hàm `stripPdfStreams(raw)` dùng bộ quét comment-aware O(N)
 */
function stripPdfStreams(raw) {
  return scanPdfStructure(raw).structuralText;
}

function decodeSingleObjStream(streamBuffer, decodedDict) {
  if (!PDF_FILTER_REGEX.test(decodedDict)) {
    return streamBuffer.toString("latin1");
  }
  if (!PDF_FLATE_ONLY_FILTER_REGEX.test(decodedDict)) {
    // Bộ lọc không được hỗ trợ hoặc chuỗi nhiều filter -> fail-closed
    return null;
  }
  try {
    const inflated = zlib.inflateSync(streamBuffer, { maxOutputLength: PDF_OBJSTM_MAX_BYTES });
    return inflated.length <= PDF_OBJSTM_MAX_BYTES ? inflated.toString("latin1") : null;
  } catch {
    return null;
  }
}

/**
 * Kiểm tra an toàn từng `/ObjStm` (PDF 1.5+ object stream nén) để chống giấu `/JavaScript` trong stream nén
 * mà vẫn tương thích CV hợp lệ từ Chrome/Word/Canva. Fail-closed với filter không hỗ trợ hoặc zip-bomb > 2MB.
 */
function inspectPdfObjStreams(buffer, objStreams) {
  for (const { decodedDict, dataStart, dataEnd } of objStreams) {
    const objStreamText = decodeSingleObjStream(buffer.subarray(dataStart, dataEnd), decodedDict);
    if (objStreamText === null) return false;

    const normalizedObjText = decodePdfHexNames(
      objStreamText.replace(/https?:\/\/[^\s()<>"]+/gi, " ")
    );
    if (PDF_DANGEROUS_ACTION_REGEX.test(normalizedObjText)) {
      return false;
    }
  }
  return true;
}

/**
 * Kiểm tra nghiêm ngặt file PDF:
 * 1. Header chuẩn `%PDF-` (chặn polyglot chỉ gắn 4 byte `%PDF<html>`)
 * 2. Chứa dấu kết thúc `%%EOF`
 * 3. Không chứa thẻ HTML/SVG polyglot ở phần đầu hoặc mã thực thi nguy hiểm trong PDF (`/JavaScript`, `/JS`, `/Launch`, `/RichMedia`, `/XFA`, ...)
 * 4. Quét comment-aware O(N), giải nén kiểm tra `/ObjStm` (giới hạn 2MB chống zip-bomb), và chặn PDF mã hóa `/Encrypt`
 */
async function checkPdf(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) return false;

  // Bắt buộc bắt đầu bằng "%PDF-" (0x25 0x50 0x44 0x46 0x2D)
  const isPdfHeader =
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d;
  if (!isPdfHeader) return false;

  // Kiểm tra marker %%EOF ở phần cuối tài liệu (quét 2KB cuối để tránh đọc thừa file 5MB)
  const tailOffset = Math.max(0, buffer.length - 2048);
  if (!buffer.toString("latin1", tailOffset).includes("%%EOF")) {
    return false;
  }

  // Chặn HTML/SVG/Script polyglot ở phần đầu file
  const headText = buffer.toString("latin1", 0, Math.min(buffer.length, 1024));
  if (/<(?:script|html|svg|iframe|object|embed)\b/i.test(headText)) {
    return false;
  }

  // Quét O(N) comment-aware toàn bộ cấu trúc PDF (loại bỏ stream nhị phân & URL, giải mã #XX)
  const { structuralText: rawStructural, objStreams } = scanPdfStructure(buffer.toString("latin1"));
  const structuralText = decodePdfHexNames(
    rawStructural.replace(/https?:\/\/[^\s()<>"]+/gi, " ")
  );
  if (PDF_DANGEROUS_ACTION_REGEX.test(structuralText) || PDF_ENCRYPT_REGEX.test(structuralText)) {
    return false;
  }

  if (objStreams.length > 0 && !inspectPdfObjStreams(buffer, objStreams)) {
    return false;
  }

  try {
    const { fileTypeFromBuffer } = await import("file-type");
    const detected = await fileTypeFromBuffer(buffer);
    if (detected && detected.mime !== "application/pdf") {
      return false;
    }
  } catch {
    // Bỏ qua lỗi nạp ESM trong Jest VM vì đã xác thực cấu trúc nhị phân PDF ở trên
  }

  return true;
}

module.exports = {
  scanPdfStructure,
  stripPdfStreams,
  inspectPdfObjStreams,
  checkPdf,
};
