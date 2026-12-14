// src/controllers/ai/ai.controller.js
const { Job, Application, Employer, Candidate } = require("../../models");
const { JOB_MODERATION } = require("../../config/constants");
const { getCityLabel, getPositionLabel, getWorkingFormLabel } = require("../../utils/labels");
const aiService = require("../../services/ai.service");
const storageService = require("../../services/storage.service");
const { isValidObjectId } = require("../../utils/securityHelpers");
const logger = require("../../utils/logger");
const env = require("../../config/env");
const { parseWithSchema } = require("../../validators/validate.middleware");
const {
  aiMatchCvSchema,
  aiInterviewPrepSchema,
  aiGenerateJdSchema,
  aiScreenCvSchema,
  aiModerateJobSchema,
} = require("../../validators/ai.validator");

function formatAiError(err) {
  return env.NODE_ENV === "production"
    ? "Đã xảy ra lỗi khi xử lý yêu cầu AI. Vui lòng thử lại sau."
    : "Lỗi xử lý AI: " + err.message;
}

const NOTICE_PERIOD_TEXT = {
  immediate: "Có thể nhận việc ngay",
  "2_weeks": "Sau 2 tuần",
  "1_month": "Sau 1 tháng",
  negotiable: "Thương lượng",
};

function appendWorkAndProjects(lines, profile) {
  const works = (Array.isArray(profile.workExperience) ? profile.workExperience : []).filter(
    (w) => w && (w.company || w.position || w.description)
  );
  if (works.length > 0) {
    lines.push("Kinh nghiệm làm việc:");
    works.forEach((w) => {
      const period = [w.startDate, w.isCurrent ? "Hiện tại" : w.endDate].filter(Boolean).join(" - ");
      lines.push(`- ${w.position || ""} tại ${w.company || ""}${period ? ` (${period})` : ""}: ${w.description || ""}`);
    });
  }

  const projects = (Array.isArray(profile.projects) ? profile.projects : []).filter(
    (p) => p && (p.name || p.description)
  );
  if (projects.length > 0) {
    lines.push("Dự án tiêu biểu:");
    projects.forEach((p) => {
      const stack = p.techStack ? ` [${p.techStack}]` : "";
      lines.push(`- ${p.name || ""}${p.role ? ` (${p.role})` : ""}${stack}: ${p.description || ""}`);
    });
  }
}

function appendEducationAndLanguages(lines, profile) {
  const edu = (Array.isArray(profile.education) ? profile.education : []).filter((e) => e && e.school);
  if (edu.length > 0) {
    lines.push(
      "Học vấn: " +
        edu.map((e) => `${e.school}${e.major ? ` - ${e.major}` : ""}${e.gradYear ? ` (${e.gradYear})` : ""}`).join("; ")
    );
  }

  const certs = (Array.isArray(profile.certificates) ? profile.certificates : []).filter((c) => c && c.name);
  if (certs.length > 0) {
    lines.push(
      "Chứng chỉ: " +
        certs.map((c) => `${c.name}${c.organization ? ` (${c.organization})` : ""}`).join("; ")
    );
  }

  const langs = (Array.isArray(profile.languages) ? profile.languages : []).filter((l) => l && (l.name || l.level));
  if (langs.length > 0) {
    lines.push(
      "Ngoại ngữ: " + langs.map((l) => `${l.name || ""}${l.level ? ` (${l.level})` : ""}`).join("; ")
    );
  }
}

function hasProfileSubstantiveContent(p, skills) {
  return (
    Boolean(p.title || p.bio || skills.length > 0) ||
    [p.workExperience, p.projects, p.education, p.languages].some(
      (arr) => Array.isArray(arr) && arr.length > 0
    )
  );
}

