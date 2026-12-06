// src/controllers/admin/adminSkill.controller.js
const { Skill, Job } = require("../../models");
const { logAdminAction } = require("../../services/audit.service");
const { clearStatsCache } = require("../../services/job.service");
const { clearMenuCache } = require("../../services/menu.service");
const slugify = require("../../utils/slugify");
const normalizeVi = require("../../utils/normalizeVi");
const paginate = require("../../utils/pagination");
const env = require("../../config/env");
const {
  escapeRegex,
  isValidObjectId,
  getSafeBackRedirect,
} = require("../../utils/securityHelpers");

const renderList = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const keyword = typeof req.query.keyword === "string" ? req.query.keyword : "";

  const filter = {};
  if (keyword.trim()) {
    const reg = new RegExp(escapeRegex(keyword), "i");
    filter.$or = [{ name: reg }, { slug: reg }];
  }

  const [total, allSkills, jobSkillCounts] = await Promise.all([
    Skill.countDocuments(filter),
    Skill.find({}).sort({ name: 1 }).select("_id name slug").lean(),
    Job.aggregate([
      { $match: { deletedAt: null } },
      { $unwind: "$skills" },
      { $group: { _id: { $toLower: "$skills.slug" }, count: { $sum: 1 } } },
    ]),
  ]);

  const pagination = paginate(total, page, 20);
  const skills = await Skill.find(filter)
    .sort({ name: 1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  const countMap = new Map(jobSkillCounts.map((item) => [String(item._id || ""), item.count]));
  skills.forEach((sk) => {
    sk.jobCount = countMap.get(String(sk.slug || "").toLowerCase()) || 0;
  });

  res.render("admin/skills/index", {
    title: "Quản lý Kỹ năng IT - VN.ITJobs Admin",
    skills,
    allSkills,
    totalSkills: allSkills.length,
    pagination,
    filter: {
      keyword,
    },
  });
};

const postCreate = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const backUrl = getSafeBackRedirect(req, `/${adminPath}/skills`);
  const cleanName = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const slug = slugify(cleanName);

  if (!cleanName || !slug) {
    req.flash("error", "Tên kỹ năng không được để trống hoặc chỉ chứa ký tự đặc biệt.");
    return res.redirect(backUrl);
  }

  const existing = await Skill.exists({ slug });
  if (existing) {
    req.flash("error", `Kỹ năng với slug "${slug}" đã tồn tại trên hệ thống.`);
    return res.redirect(backUrl);
  }

  const created = await Skill.create({ name: cleanName, slug });
  clearMenuCache();

  await logAdminAction({
    adminId: req.admin._id,
    action: "skill.create",
    targetType: "Skill",
    targetId: created._id,
    meta: { name: created.name, slug: created.slug },
    ip: req.ip,
  });

  req.flash("success", `Đã thêm kỹ năng "${created.name}" thành công.`);
  res.redirect(backUrl);
};

const postEdit = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const backUrl = getSafeBackRedirect(req, `/${adminPath}/skills`);
  const skill = await Skill.findById(req.params.id);

  if (!skill) {
    req.flash("error", "Không tìm thấy kỹ năng cần chỉnh sửa.");
    return res.redirect(backUrl);
  }

  const cleanName = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const newSlug = slugify(cleanName);

  if (!cleanName || !newSlug) {
    req.flash("error", "Tên kỹ năng mới không hợp lệ.");
    return res.redirect(backUrl);
  }

  const duplicate = await Skill.exists({ slug: newSlug, _id: { $ne: skill._id } });
  if (duplicate) {
    req.flash("error", `Slug "${newSlug}" đã thuộc về một kỹ năng khác.`);
    return res.redirect(backUrl);
  }

  const oldName = skill.name;
  const oldSlug = skill.slug;

  skill.name = cleanName;
  skill.slug = newSlug;
  await skill.save();

  // Cập nhật đồng bộ skills và rebuild searchText trên tất cả Job đang gắn kỹ năng cũ
  const oldSlugLower = String(oldSlug || "").toLowerCase();
  const affectedJobs = await Job.find({ "skills.slug": oldSlug })
    .select("_id title skills")
    .lean();

  let updatedJobsCount = 0;
  if (affectedJobs.length > 0) {
    const bulkOps = affectedJobs.map((job) => {
      const updatedSkills = (job.skills || []).map((sk) =>
        String(sk.slug || "").toLowerCase() === oldSlugLower
          ? { name: cleanName, slug: newSlug }
          : { name: sk.name, slug: sk.slug }
      );
      const skillNames = updatedSkills.map((s) => s.name).join(" ");
      const searchText = normalizeVi(`${job.title || ""} ${skillNames}`);
      return {
        updateOne: {
          filter: { _id: job._id },
          update: { $set: { skills: updatedSkills, searchText } },
        },
      };
    });

    const bulkRes = await Job.bulkWrite(bulkOps);
    updatedJobsCount = bulkRes.modifiedCount || 0;
  }

  clearStatsCache();
  clearMenuCache();

  await logAdminAction({
    adminId: req.admin._id,
    action: "skill.edit",
    targetType: "Skill",
    targetId: skill._id,
    meta: {
      oldName,
      oldSlug,
      newName: cleanName,
      newSlug,
      updatedJobsCount,
    },
    ip: req.ip,
  });

  req.flash(
    "success",
    `Đã đổi tên kỹ năng "${oldName}" thành "${cleanName}" (cập nhật ${updatedJobsCount} tin tuyển dụng).`
  );
  res.redirect(backUrl);
};

