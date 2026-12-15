// src/controllers/employer/employerCvActions.controller.js
const { Application } = require("../../models");
const { draftInterviewInvitation, draftRejectionLetter } = require("../../services/ai.service");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { getSafeBackRedirect, wantsJson } = require("../../utils/securityHelpers");
const { getActorIdentity } = require("../../utils/employerCvHelpers");
const {
  isValidApplicationStatus,
  parseBulkApplicationIds,
  transitionApplicationStatus,
  scheduleInterview,
  cancelInterview,
  bulkUpdateApplicationStatus,
} = require("../../services/employerCvAction.service");

function sendJsonOrRedirect(req, res, { statusCode = 200, success, message, redirectTo, jsonExtra = {} }) {
  if (wantsJson(req)) {
    return res.status(statusCode).json({ success, message, ...jsonExtra });
  }
  req.flash(success ? "success" : "error", message);
  return res.redirect(redirectTo);
}

const postCvStatus = async (req, res) => {
  const {
    status,
    rejectionReason,
    rejectionNote,
    offerSalary,
    offerOnboardingDate,
    offerNote,
    sendEmail,
  } = req.body || {};

  if (!isValidApplicationStatus(status)) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: "Trạng thái tuyển dụng không hợp lệ." });
    }
    req.flash("error", "Trạng thái duyệt không hợp lệ.");
    return res.redirect(getSafeBackRedirect(req, "/employer/cvs"));
  }

  const result = await transitionApplicationStatus({
    appId: req.params.id,
    employerId: req.user._id,
    status,
    rejectionReason,
    rejectionNote,
    offerSalary,
    offerOnboardingDate,
    offerNote,
    sendEmail,
    actor: getActorIdentity(req),
  });

  if (!result.ok) {
    if (result.code === "not_found") {
      return sendJsonOrRedirect(req, res, {
        statusCode: 404,
        success: false,
        message: result.message,
        redirectTo: "/employer/cvs",
      });
    }
    return sendJsonOrRedirect(req, res, {
      statusCode: 400,
      success: false,
      message: result.message,
      redirectTo: getSafeBackRedirect(req, `/employer/cvs/${result.existingId}`),
    });
  }

  if (wantsJson(req)) {
    return res.json({
      success: true,
      status: result.status,
      statusLabel: result.statusLabel,
      message: `Đã chuyển ứng viên sang vòng: ${result.statusLabel}.`,
    });
  }

  req.flash("success", `Cập nhật trạng thái hồ sơ thành công: ${result.statusLabel}.`);
  return res.redirect(getSafeBackRedirect(req, `/employer/cvs/${result.applicationId}`));
};

const postAiDraftInterviewInvite = async (req, res) => {
  try {
    const application = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    }).populate("jobId", "title");

    if (!application) {
      return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ." });
    }

    const { interviewType, interviewDate, location, notes } = req.body || {};
    const draft = await draftInterviewInvitation({
      candidateName: application.fullName,
      jobTitle: application.jobId ? application.jobId.title : "Lập trình viên",
      companyName: req.user.companyName || "Công ty",
      interviewType: interviewType || "Trực tiếp / Trực tuyến",
      interviewDate: interviewDate || "",
      location: location || "",
      notes: notes || "",
    });

    return res.json({ success: true, ...draft });
  } catch (err) {
    logger.error(
      { err, applicationId: req.params.id, employerId: req.user?._id },
      "Lỗi tạo thư mời phỏng vấn bằng AI"
    );
    const msg =
      env.NODE_ENV === "production"
        ? "Lỗi tạo thư mời bằng AI. Vui lòng thử lại."
        : "Lỗi tạo thư mời bằng AI: " + err.message;
    return res.status(500).json({ success: false, message: msg });
  }
};

const postAiDraftRejection = async (req, res) => {
  try {
    const application = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    }).populate("jobId", "title");

    if (!application) {
      return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ." });
    }

    const { reasonType, customNote } = req.body || {};
    const draft = await draftRejectionLetter({
      candidateName: application.fullName,
      jobTitle: application.jobId ? application.jobId.title : "Lập trình viên IT",
      companyName: req.user.companyName || "Nhà tuyển dụng",
      reasonType: reasonType || "Chưa đáp ứng đủ số năm kinh nghiệm theo yêu cầu",
      customNote: customNote || "",
    });

    return res.json({ success: true, ...draft });
  } catch (err) {
    logger.error(
      { err, applicationId: req.params.id, employerId: req.user?._id },
      "Lỗi tạo lời nhắn từ chối bằng AI"
    );
    const msg =
      env.NODE_ENV === "production"
        ? "Lỗi tạo lời nhắn từ chối. Vui lòng thử lại."
        : "Lỗi tạo lời nhắn từ chối: " + err.message;
    return res.status(500).json({ success: false, message: msg });
  }
};

/**
 * Thêm ghi chú nội bộ cho hồ sơ ứng viên (HR Private Notes)
 * Tác giả luôn lấy từ phiên đăng nhập (teamMember hoặc Chủ công ty) — không tin req.body.author
 */
