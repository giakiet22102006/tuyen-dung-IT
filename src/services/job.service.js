// src/services/job.service.js
const NodeCache = require("node-cache");
const { Job, Employer } = require("../models");
const { EMPLOYER_STATUS, JOB_MODERATION } = require("../config/constants");
const paginate = require("../utils/pagination");
const slugify = require("../utils/slugify");
const normalizeVi = require("../utils/normalizeVi");
const { escapeRegex } = require("../utils/securityHelpers");
const { clearVocabCache } = require("./fuzzySearch.service");
const {
  PUBLIC_JOB_CARD_FIELDS,
  JOBS_PER_PAGE,
  MAX_PAGE,
  buildPublicActiveJobFilter,
  isJobPubliclyAvailable,
  resolveJobSort,
  pickFirstString,
  normalizeFilterArray,
  parseSearchParams,
  buildSearchCacheKey,
  buildBaseJobFilter,
  applyKeywordFilter,
  executeJobPageQuery,
  clampJobPage,
  resolveFuzzyFallback,
} = require("./job/jobSearch.helper");

const isVercelRuntime = Boolean(process.env.VERCEL);
const statsCache = new NodeCache({
  stdTTL: isVercelRuntime ? 60 : 600,
  checkperiod: process.env.NODE_ENV === "test" ? 0 : 120,
});
// Short-TTL bounded cache for public /search queries to absorb burst traffic on Atlas free tier
const searchCache = new NodeCache({
  stdTTL: isVercelRuntime ? 15 : 30,
  checkperiod: process.env.NODE_ENV === "test" ? 0 : 60,
  maxKeys: 200,
});
const TOTAL_JOBS_KEY = "total_public_jobs";
const TOP_EMPLOYERS_KEY = "top_employers_list";
const LATEST_PUBLIC_JOBS_KEY = "latest_public_jobs";

const PUBLIC_EMPLOYER_FIELDS =
  "companyName slug email phone logo city address googleMapsUrl companyModel companySize workingTime overtime description website createdAt";

async function getTotalPublicJobsCount() {
  const cached = statsCache.get(TOTAL_JOBS_KEY);
  if (cached !== undefined) return cached;

  const count = await Job.countDocuments(buildPublicActiveJobFilter());
  statsCache.set(TOTAL_JOBS_KEY, count);
  return count;
}

function clearStatsCache() {
  statsCache.flushAll(); // Xóa sạch cache thống kê, top employers để đồng bộ tức thì
  searchCache.flushAll(); // Xóa cache tìm kiếm /search để tin mới/ẩn hiện ngay lập tức
  clearVocabCache();
}

/**
 * Lấy danh sách 9 nhà tuyển dụng hàng đầu có nhiều việc làm nhất
 * Tối ưu hóa bằng In-Memory Caching và Aggregate (Khử triệt để N+1)
 */
async function getTopEmployers(limit = 9) {
  const cacheKey = `${TOP_EMPLOYERS_KEY}_${limit}`;
  const cached = statsCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const topJobCounts = await Job.aggregate([
    { $match: buildPublicActiveJobFilter() },
    { $group: { _id: "$employerId", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: limit },
  ]);

  const topIds = topJobCounts.map((item) => item._id);
  const countMap = new Map();
  topJobCounts.forEach((item) => countMap.set(item._id.toString(), item.count));

  const employers = await Employer.find({
    _id: { $in: topIds },
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  })
    .select("companyName slug logo city companyModel companySize")
    .lean();

  const result = employers.map((emp) => ({
    ...emp,
    jobCount: countMap.get(emp._id.toString()) || 0,
  }));
  result.sort((a, b) => b.jobCount - a.jobCount);

  if (result.length < limit) {
    const existingIds = result.map((r) => r._id);
    const fillerEmployers = await Employer.find({
      _id: { $nin: existingIds },
      status: EMPLOYER_STATUS.ACTIVE,
      deletedAt: null,
    })
      .limit(limit - result.length)
      .select("companyName slug logo city companyModel companySize")
      .lean();

    fillerEmployers.forEach((emp) => {
      result.push({ ...emp, jobCount: 0 });
    });
  }

  statsCache.set(cacheKey, result);
  return result;
}

/**
 * Lấy danh sách việc làm IT công khai mới nhất cho trang chủ (cache ngắn 60s)
 */
async function getLatestPublicJobs(limit = 6) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 6, 1), 24);
  const cacheKey = `${LATEST_PUBLIC_JOBS_KEY}_${safeLimit}`;
  if (process.env.NODE_ENV !== "test") {
    const cached = statsCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  const jobs = await Job.find(buildPublicActiveJobFilter())
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .populate("employerId", "companyName slug logo")
    .select(PUBLIC_JOB_CARD_FIELDS)
    .lean();

  if (process.env.NODE_ENV !== "test") {
    statsCache.set(cacheKey, jobs, 60);
  }
  return jobs;
}

