// src/services/blog.service.js
const {
  Article,
  ARTICLE_CATEGORIES,
  ARTICLE_CATEGORY_LABELS,
  TARGET_AUDIENCES,
  TARGET_AUDIENCE_LABELS,
} = require("../models/article.model");
const paginate = require("../utils/pagination");
const slugify = require("../utils/slugify");
const { sanitizeArticleHtml } = require("../utils/sanitizeHtml");
const { escapeRegex, safeUrl } = require("../utils/securityHelpers");
const { boundString } = require("../utils/httpHelpers");
const { deleteFile } = require("./storage.service");
const logger = require("../utils/logger");
const { createSeedArticles } = require("../data/seedArticles");

/**
 * Đảm bảo database luôn có bài viết mẫu phong phú
 */
async function ensureSeedArticles() {
  try {
    const count = await Article.countDocuments();
    if (count === 0) {
      const seedArticles = createSeedArticles();
      await Article.insertMany(seedArticles);
      logger.info({ count: seedArticles.length }, "Đã khởi tạo bài viết chuyên sâu cho IT Blog.");
    }
  } catch (err) {
    logger.error({ err }, "Lỗi seed articles");
  }
}

const CATEGORY_KEYWORD_MAP = [
  { keywords: ["tuyen dung"], category: ARTICLE_CATEGORIES.RECRUITMENT_TIPS },
  { keywords: ["phong van"], category: ARTICLE_CATEGORIES.INTERVIEW_TIPS },
  { keywords: ["luong", "dai ngo"], category: ARTICLE_CATEGORIES.SALARY_INSIGHTS },
  { keywords: ["lo trinh", "career", "sinh vien"], category: ARTICLE_CATEGORIES.CAREER_ROADMAP },
  { keywords: ["xu huong", "cong nghe", "tech"], category: ARTICLE_CATEGORIES.TECH_TRENDS },
];

function normalizeCategory(cat) {
  if (!cat || typeof cat !== "string") return ARTICLE_CATEGORIES.CAREER_ROADMAP;
  const trimmed = cat.trim();
  const lower = trimmed.toLowerCase();

  const exactVal = Object.values(ARTICLE_CATEGORIES).find((val) => lower === val.toLowerCase());
  if (exactVal) return exactVal;

  const labelEntry = Object.entries(ARTICLE_CATEGORY_LABELS).find(([, label]) => lower === label.toLowerCase());
  if (labelEntry) return labelEntry[0];

  const slug = lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const matched = CATEGORY_KEYWORD_MAP.find((item) => item.keywords.some((kw) => slug.includes(kw)));
  return matched ? matched.category : trimmed;
}

function buildCategoryFilterCondition(category, { includeRegex = false } = {}) {
  if (typeof category !== "string" || !category.trim()) return null;
  const cleanCat = category.trim().slice(0, 80);
  const normalizedCat = normalizeCategory(cleanCat);
  const labelForCat = ARTICLE_CATEGORY_LABELS[normalizedCat];
  const orConditions = [{ category: normalizedCat }, { category: cleanCat }];
  if (labelForCat) {
    orConditions.push({ category: labelForCat });
    if (includeRegex) {
      orConditions.push({ category: new RegExp(escapeRegex(labelForCat), "i") });
    }
  }
  return { $or: orConditions };
}

function buildSearchFilterCondition(search) {
  if (typeof search !== "string" || !search.trim()) return null;
  const escaped = escapeRegex(search);
  if (!escaped) return null;
  return {
    $or: [
      { title: { $regex: escaped, $options: "i" } },
      { summary: { $regex: escaped, $options: "i" } },
      { tags: { $in: [new RegExp(escaped, "i")] } },
      { sourceName: { $regex: escaped, $options: "i" } },
    ],
  };
}

/**
 * Lấy danh sách bài viết kèm bộ lọc, tìm kiếm và phân trang
 */
