// src/controllers/employer/employerJob.controller.js
const { Employer, Job, Skill, CompanyFollow } = require("../../models");
const { CITIES, POSITIONS, WORKING_FORMS, BENEFITS, EMPLOYER_STATUS, JOB_MODERATION } = require("../../config/constants");
const { uploadLogo, uploadJobImage, deleteFile } = require("../../services/storage.service");
const { clearStatsCache } = require("../../services/job.service");
const { clearMenuCache } = require("../../services/menu.service");
const { notifyMatchingSubscribers } = require("../../services/jobAlert.service");
const { createNotification } = require("../../services/notification.service");
const sanitizeHtml = require("../../utils/sanitizeHtml");
const slugify = require("../../utils/slugify");
const paginate = require("../../utils/pagination");
const { getCompanyMapData, sanitizeGoogleMapsInput } = require("../../utils/googleMaps");
const { escapeHtml, htmlToPlainText, wantsJson } = require("../../utils/securityHelpers");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { jobInputSchema, parseSalaryInput } = require("../../validators/job.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");

const FOLLOWER_NOTIFY_LIMIT = 2000;
const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const MAX_PREVIOUS_COMPANY_NAMES = 20;

function boundedString(val, maxLen) {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
}

/**
 * Văn bản thuần từ <textarea> → HTML an toàn (đoạn <p>, xuống dòng <br>).
 * Nếu người dùng dán HTML sẵn thì chỉ sanitize như cũ.
 */
