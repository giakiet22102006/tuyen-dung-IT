// src/controllers/admin/adminAccount.controller.js
const crypto = require("crypto");
const { Admin, Otp } = require("../../models");
const { ADMIN_ROLES, ADMIN_STATUS } = require("../../config/constants");
const { hashPassword } = require("../../services/auth.service");
const { logAdminAction } = require("../../services/audit.service");
const { escapeRegex } = require("../../utils/securityHelpers");
const env = require("../../config/env");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getAdminBasePath() {
  return `/${env.ADMIN_PATH || "admin"}`;
}

function generateTempPassword() {
  // Sinh mật khẩu tạm 12 ký tự đủ chữ hoa, chữ thường và số bằng CSPRNG
  return `Adm#${crypto.randomBytes(6).toString("base64url")}`;
}

/**
 * Đảm bảo chỉ thao tác được trên tài khoản role === "admin" và không bao giờ tự khóa/xóa chính mình
 */
async function findManageableAdmin(req, res) {
  const basePath = getAdminBasePath();
  const target = await Admin.findById(req.params.id);

  if (!target) {
    req.flash("error", "Không tìm thấy tài khoản quản trị viên.");
    res.redirect(`${basePath}/admins`);
    return null;
  }

  if (
    String(target._id) === String(req.admin._id) ||
    target.role === ADMIN_ROLES.SUPERADMIN
  ) {
    req.flash(
      "error",
      "Không thể khóa, đổi mật khẩu hoặc xóa tài khoản Super Admin hoặc chính tài khoản của bạn."
    );
    res.redirect(`${basePath}/admins`);
    return null;
  }

  return target;
}

const renderList = async (req, res) => {
  const keyword = typeof req.query.keyword === "string" ? req.query.keyword.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status.trim() : "";

  const filter = {};
  if (status && Object.values(ADMIN_STATUS).includes(status)) {
    filter.status = status;
  }
  if (keyword) {
    const reg = new RegExp(escapeRegex(keyword), "i");
    filter.$or = [{ fullName: reg }, { email: reg }];
  }

  const [admins, totalCount, activeCount, bannedCount] = await Promise.all([
    Admin.find(filter)
      .select("-password")
      .sort({ role: -1, createdAt: -1 })
      .lean(),
    Admin.countDocuments({}),
    Admin.countDocuments({ status: ADMIN_STATUS.ACTIVE }),
    Admin.countDocuments({ status: ADMIN_STATUS.BANNED }),
  ]);

  res.render("admin/admins/index", {
    title: "Quản lý Quản trị viên - VN.ITJobs Admin",
    admins,
    stats: {
      total: totalCount,
      active: activeCount,
      banned: bannedCount,
    },
    filter: {
      keyword,
      status,
    },
  });
};

const postCreate = async (req, res) => {
  const basePath = getAdminBasePath();
  const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.toLowerCase().trim() : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";

  if (fullName.length < 2 || fullName.length > 100) {
    req.flash("error", "Họ tên quản trị viên phải từ 2 đến 100 ký tự.");
    return res.redirect(`${basePath}/admins`);
  }

  if (!EMAIL_REGEX.test(email)) {
    req.flash("error", "Địa chỉ email không hợp lệ.");
    return res.redirect(`${basePath}/admins`);
  }

  if (password.length < 8 || password.length > 72) {
    req.flash("error", "Mật khẩu phải từ 8 đến 72 ký tự.");
    return res.redirect(`${basePath}/admins`);
  }

  const existing = await Admin.findOne({ email }).lean();
  if (existing) {
    req.flash("error", `Email ${email} đã tồn tại trong danh sách quản trị viên.`);
    return res.redirect(`${basePath}/admins`);
  }

  const hashedPassword = await hashPassword(password);

  // Luôn gán cứng role ADMIN (không cho tạo thêm SUPERADMIN qua giao diện web)
  const created = await Admin.create({
    fullName,
    email,
    password: hashedPassword,
    role: ADMIN_ROLES.ADMIN,
    status: ADMIN_STATUS.ACTIVE,
  });

  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.account.create",
    targetType: "Admin",
    targetId: created._id,
    meta: { email: created.email, fullName: created.fullName, role: created.role },
    ip: req.ip,
  });

  req.flash("success", `Đã tạo tài khoản Admin cho ${created.fullName} (${created.email}).`);
  return res.redirect(`${basePath}/admins`);
};

const postBan = async (req, res) => {
  const basePath = getAdminBasePath();
  const target = await findManageableAdmin(req, res);
  if (!target) return;

  target.status = ADMIN_STATUS.BANNED;
  // Tăng tokenVersion để thu hồi phiên đăng nhập hiện tại ngay lập tức
  target.tokenVersion = (target.tokenVersion || 0) + 1;
  await target.save();

  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.account.ban",
    targetType: "Admin",
    targetId: target._id,
    meta: { email: target.email, fullName: target.fullName },
    ip: req.ip,
  });

  req.flash("success", `Đã khóa tài khoản Admin ${target.email} và thu hồi phiên đăng nhập.`);
  return res.redirect(`${basePath}/admins`);
};

const postUnban = async (req, res) => {
  const basePath = getAdminBasePath();
  const target = await findManageableAdmin(req, res);
  if (!target) return;

  target.status = ADMIN_STATUS.ACTIVE;
  await target.save();

  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.account.unban",
    targetType: "Admin",
    targetId: target._id,
    meta: { email: target.email, fullName: target.fullName },
    ip: req.ip,
  });

  req.flash("success", `Đã mở khóa tài khoản Admin ${target.email}.`);
  return res.redirect(`${basePath}/admins`);
};

const postResetPassword = async (req, res) => {
  const basePath = getAdminBasePath();
  const target = await findManageableAdmin(req, res);
  if (!target) return;

  const customPassword = typeof req.body.newPassword === "string" ? req.body.newPassword.trim() : "";
  if (customPassword && (customPassword.length < 8 || customPassword.length > 72)) {
    req.flash("error", "Mật khẩu mới phải từ 8 đến 72 ký tự (hoặc để trống để hệ thống tự sinh).");
    return res.redirect(`${basePath}/admins`);
  }

  const nextPassword = customPassword || generateTempPassword();
  target.password = await hashPassword(nextPassword);
  target.tokenVersion = (target.tokenVersion || 0) + 1;
  await target.save();

  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.account.reset_password",
    targetType: "Admin",
    targetId: target._id,
    meta: { email: target.email, mode: customPassword ? "custom" : "generated" },
    ip: req.ip,
  });

  req.flash(
    "success",
    `Đã đặt lại mật khẩu cho ${target.email}. Mật khẩu tạm: ${nextPassword} (phiên cũ đã bị đăng xuất).`
  );
  return res.redirect(`${basePath}/admins`);
};

const postDelete = async (req, res) => {
  const basePath = getAdminBasePath();
  const target = await findManageableAdmin(req, res);
  if (!target) return;

  const deletedMeta = { email: target.email, fullName: target.fullName };
  await Promise.all([
    Admin.deleteOne({ _id: target._id }),
    Otp.deleteMany({ email: target.email, userType: "admin" }),
  ]);

  await logAdminAction({
    adminId: req.admin._id,
    action: "admin.account.delete",
    targetType: "Admin",
    targetId: target._id,
    meta: deletedMeta,
    ip: req.ip,
  });

  req.flash("success", `Đã xóa vĩnh viễn tài khoản Admin ${deletedMeta.email}.`);
  return res.redirect(`${basePath}/admins`);
};

module.exports = {
  renderList,
  postCreate,
  postBan,
  postUnban,
  postResetPassword,
  postDelete,
};
