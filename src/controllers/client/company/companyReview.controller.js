// src/controllers/client/company/companyReview.controller.js
const mongoose = require("mongoose");
const { EMPLOYER_STATUS } = require("../../../config/constants");
const { Review, Employer, Application } = require("../../../models");
const { wantsJson: checkWantsJson } = require("../../../utils/securityHelpers");
const {
  containsToxicWord,
  validateReviewInput,
  resolveReviewAuthor,
  checkReviewEligibility,
  validateReplyContent,
  resolveReplierName,
} = require("./companyReview.helper");

const postCompanyReview = async (req, res) => {
  const { slug } = req.params;
  const reviewRedirect = `/companies/${slug}#review-section`;
  const company = await Employer.findOne({ slug, status: EMPLOYER_STATUS.ACTIVE, deletedAt: null });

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

  const company = await Employer.findOne({ slug, status: EMPLOYER_STATUS.ACTIVE, deletedAt: null })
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
  postCompanyReview,
  postToggleReviewHelpful,
  postEmployerReviewReply,
};