async function getArticles({ category = "", audience = "", search = "", page = 1, limit = 6 }) {
  const filter = { isPublished: true };
  const andConditions = [];

  const categoryCond = buildCategoryFilterCondition(category, { includeRegex: true });
  if (categoryCond) andConditions.push(categoryCond);

  if (audience === TARGET_AUDIENCES.CANDIDATE || audience === TARGET_AUDIENCES.EMPLOYER) {
    andConditions.push({ targetAudience: { $in: [audience, TARGET_AUDIENCES.ALL] } });
  }

  const searchCond = buildSearchFilterCondition(search);
  if (searchCond) andConditions.push(searchCond);

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const total = await Article.countDocuments(filter);
  const pagination = paginate(total, page, limit);

  const articles = await Article.find(filter)
    .sort({ publishedAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  return {
    articles,
    pagination,
    total,
  };
}

/**
 * Lấy chi tiết bài viết theo Slug và tăng lượt xem (không tăng views khi Admin xem trước bản nháp)
 */
async function getArticleBySlug(slug, { allowUnpublished = false } = {}) {
  if (typeof slug !== "string" || !slug.trim()) return null;
  const cleanSlug = slug.trim();

  let article = null;
  if (allowUnpublished) {
    article = await Article.findOne({ slug: cleanSlug }).lean();
    if (article && article.isPublished) {
      await Article.updateOne({ _id: article._id }, { $inc: { views: 1 } });
      article.views = (article.views || 0) + 1;
    }
  } else {
    article = await Article.findOneAndUpdate(
      { slug: cleanSlug, isPublished: true },
      { $inc: { views: 1 } },
      { new: true }
    ).lean();
  }

  if (article) {
    article.content = sanitizeArticleHtml(article.content);
    article.sourceUrl = safeUrl(article.sourceUrl);
  }

  return article;
}

/**
 * Lấy bài viết liên quan cùng chuyên mục
 */
async function getRelatedArticles(category, excludeId, limit = 3) {
  const filter = {
    isPublished: true,
    category,
    _id: { $ne: excludeId },
  };

  return await Article.find(filter)
    .sort({ views: -1, publishedAt: -1 })
    .limit(limit)
    .lean();
}

/**
 * ========================================================
 * PHẦN QUẢN TRỊ ADMIN (CMS CHO BÀI VIẾT)
 * ========================================================
 */

/**
 * Lấy danh sách bài viết cho trang Quản trị Admin
 */
async function getAdminArticles({ search = "", category = "", audience = "", isPublished = "", page = 1, limit = 10 }) {
  const filter = {};
  const andConditions = [];

  const categoryCond = buildCategoryFilterCondition(category);
  if (categoryCond) andConditions.push(categoryCond);

  if (audience && Object.values(TARGET_AUDIENCES).includes(audience)) {
    filter.targetAudience = audience;
  }

  if (isPublished !== "" && isPublished !== undefined) {
    filter.isPublished = isPublished === "true" || isPublished === true;
  }

  const searchCond = buildSearchFilterCondition(search);
  if (searchCond) andConditions.push(searchCond);

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const total = await Article.countDocuments(filter);
  const pagination = paginate(total, page, limit);

  const articles = await Article.find(filter)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  return {
    articles,
    pagination,
    total,
  };
}

/**
 * Lấy bài viết theo ID (cho trang Edit)
 */
async function getArticleById(id) {
  return await Article.findById(id).lean();
}

const SAFE_ARTICLE_KEY_REGEX = /^[a-zA-Z0-9._-]+$/;

function isSafeArticleKey(candidate) {
  return Boolean(
    typeof candidate === "string" &&
      candidate &&
      SAFE_ARTICLE_KEY_REGEX.test(candidate) &&
      !candidate.includes("..")
  );
}

/**
 * Rút trích storage key cho thumbnail bài viết do hệ thống upload (subfolder "articles").
 * Không bao giờ khớp static /assets/... hoặc URL ngoài để tránh xóa nhầm.
 */
function extractArticleThumbnailKey(thumbnailUrl, explicitKey = "") {
  const cleanExplicit = typeof explicitKey === "string" ? explicitKey.trim() : "";
  if (isSafeArticleKey(cleanExplicit)) return cleanExplicit;
  if (typeof thumbnailUrl !== "string") return "";

  const cleanUrl = thumbnailUrl.trim().split(/[?#]/)[0];
  if (!cleanUrl || cleanUrl.startsWith("/assets/")) return "";

  const localPrefix = "/uploads/articles/";
  if (cleanUrl.startsWith(localPrefix)) {
    const candidate = cleanUrl.slice(localPrefix.length);
    return isSafeArticleKey(candidate) ? candidate : "";
  }

  const cloudMatch = cleanUrl.match(/\/vnitjobs\/articles\/([^/?#]+)$/);
  return cloudMatch && isSafeArticleKey(cloudMatch[1]) ? cloudMatch[1] : "";
}

async function cleanupArticleThumbnailKey(key) {
  if (!key) return;
  try {
    await deleteFile(key, "articles");
  } catch (err) {
    logger.warn({ err, key }, "Không thể dọn ảnh thumbnail bài viết cũ");
  }
}

function normalizeTagsInput(rawTags) {
  if (Array.isArray(rawTags)) {
    return rawTags
      .filter((t) => typeof t === "string")
      .map((t) => t.trim().slice(0, 50))
      .filter(Boolean)
      .slice(0, 20);
  }
  if (typeof rawTags === "string") {
    return rawTags
      .split(",")
      .map((t) => t.trim().slice(0, 50))
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

function isTruthyFlag(val) {
  return val === "true" || val === true || val === "on";
}

function isNotFalseFlag(val) {
  return val !== "false" && val !== false;
}

function resolveGatedStatus(targetAudience, rawGated) {
  const isTargeted =
    targetAudience === TARGET_AUDIENCES.CANDIDATE ||
    targetAudience === TARGET_AUDIENCES.EMPLOYER;
  return isTargeted && isTruthyFlag(rawGated);
}

function resolveTargetAudience(rawAudience, fallback = TARGET_AUDIENCES.ALL) {
  if (typeof rawAudience === "string" && Object.values(TARGET_AUDIENCES).includes(rawAudience)) {
    return rawAudience;
  }
  return fallback;
}

async function resolveCreateSlug(rawSlug, cleanTitle) {
  let baseSlug = rawSlug ? slugify(rawSlug) : slugify(cleanTitle);
  if (!baseSlug) baseSlug = slugify(cleanTitle) || `bai-viet-${Date.now()}`;

  const existing = await Article.findOne({ slug: baseSlug });
  if (!existing) return baseSlug;
  return slugify(rawSlug || cleanTitle, true) || `${baseSlug}-${Date.now().toString(36)}`;
}

async function resolveUpdatedSlug(rawSlug, currentSlug, articleId) {
  if (typeof rawSlug !== "string" || !rawSlug.trim()) return currentSlug;
  const cleanSlugInput = rawSlug.trim().slice(0, 200);
  const normalizedSlug = slugify(cleanSlugInput);
  if (!normalizedSlug || normalizedSlug === currentSlug) return currentSlug;

  const slugExists = await Article.findOne({ slug: normalizedSlug, _id: { $ne: articleId } });
  return slugExists ? slugify(cleanSlugInput, true) : normalizedSlug;
}

function applyArticleContentUpdates(article, data) {
  if (typeof data.title === "string" && data.title.trim()) {
    article.title = boundString(data.title, 300);
  }
  if (typeof data.category === "string" && data.category.trim()) {
    article.category = normalizeCategory(data.category);
  }
  if (typeof data.targetAudience === "string" && Object.values(TARGET_AUDIENCES).includes(data.targetAudience)) {
    article.targetAudience = data.targetAudience;
  }
  if (typeof data.summary === "string" && data.summary.trim()) {
    article.summary = boundString(data.summary, 1000);
  }
  if (typeof data.content === "string" && data.content.trim()) {
    article.content = sanitizeArticleHtml(data.content.slice(0, 200000));
  }
  if (typeof data.thumbnail === "string" && data.thumbnail.trim()) {
    const cleanThumb = safeUrl(data.thumbnail.trim().slice(0, 1000), { allowRelative: true });
    if (cleanThumb) {
      article.thumbnail = cleanThumb;
      article.thumbnailKey = extractArticleThumbnailKey(cleanThumb, data.thumbnailKey || "");
    }
  }
}

function applyArticleMetaUpdates(article, data) {
  if (data.tags !== undefined) {
    article.tags = normalizeTagsInput(data.tags);
  }
  if (data.readingTime) {
    article.readingTime = parseInt(data.readingTime, 10) || 5;
  }

  article.isOriginal = isNotFalseFlag(data.isOriginal);
  article.sourceName = boundString(data.sourceName, 200);
  const cleanSourceUrl = boundString(data.sourceUrl, 1000);
  article.sourceUrl = cleanSourceUrl ? safeUrl(cleanSourceUrl) : "";
  article.originalAuthor = boundString(data.originalAuthor, 200);

  if (data.isGated !== undefined || data.targetAudience !== undefined) {
    const aud = data.targetAudience || article.targetAudience;
    const gated = data.isGated !== undefined ? data.isGated : article.isGated;
    article.isGated = resolveGatedStatus(aud, gated);
  }

  if (data.isPublished !== undefined) {
    const wasPublished = article.isPublished;
    article.isPublished = data.isPublished === "true" || data.isPublished === true;
    if (!wasPublished && article.isPublished && !article.publishedAt) {
      article.publishedAt = new Date();
    }
  }
}

/**
 * Tạo mới bài viết
 */
async function createArticle(data) {
  const cleanTitle = boundString(data.title, 300);
  const cleanSummary = boundString(data.summary, 1000);
  const rawContent = typeof data.content === "string" ? data.content.slice(0, 200000) : "";
  const finalSlug = await resolveCreateSlug(boundString(data.slug, 200), cleanTitle);

  const cleanAudience = resolveTargetAudience(data.targetAudience);
  const cleanThumb = boundString(data.thumbnail, 1000);
  const cleanSourceUrl = boundString(data.sourceUrl, 1000);
  const finalThumbUrl = safeUrl(cleanThumb, { allowRelative: true }) || "/assets/images/demo/demo1.png";
  const finalThumbKey = extractArticleThumbnailKey(finalThumbUrl, data.thumbnailKey || "");

  const article = new Article({
    title: cleanTitle,
    slug: finalSlug,
    category: normalizeCategory(data.category) || ARTICLE_CATEGORIES.TECH_TRENDS,
    targetAudience: cleanAudience,
    isGated: resolveGatedStatus(cleanAudience, data.isGated),
    summary: cleanSummary,
    content: sanitizeArticleHtml(rawContent),
    thumbnail: finalThumbUrl,
    thumbnailKey: finalThumbKey,
    tags: normalizeTagsInput(data.tags),
    readingTime: parseInt(data.readingTime, 10) || 5,
    isOriginal: isNotFalseFlag(data.isOriginal),
    sourceName: boundString(data.sourceName, 200),
    sourceUrl: cleanSourceUrl ? safeUrl(cleanSourceUrl) : "",
    originalAuthor: boundString(data.originalAuthor, 200),
    isPublished: isNotFalseFlag(data.isPublished),
    publishedAt: data.isPublished === false ? null : new Date(),
  });

  return await article.save();
}

/**
 * Cập nhật bài viết
 */
async function updateArticle(id, data) {
  const article = await Article.findById(id);
  if (!article) {
    throw new Error("Không tìm thấy bài viết");
  }

  const previousThumbKey = extractArticleThumbnailKey(article.thumbnail, article.thumbnailKey);

  article.slug = await resolveUpdatedSlug(data.slug, article.slug, id);
  applyArticleContentUpdates(article, data);
  applyArticleMetaUpdates(article, data);

  const saved = await article.save();
  const nextThumbKey = extractArticleThumbnailKey(saved.thumbnail, saved.thumbnailKey);
  if (previousThumbKey && previousThumbKey !== nextThumbKey) {
    await cleanupArticleThumbnailKey(previousThumbKey);
  }
  return saved;
}

/**
 * Xóa bài viết
 */
async function deleteArticle(id) {
  const deleted = await Article.findByIdAndDelete(id);
  if (deleted) {
    const thumbKey = extractArticleThumbnailKey(deleted.thumbnail, deleted.thumbnailKey);
    if (thumbKey) {
      await cleanupArticleThumbnailKey(thumbKey);
    }
  }
  return deleted;
}

/**
 * Bật / Tắt trạng thái xuất bản bài viết
 */
async function toggleArticlePublish(id) {
  const article = await Article.findById(id);
  if (!article) {
    throw new Error("Không tìm thấy bài viết");
  }
  article.isPublished = !article.isPublished;
  if (article.isPublished && !article.publishedAt) {
    article.publishedAt = new Date();
  }
  return await article.save();
}

module.exports = {
  ARTICLE_CATEGORIES,
  ARTICLE_CATEGORY_LABELS,
  TARGET_AUDIENCES,
  TARGET_AUDIENCE_LABELS,
  ensureSeedArticles,
  getArticles,
  getArticleBySlug,
  getRelatedArticles,
  getAdminArticles,
  getArticleById,
  createArticle,
  updateArticle,
  deleteArticle,
  toggleArticlePublish,
  extractArticleThumbnailKey,
};
