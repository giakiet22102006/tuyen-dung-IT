// src/controllers/candidate/profile/profileCv.controller.js
const { Candidate } = require("../../../models");
const { uploadCV, deleteCV, ensureCVBuffer, setPdfInlineHeaders } = require("../../../services/storage.service");
const { UPLOAD_LIMITS } = require("../../../config/constants");
const env = require("../../../config/env");
const logger = require("../../../utils/logger");
const { runBackgroundTask } = require("../../../utils/serverlessTask");

const postUploadDefaultCv = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id);
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  if (!req.file) {
    req.flash("error", `Vui lòng chọn file CV định dạng PDF (tối đa ${UPLOAD_LIMITS.CV_MAX_MB}MB).`);
    return res.redirect("/candidate/profile");
  }

  try {
    const uploaded = await uploadCV(req.file);
    if (!uploaded || !uploaded.key) {
      req.flash("error", "Không thể lưu file CV mặc định. Vui lòng thử lại.");
      return res.redirect("/candidate/profile");
    }

    const oldKey = candidate.defaultCv && candidate.defaultCv.key;
    candidate.defaultCv = {
      key: uploaded.key,
      originalName: uploaded.originalName,
      size: uploaded.size,
      uploadedAt: new Date(),
    };
    await candidate.save();

    if (oldKey && oldKey !== uploaded.key) {
      await runBackgroundTask(() => deleteCV(oldKey), "delete_old_default_cv");
    }

    req.flash("success", "Đã cập nhật CV PDF mặc định thành công!");
    return res.redirect("/candidate/profile");
  } catch (err) {
    logger.warn({ err, candidateId: req.user?._id }, "Lỗi tải lên CV mặc định");
    req.flash(
      "error",
      env.NODE_ENV === "production"
        ? "File CV không đúng định dạng PDF hợp lệ hoặc không thể tải lên lúc này."
        : err.message || "File CV không đúng định dạng PDF hợp lệ."
    );
    return res.redirect("/candidate/profile");
  }
};

const postDeleteDefaultCv = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id);
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  if (candidate.defaultCv && candidate.defaultCv.key) {
    const oldCvKey = candidate.defaultCv.key;
    await runBackgroundTask(() => deleteCV(oldCvKey), "delete_default_cv");
  }

  candidate.defaultCv = {
    key: "",
    originalName: "",
    size: 0,
    uploadedAt: null,
  };
  await candidate.save();

  req.flash("success", "Đã xóa CV PDF mặc định.");
  return res.redirect("/candidate/profile");
};

const streamDefaultCvPdf = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).select("defaultCv").lean();
  if (!candidate || !candidate.defaultCv || !candidate.defaultCv.key) {
    return res.status(404).send("Không tìm thấy CV mặc định.");
  }

  const pdfBuffer = await ensureCVBuffer(candidate.defaultCv.key);
  if (!pdfBuffer) {
    return res.status(404).send("Không tìm thấy tệp CV mặc định.");
  }

  setPdfInlineHeaders(res, candidate.defaultCv.originalName || "Default_CV.pdf");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(pdfBuffer);
};

module.exports = {
  postUploadDefaultCv,
  postDeleteDefaultCv,
  streamDefaultCvPdf,
};