const postAddInternalNote = async (req, res) => {
  const { content } = req.body;
  if (typeof content !== "string" || !content.trim()) {
    return sendJsonOrRedirect(req, res, {
      statusCode: 400,
      success: false,
      message: "Nội dung ghi chú không được để trống.",
      redirectTo: `/employer/cvs/${req.params.id}`,
    });
  }

  const actor = getActorIdentity(req);
  const newNote = {
    author: actor.isMember ? actor.name : actor.companyName,
    content: content.trim().slice(0, 3000),
    createdAt: new Date(),
  };

  // Giới hạn nguyên tử tối đa 100 ghi chú nội bộ trên mỗi hồ sơ (chống phình document MongoDB)
  const application = await Application.findOneAndUpdate(
    {
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
      "internalNotes.99": { $exists: false },
    },
    { $push: { internalNotes: newNote } },
    { new: true }
  );

  if (!application) {
    const exists = await Application.exists({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    });
    if (exists) {
      return sendJsonOrRedirect(req, res, {
        statusCode: 400,
        success: false,
        message: "Hồ sơ đã đạt giới hạn tối đa 100 ghi chú nội bộ.",
        redirectTo: `/employer/cvs/${req.params.id}`,
      });
    }
    return sendJsonOrRedirect(req, res, {
      statusCode: 404,
      success: false,
      message: "Không tìm thấy hồ sơ CV.",
      redirectTo: "/employer/cvs",
    });
  }

  if (wantsJson(req)) {
    return res.json({ success: true, message: "Đã thêm ghi chú nội bộ.", note: newNote });
  }

  req.flash("success", "Đã thêm ghi chú nội bộ thành công.");
  return res.redirect(`/employer/cvs/${application._id}`);
};

/**
 * Chấm điểm đánh giá ứng viên (Scorecard 1 - 5 sao)
 */
const postUpdateRating = async (req, res) => {
  const raw = req.body ? req.body.rating : undefined;
  const rating = typeof raw === "number" ? raw : parseInt(raw, 10);
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) {
    return res.status(400).json({ success: false, message: "Điểm đánh giá phải là số nguyên từ 0 đến 5 sao." });
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, employerId: req.user._id, hiddenByEmployer: false },
    { rating },
    { new: true }
  );

  if (!application) {
    return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ CV." });
  }

  return res.json({ success: true, rating: application.rating, message: `Đã cập nhật đánh giá ${rating} sao.` });
};

/**
 * Thiết lập Lịch phỏng vấn thông minh & Đồng bộ iCalendar (.ics)
 * Ngày/giờ luôn được hiểu theo giờ Việt Nam (+07:00) bất kể TZ của máy chủ
 */
const postScheduleInterview = async (req, res) => {
  const result = await scheduleInterview({
    appId: req.params.id,
    employerId: req.user._id,
    reqUser: req.user,
    body: req.body || {},
    actor: getActorIdentity(req),
  });

  if (!result.ok) {
    req.flash("error", result.message);
    return res.redirect(result.redirectTo);
  }

  req.flash("success", `Đã lên lịch phỏng vấn và gửi file sự kiện Calendar tới ứng viên (${result.application.email})!`);
  return res.redirect(`/employer/cvs/${result.application._id}`);
};

const postBulkCvStatus = async (req, res) => {
  const { applicationIds, status } = req.body || {};

  if (!isValidApplicationStatus(status)) {
    return sendJsonOrRedirect(req, res, {
      statusCode: 400,
      success: false,
      message: "Trạng thái tuyển dụng không hợp lệ.",
      redirectTo: getSafeBackRedirect(req, "/employer/cvs"),
    });
  }

  const validIds = parseBulkApplicationIds(applicationIds);
  if (validIds.length === 0) {
    return sendJsonOrRedirect(req, res, {
      statusCode: 400,
      success: false,
      message: "Vui lòng chọn ít nhất 1 hồ sơ ứng viên hợp lệ.",
      redirectTo: getSafeBackRedirect(req, "/employer/cvs"),
    });
  }

  const { updatedCount, skippedCount, message } = await bulkUpdateApplicationStatus({
    validIds,
    status,
    employerId: req.user._id,
    actor: getActorIdentity(req),
  });

  return sendJsonOrRedirect(req, res, {
    statusCode: 200,
    success: true,
    message,
    redirectTo: getSafeBackRedirect(req, "/employer/cvs"),
    jsonExtra: { updatedCount, skippedCount },
  });
};

const postCancelInterview = async (req, res) => {
  const body = req.body || {};
  const result = await cancelInterview({
    appId: req.params.id,
    employerId: req.user._id,
    cancelReason: body.cancelReason || body.reason || "",
    actor: getActorIdentity(req),
  });

  if (!result.ok) {
    const statusCode = result.code === "not_found" ? 404 : 400;
    return sendJsonOrRedirect(req, res, {
      statusCode,
      success: false,
      message: result.message,
      redirectTo: result.code === "not_found" ? "/employer/cvs" : `/employer/cvs/${req.params.id}`,
    });
  }

  return sendJsonOrRedirect(req, res, {
    statusCode: 200,
    success: true,
    message: `Đã hủy lịch phỏng vấn và gửi thông báo (.ics hủy) tới ứng viên (${result.application.email}).`,
    redirectTo: `/employer/cvs/${result.application._id}`,
    jsonExtra: { interviewStatus: "cancelled" },
  });
};

module.exports = {
  postCvStatus,
  postBulkCvStatus,
  postAiDraftInterviewInvite,
  postAiDraftRejection,
  postAddInternalNote,
  postUpdateRating,
  postScheduleInterview,
  postCancelInterview,
};
