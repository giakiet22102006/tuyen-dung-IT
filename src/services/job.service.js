// src/services/job.service.js
const NodeCache = require("node-cache");
const { Job, Employer } = require("../models");
const {
  EMPLOYER_STATUS,
  JOB_MODERATION,
  SALARY_RANGES,
  JOB_SORT_OPTIONS,
} = require("../config/constants");
const normalizeVi = require("../utils/normalizeVi");
const paginate = require("../utils/pagination");
const slugify = require("../utils/slugify");
const { findDidYouMean, clearVocabCache } = require("./fuzzySearch.service");

const statsCache = new NodeCache({
  stdTTL: 600,
  checkperiod: process.env.NODE_ENV === "test" ? 0 : 120,
});
// Short-TTL bounded cache for public /search queries to absorb burst traffic on Atlas free tier
const searchCache = new NodeCache({
  stdTTL: 30,
  checkperiod: process.env.NODE_ENV === "test" ? 0 : 60,
  maxKeys: 200,
});
const TOTAL_JOBS_KEY = "total_public_jobs";
const TOP_EMPLOYERS_KEY = "top_employers_list";

const VALID_SALARY_RANGES = new Set(SALARY_RANGES.map((s) => s.value));
const VALID_SORT_OPTIONS = new Set(JOB_SORT_OPTIONS.map((s) => s.value));

/**
 * Filter chuẩn cho việc làm đang hiển thị công khai (chưa xóa, không phải nháp, chưa hết hạn).
 * Giữ employerActive/moderation/deletedAt ở top-level để MongoDB luôn dùng IXSCAN (Zero COLLSCAN).
 */
function buildPublicActiveJobFilter(now = new Date()) {
  return {
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
    isDraft: { $ne: true },
    $and: [
      {
        $or: [
          { deadline: null },
          { deadline: { $exists: false } },
          { deadline: { $gte: now } },
        ],
      },
    ],
  };
}

function buildSalaryRangeCondition(salaryRange) {
  switch (salaryRange) {
    case "under_1000":
      return {
        $or: [
          { salaryMax: { $gt: 0, $lt: 1000 } },
          { salaryMin: { $gt: 0, $lt: 1000 }, salaryMax: null },
        ],
      };
    case "1000_2000":
      return {
        $and: [
          { $or: [{ salaryMax: { $gte: 1000 } }, { salaryMax: null }] },
          { $or: [{ salaryMin: { $lte: 2000 } }, { salaryMin: null }] },
          { $or: [{ salaryMin: { $gt: 0 } }, { salaryMax: { $gt: 0 } }] },
        ],
      };
    case "2000_3000":
      return {
        $and: [
          { $or: [{ salaryMax: { $gte: 2000 } }, { salaryMax: null }] },
          { $or: [{ salaryMin: { $lte: 3000 } }, { salaryMin: null }] },
          { $or: [{ salaryMin: { $gt: 0 } }, { salaryMax: { $gt: 0 } }] },
        ],
      };
    case "over_3000":
      return {
        $or: [{ salaryMax: { $gte: 3000 } }, { salaryMin: { $gte: 3000 } }],
      };
    case "negotiable":
      return {
        $and: [
          { $or: [{ salaryMin: null }, { salaryMin: 0 }] },
          { $or: [{ salaryMax: null }, { salaryMax: 0 }] },
        ],
      };
    default:
      return null;
  }
}

function resolveJobSort(sortKey) {
  if (sortKey === "salary_desc") return { salaryMax: -1, createdAt: -1 };
  if (sortKey === "popular") return { viewsCount: -1, createdAt: -1 };
  return { createdAt: -1 };
}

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
  // Aggregate nhóm theo employerId và đếm số việc làm mở
  const topJobCounts = await Job.aggregate([
    {
      $match: buildPublicActiveJobFilter(),
    },
    {
      $group: {
        _id: "$employerId",
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1 } },
    { $limit: limit },
  ]);

  const topIds = topJobCounts.map((item) => item._id);
  const countMap = new Map();
  topJobCounts.forEach((item) => countMap.set(item._id.toString(), item.count));

  // Lấy thông tin công ty active
  const employers = await Employer.find({
    _id: { $in: topIds },
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  })
    .select("companyName slug logo city companyModel companySize")
    .lean();

  // Sắp xếp lại theo thứ tự số lượng job giảm dần
  const result = employers.map((emp) => ({
    ...emp,
    jobCount: countMap.get(emp._id.toString()) || 0,
  }));

  result.sort((a, b) => b.jobCount - a.jobCount);

  // Nếu chưa đủ limit, bù thêm các employer active khác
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
      result.push({
        ...emp,
        jobCount: 0,
      });
    });
  }

  statsCache.set(cacheKey, result);
  return result;
}

