// src/services/job/jobSearch.helper.js
// Helpers xây dựng truy vấn, chuẩn hóa tham số, sắp xếp và Fuzzy Search fallback cho job.service.js
const { Job, Employer } = require("../../models");
const {
  EMPLOYER_STATUS,
  JOB_MODERATION,
  SALARY_RANGES,
  JOB_SORT_OPTIONS,
} = require("../../config/constants");
const normalizeVi = require("../../utils/normalizeVi");
const slugify = require("../../utils/slugify");
const { escapeRegex } = require("../../utils/securityHelpers");
const { findDidYouMean } = require("../fuzzySearch.service");

const VALID_SALARY_RANGES = new Set(SALARY_RANGES.map((s) => s.value));
const VALID_SORT_OPTIONS = new Set(JOB_SORT_OPTIONS.map((s) => s.value));
const POSTED_WITHIN_MS = Object.freeze({
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
});
const PUBLIC_JOB_CARD_FIELDS =
  "title slug salaryMin salaryMax position workingForm skills benefits city deadline viewsCount createdAt employerId";
const JOBS_PER_PAGE = 9;
const MAX_PAGE = 1000;

function buildPostedWithinCutoff(postedWithin, now = new Date()) {
  const ms = POSTED_WITHIN_MS[postedWithin];
  if (!ms) return null;
  return new Date(now.getTime() - ms);
}

/**
 * Filter chuẩn cho việc làm có thể xem công khai (chưa xóa, không phải nháp, NTD đang bật, moderation visible).
 * Vẫn cho phép xem tin đã hết hạn để link chia sẻ không bị 404.
 */
function buildPublicViewableJobFilter() {
  return {
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
    isDraft: { $ne: true },
  };
}

/**
 * Filter chuẩn cho việc làm đang hiển thị công khai (chưa xóa, không phải nháp, chưa hết hạn).
 * Giữ employerActive/moderation/deletedAt ở top-level để MongoDB luôn dùng IXSCAN (Zero COLLSCAN).
 */
