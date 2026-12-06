// src/controllers/client/clientCompany.controller.js
const {
  getCompanyList,
  getCompanyDetails,
  pickFirstString,
} = require("../../services/job.service");
const { EMPLOYER_STATUS } = require("../../config/constants");
const { Review, Employer, CompanyFollow } = require("../../models");
const { getCompanyMapData } = require("../../utils/googleMaps");

// Giới hạn độ dài review (khớp maxlength trong review.model.js)
const REVIEW_LIMITS = { title: 120, body: 2000 };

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

  return { data: { numRating, cleanTitle, cleanPros, cleanCons } };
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

const renderCompanyList = async (req, res) => {
  const page = pickFirstString(req.query.page) || 1;
  const { employers, pagination } = await getCompanyList(page, 9);

  res.render("pages/company-list", {
    title: "Danh sách công ty - VN.ITJobs",
    employers,
    pagination,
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

  const [reviews, ratingAgg] = await Promise.all([
    Review.find({
      employerId: data.company._id,
      isApproved: true,
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    Review.aggregate([
      { $match: { employerId: data.company._id, isApproved: true } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
  ]);

  const ratingCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let totalReviews = 0;
  let ratingSum = 0;
  ratingAgg.forEach((bucket) => {
    const star = Number(bucket._id);
    if (ratingCounts[star] !== undefined) {
      ratingCounts[star] = bucket.count;
    }
    totalReviews += bucket.count;
    ratingSum += star * bucket.count;
  });
  const avgRating = totalReviews > 0 ? (ratingSum / totalReviews).toFixed(1) : null;

  const followersCount = await CompanyFollow.countDocuments({ employerId: data.company._id });
  let isFollowed = false;
  if (req.user && req.role === "candidate") {
    isFollowed = !!(await CompanyFollow.exists({ candidateId: req.user._id, employerId: data.company._id }));
  }

  const mapData = getCompanyMapData(data.company);

  res.render("pages/company-details", {
    title: `${data.company.companyName} - VN.ITJobs`,
    company: data.company,
    jobs: data.jobs,
    reviews,
    totalReviews,
    avgRating,
    ratingCounts,
    followersCount,
    isFollowed,
    mapData,
  });
};

function checkReviewEligibility(req, company) {
  if (!req.user) {
    return { error: "Vui lòng đăng nhập (Ứng viên hoặc Doanh nghiệp) để gửi đánh giá.", redirect: `/companies/${company.slug}` };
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

  const { numRating, cleanTitle, cleanPros, cleanCons } = validation.data;
  const author = resolveReviewAuthor(req);
  const hasToxic = containsToxicWord(`${cleanTitle} ${cleanPros} ${cleanCons}`);

  const review = new Review({
    employerId: company._id,
    ...author,
    rating: numRating,
    title: cleanTitle,
    pros: cleanPros,
    cons: cleanCons,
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

module.exports = {
  renderCompanyList,
  renderCompanyDetails,
  postCompanyReview,
};