/**
 * Tìm kiếm việc làm công khai với bộ lọc, phân trang, Fuzzy Search và Typo Tolerance
 */
async function searchJobs(query = {}, options = {}) {
  const params = parseSearchParams(query, options);
  const cacheKey = buildSearchCacheKey(params);

  if (cacheKey) {
    const cachedResult = searchCache.get(cacheKey);
    if (cachedResult !== undefined) return cachedResult;
  }

  const baseFilter = buildBaseJobFilter(params);
  if (params.company) {
    const emp = await Employer.findOne({
      slug: params.company,
      status: EMPLOYER_STATUS.ACTIVE,
      deletedAt: null,
    });
    if (!emp) {
      return {
        jobs: [],
        pagination: paginate(0, 1, JOBS_PER_PAGE),
        isFuzzyApplied: false,
        didYouMean: null,
      };
    }
    baseFilter.employerId = emp._id;
  }

  const filter = { ...baseFilter, $and: [...baseFilter.$and] };
  const originalKeyword = await applyKeywordFilter(filter, params.keyword);
  const sortSpec = resolveJobSort(params.sort);

  // Thực thi song song truy vấn đếm và lấy dữ liệu trang (giảm 50% độ trễ network)
  const [rawTotal, rawJobs] = await executeJobPageQuery(filter, sortSpec, params.pageNum);
  const clamped = await clampJobPage(filter, sortSpec, rawTotal, rawJobs, params.pageNum);

  const resolved = await resolveFuzzyFallback({
    baseFilter,
    originalKeyword,
    exact: params.exact,
    total: rawTotal,
    jobs: clamped.jobs,
    effectivePage: clamped.effectivePage,
    sortSpec,
  });

  const result = {
    jobs: resolved.jobs,
    pagination: paginate(resolved.total, resolved.effectivePage, JOBS_PER_PAGE),
    isFuzzyApplied: resolved.isFuzzyApplied,
    originalKeyword,
    suggestedKeyword: resolved.suggestedKeyword,
    didYouMean: resolved.didYouMean,
  };

  if (cacheKey) {
    try {
      searchCache.set(cacheKey, result);
    } catch {
      // Ignore ECACHEFULL when maxKeys cap is hit under query-string bursts
    }
  }

  return result;
}

function buildCompanyListFilter(filters = {}) {
  const filter = {
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  };
  const keyword = pickFirstString(filters.keyword).slice(0, 100);
  if (keyword) {
    const rawEsc = escapeRegex(keyword);
    const normEsc = escapeRegex(normalizeVi(keyword));
    const or = [];
    if (rawEsc) or.push({ companyName: { $regex: rawEsc, $options: "i" } });
    if (normEsc) or.push({ searchText: { $regex: normEsc, $options: "i" } });
    if (or.length) filter.$or = or;
  }

  const city = pickFirstString(filters.city);
  if (city) filter.city = city;

  const companyModel = pickFirstString(filters.companyModel).slice(0, 80);
  if (companyModel) {
    filter.companyModel = { $regex: escapeRegex(companyModel), $options: "i" };
  }

  const companySize = pickFirstString(filters.companySize).slice(0, 80);
  if (companySize) {
    filter.companySize = { $regex: escapeRegex(companySize), $options: "i" };
  }
  return filter;
}

/**
 * Danh sách công ty có lọc theo keyword/city/companyModel/companySize, phân trang và đếm job song song
 */
async function getCompanyList(page = 1, limit = 9, filters = {}) {
  const filter = buildCompanyListFilter(filters);

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 9, 1), 50);
  let pageNum = Math.min(Math.max(parseInt(page, 10) || 1, 1), MAX_PAGE);

  const loadPage = (p) => {
    const safeP = Math.min(Math.max(parseInt(p, 10) || 1, 1), MAX_PAGE);
    return Promise.all([
      Employer.countDocuments(filter),
      Employer.find(filter)
        .sort({ createdAt: -1 })
        .skip((safeP - 1) * safeLimit)
        .limit(safeLimit)
        .select("companyName slug logo city companyModel companySize")
        .lean(),
    ]);
  };
  let [total, employers] = await loadPage(pageNum);

  const lastPage = Math.max(1, Math.ceil(total / safeLimit));
  if (total > 0 && pageNum > lastPage) {
    pageNum = lastPage;
    [total, employers] = await loadPage(pageNum);
  }

  const pagination = paginate(total, pageNum, safeLimit);
  if (employers.length === 0) {
    return { employers: [], pagination };
  }

  const empIds = employers.map((e) => e._id);
  const jobCounts = await Job.aggregate([
    { $match: { employerId: { $in: empIds }, ...buildPublicActiveJobFilter() } },
    { $group: { _id: "$employerId", count: { $sum: 1 } } },
  ]);

  const countMap = new Map();
  jobCounts.forEach((item) => countMap.set(item._id.toString(), item.count));

  const result = employers.map((emp) => ({
    ...emp,
    jobCount: countMap.get(emp._id.toString()) || 0,
  }));

  return { employers: result, pagination };
}