function buildPublicActiveJobFilter(now = new Date()) {
  return {
    ...buildPublicViewableJobFilter(),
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

/**
 * Kiểm tra JS thuần đồng nhất 100% với buildPublicActiveJobFilter(now).
 */
function isJobPubliclyAvailable(job, now = new Date()) {
  if (!job || job.deletedAt || job.isDraft === true) return false;
  if (!job.employerActive || job.moderation !== JOB_MODERATION.VISIBLE) return false;
  if (job.deadline && new Date(job.deadline) < now) return false;
  return true;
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
 * Chuẩn hóa query param (string | string[] | CSV) thành mảng chuỗi sạch, không trùng lặp.
 */
function normalizeFilterArray(value, { max = 10, maxLen = 100 } = {}) {
  const list = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const parts = item.split(",");
    for (const part of parts) {
      const t = part.trim().slice(0, maxLen);
      if (t && !out.includes(t)) out.push(t);
      if (out.length >= max) return out;
    }
  }
  return out;
}

// 1 giá trị => so khớp trực tiếp (tận dụng index), nhiều giá trị => $in
const toMatch = (values) => (values.length === 1 ? values[0] : { $in: values });

function parseSearchParams(query = {}, options = {}) {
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
  const rawPostedWithin = pickFirstString(query.postedWithin);
  const postedWithin = POSTED_WITHIN_MS[rawPostedWithin] ? rawPostedWithin : "";
  const rawSort = pickFirstString(query.sort);
  const sort = VALID_SORT_OPTIONS.has(rawSort) ? rawSort : "newest";
  const pageNum = Math.min(Math.max(parseInt(query.page, 10) || 1, 1), MAX_PAGE);
  const exact = query.exact === "true" || query.exact === true;
  const excludeJobIds = Array.isArray(options.excludeJobIds) ? options.excludeJobIds : [];

  return {
    cities,
    positions,
    workingForms,
    benefits,
    skillSlugs,
    keyword,
    company,
    salaryRange,
    postedWithin,
    sort,
    pageNum,
    exact,
    excludeJobIds,
  };
}

function buildSearchCacheKey(params) {
  const useSearchCache =
    process.env.NODE_ENV !== "test" || process.env.ENABLE_SEARCH_CACHE_IN_TEST === "1";
  if (!useSearchCache) return null;
  if (params.excludeJobIds && params.excludeJobIds.length > 0) return null;

  return JSON.stringify({
    c: [...params.cities].sort(),
    p: [...params.positions].sort(),
    w: [...params.workingForms].sort(),
    b: [...params.benefits].sort(),
    s: [...new Set(params.skillSlugs)].sort(),
    k: params.keyword.slice(0, 100).toLowerCase(),
    co: params.company.toLowerCase(),
    sr: params.salaryRange,
    pw: params.postedWithin,
    so: params.sort,
    pg: params.pageNum,
    ex: params.exact,
  });
}

function buildBaseJobFilter(params) {
  const baseFilter = buildPublicActiveJobFilter();
  if (params.cities.length) baseFilter.city = toMatch(params.cities);
  if (params.positions.length) baseFilter.position = toMatch(params.positions);
  if (params.workingForms.length) baseFilter.workingForm = toMatch(params.workingForms);
  if (params.benefits.length) baseFilter.benefits = toMatch(params.benefits);
  if (params.skillSlugs.length) baseFilter["skills.slug"] = toMatch([...new Set(params.skillSlugs)]);
  if (params.excludeJobIds && params.excludeJobIds.length) {
    baseFilter._id = { $nin: params.excludeJobIds };
  }

  const salaryCond = buildSalaryRangeCondition(params.salaryRange);
  if (salaryCond) baseFilter.$and.push(salaryCond);

  const postedCutoff = buildPostedWithinCutoff(params.postedWithin);
  if (postedCutoff) baseFilter.$and.push({ createdAt: { $gte: postedCutoff } });
  return baseFilter;
}

/**
 * Tìm các nhà tuyển dụng active khớp từ khóa (theo tên công ty, có/không dấu)
 */
async function findEmployerIdsByKeyword(rawKeyword, normalizedEscaped) {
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

async function applyKeywordFilter(filter, keyword) {
  if (!keyword) return "";
  const originalKeyword = keyword.slice(0, 100);
  const normalized = escapeRegex(normalizeVi(originalKeyword));
  if (!normalized) return originalKeyword;

  const keywordOr = [{ searchText: { $regex: normalized, $options: "i" } }];
  // Job.searchText chỉ gồm title + skills => bổ sung tìm theo tên công ty (QA-M01)
  const matchedEmployerIds = await findEmployerIdsByKeyword(originalKeyword, normalized);
  if (matchedEmployerIds.length) {
    keywordOr.push({ employerId: { $in: matchedEmployerIds } });
  }
  filter.$and.push({ $or: keywordOr });
  return originalKeyword;
}

function executeJobPageQuery(queryFilter, sortSpec, pageToLoad) {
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
}

async function clampJobPage(queryFilter, sortSpec, count, currentJobs, effectivePage) {
  const lastPage = Math.max(1, Math.ceil(count / JOBS_PER_PAGE));
  if (count > 0 && effectivePage > lastPage) {
    const [, lastJobs] = await executeJobPageQuery(queryFilter, sortSpec, lastPage);
    return { jobs: lastJobs, effectivePage: lastPage };
  }
  return { jobs: currentJobs, effectivePage };
}

async function resolveFuzzyFallback({
  baseFilter,
  originalKeyword,
  exact,
  total,
  jobs,
  effectivePage,
  sortSpec,
}) {
  const state = {
    total,
    jobs,
    effectivePage,
    isFuzzyApplied: false,
    suggestedKeyword: "",
    didYouMean: null,
  };
  if (!originalKeyword) return state;

  const suggestionInfo = await findDidYouMean(originalKeyword);
  if (!suggestionInfo || !suggestionInfo.suggestion) return state;

  const displaySuggestion = suggestionInfo.displayText || suggestionInfo.suggestion;
  if (total > 0) {
    if (normalizeVi(suggestionInfo.suggestion) !== normalizeVi(originalKeyword)) {
      state.didYouMean = displaySuggestion;
    }
    return state;
  }

  if (exact) return state;

  const fuzzyNormalized = escapeRegex(normalizeVi(suggestionInfo.suggestion));
  const fuzzyFilter = {
    ...baseFilter,
    searchText: { $regex: fuzzyNormalized, $options: "i" },
  };
  const [fuzzyTotal, fuzzyJobs] = await executeJobPageQuery(fuzzyFilter, sortSpec, effectivePage);
  state.didYouMean = displaySuggestion;

  if (fuzzyTotal > 0) {
    const clamped = await clampJobPage(fuzzyFilter, sortSpec, fuzzyTotal, fuzzyJobs, effectivePage);
    state.total = fuzzyTotal;
    state.jobs = clamped.jobs;
    state.effectivePage = clamped.effectivePage;
    state.isFuzzyApplied = true;
    state.suggestedKeyword = displaySuggestion;
  }
  return state;
}

module.exports = {
  PUBLIC_JOB_CARD_FIELDS,
  JOBS_PER_PAGE,
  MAX_PAGE,
  POSTED_WITHIN_MS,
  buildPostedWithinCutoff,
  buildPublicViewableJobFilter,
  buildPublicActiveJobFilter,
  isJobPubliclyAvailable,
  buildSalaryRangeCondition,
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
};
