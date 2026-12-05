// src/services/ai/aiClient.js
const dns = require("dns");
const logger = require("../../utils/logger");

if (dns && typeof dns.setDefaultResultOrder === "function") {
  try {
    dns.setDefaultResultOrder("ipv4first");
  } catch (err) {
    logger.debug({ err }, "Không thể thiết lập dns.setDefaultResultOrder ipv4first");
  }
}

const { GoogleGenAI, createPartFromFunctionResponse } = require("@google/genai");
const env = require("../../config/env");
const { executeTool } = require("../aiTools.service");

let aiClient = null;
const cleanApiKey = (env.GEMINI_API_KEY || "").replace(/[\uFEFF\u200B-\u200D\s]/g, "");
const isJestMock =
  typeof globalThis.jest !== "undefined" &&
  typeof globalThis.jest.isMockFunction === "function" &&
  globalThis.jest.isMockFunction(GoogleGenAI);
const isMockedGenAi = Boolean(GoogleGenAI && (GoogleGenAI._isMockFunction || isJestMock));

if ((process.env.NODE_ENV !== "test" || isMockedGenAi) && cleanApiKey) {
  try {
    aiClient = new GoogleGenAI({ apiKey: cleanApiKey });
    logger.info("Google Gemini AI Client initialized successfully.");
  } catch (err) {
    logger.error({ err }, "Lỗi khởi tạo Gemini AI");
  }
}

/**
 * Chuẩn hóa danh sách model Gemini ưu tiên thử lần lượt (loại bỏ BOM/khoảng trắng thừa)
 */
function buildCandidateModels(fallbackOrder = ["gemini-3.5-flash-lite", "gemini-3.5-flash"]) {
  const rawModel = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const primaryModel = rawModel.replace(/[\uFEFF\u200B-\u200D\s]/g, "");
  const candidateModels = [primaryModel, ...fallbackOrder]
    .map((m) => (m || "").replace(/[\uFEFF\u200B-\u200D\s]/g, ""))
    .filter(Boolean);
  return [...new Set(candidateModels)];
}

/**
 * Gọi một request generateContent duy nhất kèm timeout có unref và dọn timer an toàn.
 */
async function callGeminiModelWithTimeout(requestParams, timeoutMs) {
  let timeoutHandle;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error("Timeout vượt quá hạn phản hồi")), timeoutMs);
      if (timeoutHandle && timeoutHandle.unref) timeoutHandle.unref();
    });
    const callPromise = aiClient.models.generateContent(requestParams);
    return await Promise.race([callPromise, timeoutPromise]);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

/**
 * Gọi Gemini API với cơ chế timeout an toàn, loại bỏ triệt để ký tự BOM và tối ưu hóa quota
 */
async function callGemini(prompt, systemInstruction = "", timeoutMs = 28000) {
  if (!aiClient) return null;
  const modelsToTry = buildCandidateModels(["gemini-3.5-flash-lite", "gemini-3.5-flash"]);

  for (let i = 0; i < modelsToTry.length; i++) {
    const modelName = modelsToTry[i];
    try {
      const response = await callGeminiModelWithTimeout(
        {
          model: modelName,
          contents: prompt,
          config: systemInstruction ? { systemInstruction } : undefined,
        },
        timeoutMs
      );
      if (response && response.text) {
        return response.text;
      }
    } catch (err) {
      logger.warn({ err, modelName }, "Gemini API không phản hồi");
      if (i === modelsToTry.length - 1) {
        logger.error("Tất cả các model Gemini đều không phản hồi, chuyển sang phân tích thông minh nội bộ.");
      }
    }
  }

  return null;
}

/**
 * Thực thi 1 function call từ Gemini và đóng gói thành FunctionResponse part.
 */
async function executeToolCall(fc) {
  let toolOutput;
  try {
    toolOutput = await executeTool(fc.name, fc.args || {});
  } catch (toolErr) {
    toolOutput = { error: toolErr.message };
  }
  return createPartFromFunctionResponse(fc.id || fc.name, fc.name, { result: toolOutput });
}

/**
 * Chạy 1 vòng gọi model hỗ trợ Function Calling.
 * Trả về { status: "text", text } | { status: "continue" } | { status: "stop" }.
 */
