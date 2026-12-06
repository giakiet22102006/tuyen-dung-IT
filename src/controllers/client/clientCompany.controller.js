// src/controllers/client/clientCompany.controller.js
const mongoose = require("mongoose");
const {
  getCompanyList,
  getCompanyDetails,
  pickFirstString,
} = require("../../services/job.service");
const { EMPLOYER_STATUS, CITIES } = require("../../config/constants");
const { Review, Employer, CompanyFollow, Application } = require("../../models");
const { getCompanyMapData } = require("../../utils/googleMaps");
const { wantsJson: checkWantsJson } = require("../../utils/securityHelpers");

// Giới hạn độ dài review (khớp maxlength trong review.model.js)
const REVIEW_LIMITS = { title: 120, body: 2000 };
const SUB_RATING_KEYS = ["salary", "training", "management", "culture", "workspace"];
const SUB_RATING_LABELS = [
  { key: "salary", label: "Lương & Phúc lợi" },
  { key: "training", label: "Đào tạo & Gắn kết" },
  { key: "management", label: "Sự quan tâm của quản lý" },
  { key: "culture", label: "Văn hóa & Đồng nghiệp" },
  { key: "workspace", label: "Văn phòng & Không gian" },
];
const COMPANY_MODEL_OPTIONS = [
  { value: "Sản phẩm", label: "Sản phẩm (Product)" },
  { value: "Dịch vụ", label: "Dịch vụ / Outsourcing" },
  { value: "Startup", label: "Startup" },
  { value: "Tập đoàn", label: "Tập đoàn / Enterprise" },
];
const COMPANY_SIZE_OPTIONS = [
  { value: "Dưới 50", label: "Dưới 50 nhân viên" },
  { value: "50", label: "50 - 150 nhân viên" },
  { value: "100", label: "100 - 500 nhân viên" },
  { value: "500", label: "500 - 1000 nhân viên" },
  { value: "1000", label: "Trên 1.000 nhân viên" },
];

// Bộ lọc từ nhạy cảm: so khớp theo RANH GIỚI TỪ Unicode, không khớp chuỗi con
// (tránh ẩn nhầm "nhanh chóng", "admin", "roadmap", "đụng chạm")
const TOXIC_WORDS = ["lừa đảo", "chó", "mất dạy", "đụ", "dm", "đm", "vcl"];
const escapeForRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TOXIC_REGEXES = TOXIC_WORDS.map(
  (w) => new RegExp(`(?<![\\p{L}\\p{N}_])${escapeForRegex(w)}(?![\\p{L}\\p{N}_])`, "iu")
);
const containsToxicWord = (text) => {
  const normalized = String(text || "").normalize("NFC");
  return TOXIC_REGEXES.some((re) => re.test(normalized));
};

function parseOptionalRating(val) {
  if (val === undefined || val === null || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 1 || num > 5) return null;
  return Math.round(num);
}

function parseSubRatings(body = {}) {
  const nested = body.subRatings && typeof body.subRatings === "object" ? body.subRatings : {};
  const result = {};
  for (const key of SUB_RATING_KEYS) {
    const flatKey = `subRating_${key}`;
    const raw = nested[key] !== undefined ? nested[key] : body[flatKey];
    result[key] = parseOptionalRating(raw);
  }
  return result;
}

function parseRecommendToFriends(raw) {
  if (raw === true || raw === "true" || raw === "1" || raw === "yes") return true;
  if (raw === false || raw === "false" || raw === "0" || raw === "no") return false;
  return null;
}

function validateReviewInput(body) {
  const { rating, title, pros, cons } = body || {};
  const numRating = Number(rating);

  if (!numRating || numRating < 1 || numRating > 5) {
    return { error: "Vui lòng chọn số sao đánh giá (1 - 5 sao)." };
  }
  if (typeof title !== "string" || !title.trim()) {
    return { error: "Vui lòng nhập tiêu đề đánh giá." };
  }

  const cleanTitle = title.trim();
  const cleanPros = typeof pros === "string" ? pros.trim() : "";
  const cleanCons = typeof cons === "string" ? cons.trim() : "";

  if (cleanTitle.length > REVIEW_LIMITS.title) {
    return { error: `Tiêu đề đánh giá tối đa ${REVIEW_LIMITS.title} ký tự.` };
  }
  if (cleanPros.length > REVIEW_LIMITS.body || cleanCons.length > REVIEW_LIMITS.body) {
    return { error: `Nội dung ưu điểm / nhược điểm tối đa ${REVIEW_LIMITS.body} ký tự mỗi mục.` };
  }

  return {
    data: {
      numRating,
      cleanTitle,
      cleanPros,
      cleanCons,
      subRatings: parseSubRatings(body),
      recommendToFriends: parseRecommendToFriends(body ? body.recommendToFriends : null),
    },
  };
}

