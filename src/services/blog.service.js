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
    logger.error({ err: err.message }, "Lỗi seed articles");
  }
}

function normalizeCategory(cat) {
  if (!cat || typeof cat !== "string") return ARTICLE_CATEGORIES.CAREER_ROADMAP;
  const trimmed = cat.trim();
  for (const val of Object.values(ARTICLE_CATEGORIES)) {
    if (trimmed === val || trimmed.toLowerCase() === val.toLowerCase()) return val;
  }
  for (const [val, label] of Object.entries(ARTICLE_CATEGORY_LABELS)) {
    if (trimmed.toLowerCase() === label.toLowerCase()) return val;
  }
  const slug = trimmed.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (slug.includes("tuyen dung")) return ARTICLE_CATEGORIES.RECRUITMENT_TIPS;
  if (slug.includes("phong van")) return ARTICLE_CATEGORIES.INTERVIEW_TIPS;
  if (slug.includes("luong") || slug.includes("dai ngo")) return ARTICLE_CATEGORIES.SALARY_INSIGHTS;
  if (slug.includes("lo trinh") || slug.includes("career") || slug.includes("sinh vien")) return ARTICLE_CATEGORIES.CAREER_ROADMAP;
  if (slug.includes("xu huong") || slug.includes("cong nghe") || slug.includes("tech")) return ARTICLE_CATEGORIES.TECH_TRENDS;
  return trimmed;
}

/**
 * Lấy danh sách bài viết kèm bộ lọc, tìm kiếm và phân trang
 */