function collectProfileHeaderLines(candidate, p) {
  const fields = [
    candidate?.fullName ? `Ứng viên: ${candidate.fullName}` : "",
    p.title ? `Chức danh: ${p.title}` : "",
    p.level ? `Cấp bậc: ${getPositionLabel(p.level)}` : "",
    p.yearsOfExperience ? `Số năm kinh nghiệm: ${p.yearsOfExperience} năm` : "",
    p.preferredCity ? `Khu vực mong muốn: ${getCityLabel(p.preferredCity)}` : "",
    p.preferredWorkingForm ? `Hình thức làm việc: ${getWorkingFormLabel(p.preferredWorkingForm)}` : "",
    p.noticePeriod && NOTICE_PERIOD_TEXT[p.noticePeriod]
      ? `Thời gian nhận việc: ${NOTICE_PERIOD_TEXT[p.noticePeriod]}`
      : "",
    p.bio ? `Giới thiệu: ${p.bio}` : "",
  ];
  return fields.filter(Boolean);
}

function serializeItProfileToText(candidate) {
  const p = (candidate && candidate.itProfile) || {};
  const skills = Array.isArray(p.skills) ? p.skills.filter(Boolean) : [];
  if (!hasProfileSubstantiveContent(p, skills)) return "";

  const lines = collectProfileHeaderLines(candidate, p);
  if (skills.length > 0) lines.push(`Kỹ năng: ${skills.join(", ")}`);

  appendWorkAndProjects(lines, p);
  appendEducationAndLanguages(lines, p);
  return lines.join("\n").slice(0, 20000);
}

async function resolveDefaultCvText(candidate) {
  if (!candidate.defaultCv || !candidate.defaultCv.key) {
    return {
      ok: false,
      status: 400,
      message: "Bạn chưa tải lên CV PDF mặc định. Vui lòng cập nhật trong mục Thông tin cá nhân.",
    };
  }
  const buffer = await storageService.ensureCVBuffer(candidate.defaultCv.key);
  if (!buffer) {
    return {
      ok: false,
      status: 400,
      message: "Không tìm thấy tệp CV mặc định trên hệ thống lưu trữ. Vui lòng tải lên lại CV.",
    };
  }
  const extracted = (await aiService.extractTextFromPdf(buffer)) || "";
  if (extracted.trim().length < 20) {
    return {
      ok: false,
      status: 400,
      message: "Không thể đọc nội dung chữ từ CV mặc định (có thể là file PDF dạng ảnh scan).",
    };
  }
  return { ok: true, cvText: extracted.slice(0, 20000) };
}

async function resolveUploadedCvText(req, directCvText) {
  let cvText = directCvText || "";
  if (req.file && req.file.buffer) {
    const isValidPdf = await storageService.checkPdf(req.file.buffer);
    if (!isValidPdf) {
      return {
        ok: false,
        status: 400,
        message: "File CV không đúng định dạng PDF hợp lệ hoặc chứa nội dung không an toàn.",
      };
    }
    const extracted = await aiService.extractTextFromPdf(req.file.buffer);
    if (extracted) {
      cvText = extracted.slice(0, 20000);
    }
  }
  if (!cvText || cvText.trim().length < 20) {
    return {
      ok: false,
      status: 400,
      message: "Không thể đọc nội dung từ file CV hoặc nội dung quá ngắn. Vui lòng thử tải lên file PDF hợp lệ hoặc dán nội dung CV.",
    };
  }
  return { ok: true, cvText };
}

async function resolveCvTextForMatch(req, cvSource, directCvText) {
  if (cvSource === "upload") {
    return resolveUploadedCvText(req, directCvText);
  }

  if (!req.user || req.role !== "candidate") {
    return {
      ok: false,
      status: 401,
      message: "Vui lòng đăng nhập tài khoản ứng viên để sử dụng CV mặc định hoặc IT Profile.",
    };
  }

  const candidate = await Candidate.findOne({ _id: req.user._id, deletedAt: null })
    .select("fullName defaultCv itProfile")
    .lean();
  if (!candidate) {
    return { ok: false, status: 401, message: "Không tìm thấy tài khoản ứng viên." };
  }

  if (cvSource === "default_cv") {
    return resolveDefaultCvText(candidate);
  }

  const profileText = serializeItProfileToText(candidate);
  if (!profileText || profileText.trim().length < 20) {
    return {
      ok: false,
      status: 400,
      message: "Hồ sơ IT Profile của bạn đang trống hoặc quá ngắn. Vui lòng cập nhật kỹ năng và kinh nghiệm trước khi phân tích.",
    };
  }
  return { ok: true, cvText: profileText };
}