/**
 * Chi tiết công ty và danh sách việc làm
 */
async function getCompanyDetails(slug) {
  if (typeof slug !== "string" || !slug.trim()) return null;
  const company = await Employer.findOne({
    slug: slug.trim(),
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  })
    .select(PUBLIC_EMPLOYER_FIELDS)
    .lean();

  if (!company) return null;

  const jobs = await Job.find({
    employerId: company._id,
    ...buildPublicActiveJobFilter(),
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("employerId", "companyName slug logo")
    .select(PUBLIC_JOB_CARD_FIELDS)
    .lean();

  return { company, jobs };
}

/**
 * Chi tiết công việc (vẫn trả về tin hết hạn để link chia sẻ không bị 404, nhưng ẩn tin nháp)
 */
async function getJobDetails(slug) {
  if (typeof slug !== "string" || !slug.trim()) return null;
  const job = await Job.findOne({
    slug: slug.trim(),
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
    isDraft: { $ne: true },
  })
    .populate("employerId", PUBLIC_EMPLOYER_FIELDS)
    .lean();

  if (!job || !job.employerId) return null;

  const companyJobCount = await Job.countDocuments({
    employerId: job.employerId._id,
    ...buildPublicActiveJobFilter(),
  });

  return { job, companyJobCount };
}

/**
 * Gợi ý việc làm tương tự (cùng kỹ năng hoặc cùng thành phố/cấp bậc, đang hoạt động & chưa hết hạn)
 */
async function getSimilarJobs(job, limit = 4) {
  if (!job || !job._id) return [];

  const filter = buildPublicActiveJobFilter();
  filter._id = { $ne: job._id };

  const matchOr = [];
  const skillSlugs = Array.isArray(job.skills)
    ? [...new Set(job.skills.map((s) => (s && s.slug ? String(s.slug) : "")).filter(Boolean))]
    : [];
  if (skillSlugs.length) matchOr.push({ "skills.slug": { $in: skillSlugs } });
  if (job.city) matchOr.push({ city: job.city });
  if (job.position) matchOr.push({ position: job.position });
  if (matchOr.length) filter.$and.push({ $or: matchOr });

  return Job.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate("employerId", "companyName slug logo")
    .select(PUBLIC_JOB_CARD_FIELDS)
    .lean();
}

/**
 * Gợi ý việc làm cá nhân hóa theo IT Profile của ứng viên (trả [] nếu ứng viên chưa có tín hiệu hồ sơ)
 */
async function getRecommendedJobsForCandidate(candidate, limit = 6) {
  const profile = candidate && candidate.itProfile;
  if (!profile) return [];

  const skillSlugs = Array.isArray(profile.skills)
    ? [...new Set(profile.skills.map((s) => slugify(String(s || ""))).filter(Boolean))]
    : [];
  const hasExplicitProfile = skillSlugs.length > 0 || Boolean(profile.title) || Boolean(profile.updatedAt);
  if (!hasExplicitProfile) return [];

  const preferredCity = typeof profile.preferredCity === "string" ? profile.preferredCity.trim() : "";
  const level = typeof profile.level === "string" ? profile.level.trim() : "";

  const matchOr = [];
  if (skillSlugs.length) matchOr.push({ "skills.slug": { $in: skillSlugs } });
  if (preferredCity) matchOr.push({ city: preferredCity });
  if (level) matchOr.push({ position: level });
  if (!matchOr.length) return [];

  const filter = buildPublicActiveJobFilter();
  filter.$and.push({ $or: matchOr });

  return Job.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate("employerId", "companyName slug logo")
    .select(PUBLIC_JOB_CARD_FIELDS)
    .lean();
}

module.exports = {
  buildPublicActiveJobFilter,
  isJobPubliclyAvailable,
  getTotalPublicJobsCount,
  getLatestPublicJobs,
  clearStatsCache,
  getTopEmployers,
  searchJobs,
  pickFirstString,
  normalizeFilterArray,
  PUBLIC_JOB_CARD_FIELDS,
  getCompanyList,
  getCompanyDetails,
  getJobDetails,
  getSimilarJobs,
  getRecommendedJobsForCandidate,
};
