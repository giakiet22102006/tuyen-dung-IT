// src/controllers/candidate/candidateApplication.controller.js
const { Application } = require("../../models");
const { APPLICATION_STATUS } = require("../../config/constants");
const { ensureCVBuffer, setPdfInlineHeaders, deleteCV } = require("../../services/storage.service");
const { generateIcsEvent } = require("../../utils/calendar");
const paginate = require("../../utils/pagination");
const { htmlToPlainText, isValidObjectId } = require("../../utils/securityHelpers");
const { runBackgroundTask } = require("../../utils/serverlessTask");

const renderAppliedJobs = async (req, res) => {
  const page = req.query.page || 1;
  const filter = {
    candidateId: req.user._id,
    hiddenByCandidate: false,
  };

  const total = await Application.countDocuments(filter);
  const pagination = paginate(total, page, 9);

  const rawApplications = await Application.find(filter)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .populate({
      path: "jobId",
      select: "title slug salaryMin salaryMax position workingForm city address deletedAt",
    })
    .populate({
      path: "employerId",
      select: "companyName slug logo email phone",
    })
    .lean();

  const applications = rawApplications.map((app) => ({
    ...app,
    rejectionReason: htmlToPlainText(app.rejectionReason),
    rejectionNote: htmlToPlainText(app.rejectionNote),
    interviewInvitation: app.interviewInvitation
      ? {
          ...app.interviewInvitation,
          subject: htmlToPlainText(app.interviewInvitation.subject),
          content: htmlToPlainText(app.interviewInvitation.content),
        }
      : app.interviewInvitation,
    interviewSchedule: app.interviewSchedule
      ? {
          ...app.interviewSchedule,
          notes: htmlToPlainText(app.interviewSchedule.notes),
          emailSubject: htmlToPlainText(app.interviewSchedule.emailSubject),
          emailContent: htmlToPlainText(app.interviewSchedule.emailContent),
        }
      : app.interviewSchedule,
  }));

  res.render("pages/applied-jobs", {
    title: "Quản lý CV đã gửi (Ứng viên)",
    applications,
    pagination,
  });
};

const postWithdrawApplication = async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    req.flash("error", "Không tìm thấy hồ sơ ứng tuyển.");
    return res.redirect("/candidate/applied-jobs");
  }

  // Xóa nguyên tử chỉ khi status === pending để chặn race condition (TOCTOU) khi HR vừa chuyển trạng thái
  const deleted = await Application.findOneAndDelete({
    _id: req.params.id,
    candidateId: req.user._id,
    hiddenByCandidate: false,
    status: APPLICATION_STATUS.PENDING,
  });

  if (!deleted) {
    const existing = await Application.findOne({
      _id: req.params.id,
      candidateId: req.user._id,
      hiddenByCandidate: false,
    })
      .select("status")
      .lean();

    if (existing) {
      req.flash("error", "Hồ sơ đã được nhà tuyển dụng xem xét, bạn không thể rút vào lúc này.");
    } else {
      req.flash("error", "Không tìm thấy hồ sơ ứng tuyển.");
    }
    return res.redirect("/candidate/applied-jobs");
  }

  if (deleted.cv && deleted.cv.key) {
    const cvKey = deleted.cv.key;
    await runBackgroundTask(() => deleteCV(cvKey), "delete_withdrawn_application_cv");
  }

  req.flash("success", "Đã rút hồ sơ ứng tuyển thành công. Bạn có thể nộp lại CV mới nếu cần.");
  res.redirect("/candidate/applied-jobs");
};

const streamCandidateCv = async (req, res) => {
  const application = await Application.findOne({
    _id: req.params.id,
    candidateId: req.user._id,
    hiddenByCandidate: false,
  }).lean();

  if (!application || !application.cv || !application.cv.key) {
    return res.status(404).send("Không tìm thấy file CV.");
  }

  const pdfBuffer = await ensureCVBuffer(application.cv.key);
  if (!pdfBuffer) {
    return res.status(404).send("File CV không tồn tại trên hệ thống lưu trữ.");
  }

  setPdfInlineHeaders(res, application.cv.originalName || "CV.pdf");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(pdfBuffer);
};

function formatInterviewLocation(schedule) {
  if (schedule.locationType === "online") {
    return schedule.meetingLink || "Phỏng vấn trực tuyến (Online)";
  }
  return schedule.locationAddress || "Văn phòng công ty";
}

function buildInterviewDescription(schedule, jobTitle, companyName, durationMinutes) {
  const vnTimeStr = new Date(schedule.scheduledAt).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const lines = [
    `Phỏng vấn vị trí ${jobTitle} tại ${companyName}.`,
    `Thời gian (Giờ Việt Nam): ${vnTimeStr} (${durationMinutes} phút).`,
  ];
  if (schedule.interviewers) lines.push(`Người phỏng vấn: ${schedule.interviewers}`);
  if (schedule.notes) lines.push(`Ghi chú: ${htmlToPlainText(schedule.notes)}`);
  return lines.join("\n");
}

