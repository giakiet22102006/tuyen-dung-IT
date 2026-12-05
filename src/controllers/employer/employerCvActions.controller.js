// src/controllers/employer/employerCvActions.controller.js
const { Application } = require("../../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../../config/constants");
const { sendInterviewInvitationEmail, sendRejectionEmail } = require("../../services/mail.service");
const { draftInterviewInvitation, draftRejectionLetter } = require("../../services/ai.service");
const { createNotification } = require("../../services/notification.service");
const sanitizeHtml = require("../../utils/sanitizeHtml");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { safeUrl, getSafeBackRedirect, wantsJson, isValidObjectId } = require("../../utils/securityHelpers");
const {
  getActorIdentity,
  parseVietnamDateTime,
  formatVietnamDateTime,
  buildInterviewIcs,
} = require("./employerCvHelpers");

const INVITE_RESEND_COOLDOWN_MS = 60 * 1000;
const SCHEDULE_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_BULK_STATUS_IDS = 50;

// Ma trận chuyển trạng thái ATS hợp lệ — giữ nguyên luồng Kanban của HR nhưng khóa chặt trạng thái kết thúc (hired)
const ALLOWED_TRANSITIONS = Object.freeze({
  [APPLICATION_STATUS.PENDING]: new Set([
    APPLICATION_STATUS.PENDING,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.APPROVED]: new Set([
    APPLICATION_STATUS.PENDING,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.INTERVIEWING]: new Set([
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.OFFERED]: new Set([
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.REJECTED]: new Set([
    APPLICATION_STATUS.PENDING,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.HIRED]: new Set([APPLICATION_STATUS.HIRED]),
});

async function dispatchRejectionEmail(previousApp, { reason, note, sendEmail }, actor) {
  const shouldSendEmail = sendEmail === "true" || sendEmail === "on" || sendEmail === true;
  if (!shouldSendEmail || !previousApp.email) return;

  try {
    await sendRejectionEmail({
      toEmail: previousApp.email,
      candidateName: previousApp.fullName,
      companyName: actor.companyName,
      jobTitle: previousApp.jobId ? previousApp.jobId.title : "Vị trí tuyển dụng",
      reason,
      note,
      replyTo: actor.email,
    });
  } catch (err) {
    logger.error({ err }, "Lỗi khi gửi email từ chối");
  }
}

function parseSchedulePayload(body, reqUser, actor) {
  const dateStr = body.scheduledDate || body.interviewDate;
  const timeStr = body.scheduledTime || body.interviewTime;
  if (!dateStr || !timeStr) {
    return { error: "Vui lòng chọn ngày và giờ phỏng vấn." };
  }

  const scheduledAt = parseVietnamDateTime(dateStr, timeStr);
  if (!scheduledAt) {
    return { error: "Ngày (YYYY-MM-DD) hoặc giờ phỏng vấn (HH:mm) không hợp lệ." };
  }

  // Không cho đặt lịch ở quá khứ (cho phép trễ 5 phút do độ trễ thao tác)
  if (scheduledAt.getTime() < Date.now() - 5 * 60 * 1000) {
    return { error: "Không thể đặt lịch phỏng vấn ở thời điểm đã qua." };
  }

  const {
    durationMinutes,
    locationType,
    meetingLink,
    locationAddress,
    interviewers,
    notes,
    emailSubject,
    emailContent,
  } = body;
  const parsedDuration = parseInt(durationMinutes, 10);
  const duration = Number.isInteger(parsedDuration) && parsedDuration >= 15 && parsedDuration <= 480 ? parsedDuration : 60;
  const isOnline = locationType === "online";
  // Phỏng vấn Offline: xóa sạch meetingLink cũ để không gửi nhầm link phòng họp
  const cleanMeetingLink = isOnline ? safeUrl(typeof meetingLink === "string" ? meetingLink.trim() : "") : "";
  const cleanAddress = !isOnline && typeof locationAddress === "string" ? locationAddress.trim().slice(0, 300) : "";
  const finalLocation = isOnline
    ? (cleanMeetingLink ? `Google Meet / Zoom: ${cleanMeetingLink}` : "Online Meeting")
    : (cleanAddress || reqUser.address || "Văn phòng công ty");
  const cleanEmailSubject = typeof emailSubject === "string" ? emailSubject.trim().slice(0, 300) : "";
  const cleanEmailContent =
    typeof emailContent === "string" && emailContent.trim()
      ? sanitizeHtml(emailContent.trim().slice(0, 5000))
      : "";

  return {
    scheduledAt,
    duration,
    isOnline,
    finalLocation,
    scheduleRecord: {
      scheduledAt,
      durationMinutes: duration,
      locationType: isOnline ? "online" : "offline",
      meetingLink: cleanMeetingLink,
      locationAddress: isOnline ? "" : (cleanAddress || reqUser.address || ""),
      interviewers: typeof interviewers === "string" && interviewers.trim() ? interviewers.trim().slice(0, 300) : actor.name,
      notes: typeof notes === "string" ? notes.trim().slice(0, 2000) : "",
      emailSubject: cleanEmailSubject,
      emailContent: cleanEmailContent,
      status: "pending",
      candidateResponse: { status: "", note: "", respondedAt: null },
    },
  };
}

async function dispatchInterviewScheduleNotifications(application, scheduleMeta, actor, contactPhone) {
  const { scheduledAt, duration, isOnline, finalLocation } = scheduleMeta;
  const jobTitle = application.jobId ? application.jobId.title : "Vị trí tuyển dụng";
  const icsString = buildInterviewIcs(application, actor);
  const timeLabel = formatVietnamDateTime(scheduledAt);
  const notesText = application.interviewSchedule.notes;
  const customSubject = application.interviewSchedule.emailSubject;
  const customContent = application.interviewSchedule.emailContent;
  const defaultContent = `Kính mời bạn tham gia buổi phỏng vấn được xếp lịch cụ thể như sau:\n- Thời gian: ${timeLabel} (giờ Việt Nam)\n- Thời lượng dự kiến: ${duration} phút\n- Hình thức: ${isOnline ? "Phỏng vấn Online" : "Trực tiếp tại văn phòng"}\n- Địa điểm / Đường dẫn: ${finalLocation}\n- Người phỏng vấn: ${application.interviewSchedule.interviewers}\n- Ghi chú: ${notesText || "Không có"}\n\nFile lịch đính kèm có thể được thêm trực tiếp vào Google Calendar hoặc Outlook của bạn. Vui lòng xác nhận tham gia trên hệ thống!`;

  try {
    await sendInterviewInvitationEmail({
      toEmail: application.email,
      candidateName: application.fullName,
      companyName: actor.companyName,
      jobTitle,
      subject: customSubject || `[Lịch Phỏng Vấn] ${jobTitle} - ${actor.companyName}`,
      content: customContent || defaultContent,
      interviewDate: `${timeLabel} (${duration} phút)`,
      location: finalLocation,
      replyTo: actor.email,
      contactPhone,
      icsContent: icsString,
    });
  } catch (err) {
    logger.error({ err }, "Lỗi gửi email lịch phỏng vấn");
  }

  createNotification({
    recipientId: application.candidateId,
    recipientType: "candidate",
    title: "Lịch phỏng vấn mới được thiết lập!",
    message: `${actor.companyName} đã lên lịch phỏng vấn lúc ${timeLabel}. Hãy bấm vào để xác nhận tham gia!`,
    link: "/candidate/applied-jobs",
    type: "interview_schedule",
  }).catch(() => {});
}

const postCvStatus = async (req, res) => {
  const { status, rejectionReason, rejectionNote, sendEmail } = req.body || {};
  const isJsonReq = Boolean(req.xhr || req.headers.accept?.includes("application/json"));

  if (!Object.values(APPLICATION_STATUS).includes(status)) {
    if (isJsonReq) {
      return res.status(400).json({ success: false, message: "Trạng thái tuyển dụng không hợp lệ." });
    }
    req.flash("error", "Trạng thái duyệt không hợp lệ.");
    return res.redirect(getSafeBackRedirect(req, "/employer/cvs"));
  }

  const allowedFromStatuses = Object.entries(ALLOWED_TRANSITIONS)
    .filter(([, allowedSet]) => allowedSet.has(status))
    .map(([fromStatus]) => fromStatus);

  const now = new Date();
  const updateFields = { status, reviewedAt: now };
  if (status === APPLICATION_STATUS.REJECTED) {
    updateFields.rejectionReason =
      typeof rejectionReason === "string" && rejectionReason.trim()
        ? rejectionReason.trim().slice(0, 500)
        : "Chưa phù hợp với yêu cầu vị trí tại thời điểm này";
    updateFields.rejectionNote =
      typeof rejectionNote === "string" && rejectionNote.trim()
        ? sanitizeHtml(rejectionNote.trim().slice(0, 5000))
        : "";
    updateFields.rejectedAt = now;
  } else {
    updateFields.rejectionReason = "";
    updateFields.rejectionNote = "";
    updateFields.rejectedAt = null;
  }

  // Cập nhật nguyên tử với { new: false } để bắt chính xác trạng thái trước khi cập nhật,
  // chống race condition gửi trùng email từ chối khi 2 request cùng chuyển sang REJECTED song song.
  const previousApp = await Application.findOneAndUpdate(
    {
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
      status: { $in: allowedFromStatuses },
    },
    { $set: updateFields },
    { new: false }
  ).populate("jobId", "title slug");

  if (!previousApp) {
    const existing = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    })
      .select("_id status")
      .lean();

    if (!existing) {
      if (isJsonReq) {
        return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ CV yêu cầu." });
      }
      req.flash("error", "Không tìm thấy hồ sơ CV yêu cầu.");
      return res.redirect("/employer/cvs");
    }

    const msg =
      existing.status === APPLICATION_STATUS.HIRED
        ? "Hồ sơ đã ở trạng thái Đã tuyển (hired) nên không thể chuyển sang trạng thái khác."
        : "Không thể chuyển đổi trạng thái hồ sơ theo bước này.";
    if (wantsJson(req) || isJsonReq) {
      return res.status(400).json({ success: false, message: msg });
    }
    req.flash("error", msg);
    return res.redirect(getSafeBackRedirect(req, `/employer/cvs/${existing._id}`));
  }

  const actor = getActorIdentity(req);
  const previousStatus = previousApp.status;

  if (status === APPLICATION_STATUS.REJECTED && previousStatus !== APPLICATION_STATUS.REJECTED) {
    await dispatchRejectionEmail(
      previousApp,
      { reason: updateFields.rejectionReason, note: updateFields.rejectionNote, sendEmail },
      actor
    );
  }

  const statusLabel = APPLICATION_STATUS_LABELS[status] || status;

  // Thông báo chuông cho ứng viên khi hồ sơ chuyển vòng (chạy nền, không chặn response)
  if (previousApp.candidateId && previousStatus !== status) {
    createNotification({
      recipientId: previousApp.candidateId,
      recipientType: "candidate",
      title: `Hồ sơ ứng tuyển được cập nhật: ${statusLabel}`,
      message: `${actor.companyName} đã chuyển hồ sơ của bạn cho vị trí "${previousApp.jobId ? previousApp.jobId.title : "Vị trí tuyển dụng"}" sang vòng: ${statusLabel}.`,
      link: "/candidate/applied-jobs",
      type: "status_change",
    }).catch(() => {});
  }

  if (wantsJson(req)) {
    return res.json({
      success: true,
      status,
      statusLabel,
      message: `Đã chuyển ứng viên sang vòng: ${statusLabel}.`,
    });
  }

  req.flash("success", `Cập nhật trạng thái hồ sơ thành công: ${statusLabel}.`);
  res.redirect(getSafeBackRedirect(req, `/employer/cvs/${previousApp._id}`));
};

const postSendInterviewInvite = async (req, res) => {
  const { subject, content, interviewDate, location } = req.body || {};

  if (typeof content !== "string" || !content.trim()) {
    const existing = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    })
      .select("_id status")
      .lean();

    if (!existing) {
      req.flash("error", "Không tìm thấy hồ sơ CV yêu cầu.");
      return res.redirect("/employer/cvs");
    }
    if (
      existing.status === APPLICATION_STATUS.HIRED ||
      existing.status === APPLICATION_STATUS.REJECTED
    ) {
      req.flash("error", "Không thể gửi thư mời phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối.");
      return res.redirect(`/employer/cvs/${existing._id}`);
    }
    req.flash("error", "Nội dung thư mời phỏng vấn không được để trống.");
    return res.redirect(`/employer/cvs/${existing._id}`);
  }

  const now = new Date();
  const cutoff = new Date(now.getTime() - INVITE_RESEND_COOLDOWN_MS);
  const actor = getActorIdentity(req);
  const cleanSubject = typeof subject === "string" && subject.trim() ? subject.trim().slice(0, 300) : "";
  const invitationPayload = {
    sentAt: now,
    subject: cleanSubject,
    content: sanitizeHtml(content.trim()),
    employerEmail: actor.email,
    employerPhone: req.user.phone || "",
    interviewDate: typeof interviewDate === "string" ? interviewDate.trim().slice(0, 200) : "",
    location: typeof location === "string" ? location.trim().slice(0, 300) : "",
  };

  // Chiếm quyền gửi nguyên tử kèm điều kiện cooldown 60s & khóa trạng thái hired/rejected trước khi gọi SMTP
  const application = await Application.findOneAndUpdate(
    {
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
      status: { $nin: [APPLICATION_STATUS.HIRED, APPLICATION_STATUS.REJECTED] },
      $or: [
        { "interviewInvitation.sentAt": { $exists: false } },
        { "interviewInvitation.sentAt": null },
        { "interviewInvitation.sentAt": { $lte: cutoff } },
      ],
    },
    { $set: { interviewInvitation: invitationPayload } },
    { new: true }
  ).populate("jobId", "title slug");

  if (!application) {
    const existing = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    })
      .select("_id status")
      .lean();

    if (!existing) {
      req.flash("error", "Không tìm thấy hồ sơ CV yêu cầu.");
      return res.redirect("/employer/cvs");
    }
    if (
      existing.status === APPLICATION_STATUS.HIRED ||
      existing.status === APPLICATION_STATUS.REJECTED
    ) {
      req.flash("error", "Không thể gửi thư mời phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối.");
      return res.redirect(`/employer/cvs/${existing._id}`);
    }
    req.flash("error", "Bạn vừa gửi thư mời phỏng vấn cho hồ sơ này. Vui lòng đợi ít nhất 60 giây trước khi gửi lại.");
    return res.redirect(`/employer/cvs/${existing._id}`);
  }

  const finalSubject =
    cleanSubject || `[Thư Mời Phỏng Vấn] ${application.jobId ? application.jobId.title : ""}`;
  const postUpdate = {};
  if (!cleanSubject) {
    postUpdate["interviewInvitation.subject"] = finalSubject;
  }
  if (application.status === APPLICATION_STATUS.PENDING) {
    postUpdate.status = APPLICATION_STATUS.APPROVED;
    postUpdate.reviewedAt = now;
  }
  if (Object.keys(postUpdate).length > 0) {
    await Application.updateOne({ _id: application._id }, { $set: postUpdate });
  }

  try {
    await sendInterviewInvitationEmail({
      toEmail: application.email,
      candidateName: application.fullName,
      companyName: actor.companyName,
      jobTitle: application.jobId ? application.jobId.title : "Vị trí tuyển dụng",
      subject: finalSubject,
      content: invitationPayload.content,
      interviewDate: invitationPayload.interviewDate,
      location: invitationPayload.location,
      replyTo: actor.email,
      contactPhone: req.user.phone,
    });
  } catch (err) {
    logger.error({ err }, "Lỗi khi gửi email thư mời");
  }

  req.flash("success", `Đã gửi thư mời phỏng vấn thành công đến ứng viên (${application.email})!`);
  res.redirect(`/employer/cvs/${application._id}`);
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
    const msg = env.NODE_ENV === "production" ? "Lỗi tạo thư mời bằng AI. Vui lòng thử lại." : "Lỗi tạo thư mời bằng AI: " + err.message;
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
    const msg = env.NODE_ENV === "production" ? "Lỗi tạo lời nhắn từ chối. Vui lòng thử lại." : "Lỗi tạo lời nhắn từ chối: " + err.message;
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
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: "Nội dung ghi chú không được để trống." });
    }
    req.flash("error", "Nội dung ghi chú không được để trống.");
    return res.redirect(`/employer/cvs/${req.params.id}`);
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
      const capMsg = "Hồ sơ đã đạt giới hạn tối đa 100 ghi chú nội bộ.";
      if (wantsJson(req)) {
        return res.status(400).json({ success: false, message: capMsg });
      }
      req.flash("error", capMsg);
      return res.redirect(`/employer/cvs/${req.params.id}`);
    }
    if (wantsJson(req)) {
      return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ CV." });
    }
    req.flash("error", "Không tìm thấy hồ sơ CV.");
    return res.redirect("/employer/cvs");
  }

  if (wantsJson(req)) {
    return res.json({ success: true, message: "Đã thêm ghi chú nội bộ.", note: newNote });
  }

  req.flash("success", "Đã thêm ghi chú nội bộ thành công.");
  res.redirect(`/employer/cvs/${application._id}`);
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
  const actor = getActorIdentity(req);
  const parsed = parseSchedulePayload(req.body || {}, req.user, actor);

  if (parsed.error) {
    const existing = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    })
      .select("_id status")
      .lean();

    if (!existing) {
      req.flash("error", "Không tìm thấy hồ sơ ứng viên.");
      return res.redirect("/employer/cvs");
    }
    if (
      existing.status === APPLICATION_STATUS.HIRED ||
      existing.status === APPLICATION_STATUS.REJECTED
    ) {
      req.flash("error", "Không thể lên lịch phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối.");
      return res.redirect(`/employer/cvs/${existing._id}`);
    }
    req.flash("error", parsed.error);
    return res.redirect(`/employer/cvs/${existing._id}`);
  }

  const now = new Date();
  const cutoff = new Date(now.getTime() - SCHEDULE_RESEND_COOLDOWN_MS);
  const scheduleRecord = {
    ...parsed.scheduleRecord,
    sentAt: now,
  };

  // Chiếm quyền đặt lịch nguyên tử kèm cooldown 60s & khóa trạng thái hired/rejected trước khi gửi email/thông báo
  const application = await Application.findOneAndUpdate(
    {
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
      status: { $nin: [APPLICATION_STATUS.HIRED, APPLICATION_STATUS.REJECTED] },
      $or: [
        { "interviewSchedule.sentAt": { $exists: false } },
        { "interviewSchedule.sentAt": null },
        { "interviewSchedule.sentAt": { $lte: cutoff } },
      ],
    },
    {
      $set: {
        interviewSchedule: scheduleRecord,
        status: APPLICATION_STATUS.INTERVIEWING,
        reviewedAt: now,
        rejectionReason: "",
        rejectionNote: "",
        rejectedAt: null,
      },
    },
    { new: true }
  ).populate("jobId", "title slug");

  if (!application) {
    const existing = await Application.findOne({
      _id: req.params.id,
      employerId: req.user._id,
      hiddenByEmployer: false,
    })
      .select("_id status")
      .lean();

    if (!existing) {
      req.flash("error", "Không tìm thấy hồ sơ ứng viên.");
      return res.redirect("/employer/cvs");
    }
    if (
      existing.status === APPLICATION_STATUS.HIRED ||
      existing.status === APPLICATION_STATUS.REJECTED
    ) {
      req.flash("error", "Không thể lên lịch phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối.");
      return res.redirect(`/employer/cvs/${existing._id}`);
    }
    req.flash("error", "Bạn vừa lên lịch phỏng vấn cho hồ sơ này. Vui lòng đợi ít nhất 60 giây trước khi gửi lại.");
    return res.redirect(`/employer/cvs/${existing._id}`);
  }

  await dispatchInterviewScheduleNotifications(application, parsed, actor, req.user.phone);

  req.flash("success", `Đã lên lịch phỏng vấn và gửi file sự kiện Calendar tới ứng viên (${application.email})!`);
  res.redirect(`/employer/cvs/${application._id}`);
};

