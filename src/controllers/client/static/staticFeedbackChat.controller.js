// src/controllers/client/static/staticFeedbackChat.controller.js
const { getSafeBackRedirect, wantsJson: checkWantsJson } = require("../../../utils/securityHelpers");
const { Feedback } = require("../../../models");
const { chatWithSupportAssistant } = require("../../../services/ai.service");
const env = require("../../../config/env");
const logger = require("../../../utils/logger");
const { parseWithSchema } = require("../../../validators/validate.middleware");
const { aiChatSchema } = require("../../../validators/ai.validator");

const FEEDBACK_TYPES = ["bug", "rating", "suggestion", "contact"];
const ALLOWED_CHAT_QUERY_KEYS = ["keyword", "city", "position", "workingForm", "benefit", "skill"];

function sanitizePageContext(pageContext) {
  if (!pageContext || typeof pageContext !== "object") {
    return null;
  }
  const rawQuery = pageContext.query && typeof pageContext.query === "object" ? pageContext.query : {};
  const safeQuery = {};
  for (const k of ALLOWED_CHAT_QUERY_KEYS) {
    if (rawQuery[k] !== undefined && rawQuery[k] !== null && String(rawQuery[k]).trim() !== "") {
      safeQuery[k] = String(rawQuery[k]).trim().slice(0, 100);
    }
  }
  return {
    pathname: typeof pageContext.pathname === "string" ? pageContext.pathname.slice(0, 200) : "",
    activeJobSlug:
      typeof pageContext.activeJobSlug === "string" ? pageContext.activeJobSlug.trim().slice(0, 160) : "",
    activeCompanySlug:
      typeof pageContext.activeCompanySlug === "string"
        ? pageContext.activeCompanySlug.trim().slice(0, 160)
        : "",
    query: safeQuery,
  };
}

function validateFeedbackBody(body) {
  const { content, title, contactEmail, contactName } = body;
  if (typeof content !== "string" || !content.trim()) {
    return "Vui lòng nhập nội dung phản hồi.";
  }
  if (content.trim().length > 3000) {
    return "Nội dung phản hồi tối đa 3000 ký tự.";
  }
  if (typeof title === "string" && title.trim().length > 150) {
    return "Tiêu đề tối đa 150 ký tự.";
  }
  if (typeof contactEmail === "string" && contactEmail.trim().length > 254) {
    return "Email liên hệ tối đa 254 ký tự.";
  }
  if (typeof contactName === "string" && contactName.trim().length > 120) {
    return "Tên liên hệ tối đa 120 ký tự.";
  }
  const trimmedEmail = typeof contactEmail === "string" ? contactEmail.trim() : "";
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
    return "Email liên hệ không hợp lệ.";
  }
  return null;
}

function resolveFeedbackContact(body, user) {
  const trimmedEmail = typeof body.contactEmail === "string" ? body.contactEmail.trim() : "";
  const trimmedName = typeof body.contactName === "string" ? body.contactName.trim() : "";
  const fallbackEmail = user ? String(user.email || "") : "";
  const fallbackName = user ? String(user.fullName || user.companyName || "") : "";
  return {
    contactEmail: (trimmedEmail || fallbackEmail).slice(0, 254),
    contactName: (trimmedName || fallbackName).slice(0, 120),
  };
}

function buildFeedbackPayload(body, req) {
  const { type, rating, title, content, url } = body;
  const numRating = Number(rating);
  const { contactEmail, contactName } = resolveFeedbackContact(body, req.user);
  return {
    type: FEEDBACK_TYPES.includes(type) ? type : "bug",
    rating: Number.isInteger(numRating) && numRating >= 1 && numRating <= 5 ? numRating : null,
    title: typeof title === "string" ? title.trim() : "",
    content: content.trim(),
    url: typeof url === "string" ? url.slice(0, 500) : "",
    contactEmail,
    contactName,
    userRole: req.role || "guest",
    userId: req.user ? req.user._id : null,
    status: "new",
  };
}

const postSubmitFeedback = async (req, res) => {
  // Form HTML truyền thống (vd: /contact) => flash + redirect thay vì in JSON thô (QA-B01)
  // (Body JSON = API client / widget fetch => luôn trả JSON)
  const wantsJson = checkWantsJson(req) || Boolean(req.is && req.is("application/json"));
  const respond = (status, success, message) => {
    if (wantsJson) return res.status(status).json({ success, message });
    req.flash(success ? "success" : "error", message);
    return res.redirect(getSafeBackRedirect(req, "/contact"));
  };

  try {
    const body = req.body || {};
    const validationError = validateFeedbackBody(body);
    if (validationError) {
      return respond(400, false, validationError);
    }

    const feedback = new Feedback(buildFeedbackPayload(body, req));
    await feedback.save();
    return respond(
      200,
      true,
      "Cảm ơn bạn đã gửi phản hồi / báo cáo sự cố! Ban Quản trị VN.ITJobs đã tiếp nhận."
    );
  } catch (err) {
    logger.error({ err }, "Lỗi gửi feedback");
    const errMsg =
      env.NODE_ENV === "production"
        ? "Không thể gửi phản hồi lúc này. Vui lòng thử lại sau."
        : "Không thể gửi phản hồi: " + err.message;
    return respond(500, false, errMsg);
  }
};

const postChatAssistant = async (req, res) => {
  try {
    const parsed = parseWithSchema(aiChatSchema, req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }

    const { message, history, pageContext } = parsed.data;
    const cleanMessage = message.trim().slice(0, 500);
    const safeHistory = Array.isArray(history)
      ? history
          .filter((h) => h && typeof h === "object")
          .slice(-6)
          .map((h) => ({
            role: h.role === "user" ? "user" : "assistant",
            text: String(h.text || "").slice(0, 500),
          }))
      : [];

    const reply = await chatWithSupportAssistant({
      message: cleanMessage,
      history: safeHistory,
      userRole: req.role || "guest",
      userName: req.user ? req.user.fullName || req.user.companyName : "",
      pageContext: sanitizePageContext(pageContext),
    });

    return res.json({
      success: true,
      reply,
    });
  } catch (err) {
    logger.error({ err }, "Lỗi xử lý chat trợ lý");
    const errMsg =
      env.NODE_ENV === "production"
        ? "Có lỗi khi xử lý tin nhắn của bạn. Vui lòng thử lại sau."
        : "Có lỗi khi xử lý tin nhắn của bạn: " + err.message;
    return res.status(500).json({
      success: false,
      message: errMsg,
    });
  }
};

module.exports = {
  postSubmitFeedback,
  postChatAssistant,
};
