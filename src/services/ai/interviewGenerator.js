// src/services/ai/interviewGenerator.js
const { callGemini, parseJsonFromLlm } = require("./aiClient");
const {
  DOMAIN_QUESTION_BUILDERS,
  buildBackendGeneralQuestions,
  buildBehavioralQuestions,
} = require("./interviewTemplates");

// =========================================================================
// TÍNH NĂNG 2: AI INTERVIEW PREPARATION (DÀNH CHO ỨNG VIÊN)
// =========================================================================
function buildDomainInterviewFallback(job) {
  const title = job?.title || "Kỹ sư Phần mềm";
  const level = job?.position || "Middle";
  const skillNames = (job?.skills || []).map((s) => s.name).filter(Boolean);
  const primarySkill = skillNames[0] || "chuyên môn chính";
  const secondarySkill = skillNames[1] || primarySkill;
  const combined = `${title} ${skillNames.join(" ")} ${(job?.description || "").replace(/<[^>]*>/g, " ")}`.toLowerCase();

  const ctx = { title, level, skillNames, primarySkill, secondarySkill };
  const matchedDomain = DOMAIN_QUESTION_BUILDERS.find((entry) => entry.pattern.test(combined));
  const techQuestions = matchedDomain ? matchedDomain.build(ctx) : buildBackendGeneralQuestions(ctx);
  const behavioralQuestions = buildBehavioralQuestions(ctx);

  return [...techQuestions.slice(0, 5), ...behavioralQuestions];
}

async function generateInterviewPrep(job) {
  const jobSkills = (job.skills || []).map((s) => s.name).filter(Boolean).join(", ");
  const cleanDesc = (job.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000);
  const prompt = `
Bạn là Trưởng nhóm Kỹ thuật (Technical Lead) và chuyên gia phỏng vấn IT.
Hãy tạo ĐÚNG 7 câu hỏi phỏng vấn thực chiến (5 câu "technical" và 2 câu "behavioral") bám sát tuyệt đối vào thông tin công việc dưới đây:

VỊ TRÍ: ${job.title}
CẤP BẬC: ${job.position || "Junior/Middle"}
KỸ NĂNG YÊU CẦU: ${jobSkills || "Theo mô tả công việc"}
MÔ TẢ CÔNG VIỆC: ${cleanDesc || "Chưa có mô tả chi tiết"}

QUY TẮC BẮT BUỘC:
1. Trả về ĐÚNG 7 phần tử trong mảng JSON (5 câu "technical" phân bổ đều cho các kỹ năng trong "${jobSkills}", và 2 câu "behavioral" theo mô hình STAR).
2. TUYỆT ĐỐI KHÔNG dùng câu hỏi mẫu chung chung lệch stack (ví dụ job Python/AI không hỏi async/await JS hay NodeJS; job Frontend không hỏi backend SQL).
3. Mỗi câu phải có "type" ("technical" hoặc "behavioral"), "question", "suggestedAnswer" (cụ thể, chuyên sâu), và "keyPoints" (3 gạch đầu dòng ngắn sát kỹ năng của job).

YÊU CẦU ĐẦU RA: Trả về duy nhất JSON hợp lệ dạng mảng (không kèm markdown):
[
  {
    "type": "technical",
    "question": "...",
    "suggestedAnswer": "...",
    "keyPoints": ["...", "...", "..."]
  }
]
`;

  const raw = await callGemini(prompt, "Bạn là Tech Lead IT. Luôn phản hồi JSON hợp lệ dạng mảng đúng 7 câu hỏi sát chuyên môn.");
  const parsed = parseJsonFromLlm(raw);
  let llmQuestions = [];
  if (Array.isArray(parsed) && parsed.length > 0) {
    llmQuestions = parsed;
  } else if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
    llmQuestions = parsed.questions;
  }

  const normalized = llmQuestions
    .filter((q) => q && q.question)
    .map((q) => ({
      type: String(q.type || "").toLowerCase() === "behavioral" ? "behavioral" : "technical",
      question: String(q.question).trim(),
      suggestedAnswer: String(q.suggestedAnswer || "").trim(),
      keyPoints: Array.isArray(q.keyPoints) ? q.keyPoints.map((kp) => String(kp).trim()).filter(Boolean) : [],
    }));

  if (normalized.length >= 7) {
    return normalized.slice(0, 7);
  }

  // Fallback hoặc bù đủ 7 câu sát domain/stack của job
  const fallback = buildDomainInterviewFallback(job);
  if (normalized.length === 0) {
    return fallback;
  }
  const existingSet = new Set(normalized.map((q) => q.question.toLowerCase()));
  for (const item of fallback) {
    if (normalized.length >= 7) break;
    if (!existingSet.has(item.question.toLowerCase())) {
      normalized.push(item);
    }
  }
  return normalized.slice(0, 7);
}

module.exports = {
  buildDomainInterviewFallback,
  generateInterviewPrep,
};
