// src/controllers/client/clientApplication.controller.js
const { Job, Application, Candidate } = require("../../models");
const { buildPublicViewableJobFilter } = require("../../services/job/jobSearch.helper");
const { uploadCV, saveCvBuffer, deleteCV, ensureCVBuffer } = require("../../services/storage.service");
const { generateItProfilePdf } = require("../../services/pdfGenerator.service");
const { createNotification } = require("../../services/notification.service");
const { runBackgroundTask } = require("../../utils/serverlessTask");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { parseWithSchema } = require("../../validators/validate.middleware");
const { applyJobSchema } = require("../../validators/application.validator");

async function prepareItProfileCv(req, job, contactInfo) {
  const candidate = await Candidate.findById(req.user._id);
  const profile = candidate ? candidate.itProfile : null;
  const hasProfile = profile && (profile.title || (profile.skills && profile.skills.length > 0));

  if (!hasProfile) {
    return {
      error: "Hồ sơ IT Profile của bạn chưa có thông tin. Vui lòng cập nhật IT Profile hoặc tải lên file PDF.",
      redirectTo: "/candidate/it-profile",
    };
  }

  try {
    // Dùng họ tên / SĐT / email người dùng vừa sửa trong modal để in lên PDF (QA-B12)
    const candidateForPdf = {
      ...(typeof candidate.toObject === "function" ? candidate.toObject() : candidate),
      fullName: contactInfo.fullName,
      phone: contactInfo.phone,
      email: contactInfo.email,
    };
    const pdfBuffer = await generateItProfilePdf(candidateForPdf, job.title);
    const safeName = `IT_Profile_${(candidate.fullName || "Candidate").replace(/[^a-zA-Z0-9]/g, "_")}.pdf`;
    const cvData = await saveCvBuffer(pdfBuffer, safeName);
    return { cvData };
  } catch (err) {
    logger.error({ err, candidateId: req.user?._id }, "Lỗi tạo file CV từ hồ sơ IT Profile");
    return {
      error:
        env.NODE_ENV === "production"
          ? "Không thể tạo file CV từ hồ sơ IT Profile lúc này. Vui lòng thử lại sau."
          : "Không thể tạo file CV từ hồ sơ IT Profile: " + err.message,
    };
  }
}

async function prepareSavedDefaultCv(req, jobUrl) {
  const candidate = await Candidate.findById(req.user._id).select("defaultCv").lean();
  const defaultCv = candidate && candidate.defaultCv;
  if (!defaultCv || !defaultCv.key) {
    return {
      error: "Bạn chưa tải lên CV mặc định. Vui lòng tải CV mặc định trong Hồ sơ cá nhân hoặc tải file PDF trực tiếp.",
      redirectTo: jobUrl,
    };
  }

  try {
    const buffer = await ensureCVBuffer(defaultCv.key);
    if (!buffer) {
      return {
        error: "Không tìm thấy tệp CV mặc định. Vui lòng tải lên lại trong Hồ sơ cá nhân.",
        redirectTo: jobUrl,
      };
    }
    // Tạo bản sao độc lập để việc cập nhật/xóa CV mặc định sau này không làm hỏng hồ sơ đã nộp
    const cvData = await saveCvBuffer(buffer, defaultCv.originalName || "Default_CV.pdf");
    return { cvData };
  } catch (err) {
    logger.error({ err, candidateId: req.user?._id }, "Lỗi tạo bản sao từ CV mặc định");
    return {
      error:
        env.NODE_ENV === "production"
          ? "Không thể sử dụng CV mặc định lúc này. Vui lòng thử lại sau."
          : "Không thể sử dụng CV mặc định: " + err.message,
      redirectTo: jobUrl,
    };
  }
}

async function prepareUploadedCv(req) {
  if (!req.file) {
    return { error: "Vui lòng tải lên file CV định dạng PDF hoặc chọn ứng tuyển bằng IT Profile." };
  }
  try {
    const cvData = await uploadCV(req.file);
    return { cvData };
  } catch (err) {
    logger.warn({ err, candidateId: req.user?._id }, "Lỗi tải lên file CV ứng tuyển");
    return {
      error:
        env.NODE_ENV === "production"
          ? "File CV không đúng định dạng PDF hợp lệ hoặc không thể tải lên lúc này."
          : err.message || "File CV không đúng định dạng PDF hợp lệ.",
    };
  }
}