function resolveReviewAuthor(req) {
  if (req.role === "employer") {
    return {
      authorRole: "employer",
      authorName: req.user.companyName || "Đối tác doanh nghiệp",
      authorCandidateId: null,
      authorEmployerId: req.user._id,
    };
  }
  if (req.role === "candidate") {
    return {
      authorRole: "candidate",
      authorName: req.user.fullName || "Ứng viên",
      authorCandidateId: req.user._id,
      authorEmployerId: null,
    };
  }
  return {
    authorRole: "candidate",
    authorName: "Thành viên VN.ITJobs",
    authorCandidateId: null,
    authorEmployerId: null,
  };
}

function computeReviewAnalytics(reviews, ratingAgg) {
  const ratingCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let totalReviews = 0;
  let ratingSum = 0;
  ratingAgg.forEach((bucket) => {
    const star = Number(bucket._id);
    if (ratingCounts[star] !== undefined) ratingCounts[star] = bucket.count;
    totalReviews += bucket.count;
    ratingSum += star * bucket.count;
  });
  const avgRating = totalReviews > 0 ? (ratingSum / totalReviews).toFixed(1) : null;

  const subSums = { salary: 0, training: 0, management: 0, culture: 0, workspace: 0 };
  const subCounts = { salary: 0, training: 0, management: 0, culture: 0, workspace: 0 };
  let recommendYes = 0;
  let recommendTotal = 0;

  for (const r of reviews) {
    if (r.recommendToFriends === true) {
      recommendYes += 1;
      recommendTotal += 1;
    } else if (r.recommendToFriends === false) {
      recommendTotal += 1;
    }
    if (!r.subRatings) continue;
    for (const key of SUB_RATING_KEYS) {
      const v = Number(r.subRatings[key]);
      if (v >= 1 && v <= 5) {
        subSums[key] += v;
        subCounts[key] += 1;
      }
    }
  }

  const subRatingAverages = SUB_RATING_LABELS.map(({ key, label }) => ({
    key,
    label,
    avg: subCounts[key] > 0 ? Number((subSums[key] / subCounts[key]).toFixed(1)) : null,
    count: subCounts[key],
  }));

  const recommendPercent =
    recommendTotal > 0 ? Math.round((recommendYes / recommendTotal) * 100) : null;

  return { ratingCounts, totalReviews, avgRating, subRatingAverages, recommendPercent, recommendTotal };
}

const renderCompanyList = async (req, res) => {
  const page = pickFirstString(req.query.page) || 1;
  const filters = {
    keyword: pickFirstString(req.query.keyword),
    city: pickFirstString(req.query.city),
    companyModel: pickFirstString(req.query.companyModel),
    companySize: pickFirstString(req.query.companySize),
  };
  const { employers, pagination } = await getCompanyList(page, 9, filters);

  res.render("pages/company-list", {
    title: "Danh sách công ty - VN.ITJobs",
    employers,
    pagination,
    filters,
    cities: CITIES,
    companyModels: COMPANY_MODEL_OPTIONS,
    companySizes: COMPANY_SIZE_OPTIONS,
  });
};