/**
 * 1. AI CV Match & Gap Analysis (Candidate / Public)
 */
const postMatchCv = async (req, res) => {
  try {
    const parsed = parseWithSchema(aiMatchCvSchema, req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }
    const { jobId, cvSource, cvText: directCvText } = parsed.data;

    // Chỉ cho phép khớp CV với tin tuyển dụng đang hiển thị công khai (không lộ tin ẩn/đã xóa)
    const job = await Job.findOne({
      _id: jobId,
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      isDraft: { $ne: true },
      deletedAt: null,
    }).lean();
    if (!job) {
      return res.status(404).json({ success: false, message: "Không tìm thấy việc làm yêu cầu." });
    }

    const resolved = await resolveCvTextForMatch(req, cvSource, directCvText);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ success: false, message: resolved.message });
    }

    const result = await aiService.matchCvWithJob(resolved.cvText, job);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error({ err }, "AI postMatchCv error");
    return res.status(500).json({ success: false, message: formatAiError(err) });
  }
};

/**
 * 2. AI Interview Prep (Candidate / Public)
 */
const postInterviewPrep = async (req, res) => {
  try {
    const parsed = parseWithSchema(aiInterviewPrepSchema, req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }
    const { jobId } = parsed.data;

    const job = await Job.findOne({
      _id: jobId,
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      isDraft: { $ne: true },
      deletedAt: null,
    }).lean();
    if (!job) {
      return res.status(404).json({ success: false, message: "Không tìm thấy việc làm yêu cầu." });
    }

    const result = await aiService.generateInterviewPrep(job);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error({ err }, "AI postInterviewPrep error");
    return res.status(500).json({ success: false, message: formatAiError(err) });
  }
};

/**
 * 3. AI Smart Job Description Generator (Employer)
 */
const postGenerateJobDescription = async (req, res) => {
  try {
    const parsed = parseWithSchema(aiGenerateJdSchema, req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }

    const result = await aiService.generateJobDescription(parsed.data);

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error({ err }, "AI postGenerateJobDescription error");
    return res.status(500).json({ success: false, message: formatAiError(err) });
  }
};

/**
 * 4. AI CV Screening & Executive Summary (Employer)
 */
const postScreenCv = async (req, res) => {
  try {
    const rawApplicationId =
      (req.params && req.params.applicationId) || (req.body && req.body.applicationId);
    const parsed = parseWithSchema(aiScreenCvSchema, { applicationId: rawApplicationId });
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }
    const { applicationId } = parsed.data;

    const application = await Application.findOne({
      _id: applicationId,
      employerId: req.user._id,
      hiddenByEmployer: false,
    }).populate("jobId");

    if (!application) {
      return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ ứng tuyển của bạn." });
    }

    // Đọc PDF thật (ổ đĩa/tmp → MongoDB StoredFile). Thiếu file thì báo lỗi rõ ràng (422),
    // tuyệt đối không gửi vài chữ họ tên cho AI rồi chấm ứng viên "10% - Không phù hợp".
    const buffer = await storageService.ensureCVBuffer(application.cv && application.cv.key);
    if (!buffer) {
      return res.status(422).json({
        success: false,
        code: "CV_FILE_MISSING",
        message: "Không tìm thấy file CV PDF của hồ sơ này trên hệ thống lưu trữ nên AI không thể sàng lọc. Vui lòng yêu cầu ứng viên nộp lại CV.",
      });
    }

    let cvText = "";
    try {
      cvText = (await aiService.extractTextFromPdf(buffer)) || "";
    } catch (parseErr) {
      logger.warn({ err: parseErr, applicationId }, "AI postScreenCv: không trích xuất được text PDF");
      cvText = "";
    }

    if (!cvText || cvText.trim().length < 20) {
      return res.status(422).json({
        success: false,
        code: "CV_TEXT_UNREADABLE",
        message: "Không đọc được nội dung chữ trong file CV (có thể là PDF dạng ảnh scan). AI chưa thể sàng lọc hồ sơ này — vui lòng xem trực tiếp file PDF.",
      });
    }

    const result = await aiService.screenAndSummarizeCv(cvText.slice(0, 20000), application.jobId);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error({ err }, "AI postScreenCv error");
    return res.status(500).json({ success: false, message: formatAiError(err) });
  }
};

