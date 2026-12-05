// src/controllers/admin/adminCandidate.controller.js
const { ADMIN_ROLES } = require("../../config/constants");
const env = require("../../config/env");
const { isValidObjectId, getSafeBackRedirect } = require("../../utils/securityHelpers");
const adminCandidateService = require("../../services/adminCandidate.service");

const MAX_BULK_ACTION_IDS = 100;

function getAdminPath() {
  return env.ADMIN_PATH || "admin";
}

function getActor(req) {
  return { adminId: req.admin._id, ip: req.ip };
}

const renderList = async (req, res) => {
  const { page, keyword, status, sort } = req.query;
  const { candidates, pagination } = await adminCandidateService.listCandidates({
    page,
    keyword,
    status,
    sort,
  });

  res.render("admin/candidates/index", {
    title: "Quản lý Ứng viên - VN.ITJobs Admin",
    candidates,
    pagination,
    filter: {
      keyword: keyword || "",
      status: status || "",
      sort: sort || "",
    },
  });
};

const renderDetail = async (req, res) => {
  const adminPath = getAdminPath();
  const detail = await adminCandidateService.getCandidateDetail(req.params.id);
  if (!detail) {
    req.flash("error", "Không tìm thấy Ứng viên yêu cầu.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  res.render("admin/candidates/detail", {
    title: `Chi tiết Ứng viên: ${detail.candidate.fullName}`,
    candidate: detail.candidate,
    applications: detail.applications,
    auditLogs: detail.auditLogs,
  });
};

const renderCreate = (req, res) => {
  res.render("admin/candidates/create", {
    title: "Thêm mới Ứng viên - VN.ITJobs Admin",
    errors: {},
    old: {},
  });
};

const postCreate = async (req, res) => {
  const adminPath = getAdminPath();
  const { fullName, email, phone, status } = req.body;
  const cleanFullName = typeof fullName === "string" ? fullName.trim() : "";
  const cleanRawEmail = typeof email === "string" ? email.trim() : "";

  const errors = {};
  if (!cleanFullName) errors.fullName = "Họ tên không được để trống";
  if (!cleanRawEmail) errors.email = "Email không được để trống";

  if (Object.keys(errors).length > 0) {
    return res.status(400).render("admin/candidates/create", {
      title: "Thêm mới Ứng viên - VN.ITJobs Admin",
      errors,
      old: req.body,
    });
  }

  const created = await adminCandidateService.createCandidate(
    { fullName: cleanFullName, email: cleanRawEmail, phone, status },
    getActor(req)
  );
  if (created.duplicateEmail) {
    return res.status(400).render("admin/candidates/create", {
      title: "Thêm mới Ứng viên - VN.ITJobs Admin",
      errors: { email: "Email này đã được đăng ký" },
      old: req.body,
    });
  }

  req.flash(
    "success",
    `Tạo tài khoản Ứng viên thành công! Mật khẩu tạm (chỉ hiển thị một lần): ${created.tempPassword}`
  );
  res.redirect(`/${adminPath}/candidates/${created.candidate._id}`);
};

const renderEdit = async (req, res) => {
  const adminPath = getAdminPath();
  const candidate = await adminCandidateService.getCandidateLeanById(req.params.id);
  if (!candidate) {
    req.flash("error", "Không tìm thấy Ứng viên yêu cầu.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  res.render("admin/candidates/edit", {
    title: `Sửa thông tin: ${candidate.fullName}`,
    candidate,
    errors: {},
  });
};

