// src/services/adminEmployer/adminEmployerQuery.service.js
const { Employer, Job, Application, AuditLog } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const paginate = require("../../utils/pagination");
const { escapeRegex } = require("../../utils/securityHelpers");
const { ALLOWED_CITY_VALUES, SORT_MAP } = require("./adminEmployerCommon.helper");

function buildEmployerListFilter({ status, city, keyword }) {
  const filter = {};
  if (status === "deleted") {
    filter.deletedAt = { $ne: null };
  } else {
    filter.deletedAt = null;
    if (status && Object.values(EMPLOYER_STATUS).includes(status)) {
      filter.status = status;
    }
  }

  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    filter.city = city;
  }

  if (typeof keyword === "string" && keyword.trim()) {
    const reg = new RegExp(escapeRegex(keyword), "i");
    filter.$or = [{ companyName: reg }, { email: reg }, { phone: reg }];
  }

  return filter;
}

async function listEmployers({ page = 1, keyword, status, city, sort }) {
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const filter = buildEmployerListFilter({ status, city, keyword });
  const sortOption = SORT_MAP[sort] || { createdAt: -1 };

  const total = await Employer.countDocuments(filter);
  const pagination = paginate(total, safePage, 10);

  const employers = await Employer.find(filter)
    .sort(sortOption)
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  // Batch query số lượng job cho từng công ty (Zero N+1)
  const empIds = employers.map((e) => e._id);
  const jobCounts = await Job.aggregate([
    { $match: { employerId: { $in: empIds }, deletedAt: null } },
    { $group: { _id: "$employerId", count: { $sum: 1 } } },
  ]);
  const jobCountMap = new Map(jobCounts.map((j) => [String(j._id), j.count]));

  employers.forEach((emp) => {
    emp.jobCount = jobCountMap.get(String(emp._id)) || 0;
  });

  return { employers, pagination };
}

async function getEmployerDetail(employerId) {
  const employer = await Employer.findById(employerId).lean();
  if (!employer) return null;

  const [jobs, applicationCount, auditLogs] = await Promise.all([
    Job.find({ employerId: employer._id }).sort({ createdAt: -1 }).limit(200).lean(),
    Application.countDocuments({ employerId: employer._id }),
    AuditLog.find({ targetType: "Employer", targetId: String(employer._id) })
      .populate("adminId", "fullName email")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  return { employer, jobs, applicationCount, auditLogs };
}

async function getEmployerLeanById(employerId) {
  return Employer.findById(employerId).lean();
}

module.exports = {
  buildEmployerListFilter,
  listEmployers,
  getEmployerDetail,
  getEmployerLeanById,
};
