// src/controllers/admin/adminFeedback.controller.js
const { Feedback } = require("../../models");
const { logAdminAction } = require("../../services/audit.service");
const paginate = require("../../utils/pagination");
const env = require("../../config/env");
const { getSafeBackRedirect, isValidObjectId } = require("../../utils/securityHelpers");

const renderFeedbacks = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const { type, status } = req.query;

  const filter = {};
  if (type && ["bug", "rating", "suggestion", "contact", "job_report"].includes(type)) {
    filter.type = type;
  }
  if (status && ["new", "in_progress", "resolved", "closed"].includes(status)) {
    filter.status = status;
  }

  const [
    total,
    totalAllCount,
    countNew,
    countInProgress,
    countResolved,
    countBugs,
    countRatings,
    countContacts,
    countJobReports,
  ] = await Promise.all([
    Feedback.countDocuments(filter),
    Feedback.countDocuments({}),
    Feedback.countDocuments({ status: "new" }),
    Feedback.countDocuments({ status: "in_progress" }),
    Feedback.countDocuments({ status: "resolved" }),
    Feedback.countDocuments({ type: "bug" }),
    Feedback.countDocuments({ type: "rating" }),
    Feedback.countDocuments({ type: "contact" }),
    Feedback.countDocuments({ type: "job_report" }),
  ]);

  const pagination = paginate(total, page, 15);

  const feedbacks = await Feedback.find(filter)
    .populate("targetJobId", "title slug moderation employerId deletedAt")
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  res.render("admin/feedbacks/index", {
    title: "Quản lý Báo cáo sự cố & Đánh giá web - Admin VN.ITJobs",
    feedbacks,
    pagination,
    totalAllCount,
    filter: {
      type: type || "",
      status: status || "",
    },
    counts: {
      total,
      totalAllCount,
      countNew,
      countInProgress,
      countResolved,
      countBugs,
      countRatings,
      countContacts,
      countJobReports,
    },
  });
};

const postUpdateStatus = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const { id } = req.params;
  const { status, adminNote } = req.body;

  if (!isValidObjectId(id)) {
    req.flash("error", "Mã phản hồi không hợp lệ.");
    return res.redirect(`/${adminPath}/feedbacks`);
  }

  const feedback = await Feedback.findById(id);
  if (!feedback) {
    req.flash("error", "Không tìm thấy phản hồi.");
    return res.redirect(`/${adminPath}/feedbacks`);
  }

  const previousStatus = feedback.status;
  if (status && ["new", "in_progress", "resolved", "closed"].includes(status)) {
    feedback.status = status;
    if (status === "resolved") {
      feedback.resolvedAt = new Date();
    }
  }

  if (typeof adminNote === "string") {
    feedback.adminNote = adminNote.trim();
  }

  await feedback.save();
  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.feedback_update_status",
    targetType: "Feedback",
    targetId: feedback._id,
    meta: {
      previousStatus,
      status: feedback.status,
      hasAdminNote: Boolean(feedback.adminNote),
    },
    ip: req.ip,
  });

  req.flash("success", "Cập nhật trạng thái phản hồi thành công!");
  res.redirect(getSafeBackRedirect(req, `/${adminPath}/feedbacks`));
};

const postDeleteFeedback = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    req.flash("error", "Mã phản hồi không hợp lệ.");
    return res.redirect(`/${adminPath}/feedbacks`);
  }

  const deleted = await Feedback.findByIdAndDelete(id);
  if (!deleted) {
    req.flash("error", "Không tìm thấy phản hồi.");
    return res.redirect(`/${adminPath}/feedbacks`);
  }

  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.feedback_delete",
    targetType: "Feedback",
    targetId: deleted._id,
    meta: { type: deleted.type, status: deleted.status },
    ip: req.ip,
  });

  req.flash("success", "Đã xóa phản hồi / báo cáo sự cố thành công.");
  res.redirect(`/${adminPath}/feedbacks`);
};

module.exports = {
  renderFeedbacks,
  postUpdateStatus,
  postDeleteFeedback,
};
