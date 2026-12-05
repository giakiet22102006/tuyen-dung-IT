// src/controllers/employer/employerCvList.controller.js
const { Application, Job } = require("../../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../../config/constants");
const { getCVPath, deleteCV, ensureCVBuffer, setPdfInlineHeaders } = require("../../services/storage.service");
const paginate = require("../../utils/pagination");
const { isValidObjectId, wantsJson } = require("../../utils/securityHelpers");
const { getActorIdentity, toVietnamParts, buildInterviewIcs } = require("./employerCvHelpers");

const renderManageCv = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const filter = {
    employerId: req.user._id,
    hiddenByEmployer: false,
  };

  // Lọc theo Job nếu có (validate ObjectId chặt chẽ)
  const filterJobId = isValidObjectId(req.query.jobId) ? req.query.jobId : "";
  if (filterJobId) {
    filter.jobId = filterJobId;
  }

  // Lọc theo trạng thái nếu có
  const filterStatus =
    typeof req.query.status === "string" && Object.values(APPLICATION_STATUS).includes(req.query.status)
      ? req.query.status
      : "";
  if (filterStatus) {
    filter.status = filterStatus;
  }

  const total = await Application.countDocuments(filter);
  const pagination = paginate(total, page, 9);

  const [applications, jobs] = await Promise.all([
    Application.find(filter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate({
        path: "jobId",
        select: "title slug salaryMin salaryMax position workingForm",
      })
      .populate({
        path: "candidateId",
        select: "fullName email phone avatar",
      })
      .lean(),
    Job.find({ employerId: req.user._id, deletedAt: null })
      .select("title _id")
      .limit(200)
      .lean(),
  ]);

  res.render("pages/manage-CV", {
    title: "Quản lý CV (Nhà tuyển dụng)",
    applications,
    jobs,
    pagination,
    filterJobId,
    filterStatus,
    statusOptions: Object.values(APPLICATION_STATUS),
    statusLabels: APPLICATION_STATUS_LABELS,
  });
};

const renderCvDetails = async (req, res) => {
  const application = await Application.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    hiddenByEmployer: false,
  })
    .populate({
      path: "jobId",
      select: "title slug salaryMin salaryMax position workingForm skills city address description",
    })
    .populate({
      path: "candidateId",
      select: "fullName email phone avatar",
    });

  if (!application) {
    req.flash("error", "Không tìm thấy hồ sơ CV yêu cầu.");
    return res.redirect("/employer/cvs");
  }

  // Đánh dấu đã xem nếu chưa xem
  if (!application.viewed) {
    application.viewed = true;
    await application.save();
  }

  // Kiểm tra file PDF tồn tại (ổ đĩa/tmp hoặc khôi phục từ MongoDB sau cold start Vercel)
  const cvKey = application.cv && application.cv.key;
  const cvExists = Boolean(cvKey) && (Boolean(getCVPath(cvKey)) || Boolean(await ensureCVBuffer(cvKey)));

  const schedule = application.interviewSchedule || {};
  const schedulePrefill = toVietnamParts(schedule.scheduledAt);

  res.render("pages/CV-details", {
    title: `Chi tiết CV - ${application.fullName}`,
    application: application.toObject(),
    cvExists,
    statusOptions: Object.values(APPLICATION_STATUS),
    statusLabels: APPLICATION_STATUS_LABELS,
    todayVN: toVietnamParts(new Date()).date,
    schedulePrefill,
  });
};

const postDeleteCv = async (req, res) => {
  const application = await Application.findOne({
    _id: req.params.id,
    employerId: req.user._id,
  });

  if (!application) {
    req.flash("error", "Không tìm thấy hồ sơ CV để xóa.");
    return res.redirect("/employer/cvs");
  }

  application.hiddenByEmployer = true;

  // Khi cả hai phía cùng ẩn thì xóa vĩnh viễn bản ghi và file PDF
  if (application.hiddenByCandidate === true) {
    if (application.cv && application.cv.key) {
      deleteCV(application.cv.key);
    }
    await Application.findByIdAndDelete(application._id);
  } else {
    await application.save();
  }

  req.flash("success", "Đã xóa hồ sơ CV khỏi danh sách quản lý.");
  res.redirect("/employer/cvs");
};

const streamEmployerCvPdf = async (req, res) => {
  const application = await Application.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    hiddenByEmployer: false,
  });

  if (!application || !application.cv || !application.cv.key) {
    return res.status(404).send("Không tìm thấy file CV.");
  }

  // Đọc Buffer an toàn: ổ đĩa/tmp → fallback MongoDB StoredFile (sống sót qua cold start Vercel)
  const buffer = await ensureCVBuffer(application.cv.key);
  if (!buffer) {
    return res.status(404).send("File CV không tồn tại trên hệ thống lưu trữ.");
  }

  // Ghi đè X-Frame-Options/CSP frame-ancestors = 'self' để <iframe> cùng origin hiển thị được PDF
  setPdfInlineHeaders(res, application.cv.originalName || "CV.pdf");
  // CV là dữ liệu cá nhân nhạy cảm: không cho proxy/browser cache lại
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Length", buffer.length);
  return res.end(buffer);
};

/**
 * Tải trực tiếp file lịch phỏng vấn (.ics) cho HR từ trang chi tiết CV
 */
const downloadEmployerInterviewIcs = async (req, res) => {
  const application = await Application.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    hiddenByEmployer: false,
  }).populate("jobId", "title slug");

  if (!application || !application.interviewSchedule || !application.interviewSchedule.scheduledAt) {
    if (wantsJson(req)) {
      return res.status(404).json({ success: false, message: "Hồ sơ này chưa có lịch phỏng vấn." });
    }
    req.flash("error", "Hồ sơ này chưa có lịch phỏng vấn để tải về.");
    return res.redirect(isValidObjectId(req.params.id) ? `/employer/cvs/${req.params.id}` : "/employer/cvs");
  }

  const icsString = buildInterviewIcs(application, getActorIdentity(req));
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="lich-phong-van-${application._id}.ics"`);
  res.setHeader("Cache-Control", "private, no-store");
  return res.send(icsString);
};

module.exports = {
  renderManageCv,
  renderCvDetails,
  postDeleteCv,
  streamEmployerCvPdf,
  downloadEmployerInterviewIcs,
};