function parseBulkApplicationIds(rawIds) {
  let rawList = [];
  if (Array.isArray(rawIds)) {
    rawList = rawIds;
  } else if (typeof rawIds === "string") {
    rawList = rawIds.split(",");
  }

  const uniqueValidIds = [];
  const seen = new Set();
  for (const item of rawList) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed) || !isValidObjectId(trimmed)) continue;
    seen.add(trimmed);
    uniqueValidIds.push(trimmed);
    if (uniqueValidIds.length >= MAX_BULK_STATUS_IDS) break;
  }
  return uniqueValidIds;
}

const postBulkCvStatus = async (req, res) => {
  const { applicationIds, status } = req.body || {};
  const isJson = wantsJson(req);

  if (!Object.values(APPLICATION_STATUS).includes(status)) {
    const msg = "Trạng thái tuyển dụng không hợp lệ.";
    if (isJson) return res.status(400).json({ success: false, message: msg });
    req.flash("error", msg);
    return res.redirect(getSafeBackRedirect(req, "/employer/cvs"));
  }

  const validIds = parseBulkApplicationIds(applicationIds);
  if (validIds.length === 0) {
    const msg = "Vui lòng chọn ít nhất 1 hồ sơ ứng viên hợp lệ.";
    if (isJson) return res.status(400).json({ success: false, message: msg });
    req.flash("error", msg);
    return res.redirect(getSafeBackRedirect(req, "/employer/cvs"));
  }

  const applications = await Application.find({
    _id: { $in: validIds },
    employerId: req.user._id,
    hiddenByEmployer: false,
  }).populate("jobId", "title slug");

  const actor = getActorIdentity(req);
  const now = new Date();
  const statusLabel = APPLICATION_STATUS_LABELS[status] || status;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const app of applications) {
    const allowedNext = ALLOWED_TRANSITIONS[app.status];
    if (!allowedNext || !allowedNext.has(status)) {
      skippedCount += 1;
      continue;
    }

    const previousStatus = app.status;
    app.status = status;
    app.reviewedAt = now;
    app.viewed = true;
    if (status === APPLICATION_STATUS.REJECTED) {
      if (!app.rejectionReason) {
        app.rejectionReason = "Chưa phù hợp với yêu cầu vị trí tại thời điểm này";
      }
      app.rejectedAt = now;
    } else {
      app.rejectionReason = "";
      app.rejectionNote = "";
      app.rejectedAt = null;
    }

    await app.save();
    updatedCount += 1;

    if (app.candidateId && previousStatus !== status) {
      createNotification({
        recipientId: app.candidateId,
        recipientType: "candidate",
        title: `Hồ sơ ứng tuyển được cập nhật: ${statusLabel}`,
        message: `${actor.companyName} đã chuyển hồ sơ của bạn cho vị trí "${app.jobId ? app.jobId.title : "Vị trí tuyển dụng"}" sang vòng: ${statusLabel}.`,
        link: "/candidate/applied-jobs",
        type: "status_change",
      }).catch(() => {});
    }
  }

  const message =
    skippedCount > 0
      ? `Đã cập nhật ${updatedCount} hồ sơ sang "${statusLabel}" (bỏ qua ${skippedCount} hồ sơ không thể chuyển trạng thái).`
      : `Đã cập nhật ${updatedCount} hồ sơ sang "${statusLabel}".`;

  if (isJson) {
    return res.json({ success: true, updatedCount, skippedCount, message });
  }

  req.flash("success", message);
  return res.redirect(getSafeBackRedirect(req, "/employer/cvs"));
};

module.exports = {
  postCvStatus,
  postBulkCvStatus,
  postSendInterviewInvite,
  postAiDraftInterviewInvite,
  postAiDraftRejection,
  postAddInternalNote,
  postUpdateRating,
  postScheduleInterview,
};
