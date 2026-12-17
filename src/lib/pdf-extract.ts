import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { extractText } from "unpdf";
import {
  GEMINI_INTERACTION_TIMEOUT_MS,
  MAX_CV_EXTRACTED_TEXT_BYTES,
} from "@/lib/constants";

export type PdfVisionOcrClient = (params: {
  pdfBase64: string;
  mimeType: "application/pdf";
}) => Promise<string>;

export interface PdfExtractionResult {
  text: string;
  sha256Hash: string;
  pageCount: number;
  usedOcr: boolean;
  ocrSkippedRequiresConsent: boolean;
}

const OCR_MIN_NON_WHITESPACE_CHARS = 40;
const OCR_MODEL_ID = "gemini-3.5-flash-lite";

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Truncates a string to at most `maxBytes` UTF-8 bytes without splitting multi-byte codepoints.
 */
function truncateUtf8Bytes(input: string, maxBytes: number): string {
  if (Buffer.byteLength(input, "utf8") <= maxBytes) {
    return input;
  }

  const buf = Buffer.from(input, "utf8");
  let end = maxBytes;
  // Walk back past UTF-8 continuation bytes (10xxxxxx) to avoid invalid trailing sequences
  while (end > 0 && (buf[end]! & 0xc0) === 0x80) {
    end -= 1;
  }
  return buf.subarray(0, end).toString("utf8");
}

async function runGeminiVisionOcr(buffer: Buffer, apiKey: string): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: GEMINI_INTERACTION_TIMEOUT_MS,
      retryOptions: { attempts: 1 },
    },
  });
  const interaction = await ai.interactions.create(
    {
      model: OCR_MODEL_ID,
      store: false,
      input: [
        {
          type: "text",
          text: "Trích xuất toàn bộ văn bản thuần túy từ CV PDF này (giữ nguyên tiếng Việt có dấu, kỹ năng IT, kinh nghiệm và học vấn). Không thêm nhận xét hay markdown thừa.",
        },
        {
          type: "document",
          data: buffer.toString("base64"),
          mime_type: "application/pdf",
        },
      ],
    },
    { timeout: GEMINI_INTERACTION_TIMEOUT_MS, maxRetries: 0 }
  );

  return (interaction.output_text ?? "").trim();
}

async function tryRunOcrFallback(
  buffer: Buffer,
  options?: { ocrClient?: PdfVisionOcrClient; allowOcrFallback?: boolean }
): Promise<{ text: string; usedOcr: boolean; ocrSkippedRequiresConsent: boolean }> {
  if (options?.ocrClient && options.allowOcrFallback !== false) {
    const ocrText = await options.ocrClient({
      pdfBase64: buffer.toString("base64"),
      mimeType: "application/pdf",
    });
    const normalizedOcr = normalizeExtractedText(ocrText);
    return {
      text: normalizedOcr,
      usedOcr: normalizedOcr.length > 0,
      ocrSkippedRequiresConsent: false,
    };
  }

  if (options?.allowOcrFallback !== true) {
    return { text: "", usedOcr: false, ocrSkippedRequiresConsent: true };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { text: "", usedOcr: false, ocrSkippedRequiresConsent: false };
  }

  try {
    const ocrText = await runGeminiVisionOcr(buffer, apiKey);
    const normalizedOcr = normalizeExtractedText(ocrText);
    return {
      text: normalizedOcr,
      usedOcr: normalizedOcr.length > 0,
      ocrSkippedRequiresConsent: false,
    };
  } catch (err) {
    console.warn("[pdf-extract] Gemini Vision OCR fallback failed:", err);
    return { text: "", usedOcr: false, ocrSkippedRequiresConsent: false };
  }
}

/**
 * Extracts text from a PDF buffer using `unpdf` with an isolated Uint8Array copy
 * (preventing Node Buffer 8KB slab-pool corruption). Falls back to Gemini Vision OCR
 * ONLY when `options.allowOcrFallback === true` (strict PDPL opt-in consent) or when
 * an `ocrClient` is explicitly injected for unit tests (unless `allowOcrFallback: false`).
 */
export async function extractPdfText(
  buffer: Buffer,
  options?: { ocrClient?: PdfVisionOcrClient; allowOcrFallback?: boolean }
): Promise<PdfExtractionResult> {
  const sha256Hash = crypto.createHash("sha256").update(buffer).digest("hex");

  // Explicit byte copy so PDF.js never reads neighboring bytes from Node's shared 8KB Buffer pool
  const isolatedBytes = new Uint8Array(buffer.byteLength);
  isolatedBytes.set(buffer);

  let text = "";
  let pageCount = 0;

  try {
    const extracted = await extractText(isolatedBytes, { mergePages: true });
    pageCount = extracted.totalPages;
    text = normalizeExtractedText(
      Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text
    );
  } catch {
    text = "";
  }

  let usedOcr = false;
  let ocrSkippedRequiresConsent = false;
  const nonWhitespaceLen = text.replace(/\s+/g, "").length;

  if (nonWhitespaceLen < OCR_MIN_NON_WHITESPACE_CHARS) {
    const ocrResult = await tryRunOcrFallback(buffer, options);
    if (ocrResult.usedOcr) {
      text = ocrResult.text;
    }
    usedOcr = ocrResult.usedOcr;
    ocrSkippedRequiresConsent = ocrResult.ocrSkippedRequiresConsent;
  }

  return {
    text: truncateUtf8Bytes(text, MAX_CV_EXTRACTED_TEXT_BYTES),
    sha256Hash,
    pageCount,
    usedOcr,
    ocrSkippedRequiresConsent,
  };
}
