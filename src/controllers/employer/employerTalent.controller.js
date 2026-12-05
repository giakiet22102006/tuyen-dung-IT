// src/controllers/employer/employerTalent.controller.js
const { Candidate, Employer, Job, Notification } = require("../../models");
const { CITIES, POSITIONS, JOB_MODERATION, EMPLOYER_STATUS } = require("../../config/constants");
const { createUniqueNotification } = require("../../services/notification.service");
const { generateItProfilePdf } = require("../../services/pdfGenerator.service");
const { setPdfInlineHeaders } = require("../../services/storage.service");
const paginate = require("../../utils/pagination");
const normalizeVi = require("../../utils/normalizeVi");
const { escapeRegex, isValidObjectId, getSafeBackRedirect, safeUrl, wantsJson } = require("../../utils/securityHelpers");

const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const ALLOWED_POSITION_VALUES = new Set(POSITIONS.map((p) => p.value));
const MAX_SKILL_TERMS = 8;
const MAX_SHORTLIST_CANDIDATES = 200;

// Tiền tố/hậu tố pháp lý & ngành nghề chung chung — bỏ đi để "FPT" khớp "Công ty Cổ phần FPT Software"
// Cụm nhiều từ được bỏ trước (theo biên từ) để không xóa nhầm từ đơn có nghĩa như "nam" trong "Nam A Bank"
const GENERIC_COMPANY_PHRASES = [
  "trach nhiem huu han", "mot thanh vien", "thanh vien", "cong ty", "co phan", "tap doan", "viet nam",
];
const GENERIC_COMPANY_TOKENS = new Set([
  "tnhh", "cp", "vietnam", "group", "corp", "corporation", "software", "telecom", "technology",
  "technologies", "solutions", "jsc", "ltd", "co", "inc", "llc", "mtv",
]);

/**
 * Chuẩn hóa tên công ty thành mảng token có nghĩa:
 * bỏ dấu tiếng Việt → bỏ ký tự đặc biệt → bỏ tiền tố/hậu tố chung ("cong ty", "tnhh", "jsc"...)
 */
function normalizeCompanyTokens(name) {
  if (!name || typeof name !== "string") return [];
  let text = ` ${normalizeVi(name).replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim()} `;
  for (const phrase of GENERIC_COMPANY_PHRASES) {
    text = text.split(` ${phrase} `).join(" ");
  }
  return text
    .split(" ")
    .filter((tok) => tok && !GENERIC_COMPANY_TOKENS.has(tok));
}

/**
 * Kiểm tra mảng `needle` có xuất hiện như một dãy token liên tiếp trong `haystack` (khớp theo biên từ,
 * tránh "fpt" khớp nhầm "fptshop" hoặc "ai" khớp nhầm "thai")
 */