async function getArticles({ category = "", audience = "", search = "", page = 1, limit = 6 }) {
  await ensureSeedArticles();

  const filter = { isPublished: true };
  const andConditions = [];

  if (typeof category === "string" && category.trim()) {
    const cleanCat = category.trim().slice(0, 80);
    const normalizedCat = normalizeCategory(cleanCat);
    const labelForCat = ARTICLE_CATEGORY_LABELS[normalizedCat];
    const categoryOrConditions = [
      { category: normalizedCat },
      { category: cleanCat },
    ];
    if (labelForCat) {
      categoryOrConditions.push({ category: labelForCat });
      categoryOrConditions.push({ category: new RegExp(escapeRegex(labelForCat), "i") });
    }
    andConditions.push({ $or: categoryOrConditions });
  }

  if (audience && Object.values(TARGET_AUDIENCES).includes(audience)) {
    if (audience === TARGET_AUDIENCES.CANDIDATE) {
      andConditions.push({ targetAudience: { $in: [TARGET_AUDIENCES.CANDIDATE, TARGET_AUDIENCES.ALL] } });
    } else if (audience === TARGET_AUDIENCES.EMPLOYER) {
      andConditions.push({ targetAudience: { $in: [TARGET_AUDIENCES.EMPLOYER, TARGET_AUDIENCES.ALL] } });
    }
  }

  if (typeof search === "string" && search.trim()) {
    const s = escapeRegex(search);
    if (s) {
      andConditions.push({
        $or: [
          { title: { $regex: s, $options: "i" } },
          { summary: { $regex: s, $options: "i" } },
          { tags: { $in: [new RegExp(s, "i")] } },
          { sourceName: { $regex: s, $options: "i" } },
        ],
      });
    }
  }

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
 * Lấy chi tiết bài viết theo Slug và tăng lượt xem
 */
async function getArticleBySlug(slug) {
  await ensureSeedArticles();
  if (typeof slug !== "string" || !slug.trim()) return null;

  const article = await Article.findOneAndUpdate(
    { slug: slug.trim(), isPublished: true },
    { $inc: { views: 1 } },
    { new: true }
  ).lean();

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
  await ensureSeedArticles();

  const filter = {};
  const andConditions = [];

  if (typeof category === "string" && category.trim()) {
    const cleanCat = category.trim().slice(0, 80);
    const normalizedCat = normalizeCategory(cleanCat);
    const labelForCat = ARTICLE_CATEGORY_LABELS[normalizedCat];
    const categoryOrConditions = [
      { category: normalizedCat },
      { category: cleanCat },
    ];
    if (labelForCat) categoryOrConditions.push({ category: labelForCat });
    andConditions.push({ $or: categoryOrConditions });
  }

  if (audience && Object.values(TARGET_AUDIENCES).includes(audience)) {
    filter.targetAudience = audience;
  }

  if (isPublished !== "" && isPublished !== undefined) {
    filter.isPublished = isPublished === "true" || isPublished === true;
  }

  if (typeof search === "string" && search.trim()) {
    const s = escapeRegex(search);
    if (s) {
      andConditions.push({
        $or: [
          { title: { $regex: s, $options: "i" } },
          { summary: { $regex: s, $options: "i" } },
          { sourceName: { $regex: s, $options: "i" } },
          { tags: { $in: [new RegExp(s, "i")] } },
        ],
      });
    }
  }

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

function boundedString(val, maxLen) {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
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

/**
 * Tạo mới bài viết
 */
async function createArticle(data) {
  const cleanTitle = boundedString(data.title, 300);
  const cleanSummary = boundedString(data.summary, 1000);
  const rawContent = typeof data.content === "string" ? data.content.slice(0, 200000) : "";
  const rawSlug = boundedString(data.slug, 200);
  let baseSlug = rawSlug ? slugify(rawSlug) : slugify(cleanTitle);
  if (!baseSlug) baseSlug = slugify(cleanTitle) || `bai-viet-${Date.now()}`;

  // Kiểm tra trùng lặp slug
  let finalSlug = baseSlug;
  const existing = await Article.findOne({ slug: finalSlug });
  if (existing) {
    finalSlug = slugify(rawSlug || cleanTitle, true) || `${baseSlug}-${Date.now().toString(36)}`;
  }

  const tags = normalizeTagsInput(data.tags);
  const cleanAudience =
    typeof data.targetAudience === "string" && Object.values(TARGET_AUDIENCES).includes(data.targetAudience)
      ? data.targetAudience
      : TARGET_AUDIENCES.ALL;

  const isGated =
    (cleanAudience === TARGET_AUDIENCES.CANDIDATE || cleanAudience === TARGET_AUDIENCES.EMPLOYER) &&
    (data.isGated === "true" || data.isGated === true || data.isGated === "on");

  const cleanThumb = boundedString(data.thumbnail, 1000);
  const cleanSourceUrl = boundedString(data.sourceUrl, 1000);

  const article = new Article({
    title: cleanTitle,
    slug: finalSlug,
    category: normalizeCategory(data.category) || ARTICLE_CATEGORIES.TECH_TRENDS,
    targetAudience: cleanAudience,
    isGated,
    summary: cleanSummary,
    content: sanitizeArticleHtml(rawContent),
    thumbnail: safeUrl(cleanThumb, { allowRelative: true }) || "/assets/images/demo/demo1.png",
    tags,
    readingTime: parseInt(data.readingTime, 10) || 5,
    isOriginal: data.isOriginal === "false" || data.isOriginal === false ? false : true,
    sourceName: boundedString(data.sourceName, 200),
    sourceUrl: cleanSourceUrl ? safeUrl(cleanSourceUrl) : "",
    originalAuthor: boundedString(data.originalAuthor, 200),
    isPublished: data.isPublished === "false" || data.isPublished === false ? false : true,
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

  if (typeof data.title === "string" && data.title.trim()) {
    article.title = boundedString(data.title, 300);
  }
  if (typeof data.slug === "string" && data.slug.trim()) {
    const cleanSlugInput = data.slug.trim().slice(0, 200);
    const normalizedSlug = slugify(cleanSlugInput);
    if (normalizedSlug && normalizedSlug !== article.slug) {
      const slugExists = await Article.findOne({ slug: normalizedSlug, _id: { $ne: id } });
      if (slugExists) {
        article.slug = slugify(cleanSlugInput, true);
      } else {
        article.slug = normalizedSlug;
      }
    }
  }
  if (typeof data.category === "string" && data.category.trim()) {
    article.category = normalizeCategory(data.category);
  }
  if (typeof data.targetAudience === "string" && Object.values(TARGET_AUDIENCES).includes(data.targetAudience)) {
    article.targetAudience = data.targetAudience;
  }
  if (typeof data.summary === "string" && data.summary.trim()) {
    article.summary = boundedString(data.summary, 1000);
  }
  if (typeof data.content === "string" && data.content.trim()) {
    article.content = sanitizeArticleHtml(data.content.slice(0, 200000));
  }
  if (typeof data.thumbnail === "string" && data.thumbnail.trim()) {
    const cleanThumb = safeUrl(data.thumbnail.trim().slice(0, 1000), { allowRelative: true });
    if (cleanThumb) article.thumbnail = cleanThumb;
  }

  if (data.tags !== undefined) {
    article.tags = normalizeTagsInput(data.tags);
  }

  if (data.readingTime) article.readingTime = parseInt(data.readingTime, 10) || 5;

  article.isOriginal = data.isOriginal === "false" || data.isOriginal === false ? false : true;
  article.sourceName = boundedString(data.sourceName, 200);
  const cleanSourceUrl = boundedString(data.sourceUrl, 1000);
  article.sourceUrl = cleanSourceUrl ? safeUrl(cleanSourceUrl) : "";
  article.originalAuthor = boundedString(data.originalAuthor, 200);

  if (data.isGated !== undefined || data.targetAudience !== undefined) {
    const aud = data.targetAudience || article.targetAudience;
    const gated = data.isGated !== undefined ? data.isGated : article.isGated;
    article.isGated =
      (aud === TARGET_AUDIENCES.CANDIDATE || aud === TARGET_AUDIENCES.EMPLOYER) &&
      (gated === "true" || gated === true || gated === "on");
  }

  if (data.isPublished !== undefined) {
    const wasPublished = article.isPublished;
    article.isPublished = data.isPublished === "true" || data.isPublished === true;
    if (!wasPublished && article.isPublished && !article.publishedAt) {
      article.publishedAt = new Date();
    }
  }

  return await article.save();
}

/**
 * Xóa bài viết
 */
async function deleteArticle(id) {
  return await Article.findByIdAndDelete(id);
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
};
