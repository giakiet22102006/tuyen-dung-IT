// src/controllers/admin/adminSetting.controller.js
const { Setting } = require("../../models");
const { logAdminAction } = require("../../services/audit.service");

/**
 * Hiển thị form cấu hình thông tin Về chúng tôi
 */
async function renderAboutSettings(req, res) {
  const settings = await Setting.getSettings();

  res.render("admin/settings/about", {
    title: "Cấu hình Về chúng tôi | Admin VN.ITJobs",
    currentPath: `/${res.locals.adminPath}/settings/about`,
    about: settings.about,
  });
}

function boundedString(val, maxLen = 1000) {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
}

/**
 * Xử lý cập nhật thông tin Về chúng tôi
 */
async function postAboutSettings(req, res) {
  const {
    title,
    subtitle,
    overviewParagraph1,
    overviewParagraph2,
    vision,
    mission,
    statsJobs,
    statsJobsLabel,
    statsCompanies,
    statsCompaniesLabel,
    statsCandidates,
    statsCandidatesLabel,
    companyName,
    businessCode,
    headOffice,
    branchOffice,
    email,
    hotline,
  } = req.body || {};

  const cleanTitle = boundedString(title, 200);
  if (!cleanTitle) {
    req.flash("error", "Tiêu đề trang không được để trống.");
    return res.redirect(`/${res.locals.adminPath}/settings/about`);
  }

  let settings = await Setting.findOne({ key: "system_settings" });
  if (!settings) {
    settings = new Setting({ key: "system_settings" });
  }

  settings.about = {
    title: cleanTitle,
    subtitle: boundedString(subtitle, 500),
    overviewParagraph1: boundedString(overviewParagraph1, 5000),
    overviewParagraph2: boundedString(overviewParagraph2, 5000),
    vision: boundedString(vision, 2000),
    mission: boundedString(mission, 2000),
    statsJobs: boundedString(statsJobs, 100),
    statsJobsLabel: boundedString(statsJobsLabel, 100),
    statsCompanies: boundedString(statsCompanies, 100),
    statsCompaniesLabel: boundedString(statsCompaniesLabel, 100),
    statsCandidates: boundedString(statsCandidates, 100),
    statsCandidatesLabel: boundedString(statsCandidatesLabel, 100),
    companyName: boundedString(companyName, 200),
    businessCode: boundedString(businessCode, 50),
    headOffice: boundedString(headOffice, 500),
    branchOffice: boundedString(branchOffice, 500),
    email: boundedString(email, 150),
    hotline: boundedString(hotline, 50),
  };

  await settings.save();
  Setting.clearCache();

  await logAdminAction({
    adminId: req.admin ? req.admin._id : "system",
    action: "settings.about.update",
    targetType: "System",
    targetId: settings._id,
    meta: {
      updatedBy: req.admin ? req.admin.email : "admin",
      title: settings.about.title,
    },
    ip: req.ip,
  });

  req.flash("success", "Cập nhật thông tin 'Về chúng tôi' thành công.");
  return res.redirect(`/${res.locals.adminPath}/settings/about`);
}

module.exports = {
  renderAboutSettings,
  postAboutSettings,
};
