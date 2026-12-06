// src/controllers/admin/adminEmployer.controller.js
const { CITIES, ADMIN_ROLES, JOB_MODERATION } = require("../../config/constants");
const env = require("../../config/env");
const { isValidObjectId, getSafeBackRedirect } = require("../../utils/securityHelpers");
const adminEmployerService = require("../../services/adminEmployer.service");

const MAX_BULK_ACTION_IDS = 100;

function getAdminPath() {
  return env.ADMIN_PATH || "admin";
}

function getActor(req) {
  return { adminId: req.admin._id, ip: req.ip };
}

function redirectNotFound(req, res, message = "Không tìm thấy Nhà tuyển dụng.") {
  req.flash("error", message);
  return res.redirect(`/${getAdminPath()}/employers`);
}

const renderList = async (req, res) => {
  const { page, keyword, status, city, sort } = req.query;
  const { employers, pagination } = await adminEmployerService.listEmployers({
    page,
    keyword,
    status,
    city,
    sort,
  });

  res.render("admin/employers/index", {
    title: "Quản lý Nhà tuyển dụng - VN.ITJobs Admin",
    employers,
    pagination,
    cities: CITIES,
    filter: {
      keyword: keyword || "",
      status: status || "",
      city: city || "",
      sort: sort || "",
    },
  });
};

const renderDetail = async (req, res) => {
  const detail = await adminEmployerService.getEmployerDetail(req.params.id);
  if (!detail) return redirectNotFound(req, res, "Không tìm thấy Nhà tuyển dụng yêu cầu.");

  res.render("admin/employers/detail", {
    title: `Chi tiết NTD: ${detail.employer.companyName}`,
    employer: detail.employer,
    jobs: detail.jobs,
    applicationCount: detail.applicationCount,
    auditLogs: detail.auditLogs,
  });
};

const renderCreate = (req, res) => {
  res.render("admin/employers/create", {
    title: "Thêm mới Nhà tuyển dụng - VN.ITJobs Admin",
    cities: CITIES,
    errors: {},
    old: {},
  });
};

const postCreate = async (req, res) => {
  const adminPath = getAdminPath();
  const { companyName, email, city, address, phone, companyModel, status } = req.body;
  const cleanCompanyName = typeof companyName === "string" ? companyName.trim() : "";
  const cleanRawEmail = typeof email === "string" ? email.trim() : "";

  const errors = {};
  if (!cleanCompanyName) errors.companyName = "Tên công ty không được để trống";
  if (!cleanRawEmail) errors.email = "Email không được để trống";

  if (Object.keys(errors).length > 0) {
    return res.status(400).render("admin/employers/create", {
      title: "Thêm mới Nhà tuyển dụng - VN.ITJobs Admin",
      cities: CITIES,
      errors,
      old: req.body,
    });
  }

  const created = await adminEmployerService.createEmployer(
    { companyName: cleanCompanyName, email: cleanRawEmail, city, address, phone, companyModel, status },
    getActor(req)
  );
  if (created.duplicateEmail) {
    return res.status(400).render("admin/employers/create", {
      title: "Thêm mới Nhà tuyển dụng - VN.ITJobs Admin",
      cities: CITIES,
      errors: { email: "Email này đã được sử dụng bởi công ty khác" },
      old: req.body,
    });
  }

  req.flash(
    "success",
    `Tạo tài khoản Nhà tuyển dụng thành công! Mật khẩu tạm (chỉ hiển thị một lần): ${created.tempPassword}`
  );
  res.redirect(`/${adminPath}/employers/${created.employer._id}`);
};

const renderEdit = async (req, res) => {
  const employer = await adminEmployerService.getEmployerLeanById(req.params.id);
  if (!employer) return redirectNotFound(req, res, "Không tìm thấy Nhà tuyển dụng yêu cầu.");

  res.render("admin/employers/edit", {
    title: `Sửa thông tin: ${employer.companyName}`,
    employer,
    cities: CITIES,
    errors: {},
  });
};

