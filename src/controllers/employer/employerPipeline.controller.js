// src/controllers/employer/employerPipeline.controller.js
const { Application, Job } = require("../../models");
const { escapeRegex, isValidObjectId } = require("../../utils/securityHelpers");

/**
 * Hiển thị Bảng Kanban Quản lý Ứng viên nhiều vòng (Hiring Pipeline ATS)
 */
const renderHiringPipeline = async (req, res) => {
  const filter = {
    employerId: req.user._id,
    hiddenByEmployer: false,
  };

  if (isValidObjectId(req.query.jobId)) {
    filter.jobId = req.query.jobId;
  }

  if (typeof req.query.keyword === "string" && req.query.keyword.trim()) {
    const kw = escapeRegex(req.query.keyword);
    filter.$or = [
      { fullName: { $regex: kw, $options: "i" } },
      { email: { $regex: kw, $options: "i" } },
      { phone: { $regex: kw, $options: "i" } },
    ];
  }

  const [applications, jobs] = await Promise.all([
    Application.find(filter)
      .sort({ updatedAt: -1 })
      .limit(500)
      .populate({
        path: "jobId",
        select: "title slug salaryMin salaryMax position workingForm skills",
      })
      .populate({
        path: "candidateId",
        select: "fullName email phone avatar itProfile",
      })
      .lean(),
    Job.find({ employerId: req.user._id, deletedAt: null })
      .select("title _id")
      .limit(500)
      .lean(),
  ]);

  // Phân chia hồ sơ thành 6 giai đoạn Kanban
  const pipeline = {
    pending: [],
    approved: [],
    interviewing: [],
    offered: [],
    hired: [],
    rejected: [],
  };

  applications.forEach((app) => {
    const st = app.status || "pending";
    if (pipeline[st]) {
      pipeline[st].push(app);
    } else {
      pipeline.pending.push(app);
    }
  });

  const counts = {
    total: applications.length,
    pending: pipeline.pending.length,
    approved: pipeline.approved.length,
    interviewing: pipeline.interviewing.length,
    offered: pipeline.offered.length,
    hired: pipeline.hired.length,
    rejected: pipeline.rejected.length,
  };

  res.render("pages/employer-pipeline", {
    title: "Hiring Pipeline - Quản lý Ứng viên Theo Vòng Tuyển Dụng | VN.ITJobs",
    pipeline,
    counts,
    jobs,
    filterJobId: req.query.jobId || "",
    filterKeyword: req.query.keyword || "",
  });
};

module.exports = {
  renderHiringPipeline,
};
