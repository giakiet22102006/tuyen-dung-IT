// src/controllers/client/company/companyReview.helper.js
const { EMPLOYER_STATUS } = require("../../../config/constants");
const { escapeRegex } = require("../../../utils/securityHelpers");

// Giới hạn độ dài review (khớp maxlength trong review.model.js)
const REVIEW_LIMITS = { title: 120, body: 2000 };
const SUB_RATING_KEYS = ["salary", "training", "management", "culture", "workspace"];

// Bộ lọc từ nhạy cảm: so khớp theo RANH GIỚI TỪ Unicode, không khớp chuỗi con
// (tránh ẩn nhầm "nhanh chóng", "admin", "roadmap", "đụng chạm")
const TOXIC_WORDS = ["lừa đảo", "chó", "mất dạy", "đụ", "dm", "đm", "vcl"];
const TOXIC_REGEXES = TOXIC_WORDS.map(
  (w) => new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(w)}(?![\\p{L}\\p{N}_])`, "iu")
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
    const raw = nested[key] !== undefined ? nested[key] : body[`subRating_${key}`];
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

module.exports = {
  REVIEW_LIMITS,
  SUB_RATING_KEYS,
  containsToxicWord,
  validateReviewInput,
  resolveReviewAuthor,
  checkReviewEligibility,
  validateReplyContent,
  resolveReplierName,
};