function resolveApplicationCv(req, job, jobUrl, applyType, contactInfo) {
  if (applyType === "it_profile") {
    return prepareItProfileCv(req, job, contactInfo);
  }
  if (applyType === "saved_cv") {
    return prepareSavedDefaultCv(req, jobUrl);
  }
  return prepareUploadedCv(req);
}

async function createApplicationWithRollback({ req, job, contactInfo, coverLetter, cvData }) {
  try {
    await Application.create({
      jobId: job._id,
      employerId: job.employerId,
      candidateId: req.user._id,
      fullName: contactInfo.fullName,
      email: contactInfo.email,
      phone: contactInfo.phone,
      cv: {
        key: cvData.key,
        originalName: cvData.originalName || (req.file ? req.file.originalname : "CV.pdf"),
        size: cvData.size || (req.file ? req.file.size : 0),
      },
      coverLetter: coverLetter || "",
      viewed: false,
      status: "pending",
    });

    // Tạo thông báo In-App cho Nhà tuyển dụng (bounded background task cho Serverless)
    await runBackgroundTask(
      () =>
        createNotification({
          recipientId: job.employerId,
          recipientType: "employer",
          title: "Ứng viên mới nộp hồ sơ",
          message: `${contactInfo.fullName} vừa ứng tuyển vào vị trí "${job.title}".`,
          link: "/employer/cvs",
          type: "application_new",
        }),
      "notify_employer_new_application"
    );
    return { ok: true };
  } catch (err) {
    if (cvData && cvData.key) {
      const rollbackKey = cvData.key;
      await runBackgroundTask(() => deleteCV(rollbackKey), "rollback_failed_application_cv");
    }
    if (err.code === 11000) {
      return { ok: false, duplicate: true };
    }
    throw err;
  }
}

const postApplyJob = async (req, res) => {
  const { slug } = req.params;
  const jobUrl = `/jobs/${slug}`;
  const job = await Job.findOne({ slug, ...buildPublicViewableJobFilter() });

  if (!job) {
    req.flash("error", "Việc làm này không tồn tại hoặc đã ngừng tuyển dụng.");
    return res.redirect("/");
  }

  if (job.deadline && new Date(job.deadline) < new Date()) {
    req.flash("error", "Tin tuyển dụng này đã hết hạn nộp hồ sơ.");
    return res.redirect(jobUrl);
  }

  // Kiểm tra nộp trùng
  const existingApp = await Application.findOne({
    jobId: job._id,
    candidateId: req.user._id,
  });
  if (existingApp) {
    req.flash("error", "Bạn đã ứng tuyển công việc này rồi.");
    return res.redirect(jobUrl);
  }

  const parsed = parseWithSchema(applyJobSchema, req.body || {});
  if (!parsed.success) {
    req.flash("error", parsed.firstError);
    return res.redirect(jobUrl);
  }

  const { fullName, email, phone, applyType, coverLetter } = parsed.data;
  const contactInfo = { fullName, email, phone };
  const cvResult = await resolveApplicationCv(req, job, jobUrl, applyType, contactInfo);
  if (cvResult.error) {
    req.flash("error", cvResult.error);
    return res.redirect(cvResult.redirectTo || jobUrl);
  }

  const created = await createApplicationWithRollback({
    req,
    job,
    contactInfo,
    coverLetter,
    cvData: cvResult.cvData,
  });
  if (!created.ok && created.duplicate) {
    req.flash("error", "Bạn đã ứng tuyển công việc này rồi.");
    return res.redirect(jobUrl);
  }

  req.flash("success", "Nộp hồ sơ ứng tuyển thành công! Nhà tuyển dụng sẽ sớm liên hệ với bạn.");
  return res.redirect(jobUrl);
};

module.exports = {
  postApplyJob,
};