function containsTokenSequence(haystack, needle) {
  if (!needle.length || needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let matched = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

/**
 * QA-B09: Ứng viên có muốn ẩn hồ sơ khỏi công ty của Nhà tuyển dụng hiện tại hay không.
 * - Hỗ trợ employerNames dạng chuỗi đơn hoặc mảng tên (tên hiện tại, slug, các tên cũ)
 * - Tách danh sách chặn theo `, ; | / xuống dòng`
 * - Chuẩn hóa tiếng Việt + bỏ tiền tố/hậu tố pháp lý
 * - Ẩn nếu từ khóa chặn (≥ 2 ký tự) khớp dãy token trong bất kỳ tên công ty HR nào hoặc ngược lại
 */
function isHiddenFromEmployer(hideFromCurrentCompany, employerNames) {
  if (!hideFromCurrentCompany || typeof hideFromCurrentCompany !== "string") return false;
  const rawNames = Array.isArray(employerNames) ? employerNames : [employerNames];
  const employerTokenList = rawNames
    .map((name) => normalizeCompanyTokens(name))
    .filter((tokens) => tokens.length > 0);
  if (!employerTokenList.length) return false;

  const blockedEntries = hideFromCurrentCompany.split(/[,;|/\n]+/);
  for (const entry of blockedEntries) {
    const blockedTokens = normalizeCompanyTokens(entry);
    if (!blockedTokens.length || blockedTokens.join(" ").length < 2) continue;
    for (const employerTokens of employerTokenList) {
      if (
        containsTokenSequence(employerTokens, blockedTokens) ||
        containsTokenSequence(blockedTokens, employerTokens)
      ) {
        return true;
      }
    }
  }
  return false;
}

function getEmployerIdentityNames(employer) {
  if (!employer) return [];
  const aliases = Array.isArray(employer.previousCompanyNames) ? employer.previousCompanyNames : [];
  return [employer.companyName, employer.slug, ...aliases].filter(
    (name) => typeof name === "string" && name.trim()
  );
}

/**
 * Tách chuỗi kỹ năng "ReactJS, NodeJS; C++" thành mảng regex khớp chính xác (không phân biệt hoa thường)
 */
function parseSkillTerms(rawSkill) {
  if (!rawSkill || typeof rawSkill !== "string") return [];
  const seen = new Set();
  return rawSkill
    .split(/[,;|\n]+/)
    .map((s) => s.trim().slice(0, 60))
    .filter((s) => {
      const key = s.toLowerCase();
      if (!s || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_SKILL_TERMS);
}

function ensureActiveEmployer(req, res) {
  if (!req.user || req.user.status !== EMPLOYER_STATUS.ACTIVE) {
    const msg = "Tài khoản công ty của bạn đang chờ phê duyệt. Vui lòng đợi Admin kích hoạt trước khi truy cập Kho Ứng viên IT.";
    if (req.xhr || req.headers.accept?.includes("application/json")) {
      res.status(403).json({ success: false, message: msg });
    } else {
      req.flash("error", msg);
      res.redirect("/employer/company-profile");
    }
    return false;
  }
  return true;
}

const BASE_TALENT_FILTER = Object.freeze({
  deletedAt: null,
  status: "active",
  "itProfile.openToWork": { $ne: false },
  "itProfile.title": { $exists: true, $ne: "" },
});

/**
 * Tìm ứng viên Open to Work được phép hiển thị cho công ty hiện tại (dùng chung cho chi tiết / PDF / mời)
 */
async function findVisibleCandidate(candidateId, companyName, select) {
  if (!isValidObjectId(candidateId)) return null;
  const query = Candidate.findOne({ ...BASE_TALENT_FILTER, _id: candidateId });
  if (select) query.select(select);
  const candidate = await query.lean();
  if (!candidate) return null;
  const hideValue = candidate.itProfile ? candidate.itProfile.hideFromCurrentCompany : "";
  if (isHiddenFromEmployer(hideValue, companyName)) return null;
  return candidate;
}

/**
 * Hiển thị Kho Ứng viên IT & Săn đầu người (Talent Pool)
 */
const renderTalentPool = async (req, res) => {
  // Chỉ doanh nghiệp đã được phê duyệt (ACTIVE) mới được xem hồ sơ & email ứng viên
  if (!ensureActiveEmployer(req, res)) return;

  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const skill = typeof req.query.skill === "string" ? req.query.skill.trim().slice(0, 200) : "";
  const level = typeof req.query.level === "string" && ALLOWED_POSITION_VALUES.has(req.query.level) ? req.query.level : "";
  const city = typeof req.query.city === "string" && ALLOWED_CITY_VALUES.has(req.query.city) ? req.query.city : "";
  const keyword = typeof req.query.keyword === "string" ? req.query.keyword.trim().slice(0, 100) : "";

  const filter = { ...BASE_TALENT_FILTER };

  if (level) {
    filter["itProfile.level"] = level;
  }

  if (city) {
    filter["itProfile.preferredCity"] = city;
  }

  const skillTerms = parseSkillTerms(skill);
  if (skillTerms.length) {
    // Ứng viên chỉ cần khớp MỘT trong các kỹ năng nhập vào (OR) — escape regex chống ReDoS/C++ lỗi cú pháp
    filter["itProfile.skills"] = {
      $in: skillTerms.map((s) => new RegExp(`^${escapeRegex(s)}$`, "i")),
    };
  }

  if (keyword) {
    const escapedKw = escapeRegex(keyword);
    filter.$or = [
      { fullName: { $regex: escapedKw, $options: "i" } },
      { "itProfile.title": { $regex: escapedKw, $options: "i" } },
      { "itProfile.skills": { $regex: escapedKw, $options: "i" } },
      { "itProfile.bio": { $regex: escapedKw, $options: "i" } },
    ];
  }

  const employerDoc = await Employer.findById(req.user._id).select("savedCandidateIds").lean();
  const savedIds = Array.isArray(employerDoc && employerDoc.savedCandidateIds)
    ? employerDoc.savedCandidateIds
    : [];
  const shortlistedIds = savedIds.map(String);
  const shortlistCount = savedIds.length;
  const showShortlisted = req.query.shortlisted === "1";

  if (showShortlisted) {
    filter._id = { $in: savedIds };
  }

  // Bảo vệ quyền riêng tư (QA-B09): quét toàn bộ nhóm ứng viên có cài đặt ẩn công ty bằng cursor theo batch
  // (không cắt limit fail-open), so khớp chuẩn hóa trên tên hiện tại + slug + tên cũ rồi loại trừ bằng $nin.
  const employerNames = getEmployerIdentityNames(req.user);
  const hiddenIds = [];
  const restrictedCursor = Candidate.find({
    ...filter,
    "itProfile.hideFromCurrentCompany": { $exists: true, $nin: [null, ""] },
  })
    .select("_id itProfile.hideFromCurrentCompany")
    .lean()
    .cursor({ batchSize: 500 });

  for await (const cand of restrictedCursor) {
    if (isHiddenFromEmployer(cand.itProfile && cand.itProfile.hideFromCurrentCompany, employerNames)) {
      hiddenIds.push(cand._id);
    }
  }
  if (showShortlisted) {
    const hiddenSet = new Set(hiddenIds.map(String));
    const visibleSavedIds = savedIds.filter((id) => !hiddenSet.has(String(id)));
    filter._id = { $in: visibleSavedIds };
  } else if (hiddenIds.length) {
    filter._id = { $nin: hiddenIds };
  }

  const total = await Candidate.countDocuments(filter);
  const pagination = paginate(total, page, 12);

  const [candidates, activeJobs] = await Promise.all([
    Candidate.find(filter)
      .select("fullName email avatar itProfile.title itProfile.level itProfile.yearsOfExperience itProfile.bio itProfile.skills itProfile.preferredCity itProfile.expectedSalary itProfile.updatedAt createdAt")
      .sort({ "itProfile.updatedAt": -1, createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Job.find({
      employerId: req.user._id,
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      deletedAt: null,
    })
      .select("title slug")
      .limit(200)
      .lean(),
  ]);

  // Query string an toàn cho link phân trang (encodeURIComponent để C++/C# không phá URL)
  const qsParts = [];
  if (showShortlisted) qsParts.push("shortlisted=1");
  if (keyword) qsParts.push(`keyword=${encodeURIComponent(keyword)}`);
  if (level) qsParts.push(`level=${encodeURIComponent(level)}`);
  if (city) qsParts.push(`city=${encodeURIComponent(city)}`);
  if (skill) qsParts.push(`skill=${encodeURIComponent(skill)}`);

  res.render("pages/employer-talent-pool", {
    title: "Săn Ứng Viên IT & Kho Hồ Sơ (Talent Pool) - VN.ITJobs",
    candidates,
    activeJobs,
    pagination,
    cities: CITIES,
    positions: POSITIONS,
    selectedSkill: skill,
    selectedLevel: level,
    selectedCity: city,
    keyword,
    showShortlisted,
    shortlistedIds,
    shortlistCount,
    filterQuery: qsParts.join("&"),
  });
};

/**
 * Xem toàn bộ IT Profile của ứng viên (JSON cho modal hoặc trang HTML fallback)
 */
const renderCandidateProfile = async (req, res) => {
  if (!ensureActiveEmployer(req, res)) return;

  const candidate = await findVisibleCandidate(
    req.params.id,
    getEmployerIdentityNames(req.user),
    "fullName email phone avatar itProfile createdAt"
  );

  const isJson = wantsJson(req);
  if (!candidate) {
    if (isJson) {
      return res.status(404).json({ success: false, message: "Không tìm thấy ứng viên hoặc ứng viên không công khai hồ sơ." });
    }
    req.flash("error", "Không tìm thấy ứng viên hoặc ứng viên không công khai hồ sơ.");
    return res.redirect("/employer/candidates");
  }

  const it = candidate.itProfile || {};
  const profile = {
    _id: candidate._id,
    fullName: candidate.fullName,
    email: candidate.email,
    phone: candidate.phone || "",
    avatarUrl: candidate.avatar && candidate.avatar.url ? candidate.avatar.url : "",
    title: it.title || "",
    level: it.level || "",
    yearsOfExperience: it.yearsOfExperience || 0,
    bio: it.bio || "",
    skills: it.skills || [],
    expectedSalary: it.expectedSalary || 0,
    preferredCity: it.preferredCity || "",
    githubUrl: safeUrl(it.githubUrl) || "",
    linkedinUrl: safeUrl(it.linkedinUrl) || "",
    portfolioUrl: safeUrl(it.portfolioUrl) || "",
    workExperience: it.workExperience || [],
    projects: (it.projects || []).map((p) => ({ ...p, link: safeUrl(p.link) || "" })),
    education: it.education || [],
    certificates: it.certificates || [],
    updatedAt: it.updatedAt || null,
    pdfUrl: `/employer/candidates/${candidate._id}/pdf`,
  };

  if (isJson) {
    return res.json({ success: true, candidate: profile });
  }

  // Fallback không có JS: tải trực tiếp PDF IT Profile
  return res.redirect(profile.pdfUrl);
};

/**
 * Xuất PDF IT Profile (Unicode tiếng Việt) của ứng viên cho Nhà tuyển dụng xem inline
 */
const streamCandidateProfilePdf = async (req, res) => {
  if (!ensureActiveEmployer(req, res)) return;

  const candidate = await findVisibleCandidate(
    req.params.id,
    getEmployerIdentityNames(req.user),
    "fullName email phone itProfile"
  );
  if (!candidate) {
    return res.status(404).send("Không tìm thấy ứng viên hoặc ứng viên không công khai hồ sơ.");
  }

  const buffer = await generateItProfilePdf(candidate, (candidate.itProfile && candidate.itProfile.title) || "");
  const safeName = String(candidate.fullName || "Ung_vien").replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 60);
  setPdfInlineHeaders(res, `IT_Profile_${safeName}.pdf`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Length", buffer.length);
  return res.end(buffer);
};

/**
 * Gửi lời mời ứng tuyển trực tiếp đến Ứng viên (Headhunt Invite)
 */
const postInviteCandidate = async (req, res) => {
  if (!req.user || req.user.status !== EMPLOYER_STATUS.ACTIVE) {
    req.flash("error", "Tài khoản công ty chưa được phê duyệt để gửi lời mời ứng tuyển.");
    return res.redirect("/employer/company-profile");
  }

  const { jobId, message } = req.body;
  const candidateId = req.params.id;

  if (!isValidObjectId(candidateId) || !isValidObjectId(jobId)) {
    req.flash("error", "Mã ứng viên hoặc công việc không hợp lệ.");
    return res.redirect("/employer/candidates");
  }

  const [candidate, job] = await Promise.all([
    findVisibleCandidate(
      candidateId,
      getEmployerIdentityNames(req.user),
      "fullName itProfile.hideFromCurrentCompany"
    ),
    Job.findOne({
      _id: jobId,
      employerId: req.user._id,
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      deletedAt: null,
    }),
  ]);

  if (!candidate || !job) {
    req.flash("error", "Không tìm thấy ứng viên phù hợp hoặc công việc tuyển dụng.");
    return res.redirect("/employer/candidates");
  }

  const targetLink = `/jobs/${job.slug}`;
  const recentInviteExists = await Notification.exists({
    recipientId: candidate._id,
    type: "talent_invite",
    link: targetLink,
    createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  });
  if (recentInviteExists) {
    req.flash("error", "Bạn đã gửi lời mời ứng tuyển cho ứng viên này vào vị trí này trong 24 giờ qua.");
    return res.redirect(getSafeBackRedirect(req, "/employer/candidates"));
  }

  const inviteMsg = typeof message === "string" && message.trim()
    ? message.trim().slice(0, 1000)
    : `Công ty ${req.user.companyName} rất ấn tượng với hồ sơ của bạn và trân trọng mời bạn tham khảo, ứng tuyển vào vị trí "${job.title}".`;

  // Bắn thông báo In-App cho Ứng viên với khóa dedupeKey nguyên tử theo khung 24h chống race condition
  const dayBucket = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  const dedupeKey = `talent_invite:${candidate._id}:${job._id}:${dayBucket}`;
  const { duplicate } = await createUniqueNotification({
    recipientId: candidate._id,
    recipientType: "candidate",
    title: `Lời mời ứng tuyển từ ${req.user.companyName}`,
    message: inviteMsg,
    link: targetLink,
    type: "talent_invite",
    dedupeKey,
  });

  if (duplicate) {
    req.flash("error", "Bạn đã gửi lời mời ứng tuyển cho ứng viên này vào vị trí này trong 24 giờ qua.");
    return res.redirect(getSafeBackRedirect(req, "/employer/candidates"));
  }

  req.flash(
    "success",
    `Đã gửi lời mời ứng tuyển thành công đến ứng viên ${candidate.fullName}!`
  );
  res.redirect(getSafeBackRedirect(req, "/employer/candidates"));
};

/**
 * Lưu / Bỏ lưu ứng viên tiềm năng vào Shortlist của Nhà tuyển dụng (tối đa 200 ứng viên)
 */
const postToggleShortlist = async (req, res) => {
  if (!ensureActiveEmployer(req, res)) return;

  const isJson = wantsJson(req);
  const candidate = await findVisibleCandidate(
    req.params.id,
    getEmployerIdentityNames(req.user),
    "_id fullName itProfile.hideFromCurrentCompany"
  );

  if (!candidate) {
    const msg = "Không tìm thấy ứng viên hoặc ứng viên không công khai hồ sơ.";
    if (isJson) return res.status(404).json({ success: false, message: msg });
    req.flash("error", msg);
    return res.redirect(getSafeBackRedirect(req, "/employer/candidates"));
  }

  const employer = await Employer.findById(req.user._id);
  if (!employer) {
    const msg = "Không tìm thấy tài khoản doanh nghiệp.";
    if (isJson) return res.status(404).json({ success: false, message: msg });
    req.flash("error", msg);
    return res.redirect("/employer/login");
  }

  const currentSaved = Array.isArray(employer.savedCandidateIds) ? employer.savedCandidateIds : [];
  const targetIdStr = String(candidate._id);
  const alreadySaved = currentSaved.some((id) => String(id) === targetIdStr);

  let shortlisted = false;
  if (alreadySaved) {
    employer.savedCandidateIds = currentSaved.filter((id) => String(id) !== targetIdStr);
    shortlisted = false;
  } else {
    if (currentSaved.length >= MAX_SHORTLIST_CANDIDATES) {
      const capMsg = "Danh sách lưu tối đa 200 ứng viên.";
      if (isJson) return res.status(400).json({ success: false, message: capMsg });
      req.flash("error", capMsg);
      return res.redirect(getSafeBackRedirect(req, "/employer/candidates"));
    }
    employer.savedCandidateIds = [...currentSaved, candidate._id];
    shortlisted = true;
  }

  await employer.save();
  const count = employer.savedCandidateIds.length;
  const msg = shortlisted
    ? `Đã lưu ứng viên ${candidate.fullName} vào danh sách theo dõi.`
    : `Đã bỏ lưu ứng viên ${candidate.fullName}.`;

  if (isJson) {
    return res.json({ success: true, shortlisted, count, message: msg });
  }

  req.flash("success", msg);
  return res.redirect(getSafeBackRedirect(req, "/employer/candidates"));
};

module.exports = {
  renderTalentPool,
  renderCandidateProfile,
  streamCandidateProfilePdf,
  postInviteCandidate,
  postToggleShortlist,
  isHiddenFromEmployer,
  normalizeCompanyTokens,
  parseSkillTerms,
};
