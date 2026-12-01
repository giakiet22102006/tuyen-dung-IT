// src/controllers/admin/adminDashboard.controller.js
const { Candidate, Employer, Job, Application } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function getVnDateParts(date = new Date()) {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = vn.getUTCMonth() + 1;
  const day = vn.getUTCDate();
  return {
    dateStr: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    displayLabel: `${day}/${month}`,
  };
}

const renderDashboard = async (req, res) => {
  const nowMs = Date.now();
  const vnStart = new Date(nowMs + VN_OFFSET_MS);
  vnStart.setUTCHours(0, 0, 0, 0);
  vnStart.setUTCDate(vnStart.getUTCDate() - 30);
  const thirtyDaysAgo = new Date(vnStart.getTime() - VN_OFFSET_MS);

  const [
    totalCandidates,
    totalEmployers,
    pendingEmployersCount,
    totalJobs,
    totalApplications,
    latestPendingEmployers,
    latestRegisteredEmployers,
    candidateRegistrations,
    employerRegistrations,
  ] = await Promise.all([
    Candidate.countDocuments({ deletedAt: null }),
    Employer.countDocuments({ deletedAt: null }),
    Employer.countDocuments({ status: EMPLOYER_STATUS.PENDING, deletedAt: null }),
    Job.countDocuments({ deletedAt: null }),
    Application.countDocuments({}),
    Employer.find({ status: EMPLOYER_STATUS.PENDING, deletedAt: null })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    Employer.find({ deletedAt: null })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    Candidate.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "+07:00" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Employer.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "+07:00" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  // Chuẩn bị dữ liệu 30 ngày cho Chart.js (theo giờ Việt Nam)
  const dates = [];
  const candidateCounts = [];
  const employerCounts = [];

  const candMap = new Map(candidateRegistrations.map((r) => [r._id, r.count]));
  const empMap = new Map(employerRegistrations.map((r) => [r._id, r.count]));

  for (let i = 29; i >= 0; i--) {
    const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
    const { dateStr, displayLabel } = getVnDateParts(d);

    dates.push(displayLabel);
    candidateCounts.push(candMap.get(dateStr) || 0);
    employerCounts.push(empMap.get(dateStr) || 0);
  }

  // Số lượng đăng ký hôm nay (theo giờ Việt Nam +07:00)
  const { dateStr: todayStr } = getVnDateParts(new Date(nowMs));
  const todayCandidates = candMap.get(todayStr) || 0;
  const todayEmployers = empMap.get(todayStr) || 0;

  res.render("admin/dashboard", {
    title: "Bảng điều khiển Quản trị - VN.ITJobs",
    stats: {
      totalCandidates,
      totalEmployers,
      pendingEmployers: pendingEmployersCount,
      totalJobs,
      totalApplications,
    },
    latestPendingEmployers,
    latestRegisteredEmployers,
    chartData: {
      labels: dates,
      candidates: candidateCounts,
      employers: employerCounts,
      todayCandidates,
      todayEmployers,
    },
  });
};

module.exports = {
  renderDashboard,
};
