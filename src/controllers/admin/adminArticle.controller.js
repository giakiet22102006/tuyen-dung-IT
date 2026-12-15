// src/controllers/admin/adminArticle.controller.js
const blogService = require("../../services/blog.service");
const aiService = require("../../services/ai.service");
const { logAdminAction } = require("../../services/audit.service");
const { uploadArticleThumbnail, deleteFile } = require("../../services/storage.service");
const { wantsJson } = require("../../utils/httpHelpers");
const env = require("../../config/env");
const logger = require("../../utils/logger");

function hasRequiredArticleFields(body) {
  const { title, summary, content } = body;
  return (
    typeof title === "string" &&
    Boolean(title.trim()) &&
    typeof summary === "string" &&
    Boolean(summary.trim()) &&
    typeof content === "string" &&
    Boolean(content.trim())
  );
}

function toTruthyFlag(val) {
  return val === "true" || val === true || val === "on";
}

function buildArticlePayload(body, finalThumbnail, includeDefaultThumbnail, uploadedKey = "") {
  const payload = {
    title: body.title,
    slug: body.slug,
    category: body.category,
    targetAudience: body.targetAudience,
    summary: body.summary,
    content: body.content,
    tags: body.tags,
    readingTime: body.readingTime,
    isGated: toTruthyFlag(body.isGated),
    isOriginal: !(body.isOriginal === "false" || body.isOriginal === false),
    sourceName: body.sourceName,
    sourceUrl: body.sourceUrl,
    originalAuthor: body.originalAuthor,
    isPublished: toTruthyFlag(body.isPublished),
  };

  if (includeDefaultThumbnail) {
    payload.thumbnail = finalThumbnail || "/assets/images/demo/demo1.png";
  } else if (finalThumbnail) {
    payload.thumbnail = finalThumbnail;
  }

  if (uploadedKey) {
    payload.thumbnailKey = uploadedKey;
  }

  return payload;
}

async function resolveUploadedThumbnail(req, fallbackThumbnail, logContext, extraMeta = {}) {
  const baseThumbnail = typeof fallbackThumbnail === "string" ? fallbackThumbnail.trim().slice(0, 1000) : "";
  if (!req.file) {
    return { ok: true, thumbnail: baseThumbnail, uploadedKey: "" };
  }

  try {
    const uploaded = await uploadArticleThumbnail(req.file);
    return {
      ok: true,
      thumbnail: uploaded?.url || baseThumbnail,
      uploadedKey: uploaded?.key || "",
    };
  } catch (uploadErr) {
    logger.error({ err: uploadErr, ...extraMeta }, logContext);
    const message =
      env.NODE_ENV === "production"
        ? "Không thể tải ảnh đại diện lên. Vui lòng kiểm tra định dạng hoặc dung lượng ảnh và thử lại."
        : `Lỗi tải ảnh lên: ${uploadErr.message}`;
    return { ok: false, errorMessage: message };
  }
}

async function rollbackUploadedThumbnail(uploadedKey) {
  if (!uploadedKey) return;
  try {
    await deleteFile(uploadedKey, "articles");
  } catch (cleanupErr) {
    logger.warn({ err: cleanupErr, uploadedKey }, "Không thể dọn ảnh thumbnail mồ côi sau lỗi DB");
  }
}

async function renderList(req, res) {
  const { search = "", category = "", audience = "", isPublished = "", page = 1 } = req.query;

  const { articles, pagination, total } = await blogService.getAdminArticles({
    search,
    category,
    audience,
    isPublished,
    page: parseInt(page, 10) || 1,
    limit: 10,
  });

  res.render("admin/articles/index", {
    title: "Quản lý Cẩm Nang IT | Admin VN.ITJobs",
    currentPath: `/${res.locals.adminPath}/articles`,
    articles,
    pagination,
    total,
    categories: blogService.ARTICLE_CATEGORIES,
    categoryLabels: blogService.ARTICLE_CATEGORY_LABELS,
    audiences: blogService.TARGET_AUDIENCES,
    audienceLabels: blogService.TARGET_AUDIENCE_LABELS,
    filters: { search, category, audience, isPublished },
  });
}

function renderCreate(req, res) {
  res.render("admin/articles/create", {
    title: "Thêm Cẩm Nang IT Mới | Admin VN.ITJobs",
    currentPath: `/${res.locals.adminPath}/articles`,
    categories: blogService.ARTICLE_CATEGORIES,
    categoryLabels: blogService.ARTICLE_CATEGORY_LABELS,
    audiences: blogService.TARGET_AUDIENCES,
    audienceLabels: blogService.TARGET_AUDIENCE_LABELS,
  });
}

