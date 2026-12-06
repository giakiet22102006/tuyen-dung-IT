// src/controllers/employer/employerCvList.controller.js
const { Application, Job } = require("../../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../../config/constants");
const { hasCVFile, deleteCV, ensureCVBuffer, setPdfInlineHeaders } = require("../../services/storage.service");
const paginate = require("../../utils/pagination");
const { escapeRegex, htmlToPlainText, isValidObjectId, wantsJson } = require("../../utils/securityHelpers");
const { getActorIdentity, toVietnamParts, formatVietnamDateTime, buildInterviewIcs } = require("../../utils/employerCvHelpers");

const MAX_CSV_EXPORT_ROWS = 2000;

function buildManageCvFilter(req) {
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

  // Lọc theo từ khóa ứng viên (đồng bộ với chế độ xem Kanban)
  const filterKeyword =
    typeof req.query.keyword === "string" ? req.query.keyword.trim().slice(0, 100) : "";
  if (filterKeyword) {
    const kw = escapeRegex(filterKeyword);
    filter.$or = [
      { fullName: { $regex: kw, $options: "i" } },
      { email: { $regex: kw, $options: "i" } },
      { phone: { $regex: kw, $options: "i" } },
    ];
  }

  // Lọc theo chế độ xem (all vs upcoming_interviews)
  const filterView = req.query.view === "upcoming_interviews" ? "upcoming_interviews" : "all";
  if (filterView === "upcoming_interviews") {
    filter["interviewSchedule.scheduledAt"] = { $gte: new Date() };
    filter["interviewSchedule.status"] = { $ne: "cancelled" };
  }

  return { filter, filterJobId, filterStatus, filterKeyword, filterView };
}

/**
 * Chuẩn hóa ô CSV an toàn, chặn CSV Formula Injection (Excel / Google Sheets DDE)
 */
function escapeCsvCell(val) {
  let str = val === null || val === undefined ? "" : String(val);
  str = str.replace(/\r\n|\r|\n/g, " ");
  if (/^[\t\r=+\-@]/.test(str) || /^[=+\-@]/.test(str.trimStart())) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

const renderManageCv = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const { filter, filterJobId, filterStatus, filterKeyword, filterView } = buildManageCvFilter(req);
  const sortOption =
    filterView === "upcoming_interviews" ? { "interviewSchedule.scheduledAt": 1 } : { createdAt: -1 };
  const now = new Date();

  const total = await Application.countDocuments(filter);
  const pagination = paginate(total, page, 9);

  const [applications, jobs, upcomingInterviewsCount] = await Promise.all([
    Application.find(filter)
      .sort(sortOption)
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
    Application.countDocuments({
      employerId: req.user._id,
      hiddenByEmployer: false,
      "interviewSchedule.scheduledAt": { $gte: now },
      "interviewSchedule.status": { $ne: "cancelled" },
    }),
  ]);

  applications.forEach((app) => {
    if (app.rejectionNote) app.rejectionNote = htmlToPlainText(app.rejectionNote);
    if (app.rejectionReason) app.rejectionReason = htmlToPlainText(app.rejectionReason);
  });

  res.render("pages/manage-CV", {
    title: "Quản lý Ứng viên (ATS) - VN.ITJobs",
    applications,
    jobs,
    pagination,
    filterJobId,
    filterStatus,
    filterKeyword,
    filterView,
    upcomingInterviewsCount,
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

  // Kiểm tra file PDF tồn tại bằng disk stat hoặc StoredFile.exists (không kéo toàn bộ binary PDF vào RAM)
  const cvKey = application.cv && application.cv.key;
  const cvExists = Boolean(cvKey) && (await hasCVFile(cvKey));

  const schedule = application.interviewSchedule || {};
  const schedulePrefill = toVietnamParts(schedule.scheduledAt);

  const appObj = application.toObject();
  appObj.coverLetter = typeof appObj.coverLetter === "string" ? appObj.coverLetter.trim() : "";
  if (appObj.rejectionNote) appObj.rejectionNote = htmlToPlainText(appObj.rejectionNote);
  if (appObj.rejectionReason) appObj.rejectionReason = htmlToPlainText(appObj.rejectionReason);
  if (appObj.interviewSchedule) {
    appObj.interviewSchedule.emailSubject = htmlToPlainText(appObj.interviewSchedule.emailSubject);
    appObj.interviewSchedule.emailContent = htmlToPlainText(appObj.interviewSchedule.emailContent);
    if (appObj.interviewSchedule.cancelReason) {
      appObj.interviewSchedule.cancelReason = htmlToPlainText(appObj.interviewSchedule.cancelReason);
    }
  }
  if (appObj.offerDetails) {
    if (appObj.offerDetails.salary) appObj.offerDetails.salary = htmlToPlainText(appObj.offerDetails.salary);
    if (appObj.offerDetails.onboardingDate) {
      appObj.offerDetails.onboardingDate = htmlToPlainText(appObj.offerDetails.onboardingDate);
    }
    if (appObj.offerDetails.note) appObj.offerDetails.note = htmlToPlainText(appObj.offerDetails.note);
  }

  res.render("pages/CV-details", {
    title: `Chi tiết CV - ${application.fullName}`,
    application: appObj,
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
      await deleteCV(application.cv.key);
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

const exportCvsCsv = async (req, res) => {
  const { filter } = buildManageCvFilter(req);

  const applications = await Application.find(filter)
    .sort({ createdAt: -1 })
    .limit(MAX_CSV_EXPORT_ROWS)
    .populate({ path: "jobId", select: "title" })
    .lean();

  const headers = [
    "Họ tên",
    "Email",
    "SĐT",
    "Vị trí ứng tuyển",
    "Trạng thái",
    "Đánh giá (Sao)",
    "Ngày nộp",
    "Thư giới thiệu",
  ];

  const rows = [headers.map(escapeCsvCell).join(",")];
  for (const app of applications) {
    const statusLabel = APPLICATION_STATUS_LABELS[app.status] || app.status || "";
    const ratingStr = app.rating ? `${app.rating}/5` : "";
    const submittedAt = app.createdAt ? formatVietnamDateTime(app.createdAt) : "";
    const row = [
      app.fullName || "",
      app.email || "",
      app.phone || "",
      app.jobId ? app.jobId.title : "",
      statusLabel,
      ratingStr,
      submittedAt,
      app.coverLetter || "",
    ];
    rows.push(row.map(escapeCsvCell).join(","));
  }

  const csvBody = `\uFEFF${rows.join("\r\n")}`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ung-vien-ats.csv"');
  res.setHeader("Cache-Control", "private, no-store");
  return res.send(csvBody);
};

module.exports = {
  renderManageCv,
  renderCvDetails,
  postDeleteCv,
  streamEmployerCvPdf,
  downloadEmployerInterviewIcs,
  exportCvsCsv,
  escapeCsvCell,
};