async function resolveJobDataForModeration({ jobId, title, description, salaryMin, salaryMax }) {
  if (jobId && jobId !== "custom" && isValidObjectId(jobId)) {
    const dbJob = await Job.findById(jobId).populate("employerId", "companyName slug city").lean();
    if (dbJob) return dbJob;
  }
  if (title || description) {
    return {
      title: title ? title.slice(0, 300) : "",
      description: description ? description.slice(0, 10000) : "",
      salaryMin,
      salaryMax,
    };
  }
  return null;
}

/**
 * 5. AI Job Scam & Policy Moderation (Admin)
 */
const postModerateJob = async (req, res) => {
  try {
    const rawJobId = req.params?.jobId || req.body?.jobId;
    const parsed = parseWithSchema(aiModerateJobSchema, {
      ...(req.body || {}),
      jobId: rawJobId,
    });
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }

    const jobData = await resolveJobDataForModeration(parsed.data);
    if (!jobData) {
      return res.status(404).json({ success: false, message: "Không tìm thấy thông tin tin tuyển dụng." });
    }

    const result = await aiService.moderateJobContent(jobData);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error({ err }, "AI postModerateJob error");
    return res.status(500).json({ success: false, message: formatAiError(err) });
  }
};

/**
 * 6. AI Market Insights Report (Admin)
 */
const getMarketInsights = async (req, res) => {
  try {
    const [totalJobs, totalEmployers, totalCandidates, totalApplications, recentJobs] = await Promise.all([
      Job.countDocuments({ deletedAt: null }),
      Employer.countDocuments({ deletedAt: null }),
      Candidate.countDocuments({ deletedAt: null }),
      Application.countDocuments({ hiddenByEmployer: false }),
      Job.find({ deletedAt: null }).select("skills").limit(50).lean(),
    ]);

    // Trích xuất các skill xuất hiện nhiều nhất
    const skillCountMap = {};
    recentJobs.forEach((job) => {
      (job.skills || []).forEach((sk) => {
        if (sk && sk.name) {
          skillCountMap[sk.name] = (skillCountMap[sk.name] || 0) + 1;
        }
      });
    });

    const topSkillsList = Object.entries(skillCountMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name]) => name)
      .join(", ") || "ReactJS, NodeJS, Golang, Python, AWS, Docker";

    const insights = await aiService.generateMarketInsights({
      totalJobs,
      totalEmployers,
      totalCandidates,
      totalApplications,
      topSkillsList,
    });

    return res.status(200).json({
      success: true,
      data: {
        stats: {
          totalJobs,
          totalEmployers,
          totalCandidates,
          totalApplications,
          topSkills: topSkillsList,
        },
        insights,
      },
    });
  } catch (err) {
    logger.error({ err }, "AI getMarketInsights error");
    return res.status(500).json({ success: false, message: formatAiError(err) });
  }
};

module.exports = {
  postMatchCv,
  postInterviewPrep,
  postGenerateJobDescription,
  postScreenCv,
  postModerateJob,
  getMarketInsights,
  serializeItProfileToText,
};
