// src/services/employerJob.service.js
const { Job, Skill, CompanyFollow, Notification } = require("../models");
const { CITIES, EMPLOYER_STATUS, JOB_MODERATION } = require("../config/constants");
const { uploadLogo, uploadJobImage, deleteFile } = require("./storage.service");
const { clearStatsCache } = require("./job.service");
const { clearMenuCache } = require("./menu.service");
const { notifyMatchingSubscribers } = require("./jobAlert.service");
const sanitizeHtml = require("../utils/sanitizeHtml");
const slugify = require("../utils/slugify");
const { sanitizeGoogleMapsInput } = require("../utils/googleMaps");
const { escapeHtml } = require("../utils/securityHelpers");
const { runBackgroundTask } = require("../utils/serverlessTask");
const env = require("../config/env");
const logger = require("../utils/logger");

const FOLLOWER_NOTIFY_LIMIT = 2000;
const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const MAX_PREVIOUS_COMPANY_NAMES = 20;
const DEMO_JOB_IMAGES = Object.freeze([
  { url: "/assets/images/demo/demo1.png", key: "" },
  { url: "/assets/images/demo/demo2.png", key: "" },
  { url: "/assets/images/demo/demo3.png", key: "" },
]);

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
 * Báo chuông cho các ứng viên đang theo dõi công ty khi có tin tuyển dụng mới (dùng insertMany tránh write storm)
 */
async function notifyCompanyFollowers(employer, job) {
  const follows = await CompanyFollow.find({ employerId: employer._id })
    .select("candidateId")
    .limit(FOLLOWER_NOTIFY_LIMIT)
    .lean();
  if (!follows || follows.length === 0) return 0;

  const docs = follows.map((f) => ({
    recipientId: f.candidateId,
    recipientType: "candidate",
    title: `${employer.companyName} vừa đăng tin tuyển dụng mới`,
    message: `Vị trí "${job.title}" vừa được đăng bởi công ty bạn đang theo dõi. Xem ngay để ứng tuyển sớm!`,
    link: `/jobs/${job.slug}`,
    type: "system",
  }));

  await Notification.insertMany(docs, { ordered: false });
  return docs.length;
}

async function triggerNewJobNotifications(employer, job) {
  await Promise.all([
    runBackgroundTask(() => notifyMatchingSubscribers(job, employer), `job_alert:${job._id}`),
    runBackgroundTask(() => notifyCompanyFollowers(employer, job), `company_followers:${job._id}`),
  ]);
}

async function uploadJobImages(files, logContext, logMessage) {
  if (!Array.isArray(files) || files.length === 0) return [];
  const uploadedList = [];
  for (const file of files) {
    try {
      const uploaded = await uploadJobImage(file);
      if (uploaded) uploadedList.push(uploaded);
    } catch (err) {
      logger.warn({ err, fileName: file.originalname, ...logContext }, logMessage);
    }
  }
  return uploadedList;
}