function plainTextToHtml(text) {
  if (!text || typeof text !== "string") return "";
  const trimmed = text.trim().slice(0, 20000);
  if (!trimmed) return "";
  if (/<\/?[a-z][^>]*>/i.test(trimmed)) {
    return sanitizeHtml(trimmed);
  }
  const html = trimmed
    .split(/\r?\n\s*\r?\n/)
    .map((para) => `<p>${escapeHtml(para.trim()).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
  return sanitizeHtml(html);
}

/**
 * Parse chuỗi kỹ năng phân tách bởi dấu phẩy, bỏ qua skill có slug rỗng
 * và gom toàn bộ upsert thành 1 lần Skill.bulkWrite duy nhất.
 */
async function syncJobSkills(skills) {
  if (!skills || typeof skills !== "string") return [];

  const rawSkills = skills.split(",").map((s) => s.trim()).filter(Boolean);
  const skillList = [];
  const bulkOpsBySlug = new Map();

  for (const raw of rawSkills) {
    const skSlug = slugify(raw);
    // Kỹ năng toàn ký tự đặc biệt cho slug rỗng hoặc bị trùng slug trong cùng input → bỏ qua
    if (!skSlug || bulkOpsBySlug.has(skSlug)) continue;

    skillList.push({ name: raw, slug: skSlug });
    bulkOpsBySlug.set(skSlug, {
      updateOne: {
        filter: { slug: skSlug },
        update: { $set: { name: raw, slug: skSlug } },
        upsert: true,
      },
    });
  }

  if (bulkOpsBySlug.size > 0) {
    await Skill.bulkWrite(Array.from(bulkOpsBySlug.values()), { ordered: false });
  }

  return skillList;
}

/**
 * Báo chuông cho các ứng viên đang theo dõi công ty khi có tin tuyển dụng mới (chạy nền)
 */
async function notifyCompanyFollowers(employer, job) {
  const follows = await CompanyFollow.find({ employerId: employer._id })
    .select("candidateId")
    .limit(FOLLOWER_NOTIFY_LIMIT)
    .lean();
  await Promise.all(
    follows.map((f) =>
      createNotification({
        recipientId: f.candidateId,
        recipientType: "candidate",
        title: `${employer.companyName} vừa đăng tin tuyển dụng mới`,
        message: `Vị trí "${job.title}" vừa được đăng bởi công ty bạn đang theo dõi. Xem ngay để ứng tuyển sớm!`,
        link: `/jobs/${job.slug}`,
        type: "system",
      })
    )
  );
  return follows.length;
}

// 1. Hồ sơ công ty
const renderCompanyProfile = async (req, res) => {
  const company = await Employer.findById(req.user._id).lean();
  const mapData = getCompanyMapData(company);
  res.render("pages/company-profile", {
    title: "Thông tin công ty",
    company,
    descriptionPlain: htmlToPlainText(company ? company.description : ""),
    cities: CITIES,
    mapData,
    errors: {},
  });
};

const postCompanyProfile = async (req, res) => {
  const company = await Employer.findById(req.user._id);
  if (!company) {
    return res.redirect("/employer/login");
  }

  const {
    companyName,
    city,
    address,
    googleMapsUrl,
    companyModel,
    companySize,
    workingTime,
    overtime,
    description,
    phone,
  } = req.body;

  if (typeof companyName !== "string" || !companyName.trim()) {
    return res.status(400).render("pages/company-profile", {
      title: "Thông tin công ty",
      company: { ...company.toObject(), ...req.body },
      descriptionPlain: typeof description === "string" ? description : "",
      mapData: getCompanyMapData(company.toObject()),
      cities: CITIES,
      errors: { companyName: "Tên công ty không được để trống" },
    });
  }

  const nextCompanyName = boundedString(companyName, 150);
  const oldCompanyName = typeof company.companyName === "string" ? company.companyName.trim() : "";
  if (oldCompanyName && oldCompanyName.toLowerCase() !== nextCompanyName.toLowerCase()) {
    const existingAliases = Array.isArray(company.previousCompanyNames)
      ? company.previousCompanyNames.filter((n) => typeof n === "string" && n.trim())
      : [];
    const seenLower = new Set(existingAliases.map((n) => n.trim().toLowerCase()));
    if (!seenLower.has(oldCompanyName.toLowerCase())) {
      existingAliases.push(oldCompanyName);
    }
    company.previousCompanyNames = existingAliases.slice(-MAX_PREVIOUS_COMPANY_NAMES);
  }

  company.companyName = nextCompanyName;
  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    company.city = city;
  }
  company.address = boundedString(address, 300);
  company.googleMapsUrl = sanitizeGoogleMapsInput(typeof googleMapsUrl === "string" ? googleMapsUrl.slice(0, 500) : "");
  company.companyModel = boundedString(companyModel, 100);
  company.companySize = boundedString(companySize, 100);
  company.workingTime = boundedString(workingTime, 100);
  company.overtime = boundedString(overtime, 100);
  // Textarea gửi văn bản thuần → chuyển sang HTML an toàn để trang công ty hiển thị đúng đoạn văn
  company.description = plainTextToHtml(typeof description === "string" ? description.slice(0, 20000) : "");
  company.phone = boundedString(phone, 30);

  // Xử lý upload Logo nếu có
  if (req.file) {
    try {
      const uploaded = await uploadLogo(req.file);
      if (uploaded) {
        if (company.logo && company.logo.key) {
          deleteFile(company.logo.key, "logos");
        }
        company.logo = uploaded;
      }
    } catch (uploadErr) {
      logger.warn({ err: uploadErr, employerId: req.user?._id }, "Lỗi tải lên logo công ty");
      const safeLogoErr =
        env.NODE_ENV === "production"
          ? "Không thể tải lên logo công ty. Vui lòng kiểm tra định dạng JPG, PNG hoặc WebP và thử lại."
          : uploadErr.message;
      return res.status(400).render("pages/company-profile", {
        title: "Thông tin công ty",
        company: { ...company.toObject(), ...req.body },
        descriptionPlain: typeof description === "string" ? description : "",
        mapData: getCompanyMapData(company.toObject()),
        cities: CITIES,
        errors: { logo: safeLogoErr },
      });
    }
  }

  await company.save();

  // Đồng bộ bắt buộc: cập nhật lại city và address cho toàn bộ job của employer này
  await Job.updateMany(
    { employerId: company._id },
    { city: company.city, address: company.address }
  );

  clearMenuCache();
  req.flash("success", "Cập nhật hồ sơ công ty thành công!");
  res.redirect("/employer/company-profile");
};

// 2. Quản lý việc làm
const renderManageJobs = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const filter = {
    employerId: req.user._id,
    deletedAt: null,
  };

  const total = await Job.countDocuments(filter);
  const pagination = paginate(total, page, 9);

  const jobs = await Job.find(filter)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  res.render("pages/manage-jobs", {
    title: "Quản lý công việc",
    jobs,
    pagination,
  });
};

// 3. Đăng tin tuyển dụng mới
const renderCreateJob = (req, res) => {
  if (req.user.status === EMPLOYER_STATUS.PENDING) {
    req.flash("error", "Tài khoản của bạn đang chờ phê duyệt. Bạn chưa thể tạo tin tuyển dụng lúc này.");
    return res.redirect("/employer/jobs");
  }

  res.render("pages/create-jobs", {
    title: "Thêm mới công việc",
    positions: POSITIONS,
    workingForms: WORKING_FORMS,
    benefitsList: BENEFITS,
    errors: {},
    old: {},
  });
};

const postCreateJob = async (req, res) => {
  if (req.user.status === EMPLOYER_STATUS.PENDING) {
    req.flash("error", "Tài khoản của bạn đang chờ phê duyệt. Bạn chưa thể tạo tin tuyển dụng lúc này.");
    return res.redirect("/employer/jobs");
  }

  const parsed = parseWithSchema(jobInputSchema, req.body);
  if (!parsed.success) {
    return res.status(400).render("pages/create-jobs", {
      title: "Thêm mới công việc",
      positions: POSITIONS,
      workingForms: WORKING_FORMS,
      benefitsList: BENEFITS,
      errors: parsed.errors,
      old: req.body,
    });
  }

  const {
    title,
    salaryMin: minVal,
    salaryMax: maxVal,
    position,
    workingForm,
    skills,
    description,
    benefits: benefitList,
    deadline,
    isDraft: parsedIsDraft,
    saveMode,
  } = parsed.data;

  const isDraft = Boolean(parsedIsDraft || saveMode === "draft");
  const isPublishedActive = !isDraft && req.user.status === EMPLOYER_STATUS.ACTIVE;

  // Xử lý skills (chuỗi phân tách bởi dấu phẩy)
  const skillList = await syncJobSkills(skills);

  // Xử lý upload danh sách ảnh
  const images = [];
  if (req.files && req.files.length > 0) {
    for (const file of req.files) {
      try {
        const uploaded = await uploadJobImage(file);
        if (uploaded) images.push(uploaded);
      } catch (err) {
        logger.warn({ err, fileName: file.originalname }, "Không thể tải lên ảnh việc làm khi tạo tin mới");
      }
    }
  }

  // Nếu không có ảnh upload, dùng ảnh demo
  if (images.length === 0) {
    images.push(
      { url: "/assets/images/demo/demo1.png", key: "" },
      { url: "/assets/images/demo/demo2.png", key: "" },
      { url: "/assets/images/demo/demo3.png", key: "" }
    );
  }

  const slug = slugify(title, true);
  const sanitizedDesc = sanitizeHtml(description);

  const newJob = await Job.create({
    employerId: req.user._id,
    title: title.trim(),
    slug,
    salaryMin: minVal,
    salaryMax: maxVal,
    position,
    workingForm,
    skills: skillList,
    benefits: benefitList,
    images,
    description: sanitizedDesc,
    city: req.user.city || "ha-noi",
    address: req.user.address || "",
    deadline: deadline || null,
    isDraft,
    employerActive: isPublishedActive,
    moderation: JOB_MODERATION.VISIBLE,
  });

  // Gửi thông báo Job Alert cho các ứng viên đã đăng ký tiêu chí phù hợp (chỉ khi đăng công khai, không gửi với bản nháp)
  if (isPublishedActive) {
    notifyMatchingSubscribers(newJob, req.user).catch((err) =>
      logger.error({ err, jobId: newJob._id }, "Lỗi gửi Job Alert")
    );
    // Báo chuông cho ứng viên đang theo dõi công ty (chạy nền, không chặn response)
    notifyCompanyFollowers(req.user, newJob).catch((err) =>
      logger.error({ err, jobId: newJob._id }, "Lỗi thông báo người theo dõi công ty")
    );
  }

  clearStatsCache();
  clearMenuCache();
  req.flash("success", isDraft ? "Đã lưu tin tuyển dụng vào bản nháp!" : "Đăng tin tuyển dụng mới thành công!");
  res.redirect("/employer/jobs");
};

// 4. Chỉnh sửa việc làm
const renderEditJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  }).lean();

  if (!job) {
    req.flash("error", "Không tìm thấy công việc yêu cầu.");
    return res.redirect("/employer/jobs");
  }

  const skillString = (job.skills || []).map((s) => s.name).join(", ");
  const deadlineInputValue = job.deadline ? new Date(job.deadline).toISOString().slice(0, 10) : "";

  res.render("pages/edit-jobs", {
    title: "Chỉnh sửa công việc",
    job,
    skillString,
    deadlineInputValue,
    positions: POSITIONS,
    workingForms: WORKING_FORMS,
    benefitsList: BENEFITS,
    errors: {},
  });
};

const postEditJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  });

  if (!job) {
    req.flash("error", "Không tìm thấy công việc yêu cầu.");
    return res.redirect("/employer/jobs");
  }

  const parsed = parseWithSchema(jobInputSchema, req.body);
  if (!parsed.success) {
    const deadlineInputValue =
      typeof req.body.deadline === "string"
        ? req.body.deadline
        : job.deadline
          ? new Date(job.deadline).toISOString().slice(0, 10)
          : "";
    return res.status(400).render("pages/edit-jobs", {
      title: "Chỉnh sửa công việc",
      job: { ...job.toObject(), ...req.body },
      skillString: typeof req.body.skills === "string" ? req.body.skills : "",
      deadlineInputValue,
      positions: POSITIONS,
      workingForms: WORKING_FORMS,
      benefitsList: BENEFITS,
      errors: parsed.errors,
    });
  }

  const {
    title,
    salaryMin: minVal,
    salaryMax: maxVal,
    position,
    workingForm,
    skills,
    description,
    benefits: benefitList,
    deadline,
    isDraft: parsedIsDraft,
    saveMode,
  } = parsed.data;

  // Xử lý skills
  const skillList = await syncJobSkills(skills);

  // Xử lý upload thêm ảnh mới nếu có
  if (req.files && req.files.length > 0) {
    const newImages = [];
    for (const file of req.files) {
      try {
        const uploaded = await uploadJobImage(file);
        if (uploaded) newImages.push(uploaded);
      } catch (err) {
        logger.warn({ err, fileName: file.originalname, jobId: job._id }, "Không thể tải lên ảnh việc làm khi cập nhật tin");
      }
    }
    if (newImages.length > 0) {
      if (Array.isArray(job.images)) {
        for (const oldImg of job.images) {
          if (oldImg && oldImg.key) {
            deleteFile(oldImg.key, "jobs");
          }
        }
      }
      job.images = newImages; // thay thế bộ ảnh mới
    }
  }

  const wasDraft = Boolean(job.isDraft);
  const nextIsDraft = Boolean(parsedIsDraft || saveMode === "draft");

  job.title = title.trim();
  job.salaryMin = minVal;
  job.salaryMax = maxVal;
  job.position = position;
  job.workingForm = workingForm;
  job.skills = skillList;
  job.benefits = benefitList;
  job.description = sanitizeHtml(description);
  job.deadline = deadline || null;

  let publishedFromDraft = false;
  if (nextIsDraft) {
    job.isDraft = true;
    job.employerActive = false;
  } else if (wasDraft) {
    job.isDraft = false;
    job.employerActive = req.user.status === EMPLOYER_STATUS.ACTIVE;
    publishedFromDraft = job.employerActive;
  }

  await job.save();

  if (publishedFromDraft) {
    notifyMatchingSubscribers(job, req.user).catch((err) =>
      logger.error({ err, jobId: job._id }, "Lỗi gửi Job Alert")
    );
    notifyCompanyFollowers(req.user, job).catch((err) =>
      logger.error({ err, jobId: job._id }, "Lỗi thông báo người theo dõi công ty")
    );
  }

  clearStatsCache();
  clearMenuCache();
  const flashMsg = nextIsDraft
    ? "Đã lưu thay đổi vào bản nháp!"
    : publishedFromDraft
      ? "Đã xuất bản tin tuyển dụng thành công!"
      : "Cập nhật công việc thành công!";
  req.flash("success", flashMsg);
  res.redirect("/employer/jobs");
};

// 5. Xóa việc làm (Soft delete)
const postDeleteJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  });

  if (!job) {
    req.flash("error", "Không tìm thấy công việc để xóa.");
    return res.redirect("/employer/jobs");
  }

  job.deletedAt = new Date();
  await job.save();

  clearStatsCache();
  clearMenuCache();
  req.flash("success", "Đã xóa tin tuyển dụng thành công.");
  res.redirect("/employer/jobs");
};

// 6. Tạm dừng / Mở lại tin tuyển dụng (QA-m07)
const postToggleJobActive = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  });

  const isJson = wantsJson(req);
  if (!job) {
    if (isJson) {
      return res.status(404).json({ success: false, message: "Không tìm thấy công việc yêu cầu." });
    }
    req.flash("error", "Không tìm thấy công việc yêu cầu.");
    return res.redirect("/employer/jobs");
  }

  const wasDraft = Boolean(job.isDraft);
  if (wasDraft) {
    job.isDraft = false;
    job.employerActive = true;
  } else {
    job.employerActive = !job.employerActive;
  }
  await job.save();

  if (wasDraft && req.user.status === EMPLOYER_STATUS.ACTIVE) {
    notifyMatchingSubscribers(job, req.user).catch((err) =>
      logger.error({ err, jobId: job._id }, "Lỗi gửi Job Alert")
    );
    notifyCompanyFollowers(req.user, job).catch((err) =>
      logger.error({ err, jobId: job._id }, "Lỗi thông báo người theo dõi công ty")
    );
  }

  clearStatsCache();
  clearMenuCache();

  const message = wasDraft
    ? `Đã xuất bản tin tuyển dụng "${job.title}".`
    : job.employerActive
      ? `Đã mở lại tin tuyển dụng "${job.title}".`
      : `Đã tạm dừng tin tuyển dụng "${job.title}". Ứng viên sẽ không còn thấy tin này.`;
  if (isJson) {
    return res.json({ success: true, employerActive: job.employerActive, isDraft: job.isDraft, message });
  }
  req.flash("success", message);
  res.redirect("/employer/jobs");
};

// 7. Nhân bản tin tuyển dụng sang bản nháp (Duplicate Job)
const postDuplicateJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  }).lean();

  if (!job) {
    req.flash("error", "Không tìm thấy công việc để nhân bản.");
    return res.redirect("/employer/jobs");
  }

  const copyTitle = `${job.title} (Bản sao)`.slice(0, 200);
  // Xóa key ảnh trên bản sao để khi xóa bản sao không làm mất file ảnh của tin gốc
  const copiedImages = Array.isArray(job.images)
    ? job.images.map((img) => ({ url: img.url, key: "" }))
    : [];

  const copy = await Job.create({
    employerId: req.user._id,
    title: copyTitle,
    slug: slugify(copyTitle, true),
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    position: job.position,
    workingForm: job.workingForm,
    skills: Array.isArray(job.skills) ? job.skills : [],
    benefits: Array.isArray(job.benefits) ? job.benefits : [],
    images: copiedImages,
    description: job.description || "",
    city: job.city || req.user.city || "ha-noi",
    address: job.address || req.user.address || "",
    isDraft: true,
    employerActive: false,
    moderation: JOB_MODERATION.VISIBLE,
    viewsCount: 0,
    deadline: null,
  });

  clearStatsCache();
  clearMenuCache();
  req.flash("success", `Đã nhân bản tin "${job.title}" sang bản nháp. Bạn có thể chỉnh sửa và đăng tuyển.`);
  return res.redirect(`/employer/jobs/${copy._id}/edit`);
};

module.exports = {
  renderCompanyProfile,
  postCompanyProfile,
  renderManageJobs,
  renderCreateJob,
  postCreateJob,
  renderEditJob,
  postEditJob,
  postDeleteJob,
  postToggleJobActive,
  postDuplicateJob,
  // Helpers export cho unit test
  parseSalaryInput,
  htmlToPlainText,
  plainTextToHtml,
};