const postEdit = async (req, res) => {
  const result = await adminEmployerService.updateEmployer(req.params.id, req.body, getActor(req));
  if (result.notFound) return redirectNotFound(req, res, "Không tìm thấy Nhà tuyển dụng yêu cầu.");

  if (result.invalidCompanyName) {
    return res.status(400).render("admin/employers/edit", {
      title: `Sửa thông tin: ${result.employer.companyName}`,
      employer: { ...result.employer.toObject(), ...req.body },
      cities: CITIES,
      errors: { companyName: "Tên công ty không được để trống" },
    });
  }

  req.flash("success", "Cập nhật thông tin Nhà tuyển dụng thành công!");
  res.redirect(`/${getAdminPath()}/employers/${result.employer._id}`);
};

const postApprove = async (req, res) => {
  const employer = await adminEmployerService.approveEmployer(req.params.id, getActor(req));
  if (!employer) return redirectNotFound(req, res, "Không tìm thấy Nhà tuyển dụng hoặc tài khoản đã bị xóa mềm.");

  req.flash("success", `Đã phê duyệt tài khoản công ty ${employer.companyName}!`);
  res.redirect(getSafeBackRedirect(req, `/${getAdminPath()}/employers/${employer._id}`));
};

const postReject = async (req, res) => {
  const adminPath = getAdminPath();
  const cleanReason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
  if (!cleanReason) {
    req.flash("error", "Vui lòng nhập lý do từ chối đăng ký Nhà tuyển dụng.");
    return res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers/${req.params.id}`));
  }

  const result = await adminEmployerService.rejectEmployer(req.params.id, cleanReason, getActor(req));
  if (!result.ok) {
    if (result.code === "not_found") {
      return redirectNotFound(req, res, "Không tìm thấy Nhà tuyển dụng hoặc tài khoản đã bị xóa mềm.");
    }
    req.flash("error", "Chỉ có thể từ chối tài khoản Nhà tuyển dụng đang ở trạng thái Chờ duyệt.");
    return res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers/${result.employer._id}`));
  }

  req.flash("success", `Đã từ chối đăng ký tài khoản công ty ${result.employer.companyName} và gửi email thông báo.`);
  return res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers/${result.employer._id}`));
};

const postBan = async (req, res) => {
  const adminPath = getAdminPath();
  const cleanReason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
  if (!cleanReason) {
    req.flash("error", "Vui lòng nhập lý do khóa tài khoản bắt buộc.");
    return res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers`));
  }

  const employer = await adminEmployerService.banEmployer(req.params.id, cleanReason, getActor(req));
  if (!employer) return redirectNotFound(req, res);

  req.flash("success", `Đã khóa tài khoản công ty ${employer.companyName}.`);
  res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers/${employer._id}`));
};

const postUnban = async (req, res) => {
  const result = await adminEmployerService.unbanEmployer(req.params.id, getActor(req));
  if (!result) return redirectNotFound(req, res, "Không tìm thấy Nhà tuyển dụng hoặc tài khoản đã bị xóa mềm.");

  const { employer, shouldRestoreActive } = result;
  req.flash(
    "success",
    shouldRestoreActive
      ? `Đã mở khóa tài khoản công ty ${employer.companyName}.`
      : `Đã mở khóa tài khoản công ty ${employer.companyName} (chuyển về trạng thái Chờ phê duyệt).`
  );
  res.redirect(getSafeBackRedirect(req, `/${getAdminPath()}/employers/${employer._id}`));
};

const postResetPassword = async (req, res) => {
  const result = await adminEmployerService.resetEmployerPassword(req.params.id, getActor(req));
  if (!result) return redirectNotFound(req, res);

  req.flash(
    "success",
    `Đặt lại mật khẩu thành công! Mật khẩu tạm mới (chỉ hiển thị một lần): ${result.tempPassword}`
  );
  res.redirect(getSafeBackRedirect(req, `/${getAdminPath()}/employers/${result.employer._id}`));
};

const postSoftDelete = async (req, res) => {
  const employer = await adminEmployerService.softDeleteEmployer(req.params.id, getActor(req));
  if (!employer) return redirectNotFound(req, res);

  req.flash("success", `Đã xóa mềm tài khoản công ty ${employer.companyName}.`);
  res.redirect(`/${getAdminPath()}/employers`);
};

const postRestore = async (req, res) => {
  const employer = await adminEmployerService.restoreEmployer(req.params.id, getActor(req));
  if (!employer) return redirectNotFound(req, res);

  req.flash("success", `Đã khôi phục tài khoản công ty ${employer.companyName}.`);
  res.redirect(`/${getAdminPath()}/employers/${employer._id}`);
};

const postHardDelete = async (req, res) => {
  if (req.admin.role !== ADMIN_ROLES.SUPERADMIN) {
    return redirectNotFound(req, res, "Chỉ Superadmin mới có quyền thực hiện xóa vĩnh viễn.");
  }

  const employer = await adminEmployerService.hardDeleteEmployer(req.params.id, getActor(req));
  if (!employer) return redirectNotFound(req, res);

  req.flash("success", `Đã xóa vĩnh viễn tài khoản công ty ${employer.companyName} cùng toàn bộ dữ liệu liên quan.`);
  res.redirect(`/${getAdminPath()}/employers`);
};

const postBulkAction = async (req, res) => {
  const adminPath = getAdminPath();
  const { action, ids } = req.body;
  const rawIds = Array.isArray(ids) ? ids : [ids].filter(Boolean);
  const targetIds = rawIds.filter(isValidObjectId);

  if (!targetIds.length) {
    req.flash("error", "Vui lòng chọn ít nhất một Nhà tuyển dụng hợp lệ.");
    return res.redirect(`/${adminPath}/employers`);
  }

  if (targetIds.length > MAX_BULK_ACTION_IDS) {
    req.flash("error", `Chỉ cho phép thao tác hàng loạt tối đa ${MAX_BULK_ACTION_IDS} Nhà tuyển dụng mỗi lần.`);
    return res.redirect(`/${adminPath}/employers`);
  }

  if (action === "approve") {
    const count = await adminEmployerService.bulkApproveEmployers(targetIds, getActor(req));
    req.flash("success", `Đã phê duyệt hàng loạt ${count} Nhà tuyển dụng chờ duyệt.`);
  } else if (action === "ban") {
    const reason =
      typeof req.body.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Khóa hàng loạt bởi Quản trị viên";
    const count = await adminEmployerService.bulkBanEmployers(targetIds, reason, getActor(req));
    req.flash("success", `Đã khóa hàng loạt ${count} Nhà tuyển dụng.`);
  } else {
    adminEmployerService.invalidatePublicCaches();
  }

  res.redirect(`/${adminPath}/employers`);
};

const postToggleJobModeration = async (req, res) => {
  const adminPath = getAdminPath();
  const reason = req.body && typeof req.body.reason === "string" ? req.body.reason : "";
  const job = await adminEmployerService.toggleEmployerJobModeration(req.params.id, getActor(req), reason);
  if (!job) {
    req.flash("error", "Không tìm thấy việc làm.");
    return res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers`));
  }

  const label = job.moderation === JOB_MODERATION.VISIBLE ? "Hiển thị" : "Đã ẩn";
  req.flash("success", `Đã chuyển trạng thái việc làm sang: ${label}.`);
  res.redirect(getSafeBackRedirect(req, `/${adminPath}/employers/${job.employerId}`));
};

module.exports = {
  renderList,
  renderDetail,
  renderCreate,
  postCreate,
  renderEdit,
  postEdit,
  postApprove,
  postReject,
  postBan,
  postUnban,
  postResetPassword,
  postSoftDelete,
  postRestore,
  postHardDelete,
  postBulkAction,
  postToggleJobModeration,
};