async function deleteOldJobImages(oldImages) {
  if (!Array.isArray(oldImages)) return;
  const tasks = oldImages
    .filter((oldImg) => oldImg && oldImg.key)
    .map((oldImg) => deleteFile(oldImg.key, "jobs"));
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

/**
 * Tải lên bộ ảnh mới cho tin tuyển dụng; nếu thành công ít nhất 1 ảnh thì xóa ảnh cũ và thay thế.
 */
async function replaceJobImages(job, files) {
  const newImages = await uploadJobImages(
    files,
    { jobId: job._id },
    "Không thể tải lên ảnh việc làm khi cập nhật tin"
  );
  if (newImages.length === 0) return;

  await deleteOldJobImages(job.images);
  job.images = newImages;
}

function trackPreviousCompanyName(company, nextCompanyName) {
  const oldCompanyName = typeof company.companyName === "string" ? company.companyName.trim() : "";
  if (!oldCompanyName || oldCompanyName.toLowerCase() === nextCompanyName.toLowerCase()) {
    return;
  }

  const existingAliases = Array.isArray(company.previousCompanyNames)
    ? company.previousCompanyNames.filter((n) => typeof n === "string" && n.trim())
    : [];
  const seenLower = new Set(existingAliases.map((n) => n.trim().toLowerCase()));
  if (!seenLower.has(oldCompanyName.toLowerCase())) {
    existingAliases.push(oldCompanyName);
  }
  company.previousCompanyNames = existingAliases.slice(-MAX_PREVIOUS_COMPANY_NAMES);
}

async function uploadCompanyLogoIfProvided(company, file, employerId) {
  if (!file) return { ok: true };
  try {
    const uploaded = await uploadLogo(file);
    if (!uploaded) return { ok: true };
    if (company.logo && company.logo.key) {
      await Promise.allSettled([deleteFile(company.logo.key, "logos")]);
    }
    company.logo = uploaded;
    return { ok: true };
  } catch (uploadErr) {
    logger.warn({ err: uploadErr, employerId }, "Lỗi tải lên logo công ty");
    const safeLogoErr =
      env.NODE_ENV === "production"
        ? "Không thể tải lên logo công ty. Vui lòng kiểm tra định dạng JPG, PNG hoặc WebP và thử lại."
        : uploadErr.message;
    return { ok: false, logoError: safeLogoErr };
  }
}

async function updateCompanyProfile(company, body, file, employerId) {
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
  } = body;

  const nextCompanyName = boundedString(companyName, 150);
  trackPreviousCompanyName(company, nextCompanyName);

  company.companyName = nextCompanyName;
  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    company.city = city;
  }
  company.address = boundedString(address, 300);
  company.googleMapsUrl = sanitizeGoogleMapsInput(
    typeof googleMapsUrl === "string" ? googleMapsUrl.slice(0, 500) : ""
  );
  company.companyModel = boundedString(companyModel, 100);
  company.companySize = boundedString(companySize, 100);
  company.workingTime = boundedString(workingTime, 100);
  company.overtime = boundedString(overtime, 100);
  // Textarea gửi văn bản thuần → chuyển sang HTML an toàn để trang công ty hiển thị đúng đoạn văn
  company.description = plainTextToHtml(typeof description === "string" ? description.slice(0, 20000) : "");
  company.phone = boundedString(phone, 30);

  const logoResult = await uploadCompanyLogoIfProvided(company, file, employerId);
  if (!logoResult.ok) return logoResult;

  await company.save();

  // Đồng bộ bắt buộc: cập nhật lại city và address cho toàn bộ job của employer này
  await Job.updateMany(
    { employerId: company._id },
    { city: company.city, address: company.address }
  );

  clearMenuCache();
  return { ok: true };
}

async function createEmployerJob(employer, data, files) {
  const {
    title,
    salaryMin,
    salaryMax,
    position,
    workingForm,
    skills,
    description,
    benefits,
    deadline,
    isDraft: parsedIsDraft,
    saveMode,
  } = data;

  const isDraft = Boolean(parsedIsDraft || saveMode === "draft");
  const isPublishedActive = !isDraft && employer.status === EMPLOYER_STATUS.ACTIVE;
  const skillList = await syncJobSkills(skills);

  const uploadedImages = await uploadJobImages(
    files,
    {},
    "Không thể tải lên ảnh việc làm khi tạo tin mới"
  );
  const images =
    uploadedImages.length > 0
      ? uploadedImages
      : DEMO_JOB_IMAGES.map((img) => ({ ...img }));

  const newJob = await Job.create({
    employerId: employer._id,
    title: title.trim(),
    slug: slugify(title, true),
    salaryMin,
    salaryMax,
    position,
    workingForm,
    skills: skillList,
    benefits,
    images,
    description: sanitizeHtml(description),
    city: employer.city || "ha-noi",
    address: employer.address || "",
    deadline: deadline || null,
    isDraft,
    employerActive: isPublishedActive,
    pausedByEmployer: false,
    moderation: JOB_MODERATION.VISIBLE,
  });

  if (isPublishedActive) {
    await triggerNewJobNotifications(employer, newJob);
  }

  clearStatsCache();
  clearMenuCache();
  return { job: newJob, isDraft };
}