async function postCreate(req, res) {
  if (!hasRequiredArticleFields(req.body)) {
    req.flash("error", "Vui lòng nhập đầy đủ tiêu đề, đoạn tóm tắt và nội dung bài viết.");
    return res.redirect(`/${res.locals.adminPath}/articles/create`);
  }

  const thumbResult = await resolveUploadedThumbnail(
    req,
    req.body.thumbnail,
    "Lỗi tải ảnh đại diện bài viết khi tạo mới"
  );
  if (!thumbResult.ok) {
    req.flash("error", thumbResult.errorMessage);
    return res.redirect(`/${res.locals.adminPath}/articles/create`);
  }

  try {
    const article = await blogService.createArticle(
      buildArticlePayload(req.body, thumbResult.thumbnail, true, thumbResult.uploadedKey)
    );

    await logAdminAction({
      adminId: req.admin._id,
      action: "article.create",
      targetType: "Article",
      targetId: article._id,
      meta: { title: article.title, category: article.category, isOriginal: article.isOriginal },
      ip: req.ip,
    });

    req.flash("success", "Đã thêm cẩm nang IT mới thành công.");
    return res.redirect(`/${res.locals.adminPath}/articles`);
  } catch (err) {
    await rollbackUploadedThumbnail(thumbResult.uploadedKey);
    logger.error({ err }, "Lỗi tạo article");
    req.flash(
      "error",
      env.NODE_ENV === "production"
        ? "Không thể tạo bài viết. Vui lòng thử lại sau."
        : `Không thể tạo bài viết: ${err.message}`
    );
    return res.redirect(`/${res.locals.adminPath}/articles/create`);
  }
}

async function renderEdit(req, res) {
  const article = await blogService.getArticleById(req.params.id);
  if (!article) {
    req.flash("error", "Bài viết không tồn tại hoặc đã bị xóa.");
    return res.redirect(`/${res.locals.adminPath}/articles`);
  }

  res.render("admin/articles/edit", {
    title: `Sửa: ${article.title} | Admin VN.ITJobs`,
    currentPath: `/${res.locals.adminPath}/articles`,
    article,
    categories: blogService.ARTICLE_CATEGORIES,
    categoryLabels: blogService.ARTICLE_CATEGORY_LABELS,
    audiences: blogService.TARGET_AUDIENCES,
    audienceLabels: blogService.TARGET_AUDIENCE_LABELS,
  });
}

async function postEdit(req, res) {
  const { id } = req.params;
  if (!hasRequiredArticleFields(req.body)) {
    req.flash("error", "Vui lòng nhập đầy đủ tiêu đề, đoạn tóm tắt và nội dung bài viết.");
    return res.redirect(`/${res.locals.adminPath}/articles/${id}/edit`);
  }

  const thumbResult = await resolveUploadedThumbnail(
    req,
    req.body.thumbnail,
    "Lỗi tải ảnh đại diện bài viết khi cập nhật",
    { id }
  );
  if (!thumbResult.ok) {
    req.flash("error", thumbResult.errorMessage);
    return res.redirect(`/${res.locals.adminPath}/articles/${id}/edit`);
  }

  try {
    const updated = await blogService.updateArticle(
      id,
      buildArticlePayload(req.body, thumbResult.thumbnail, false, thumbResult.uploadedKey)
    );

    await logAdminAction({
      adminId: req.admin._id,
      action: "article.update",
      targetType: "Article",
      targetId: updated._id,
      meta: { title: updated.title, category: updated.category },
      ip: req.ip,
    });

    req.flash("success", "Cập nhật cẩm nang IT thành công.");
    return res.redirect(`/${res.locals.adminPath}/articles`);
  } catch (err) {
    await rollbackUploadedThumbnail(thumbResult.uploadedKey);
    logger.error({ err, id }, "Lỗi cập nhật article");
    req.flash(
      "error",
      env.NODE_ENV === "production"
        ? "Không thể cập nhật bài viết. Vui lòng thử lại sau."
        : `Không thể cập nhật bài viết: ${err.message}`
    );
    return res.redirect(`/${res.locals.adminPath}/articles/${id}/edit`);
  }
}