async function runToolCallingRound({
  modelName,
  conversation,
  systemInstruction,
  functionDeclarations,
  timeoutMs,
  round,
}) {
  try {
    const response = await callGeminiModelWithTimeout(
      {
        model: modelName,
        contents: conversation,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations }],
        },
      },
      timeoutMs
    );

    const functionCalls = response && Array.isArray(response.functionCalls) ? response.functionCalls : [];
    if (functionCalls.length > 0) {
      const modelParts = response?.candidates?.[0]?.content?.parts || [];
      if (modelParts.length > 0) {
        conversation.push({ role: "model", parts: modelParts });
      }
      const toolResponseParts = [];
      for (const fc of functionCalls) {
        toolResponseParts.push(await executeToolCall(fc));
      }
      conversation.push({ role: "user", parts: toolResponseParts });
      return { status: "continue" };
    }

    if (response && response.text && response.text.trim()) {
      return { status: "text", text: response.text.trim() };
    }
    return { status: "stop" };
  } catch (err) {
    logger.warn({ err, modelName, round: round + 1 }, "Gemini Tool-Chat lỗi");
    return { status: "stop" };
  }
}

/**
 * Gọi Gemini có hỗ trợ Function Calling Loop (tối đa 3 vòng gọi tool DB thật)
 */
async function callGeminiWithTools({ contents, systemInstruction, functionDeclarations, timeoutMs = 15000 }) {
  if (!aiClient) return null;
  const modelsToTry = buildCandidateModels(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);

  for (const modelName of modelsToTry) {
    const conversation = [...contents];
    for (let round = 0; round < 3; round++) {
      const outcome = await runToolCallingRound({
        modelName,
        conversation,
        systemInstruction,
        functionDeclarations,
        timeoutMs,
        round,
      });
      if (outcome.status === "text") return outcome.text;
      if (outcome.status === "stop") break;
    }
  }

  return null;
}

/**
 * Trích xuất text từ Buffer file PDF
 * - Cấp 1: pdf-parse@1.1.1 (Pure JavaScript, không native canvas, tương thích 100% Vercel Serverless & Node)
 * - Cấp 2: Gemini Multimodal Vision/OCR (Nếu PDF dạng ảnh scan / Canva flattened không có text stream)
 */
async function extractTextFromPdf(pdfBuffer) {
  if (!pdfBuffer || !Buffer.isBuffer(pdfBuffer) || pdfBuffer.length < 4) return "";

  try {
    const pdfParse = require("pdf-parse");
    // Tách ArrayBuffer độc lập (byteOffset === 0): Node.js dùng shared slab pool cho Buffer nhỏ
    // (<4KB hoặc Buffer.concat), trong khi pdf.js v1.10.100 bên trong pdf-parse đọc thẳng data.buffer
    // mà bỏ qua byteOffset -> sai lệch toàn bộ bảng XRef ("bad XRef entry").
    const isolatedPdfBytes = new Uint8Array(
      pdfBuffer.buffer.slice(pdfBuffer.byteOffset, pdfBuffer.byteOffset + pdfBuffer.byteLength)
    );
    const data = await pdfParse(isolatedPdfBytes);
    if (data && typeof data.text === "string" && data.text.trim().length >= 20) {
      return data.text.trim();
    }
  } catch (parseErr) {
    logger.warn({ err: parseErr }, "[PDF Extractor] pdf-parse cảnh báo");
  }

  if (aiClient) {
    try {
      const primaryModel = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
      const response = await aiClient.models.generateContent({
        model: primaryModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: "application/pdf",
                  data: pdfBuffer.toString("base64"),
                },
              },
              {
                text: "Hãy đọc và trích xuất toàn bộ nội dung văn bản trong file CV này dưới dạng plain text. Không thêm lời chào, nhận xét hay định dạng markdown, chỉ trả về nội dung của CV.",
              },
            ],
          },
        ],
      });

      if (response && response.text && response.text.trim().length >= 20) {
        return response.text.trim();
      }
    } catch (geminiOcrErr) {
      logger.warn({ err: geminiOcrErr }, "[PDF Extractor] Gemini Multimodal OCR không đọc được");
    }
  }

  return "";
}

/**
 * Làm sạch chuỗi JSON trả về từ LLM (bỏ ```json ... ``` nếu có)
 */
function parseJsonFromLlm(text) {
  if (!text) return null;
  try {
    const cleaned = text
      .replace(/```json\s*/gi, "")
      .replace(/```\s*$/g, "")
      .trim();
    return JSON.parse(cleaned);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (parseErr) {
        logger.debug({ err: parseErr }, "Không thể parse JSON trích xuất từ phản hồi LLM");
      }
    }
    return null;
  }
}

module.exports = {
  aiClient,
  callGemini,
  callGeminiWithTools,
  extractTextFromPdf,
  parseJsonFromLlm,
};