const postEdit = async (req, res) => {
  const adminPath = getAdminPath();
  const result = await adminCandidateService.updateCandidate(req.params.id, req.body, getActor(req));
  if (result.notFound) {
    req.flash("error", "Không tìm thấy Ứng viên yêu cầu.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  if (result.invalidFullName) {
    return res.status(400).render("admin/candidates/edit", {
      title: `Sửa thông tin: ${result.candidate.fullName}`,
      candidate: { ...result.candidate.toObject(), ...req.body },
      errors: { fullName: "Họ tên không được để trống" },
    });
  }

  req.flash("success", "Cập nhật thông tin Ứng viên thành công!");
  res.redirect(`/${adminPath}/candidates/${result.candidate._id}`);
};

const postBan = async (req, res) => {
  const adminPath = getAdminPath();
  const cleanReason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
  if (!cleanReason) {
    req.flash("error", "Vui lòng nhập lý do khóa tài khoản bắt buộc.");
    return res.redirect(getSafeBackRedirect(req, `/${adminPath}/candidates`));
  }

  const candidate = await adminCandidateService.banCandidate(req.params.id, cleanReason, getActor(req));
  if (!candidate) {
    req.flash("error", "Không tìm thấy Ứng viên.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  req.flash("success", `Đã khóa tài khoản ứng viên ${candidate.fullName}.`);
  res.redirect(getSafeBackRedirect(req, `/${adminPath}/candidates/${candidate._id}`));
};

const postUnban = async (req, res) => {
  const adminPath = getAdminPath();
  const candidate = await adminCandidateService.unbanCandidate(req.params.id, getActor(req));
  if (!candidate) {
    req.flash("error", "Không tìm thấy Ứng viên hoặc tài khoản đã bị xóa mềm.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  req.flash("success", `Đã mở khóa tài khoản ứng viên ${candidate.fullName}.`);
  res.redirect(getSafeBackRedirect(req, `/${adminPath}/candidates/${candidate._id}`));
};

const postResetPassword = async (req, res) => {
  const adminPath = getAdminPath();
  const result = await adminCandidateService.resetCandidatePassword(req.params.id, getActor(req));
  if (!result) {
    req.flash("error", "Không tìm thấy Ứng viên.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  req.flash(
    "success",
    `Đặt lại mật khẩu thành công! Mật khẩu tạm mới (chỉ hiển thị một lần): ${result.tempPassword}`
  );
  res.redirect(getSafeBackRedirect(req, `/${adminPath}/candidates/${result.candidate._id}`));
};

const postSoftDelete = async (req, res) => {
  const adminPath = getAdminPath();
  const candidate = await adminCandidateService.softDeleteCandidate(req.params.id, getActor(req));
  if (!candidate) {
    req.flash("error", "Không tìm thấy Ứng viên.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  req.flash("success", `Đã xóa mềm tài khoản ứng viên ${candidate.fullName}.`);
  res.redirect(`/${adminPath}/candidates`);
};

const postRestore = async (req, res) => {
  const adminPath = getAdminPath();
  const candidate = await adminCandidateService.restoreCandidate(req.params.id, getActor(req));
  if (!candidate) {
    req.flash("error", "Không tìm thấy Ứng viên.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  req.flash("success", `Đã khôi phục tài khoản ứng viên ${candidate.fullName}.`);
  res.redirect(`/${adminPath}/candidates/${candidate._id}`);
};

const postHardDelete = async (req, res) => {
  const adminPath = getAdminPath();
  if (req.admin.role !== ADMIN_ROLES.SUPERADMIN) {
    req.flash("error", "Chỉ Superadmin mới có quyền thực hiện xóa vĩnh viễn.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  const candidate = await adminCandidateService.hardDeleteCandidate(req.params.id, getActor(req));
  if (!candidate) {
    req.flash("error", "Không tìm thấy Ứng viên.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  req.flash("success", `Đã xóa vĩnh viễn ứng viên ${candidate.fullName} cùng dữ liệu hồ sơ liên quan.`);
  res.redirect(`/${adminPath}/candidates`);
};

const postBulkAction = async (req, res) => {
  const adminPath = getAdminPath();
  const { action, ids } = req.body;
  const rawIds = Array.isArray(ids) ? ids : [ids].filter(Boolean);
  const targetIds = rawIds.filter(isValidObjectId);

  if (!targetIds.length) {
    req.flash("error", "Vui lòng chọn ít nhất một Ứng viên hợp lệ.");
    return res.redirect(`/${adminPath}/candidates`);
  }

  if (targetIds.length > MAX_BULK_ACTION_IDS) {
    req.flash("error", `Chỉ cho phép thao tác hàng loạt tối đa ${MAX_BULK_ACTION_IDS} Ứng viên mỗi lần.`);
    return res.redirect(`/${adminPath}/candidates`);
  }

  if (action === "ban") {
    const reason =
      typeof req.body.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Khóa hàng loạt bởi Quản trị viên";
    const count = await adminCandidateService.bulkBanCandidates(targetIds, reason, getActor(req));
    req.flash("success", `Đã khóa hàng loạt ${count} Ứng viên.`);
  }

  res.redirect(`/${adminPath}/candidates`);
};

module.exports = {
  renderList,
  renderDetail,
  renderCreate,
  postCreate,
  renderEdit,
  postEdit,
  postBan,
  postUnban,
  postResetPassword,
  postSoftDelete,
  postRestore,
  postHardDelete,
  postBulkAction,
};
