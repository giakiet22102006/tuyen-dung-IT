// src/controllers/client/clientApplication.controller.js
const { JOB_MODERATION } = require("../../config/constants");
const { Job, Application, Candidate } = require("../../models");
const { uploadCV, saveCvBuffer, deleteCV } = require("../../services/storage.service");
const { generateItProfilePdf } = require("../../services/pdfGenerator.service");
const { createNotification } = require("../../services/notification.service");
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

const postApplyJob = async (req, res) => {
  const { slug } = req.params;
  const jobUrl = `/jobs/${slug}`;
  const job = await Job.findOne({
    slug,
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
  });

  if (!job) {
    req.flash("error", "Việc làm này không tồn tại hoặc đã ngừng tuyển dụng.");
    return res.redirect("/");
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

  const {
    fullName: cleanFullName,
    email: cleanEmail,
    phone: cleanPhone,
    applyType,
  } = parsed.data;

  const cvResult =
    applyType === "it_profile"
      ? await prepareItProfileCv(req, job, { fullName: cleanFullName, email: cleanEmail, phone: cleanPhone })
      : await prepareUploadedCv(req);

  if (cvResult.error) {
    req.flash("error", cvResult.error);
    return res.redirect(cvResult.redirectTo || jobUrl);
  }

  const { cvData } = cvResult;

  try {
    await Application.create({
      jobId: job._id,
      employerId: job.employerId,
      candidateId: req.user._id,
      fullName: cleanFullName,
      email: cleanEmail,
      phone: cleanPhone,
      cv: {
        key: cvData.key,
        originalName: cvData.originalName || (req.file ? req.file.originalname : "CV.pdf"),
        size: cvData.size || (req.file ? req.file.size : 0),
      },
      viewed: false,
      status: "pending",
    });

    // Tạo thông báo In-App cho Nhà tuyển dụng
    createNotification({
      recipientId: job.employerId,
      recipientType: "employer",
      title: "Ứng viên mới nộp hồ sơ",
      message: `${cleanFullName} vừa ứng tuyển vào vị trí "${job.title}".`,
      link: "/employer/cvs",
      type: "application_new",
    }).catch(() => {});
  } catch (err) {
    if (cvData && cvData.key) {
      deleteCV(cvData.key);
    }
    if (err.code === 11000) {
      req.flash("error", "Bạn đã ứng tuyển công việc này rồi.");
      return res.redirect(jobUrl);
    }
    throw err;
  }

  req.flash("success", "Nộp hồ sơ ứng tuyển thành công! Nhà tuyển dụng sẽ sớm liên hệ với bạn.");
  res.redirect(jobUrl);
};

module.exports = {
  postApplyJob,
};
