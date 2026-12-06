// src/controllers/candidate/candidateSavedJob.controller.js
const { SavedJob, Job } = require("../../models");
const { JOB_MODERATION } = require("../../config/constants");
const { buildPublicActiveJobFilter } = require("../../services/job/jobSearch.helper");
const paginate = require("../../utils/pagination");
const logger = require("../../utils/logger");

const toggleSaveJob = async (req, res) => {
  try {
    const { jobId } = req.params;
    const candidateId = req.user._id;

    // Luôn cho phép bỏ lưu bookmark đã tồn tại kể cả khi tin đã hết hạn/tạm ẩn/bị xóa
    const existing = await SavedJob.findOne({ candidateId, jobId });
    if (existing) {
      await SavedJob.findByIdAndDelete(existing._id);
      return res.json({
        success: true,
        saved: false,
        message: "Đã bỏ lưu việc làm khỏi danh sách yêu thích.",
      });
    }

    const job = await Job.findOne({ _id: jobId, ...buildPublicActiveJobFilter() })
      .select("_id")
      .lean();
    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Công việc không tồn tại hoặc đã ngừng tuyển dụng.",
      });
    }

    try {
      await SavedJob.create({ candidateId, jobId });
    } catch (createErr) {
      if (createErr.code !== 11000) throw createErr;
    }
    return res.json({
      success: true,
      saved: true,
      message: "Đã lưu việc làm vào danh sách yêu thích!",
    });
  } catch (err) {
    logger.error({ err }, "Lỗi toggleSaveJob");
    return res.status(500).json({ success: false, message: "Lỗi hệ thống khi lưu việc làm." });
  }
};

const renderSavedJobs = async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const candidateId = req.user._id;

  const total = await SavedJob.countDocuments({ candidateId });
  const pagination = paginate(total, page, 9);

  const savedList = await SavedJob.find({ candidateId })
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .populate({
      path: "jobId",
      populate: {
        path: "employerId",
        select: "companyName slug logo city",
      },
      select: "title slug salaryMin salaryMax position workingForm skills benefits city moderation employerActive isDraft deadline deletedAt createdAt",
    })
    .lean();

  const now = new Date();
  // Lọc trạng thái còn hiệu lực đồng nhất với buildPublicActiveJobFilter (loại nháp & hết hạn)
  const savedJobs = savedList.map((item) => {
    const j = item.jobId;
    const isAvailable = Boolean(
      j &&
      !j.deletedAt &&
      j.isDraft !== true &&
      j.employerActive &&
      j.moderation === JOB_MODERATION.VISIBLE &&
      (!j.deadline || new Date(j.deadline) >= now)
    );
    return {
      _id: item._id,
      savedAt: item.createdAt,
      job: j,
      isAvailable,
    };
  });

  res.render("pages/saved-jobs", {
    title: "Việc làm đã lưu (Ứng viên) - VN.ITJobs",
    savedJobs,
    pagination,
  });
};

const postRemoveSavedJob = async (req, res) => {
  const { id } = req.params;
  const candidateId = req.user._id;

  const saved = await SavedJob.findOne({ _id: id, candidateId });
  if (saved) {
    await SavedJob.findByIdAndDelete(saved._id);
    if (req.xhr || req.headers.accept?.includes("application/json")) {
      return res.json({ success: true, message: "Đã xóa công việc khỏi danh sách đã lưu." });
    }
    req.flash("success", "Đã xóa công việc khỏi danh sách đã lưu.");
  } else if (req.xhr || req.headers.accept?.includes("application/json")) {
    return res.status(404).json({ success: false, message: "Không tìm thấy công việc đã lưu." });
  }

  res.redirect("/candidate/saved-jobs");
};

module.exports = {
  toggleSaveJob,
  renderSavedJobs,
  postRemoveSavedJob,
};
