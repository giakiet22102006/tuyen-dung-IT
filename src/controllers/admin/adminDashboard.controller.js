// src/controllers/admin/adminDashboard.controller.js
const { Candidate, Employer, Job, Application } = require("../../models");
const { EMPLOYER_STATUS, VN_OFFSET_MS } = require("../../config/constants");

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

function getVnThirtyDaysAgo(nowMs) {
  const vnStart = new Date(nowMs + VN_OFFSET_MS);
  vnStart.setUTCHours(0, 0, 0, 0);
  vnStart.setUTCDate(vnStart.getUTCDate() - 30);
  return new Date(vnStart.getTime() - VN_OFFSET_MS);
}

function buildDailyRegistrationPipeline(sinceDate) {
  return [
    { $match: { createdAt: { $gte: sinceDate } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "+07:00" } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ];
}

function buildRegistrationChartData(nowMs, candidateRegistrations, employerRegistrations) {
  const labels = [];
  const candidates = [];
  const employers = [];
  const candMap = new Map(candidateRegistrations.map((r) => [r._id, r.count]));
  const empMap = new Map(employerRegistrations.map((r) => [r._id, r.count]));

  for (let i = 29; i >= 0; i--) {
    const { dateStr, displayLabel } = getVnDateParts(new Date(nowMs - i * 24 * 60 * 60 * 1000));
    labels.push(displayLabel);
    candidates.push(candMap.get(dateStr) || 0);
    employers.push(empMap.get(dateStr) || 0);
  }

  const { dateStr: todayStr } = getVnDateParts(new Date(nowMs));
  return {
    labels,
    candidates,
    employers,
    todayCandidates: candMap.get(todayStr) || 0,
    todayEmployers: empMap.get(todayStr) || 0,
  };
}

const renderDashboard = async (req, res) => {
  const nowMs = Date.now();
  const registrationPipeline = buildDailyRegistrationPipeline(getVnThirtyDaysAgo(nowMs));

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
    Candidate.aggregate(registrationPipeline),
    Employer.aggregate(registrationPipeline),
  ]);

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
    chartData: buildRegistrationChartData(nowMs, candidateRegistrations, employerRegistrations),
  });
};

module.exports = {
  renderDashboard,
};
