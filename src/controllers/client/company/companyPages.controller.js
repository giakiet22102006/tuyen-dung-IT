// src/controllers/client/company/companyPages.controller.js
const {
  getCompanyList,
  getCompanyDetails,
  pickFirstString,
} = require("../../../services/job.service");
const { CITIES } = require("../../../config/constants");
const { Review, CompanyFollow } = require("../../../models");
const { getCompanyMapData } = require("../../../utils/googleMaps");
const { SUB_RATING_KEYS } = require("./companyReview.helper");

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

module.exports = {
  renderCompanyList,
  renderCompanyDetails,
};