const renderCompanyDetails = async (req, res) => {
  const data = await getCompanyDetails(req.params.slug);
  if (!data) {
    return res.status(404).render("pages/404", {
      title: "Không tìm thấy công ty - VN.ITJobs",
      notFoundMessage: "Không tìm thấy thông tin công ty yêu cầu hoặc công ty đã ngừng hoạt động.",
    });
  }

  const isCandidate = Boolean(req.user && req.role === "candidate");
  const [reviews, ratingAgg, followersCount, isFollowed] = await Promise.all([
    Review.find({ employerId: data.company._id, isApproved: true })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    Review.aggregate([
      { $match: { employerId: data.company._id, isApproved: true } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
    CompanyFollow.countDocuments({ employerId: data.company._id }),
    isCandidate
      ? CompanyFollow.exists({ candidateId: req.user._id, employerId: data.company._id }).then(Boolean)
      : Promise.resolve(false),
  ]);

  const analytics = computeReviewAnalytics(reviews, ratingAgg);
  const currentCandidateId = isCandidate ? req.user._id.toString() : "";
  const canEmployerReply = Boolean(
    req.role === "employer" &&
      req.user &&
      req.user._id.toString() === data.company._id.toString() &&
      (!req.user.currentMember || req.user.currentMember.role === "admin")
  );
  const mapData = getCompanyMapData(data.company);

  res.render("pages/company-details", {
    title: `${data.company.companyName} - VN.ITJobs`,
    company: data.company,
    jobs: data.jobs,
    reviews,
    ...analytics,
    subRatingLabels: SUB_RATING_LABELS,
    currentCandidateId,
    canEmployerReply,
    followersCount,
    isFollowed,
    mapData,
  });
};

function checkReviewEligibility(req, company) {
  if (!req.user) {
    return {
      error: "Vui lòng đăng nhập (Ứng viên hoặc Doanh nghiệp) để gửi đánh giá.",
      redirect: `/companies/${company.slug}`,
    };
  }
  if (req.role === "employer" && req.user.status !== EMPLOYER_STATUS.ACTIVE) {
    return { error: "Tài khoản doanh nghiệp đang chờ phê duyệt nên chưa thể gửi đánh giá." };
  }
  if (req.role === "employer" && req.user.currentMember && req.user.currentMember.role !== "admin") {
    return { error: "Chỉ quản trị viên doanh nghiệp mới có quyền gửi đánh giá dưới danh nghĩa công ty." };
  }
  if (req.role === "employer" && req.user._id.toString() === company._id.toString()) {
    return { error: "Bạn không thể tự gửi đánh giá cho chính công ty của mình." };
  }
  return null;
}

const postCompanyReview = async (req, res) => {
  const { slug } = req.params;
  const reviewRedirect = `/companies/${slug}#review-section`;
  const company = await Employer.findOne({
    slug,
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  });

  if (!company) {
    req.flash("error", "Công ty không tồn tại.");
    return res.redirect("/companies");
  }

  const eligibilityError = checkReviewEligibility(req, company);
  if (eligibilityError) {
    req.flash("error", eligibilityError.error);
    return res.redirect(eligibilityError.redirect || reviewRedirect);
  }

  // Chặn spam: mỗi tài khoản chỉ gửi 1 đánh giá cho cùng một công ty
  const duplicateQuery = { employerId: company._id };
  if (req.role === "employer") {
    duplicateQuery.authorEmployerId = req.user._id;
  } else {
    duplicateQuery.authorCandidateId = req.user._id;
  }
  if (await Review.exists(duplicateQuery)) {
    req.flash("error", "Bạn đã gửi đánh giá cho công ty này trước đó rồi.");
    return res.redirect(reviewRedirect);
  }

  const validation = validateReviewInput(req.body);
  if (validation.error) {
    req.flash("error", validation.error);
    return res.redirect(reviewRedirect);
  }

  const { numRating, cleanTitle, cleanPros, cleanCons, subRatings, recommendToFriends } =
    validation.data;
  const author = resolveReviewAuthor(req);
  const hasToxic = containsToxicWord(`${cleanTitle} ${cleanPros} ${cleanCons}`);
  const isVerifiedApplicant =
    req.role === "candidate" && req.user
      ? Boolean(await Application.exists({ candidateId: req.user._id, employerId: company._id }))
      : false;

  const review = new Review({
    employerId: company._id,
    ...author,
    rating: numRating,
    title: cleanTitle,
    pros: cleanPros,
    cons: cleanCons,
    subRatings,
    recommendToFriends,
    isVerifiedApplicant,
    isApproved: !hasToxic,
  });

  try {
    await review.save();
  } catch (err) {
    if (err.code === 11000) {
      req.flash("error", "Bạn đã gửi đánh giá cho công ty này trước đó rồi.");
      return res.redirect(reviewRedirect);
    }
    throw err;
  }

  req.flash(
    "success",
    hasToxic
      ? "Đánh giá của bạn đã được ghi nhận và đang chờ quản trị viên duyệt nội dung."
      : "Cảm ơn bạn đã gửi đánh giá công ty thành công!"
  );
  res.redirect(reviewRedirect);
};

const postToggleReviewHelpful = async (req, res) => {
  const { slug, reviewId } = req.params;
  const wantsJson = checkWantsJson(req) || Boolean(req.is && req.is("application/json"));
  const fallbackUrl = `/companies/${encodeURIComponent(slug || "")}#review-section`;

  const respond = (status, payload, flashMsg) => {
    if (wantsJson) return res.status(status).json(payload);
    if (flashMsg) req.flash(payload.success ? "success" : "error", flashMsg);
    return res.redirect(fallbackUrl);
  };

  if (!mongoose.Types.ObjectId.isValid(reviewId)) {
    return respond(400, { success: false, message: "Đánh giá không hợp lệ." }, "Đánh giá không hợp lệ.");
  }

  const company = await Employer.findOne({
    slug,
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  })
    .select("_id slug")
    .lean();
  if (!company) {
    return respond(404, { success: false, message: "Công ty không tồn tại." }, "Công ty không tồn tại.");
  }

  const candidateId = req.user._id;
  // Atomic toggle: nếu đã vote thì rút vote, chưa vote thì thêm vote
  const removed = await Review.findOneAndUpdate(
    { _id: reviewId, employerId: company._id, isApproved: true, helpfulBy: candidateId },
    { $pull: { helpfulBy: candidateId }, $inc: { helpfulCount: -1 } },
    { new: true }
  );

  if (removed) {
    const safeCount = Math.max(0, removed.helpfulCount || 0);
    return respond(200, { success: true, helpful: false, helpfulCount: safeCount });
  }

  const added = await Review.findOneAndUpdate(
    { _id: reviewId, employerId: company._id, isApproved: true, helpfulBy: { $ne: candidateId } },
    { $addToSet: { helpfulBy: candidateId }, $inc: { helpfulCount: 1 } },
    { new: true }
  );

  if (!added) {
    return respond(404, { success: false, message: "Không tìm thấy đánh giá." }, "Không tìm thấy đánh giá.");
  }

  return respond(200, { success: true, helpful: true, helpfulCount: added.helpfulCount });
};

function validateReplyContent(body) {
  const raw = body && typeof body.content === "string" ? body.content.trim() : "";
  if (!raw) return { error: "Vui lòng nhập nội dung phản hồi." };
  if (raw.length > REVIEW_LIMITS.body) {
    return { error: `Nội dung phản hồi tối đa ${REVIEW_LIMITS.body} ký tự.` };
  }
  return { content: raw };
}

function resolveReplierName(user, company) {
  const name =
    (user.currentMember && user.currentMember.fullName) ||
    user.companyName ||
    company.companyName ||
    "Đại diện doanh nghiệp";
  return String(name).slice(0, 120);
}

const postEmployerReviewReply = async (req, res) => {
  const { slug, reviewId } = req.params;
  const wantsJson = checkWantsJson(req) || Boolean(req.is && req.is("application/json"));
  const fallbackUrl = `/companies/${encodeURIComponent(slug || "")}#review-section`;

  const respond = (status, payload) => {
    if (wantsJson) return res.status(status).json(payload);
    req.flash(payload.success ? "success" : "error", payload.message);
    return res.redirect(fallbackUrl);
  };

  if (!mongoose.Types.ObjectId.isValid(reviewId)) {
    return respond(400, { success: false, message: "Đánh giá không hợp lệ." });
  }

  const company = await Employer.findOne({ slug, status: EMPLOYER_STATUS.ACTIVE, deletedAt: null })
    .select("_id companyName slug")
    .lean();
  if (!company) {
    return respond(404, { success: false, message: "Công ty không tồn tại." });
  }
  if (company._id.toString() !== req.user._id.toString()) {
    return respond(403, {
      success: false,
      message: "Bạn chỉ có thể phản hồi đánh giá thuộc công ty của mình.",
    });
  }

  const validated = validateReplyContent(req.body);
  if (validated.error) {
    return respond(400, { success: false, message: validated.error });
  }

  const review = await Review.findOne({ _id: reviewId, employerId: req.user._id });
  if (!review) {
    return respond(404, { success: false, message: "Không tìm thấy đánh giá thuộc công ty của bạn." });
  }

  review.employerReply = {
    content: validated.content,
    repliedBy: resolveReplierName(req.user, company),
    repliedAt: new Date(),
  };
  await review.save();

  return respond(200, {
    success: true,
    message: "Đã gửi phản hồi chính thức từ doanh nghiệp.",
    employerReply: review.employerReply,
  });
};

module.exports = {
  renderCompanyList,
  renderCompanyDetails,
  postCompanyReview,
  postToggleReviewHelpful,
  postEmployerReviewReply,
};