async function postTogglePublish(req, res) {
  const { id } = req.params;
  try {
    const article = await blogService.toggleArticlePublish(id);

    await logAdminAction({
      adminId: req.admin._id,
      action: article.isPublished ? "article.publish" : "article.unpublish",
      targetType: "Article",
      targetId: article._id,
      meta: { isPublished: article.isPublished },
      ip: req.ip,
    });

    if (wantsJson(req, { checkContentType: false })) {
      return res.json({ success: true, isPublished: article.isPublished });
    }

    req.flash("success", `Đã ${article.isPublished ? "xuất bản" : "ẩn"} bài viết thành công.`);
    return res.redirect(`/${res.locals.adminPath}/articles`);
  } catch (err) {
    logger.error({ err, id }, "Lỗi đổi trạng thái xuất bản article");
    const message =
      env.NODE_ENV === "production"
        ? "Không thể cập nhật trạng thái bài viết. Vui lòng thử lại sau."
        : err.message;
    if (wantsJson(req, { checkContentType: false })) {
      return res.status(400).json({ success: false, message });
    }
    req.flash("error", message);
    return res.redirect(`/${res.locals.adminPath}/articles`);
  }
}

async function postDelete(req, res) {
  const { id } = req.params;
  try {
    const article = await blogService.getArticleById(id);
    if (article) {
      await blogService.deleteArticle(id);
      await logAdminAction({
        adminId: req.admin._id,
        action: "article.delete",
        targetType: "Article",
        targetId: id,
        meta: { title: article.title },
        ip: req.ip,
      });
    }

    req.flash("success", "Đã xóa bài viết thành công.");
  } catch (err) {
    logger.error({ err, id }, "Lỗi xóa article");
    req.flash(
      "error",
      env.NODE_ENV === "production"
        ? "Không thể xóa bài viết. Vui lòng thử lại sau."
        : `Lỗi xóa bài viết: ${err.message}`
    );
  }
  return res.redirect(`/${res.locals.adminPath}/articles`);
}

async function postAiGenerate(req, res) {
  const { topic, targetAudience = "all", category = "tech_trends" } = req.body;

  if (typeof topic !== "string" || !topic.trim()) {
    return res.status(400).json({
      success: false,
      message: "Vui lòng nhập chủ đề hoặc ý tưởng bài viết để AI soạn thảo.",
    });
  }

  try {
    const generated = await aiService.generateArticleWithAi({
      topic: topic.trim(),
      targetAudience,
      category,
    });
    return res.json({ success: true, data: generated });
  } catch (err) {
    logger.error({ err }, "Lỗi API postAiGenerate");
    return res.status(500).json({
      success: false,
      message:
        env.NODE_ENV === "production"
          ? "Không thể tạo nội dung bằng AI lúc này. Vui lòng thử lại sau."
          : `Lỗi AI sinh nội dung: ${err.message}`,
    });
  }
}

async function postAiCurate(req, res) {
  const { sourceUrl = "", rawContent = "", targetAudience = "all" } = req.body || {};

  if (typeof sourceUrl !== "string" || typeof rawContent !== "string") {
    return res.status(400).json({
      success: false,
      message: "Dữ liệu đầu vào (sourceUrl, rawContent) phải là chuỗi văn bản hợp lệ.",
    });
  }

  const trimmedUrl = sourceUrl.trim();
  const trimmedContent = rawContent.trim();

  if (!trimmedUrl && !trimmedContent) {
    return res.status(400).json({
      success: false,
      message: "Vui lòng dán link bài viết gốc hoặc văn bản thô cần biên tập.",
    });
  }
  if (trimmedUrl.length > 2048) {
    return res.status(400).json({
      success: false,
      message: "Đường dẫn bài viết nguồn vượt quá giới hạn cho phép (tối đa 2.048 ký tự).",
    });
  }
  if (trimmedContent.length > 50000) {
    return res.status(400).json({
      success: false,
      message: "Nội dung văn bản thô vượt quá giới hạn cho phép (tối đa 50.000 ký tự).",
    });
  }

  try {
    const curated = await aiService.curateArticleFromSourceWithAi({
      sourceUrl: trimmedUrl,
      rawContent: trimmedContent,
      targetAudience,
    });
    return res.json({ success: true, data: curated });
  } catch (err) {
    logger.error({ err }, "Lỗi API postAiCurate");
    return res.status(500).json({
      success: false,
      message:
        env.NODE_ENV === "production"
          ? "Không thể biên tập nội dung từ nguồn ngoài lúc này. Vui lòng thử lại sau."
          : `Lỗi AI biên tập nguồn ngoài: ${err.message}`,
    });
  }
}

module.exports = {
  renderList,
  renderCreate,
  postCreate,
  renderEdit,
  postEdit,
  postTogglePublish,
  postDelete,
  postAiGenerate,
  postAiCurate,
};
