// src/services/adminEmployer/adminEmployerCrud.service.js
const bcrypt = require("bcryptjs");
const { Employer, Job } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const { logAdminAction } = require("../audit.service");
const { trackPreviousCompanyName } = require("../employerJob.service");
const slugify = require("../../utils/slugify");
const {
  ALLOWED_CITY_VALUES,
  generateTempPassword,
  invalidatePublicCaches,
} = require("./adminEmployerCommon.helper");

async function createEmployer({ companyName, email, city, address, phone, companyModel, status }, actor) {
  const cleanEmail = email.toLowerCase();
  const existing = await Employer.exists({
    $or: [{ email: cleanEmail }, { "teamMembers.email": cleanEmail }],
  });
  if (existing) {
    return { duplicateEmail: true };
  }

  // Sinh mật khẩu tạm ngẫu nhiên (>= 96 bits entropy CSPRNG)
  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 12);
  const slug = slugify(companyName, true);
  const finalStatus =
    status && Object.values(EMPLOYER_STATUS).includes(status) ? status : EMPLOYER_STATUS.ACTIVE;
  const isApprovedNow = finalStatus === EMPLOYER_STATUS.ACTIVE;

  const employer = await Employer.create({
    companyName,
    slug,
    email: cleanEmail,
    password: passwordHash,
    city: typeof city === "string" && ALLOWED_CITY_VALUES.has(city) ? city : "ha-noi",
    address: typeof address === "string" ? address.trim() : "",
    phone: typeof phone === "string" ? phone.trim() : "",
    companyModel: typeof companyModel === "string" ? companyModel.trim() : "",
    status: finalStatus,
    isEmailVerified: true,
    approvedAt: isApprovedNow ? new Date() : null,
    approvedBy: isApprovedNow ? actor.adminId : null,
  });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.create",
    targetType: "Employer",
    targetId: employer._id,
    meta: {
      companyName: employer.companyName,
      email: employer.email,
      status: employer.status,
      isEmailVerified: true,
    },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return { duplicateEmail: false, employer, tempPassword };
}

async function updateEmployer(employerId, body, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return { notFound: true };

  const { companyName, city, address, phone, companyModel, companySize, workingTime, overtime } = body;
  const cleanCompanyName = typeof companyName === "string" ? companyName.trim() : "";
  if (!cleanCompanyName) {
    return { invalidCompanyName: true, employer };
  }

  trackPreviousCompanyName(employer, cleanCompanyName);
  employer.companyName = cleanCompanyName;
  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    employer.city = city;
  }
  employer.address = typeof address === "string" ? address.trim() : "";
  employer.phone = typeof phone === "string" ? phone.trim() : "";
  employer.companyModel = typeof companyModel === "string" ? companyModel.trim() : "";
  employer.companySize = typeof companySize === "string" ? companySize.trim() : "";
  employer.workingTime = typeof workingTime === "string" ? workingTime.trim() : "";
  employer.overtime = typeof overtime === "string" ? overtime.trim() : "";

  await employer.save();

  // Đồng bộ city và address cho toàn bộ job
  await Job.updateMany({ employerId: employer._id }, { city: employer.city, address: employer.address });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.update",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return { employer };
}

async function resetEmployerPassword(employerId, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return null;

  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 12);
  await Employer.updateOne(
    { _id: employer._id },
    {
      $set: { password: passwordHash, authProvider: "local" },
      $inc: { tokenVersion: 1, "teamMembers.$[].tokenVersion": 1 },
    }
  );

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.resetPassword",
    targetType: "Employer",
    targetId: employer._id,
    meta: { email: employer.email },
    ip: actor.ip,
  });

  return { employer, tempPassword };
}

module.exports = {
  createEmployer,
  updateEmployer,
  resetEmployerPassword,
};