/**
 * Tìm kiếm việc làm công khai với bộ lọc, phân trang, Fuzzy Search và Typo Tolerance
 */
/**
 * Lấy chuỗi đầu tiên không rỗng từ query param (Express parse ?a=1&a=2 thành mảng).
 * Chống lỗi "x.trim is not a function" khi tham số bị lặp / dạng object (?a[b]=1).
 */
function pickFirstString(value) {
  const list = Array.isArray(value) ? value : [value];
  for (const item of list) {
    if (typeof item === "string" && item.trim()) return item.trim();
  }
  return "";
}

/**
 * Chuẩn hóa query param (string | string[]) thành mảng chuỗi sạch, không trùng lặp.
 */
function normalizeFilterArray(value, { max = 10, maxLen = 100 } = {}) {
  const list = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const t = item.trim().slice(0, maxLen);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

// 1 giá trị => so khớp trực tiếp (tận dụng index), nhiều giá trị => $in
const toMatch = (values) => (values.length === 1 ? values[0] : { $in: values });

const PUBLIC_JOB_CARD_FIELDS =
  "title slug salaryMin salaryMax position workingForm skills benefits city deadline viewsCount createdAt employerId";
const JOBS_PER_PAGE = 9;
const MAX_PAGE = 1000;

async function searchJobs(query = {}) {
  const { page, exact } = query;
  const cities = normalizeFilterArray(query.city);
  const positions = normalizeFilterArray(query.position);
  const workingForms = normalizeFilterArray(query.workingForm);
  const benefits = normalizeFilterArray(query.benefit);
  const skillSlugs = normalizeFilterArray(query.skill)
    .map((s) => slugify(s))
    .filter(Boolean);
  const keyword = pickFirstString(query.keyword);
  const company = pickFirstString(query.company);
  const rawSalaryRange = pickFirstString(query.salaryRange);
  const salaryRange = VALID_SALARY_RANGES.has(rawSalaryRange) ? rawSalaryRange : "";
  const rawSort = pickFirstString(query.sort);
  const sort = VALID_SORT_OPTIONS.has(rawSort) ? rawSort : "newest";
  const pageNum = Math.min(Math.max(parseInt(page, 10) || 1, 1), MAX_PAGE);

  const useSearchCache =
    process.env.NODE_ENV !== "test" || process.env.ENABLE_SEARCH_CACHE_IN_TEST === "1";
  const cacheKey = useSearchCache
    ? JSON.stringify({
        c: [...cities].sort(),
        p: [...positions].sort(),
        w: [...workingForms].sort(),
        b: [...benefits].sort(),
        s: [...new Set(skillSlugs)].sort(),
        k: keyword.slice(0, 100).toLowerCase(),
        co: company.toLowerCase(),
        sr: salaryRange,
        so: sort,
        pg: pageNum,
        ex: exact === "true" || exact === true,
      })
    : null;

  if (cacheKey) {
    const cachedResult = searchCache.get(cacheKey);
    if (cachedResult !== undefined) return cachedResult;
  }

  const baseFilter = buildPublicActiveJobFilter();

  if (cities.length) baseFilter.city = toMatch(cities);
  if (positions.length) baseFilter.position = toMatch(positions);
  if (workingForms.length) baseFilter.workingForm = toMatch(workingForms);
  if (benefits.length) baseFilter.benefits = toMatch(benefits);
  if (skillSlugs.length) baseFilter["skills.slug"] = toMatch([...new Set(skillSlugs)]);

  const salaryCond = buildSalaryRangeCondition(salaryRange);
  if (salaryCond) {
    baseFilter.$and.push(salaryCond);
  }

  if (company) {
    const emp = await Employer.findOne({ slug: company, status: EMPLOYER_STATUS.ACTIVE, deletedAt: null });
    if (emp) {
      baseFilter.employerId = emp._id;
    } else {
      // Công ty không tồn tại thì không ra kết quả
      return {
        jobs: [],
        pagination: paginate(0, 1, 9),
        isFuzzyApplied: false,
        didYouMean: null,
      };
    }
  }

  const filter = { ...baseFilter, $and: [...baseFilter.$and] };
  let originalKeyword = "";
  let isFuzzyApplied = false;
  let suggestedKeyword = "";
  let didYouMean = null;

  if (keyword) {
    const { escapeRegex } = require("../utils/securityHelpers");
    originalKeyword = keyword.slice(0, 100);
    const normalized = escapeRegex(normalizeVi(originalKeyword));
    if (normalized) {
      const keywordOr = [{ searchText: { $regex: normalized, $options: "i" } }];
      // Job.searchText chỉ gồm title + skills => bổ sung tìm theo tên công ty (QA-M01)
      const matchedEmployerIds = await findEmployerIdsByKeyword(originalKeyword, normalized);
      if (matchedEmployerIds.length) {
        keywordOr.push({ employerId: { $in: matchedEmployerIds } });
      }
      filter.$and.push({ $or: keywordOr });
    }
  }

  let effectivePage = pageNum;
  const sortSpec = resolveJobSort(sort);

  const runQuery = (queryFilter, pageToLoad) => {
    const safePage = Math.min(Math.max(parseInt(pageToLoad, 10) || 1, 1), MAX_PAGE);
    return Promise.all([
      Job.countDocuments(queryFilter),
      Job.find(queryFilter)
        .sort(sortSpec)
        .skip((safePage - 1) * JOBS_PER_PAGE)
        .limit(JOBS_PER_PAGE)
        .populate("employerId", "companyName slug logo")
        .select(PUBLIC_JOB_CARD_FIELDS)
        .lean(),
    ]);
  };

  // Thực thi song song truy vấn đếm và lấy dữ liệu trang (giảm 50% độ trễ network)
  let [total, jobs] = await runQuery(filter, effectivePage);

  // Trang vượt ngưỡng: kéo về trang cuối hợp lệ thay vì hiện danh sách rỗng (QA-M05)
  const clampPage = async (queryFilter, count, currentJobs) => {
    const lastPage = Math.max(1, Math.ceil(count / JOBS_PER_PAGE));
    if (count > 0 && effectivePage > lastPage) {
      effectivePage = lastPage;
      const [, lastJobs] = await runQuery(queryFilter, lastPage);
      return lastJobs;
    }
    return currentJobs;
  };
  jobs = await clampPage(filter, total, jobs);

  // LOGIC FUZZY SEARCH (TÌM KIẾM MỜ) & TYPO TOLERANCE (BỎ QUA LỖI CHÍNH TẢ)
  if (originalKeyword) {
    const suggestionInfo = await findDidYouMean(originalKeyword);

    if (total > 0) {
      // Đã có kết quả chính xác. Nếu có gợi ý chính tả khác với từ khóa nhập, hiển thị Did You Mean
      if (suggestionInfo && normalizeVi(suggestionInfo.suggestion) !== normalizeVi(originalKeyword)) {
        didYouMean = suggestionInfo.displayText || suggestionInfo.suggestion;
      }
    } else if (exact !== "true" && exact !== true) {
      // 0 kết quả chính xác và người dùng không chọn chế độ bắt buộc tìm chính xác (&exact=true)
      // Tự động kích hoạt Fuzzy Typo Tolerance:
      if (suggestionInfo && suggestionInfo.suggestion) {
        const { escapeRegex } = require("../utils/securityHelpers");
        const fuzzyNormalized = escapeRegex(normalizeVi(suggestionInfo.suggestion));
        const fuzzyFilter = {
          ...baseFilter,
          searchText: { $regex: fuzzyNormalized, $options: "i" },
        };

        const [fuzzyTotal, fuzzyJobs] = await runQuery(fuzzyFilter, effectivePage);

        if (fuzzyTotal > 0) {
          // Tìm thấy kết quả từ khóa gợi ý!
          total = fuzzyTotal;
          jobs = await clampPage(fuzzyFilter, fuzzyTotal, fuzzyJobs);
          isFuzzyApplied = true;
          suggestedKeyword = suggestionInfo.displayText || suggestionInfo.suggestion;
          didYouMean = suggestedKeyword;
        } else {
          // Dù chưa có job cho từ gợi ý, vẫn lưu để hiển thị "Có phải bạn muốn tìm..."
          didYouMean = suggestionInfo.displayText || suggestionInfo.suggestion;
        }
      }
    }
  }

  const pagination = paginate(total, effectivePage, JOBS_PER_PAGE);

  const result = {
    jobs,
    pagination,
    isFuzzyApplied,
    originalKeyword,
    suggestedKeyword,
    didYouMean,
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

/**
 * Tìm các nhà tuyển dụng active khớp từ khóa (theo tên công ty, có/không dấu)
 */
async function findEmployerIdsByKeyword(rawKeyword, normalizedEscaped) {
  const { escapeRegex } = require("../utils/securityHelpers");
  const rawEscaped = escapeRegex(rawKeyword);
  const or = [];
  if (rawEscaped) or.push({ companyName: { $regex: rawEscaped, $options: "i" } });
  if (normalizedEscaped) or.push({ searchText: { $regex: `^${normalizedEscaped}`, $options: "i" } });
  if (!or.length) return [];
  const employers = await Employer.find({
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
    $or: or,
  })
    .select("_id")
    .limit(50)
    .lean();
  return employers.map((e) => e._id);
}

/**
 * Danh sách công ty có phân trang và đếm job bằng batch aggregate song song
 */
async function getCompanyList(page = 1, limit = 9) {
  const filter = {
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  };

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 9, 1), 50);
  let pageNum = Math.min(Math.max(parseInt(page, 10) || 1, 1), MAX_PAGE);

  // Truy vấn song song đếm tổng số công ty và dữ liệu phân trang
  const loadPage = (p) => {
    const safeP = Math.min(Math.max(parseInt(p, 10) || 1, 1), MAX_PAGE);
    return Promise.all([
      Employer.countDocuments(filter),
      Employer.find(filter)
        .sort({ createdAt: -1 })
        .skip((safeP - 1) * safeLimit)
        .limit(safeLimit)
        .select("companyName slug logo city")
        .lean(),
    ]);
  };
  let [total, employers] = await loadPage(pageNum);

  // Trang vượt ngưỡng: kéo về trang cuối hợp lệ (QA-M05)
  const lastPage = Math.max(1, Math.ceil(total / safeLimit));
  if (total > 0 && pageNum > lastPage) {
    pageNum = lastPage;
    [total, employers] = await loadPage(pageNum);
  }

  const pagination = paginate(total, pageNum, safeLimit);

  if (employers.length === 0) {
    return { employers: [], pagination };
  }

  // Đếm số job bằng 1 lệnh aggregate cho 9 công ty này (Không N+1)
  const empIds = employers.map((e) => e._id);
  const jobCounts = await Job.aggregate([
    {
      $match: {
        employerId: { $in: empIds },
        ...buildPublicActiveJobFilter(),
      },
    },
    {
      $group: {
        _id: "$employerId",
        count: { $sum: 1 },
      },
    },
  ]);

  const countMap = new Map();
  jobCounts.forEach((item) => countMap.set(item._id.toString(), item.count));

  const result = employers.map((emp) => ({
    ...emp,
    jobCount: countMap.get(emp._id.toString()) || 0,
  }));

  return { employers: result, pagination };
}

const PUBLIC_EMPLOYER_FIELDS =
  "companyName slug email phone logo city address googleMapsUrl companyModel companySize workingTime overtime description website createdAt";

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

  // Đếm tổng số việc làm đang mở của công ty đó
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
  if (skillSlugs.length) {
    matchOr.push({ "skills.slug": { $in: skillSlugs } });
  }
  if (job.city) {
    matchOr.push({ city: job.city });
  }
  if (job.position) {
    matchOr.push({ position: job.position });
  }
  if (matchOr.length) {
    filter.$and.push({ $or: matchOr });
  }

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
  if (skillSlugs.length) {
    matchOr.push({ "skills.slug": { $in: skillSlugs } });
  }
  if (preferredCity) {
    matchOr.push({ city: preferredCity });
  }
  if (level) {
    matchOr.push({ position: level });
  }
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
  getTotalPublicJobsCount,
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