function getEditFlashMessage(nextIsDraft, publishedFromDraft) {
  if (nextIsDraft) return "Đã lưu thay đổi vào bản nháp!";
  if (publishedFromDraft) return "Đã xuất bản tin tuyển dụng thành công!";
  return "Cập nhật công việc thành công!";
}

async function updateEmployerJob(employer, job, data, files) {
  const {
    title,
    salaryMin,
    salaryMax,
    position,
    workingForm,
    skills,
    description,
    benefits,
    deadline,
    isDraft: parsedIsDraft,
    saveMode,
  } = data;

  const skillList = await syncJobSkills(skills);
  await replaceJobImages(job, files);

  const wasDraft = Boolean(job.isDraft);
  const nextIsDraft = Boolean(parsedIsDraft || saveMode === "draft");

  job.title = title.trim();
  job.salaryMin = salaryMin;
  job.salaryMax = salaryMax;
  job.position = position;
  job.workingForm = workingForm;
  job.skills = skillList;
  job.benefits = benefits;
  job.description = sanitizeHtml(description);
  job.deadline = deadline || null;

  let publishedFromDraft = false;
  if (nextIsDraft) {
    job.isDraft = true;
    job.employerActive = false;
    job.pausedByEmployer = false;
  } else if (wasDraft) {
    job.isDraft = false;
    job.employerActive = employer.status === EMPLOYER_STATUS.ACTIVE;
    job.pausedByEmployer = false;
    publishedFromDraft = job.employerActive;
  }

  await job.save();

  if (publishedFromDraft) {
    await triggerNewJobNotifications(employer, job);
  }

  clearStatsCache();
  clearMenuCache();
  return {
    job,
    flashMessage: getEditFlashMessage(nextIsDraft, publishedFromDraft),
  };
}

async function softDeleteEmployerJob(job) {
  job.deletedAt = new Date();
  await job.save();
  clearStatsCache();
  clearMenuCache();
}

function getToggleActiveMessage(job, wasDraft) {
  if (wasDraft) return `Đã xuất bản tin tuyển dụng "${job.title}".`;
  if (job.employerActive) return `Đã mở lại tin tuyển dụng "${job.title}".`;
  return `Đã tạm dừng tin tuyển dụng "${job.title}". Ứng viên sẽ không còn thấy tin này.`;
}

async function toggleEmployerJobActive(employer, job) {
  const wasDraft = Boolean(job.isDraft);
  if (wasDraft) {
    job.isDraft = false;
    job.employerActive = true;
    job.pausedByEmployer = false;
  } else {
    job.employerActive = !job.employerActive;
    job.pausedByEmployer = !job.employerActive;
  }
  await job.save();

  if (wasDraft && employer.status === EMPLOYER_STATUS.ACTIVE) {
    await triggerNewJobNotifications(employer, job);
  }

  clearStatsCache();
  clearMenuCache();
  return {
    employerActive: job.employerActive,
    isDraft: job.isDraft,
    message: getToggleActiveMessage(job, wasDraft),
  };
}

async function duplicateEmployerJob(employer, job) {
  const copyTitle = `${job.title} (Bản sao)`.slice(0, 200);
  // Xóa key ảnh trên bản sao để khi xóa bản sao không làm mất file ảnh của tin gốc
  const copiedImages = Array.isArray(job.images)
    ? job.images.map((img) => ({ url: img.url, key: "" }))
    : [];

  const copy = await Job.create({
    employerId: employer._id,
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
    city: job.city || employer.city || "ha-noi",
    address: job.address || employer.address || "",
    isDraft: true,
    employerActive: false,
    pausedByEmployer: false,
    moderation: JOB_MODERATION.VISIBLE,
    viewsCount: 0,
    deadline: null,
  });

  clearStatsCache();
  clearMenuCache();
  return copy;
}

module.exports = {
  boundedString,
  plainTextToHtml,
  syncJobSkills,
  notifyCompanyFollowers,
  deleteOldJobImages,
  replaceJobImages,
  trackPreviousCompanyName,
  updateCompanyProfile,
  createEmployerJob,
  updateEmployerJob,
  softDeleteEmployerJob,
  toggleEmployerJobActive,
  duplicateEmployerJob,
};