const postDelete = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const backUrl = getSafeBackRedirect(req, `/${adminPath}/skills`);
  const deleted = await Skill.findByIdAndDelete(req.params.id);

  if (!deleted) {
    req.flash("error", "Không tìm thấy kỹ năng cần xóa.");
    return res.redirect(backUrl);
  }

  clearMenuCache();

  await logAdminAction({
    adminId: req.admin._id,
    action: "skill.delete",
    targetType: "Skill",
    targetId: deleted._id,
    meta: { name: deleted.name, slug: deleted.slug },
    ip: req.ip,
  });

  req.flash("success", `Đã xóa kỹ năng "${deleted.name}" khỏi danh mục.`);
  res.redirect(backUrl);
};

const postMerge = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const backUrl = getSafeBackRedirect(req, `/${adminPath}/skills`);
  const sourceId = String(req.params.id || "");
  const targetSkillId =
    typeof req.body.targetSkillId === "string" ? req.body.targetSkillId.trim() : "";

  if (!isValidObjectId(targetSkillId) || targetSkillId === sourceId) {
    req.flash("error", "Kỹ năng đích để gộp không hợp lệ hoặc trùng với kỹ năng nguồn.");
    return res.redirect(backUrl);
  }

  const [sourceSkill, targetSkill] = await Promise.all([
    Skill.findById(sourceId),
    Skill.findById(targetSkillId),
  ]);

  if (!sourceSkill || !targetSkill) {
    req.flash("error", "Không tìm thấy kỹ năng nguồn hoặc kỹ năng đích.");
    return res.redirect(backUrl);
  }

  const sourceSlugLower = sourceSkill.slug.toLowerCase();
  const affectedJobs = await Job.find({ "skills.slug": sourceSkill.slug })
    .select("_id title skills")
    .lean();

  if (affectedJobs.length > 0) {
    // Thay thế skill nguồn bằng skill đích và loại bỏ trùng lặp theo slug trong từng tin tuyển dụng
    const bulkOps = affectedJobs.map((job) => {
      const seenSlugs = new Set();
      const mergedSkills = [];

      for (const sk of job.skills || []) {
        const currentSlug = String(sk.slug || "").toLowerCase();
        const nextSkill =
          currentSlug === sourceSlugLower
            ? { name: targetSkill.name, slug: targetSkill.slug }
            : { name: sk.name, slug: sk.slug };
        const nextSlugLower = String(nextSkill.slug || "").toLowerCase();
        if (!nextSlugLower || seenSlugs.has(nextSlugLower)) continue;
        seenSlugs.add(nextSlugLower);
        mergedSkills.push(nextSkill);
      }

      const skillNames = mergedSkills.map((s) => s.name).join(" ");
      const searchText = normalizeVi(`${job.title || ""} ${skillNames}`);

      return {
        updateOne: {
          filter: { _id: job._id },
          update: { $set: { skills: mergedSkills, searchText } },
        },
      };
    });

    await Job.bulkWrite(bulkOps);
  }

  await Skill.findByIdAndDelete(sourceSkill._id);

  clearStatsCache();
  clearMenuCache();

  await logAdminAction({
    adminId: req.admin._id,
    action: "skill.merge",
    targetType: "Skill",
    targetId: targetSkill._id,
    meta: {
      sourceId: String(sourceSkill._id),
      sourceName: sourceSkill.name,
      sourceSlug: sourceSkill.slug,
      targetId: String(targetSkill._id),
      targetName: targetSkill.name,
      targetSlug: targetSkill.slug,
      migratedJobsCount: affectedJobs.length,
    },
    ip: req.ip,
  });

  req.flash(
    "success",
    `Đã gộp kỹ năng "${sourceSkill.name}" vào "${targetSkill.name}" và đồng bộ ${affectedJobs.length} tin tuyển dụng.`
  );
  res.redirect(backUrl);
};

module.exports = {
  renderList,
  postCreate,
  postEdit,
  postDelete,
  postMerge,
};