function buildInterviewIcsPayload(application, reqUser) {
  const schedule = application.interviewSchedule;
  const jobTitle = application.jobId?.title || "Vị trí IT";
  const companyName = application.employerId?.companyName || "Nhà tuyển dụng";
  const durationMinutes = schedule.durationMinutes || 60;
  const isOnline = schedule.locationType === "online";

  return {
    title: `Phỏng vấn: ${jobTitle} - ${companyName}`,
    description: buildInterviewDescription(schedule, jobTitle, companyName, durationMinutes),
    location: formatInterviewLocation(schedule),
    startDate: schedule.scheduledAt,
    durationMinutes,
    organizerName: companyName,
    organizerEmail: application.employerId?.email || "recruitment@vn-itjobs.com",
    attendeeName: application.fullName || reqUser.fullName || "Ứng viên",
    attendeeEmail: application.email || reqUser.email || "",
    meetingUrl: isOnline ? schedule.meetingLink : "",
  };
}

const downloadInterviewIcs = async (req, res) => {
  const application = await Application.findOne({
    _id: req.params.id,
    candidateId: req.user._id,
    hiddenByCandidate: false,
  })
    .populate("jobId", "title")
    .populate("employerId", "companyName email")
    .lean();

  if (!application?.interviewSchedule?.scheduledAt) {
    return res.status(404).send("Không tìm thấy lịch phỏng vấn.");
  }

  const icsContent = generateIcsEvent(buildInterviewIcsPayload(application, req.user));

  res.set({
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": `attachment; filename="interview-${application._id}.ics"`,
    "Cache-Control": "private, no-store",
  });
  return res.send(icsContent);
};

const INTERVIEW_SCHEDULE_STATUS_MAP = {
  confirmed: "confirmed",
  rescheduled: "rescheduled",
  declined: "cancelled",
};

const INTERVIEW_ACTION_TEXT_MAP = {
  confirmed: "đã XÁC NHẬN tham gia",
  rescheduled: "đã ĐỀ NGHỊ ĐỔI LỊCH",
  declined: "đã TỪ CHỐI lịch",
};

const INTERVIEW_FLASH_MAP = {
  confirmed: "Đã xác nhận tham gia phỏng vấn thành công!",
  rescheduled: "Đã gửi đề xuất dời lịch phỏng vấn đến nhà tuyển dụng!",
  declined: "Đã gửi thông báo từ chối lịch phỏng vấn đến nhà tuyển dụng.",
};

function isDuplicateInterviewResponse(prevResponse, responseStatus) {
  if (!prevResponse || prevResponse.status !== responseStatus || !prevResponse.respondedAt) {
    return false;
  }
  const prevRespondedAtMs = new Date(prevResponse.respondedAt).getTime();
  return Boolean(prevRespondedAtMs && Date.now() - prevRespondedAtMs < 60 * 1000);
}

async function notifyEmployerInterviewResponse(application, responseStatus, cleanNote) {
  if (!application.employerId?._id) return;
  const { createNotification } = require("../../services/notification.service");
  const actionText = INTERVIEW_ACTION_TEXT_MAP[responseStatus];
  const jobTitle = application.jobId?.title || "việc làm";
  const noteSuffix = cleanNote ? `Ghi chú: ${cleanNote}` : "";

  await runBackgroundTask(
    () =>
      createNotification({
        recipientId: application.employerId._id,
        recipientType: "employer",
        title: `Ứng viên ${actionText} phỏng vấn`,
        message: `Ứng viên ${application.fullName} ${actionText} phỏng vấn vị trí "${jobTitle}". ${noteSuffix}`,
        link: `/employer/cvs/${application._id}`,
        type: "interview_response",
      }),
    "notify_employer_interview_response"
  );
}

const postRespondInterview = async (req, res) => {
  const { responseStatus, note } = req.body;
  if (!INTERVIEW_SCHEDULE_STATUS_MAP[responseStatus]) {
    req.flash("error", "Trạng thái phản hồi không hợp lệ.");
    return res.redirect("/candidate/applied-jobs");
  }

  const application = await Application.findOne({
    _id: req.params.id,
    candidateId: req.user._id,
    hiddenByCandidate: false,
    hiddenByEmployer: false,
    status: APPLICATION_STATUS.INTERVIEWING,
  })
    .populate("jobId", "title")
    .populate("employerId", "companyName");

  if (!application?.interviewSchedule?.scheduledAt) {
    req.flash("error", "Hồ sơ hiện không ở vòng phỏng vấn hoặc lịch phỏng vấn không còn hiệu lực.");
    return res.redirect("/candidate/applied-jobs");
  }

  const isDuplicateRecentResponse = isDuplicateInterviewResponse(
    application.interviewSchedule.candidateResponse,
    responseStatus
  );
  const cleanNote = note ? String(note).trim().slice(0, 1000) : "";

  application.interviewSchedule.candidateResponse = {
    status: responseStatus,
    note: cleanNote,
    respondedAt: new Date(),
  };
  application.interviewSchedule.status = INTERVIEW_SCHEDULE_STATUS_MAP[responseStatus];
  await application.save();

  // Bắn thông báo In-App cho Nhà tuyển dụng (bỏ qua nếu ứng viên gửi lặp cùng phản hồi trong vòng 60s)
  if (!isDuplicateRecentResponse) {
    await notifyEmployerInterviewResponse(application, responseStatus, cleanNote);
  }

  req.flash("success", INTERVIEW_FLASH_MAP[responseStatus]);
  res.redirect("/candidate/applied-jobs");
};

module.exports = {
  renderAppliedJobs,
  postWithdrawApplication,
  streamCandidateCv,
  downloadInterviewIcs,
  postRespondInterview,
  htmlToPlainText,
};
