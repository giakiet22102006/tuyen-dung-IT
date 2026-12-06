// src/controllers/client/jobAlert.controller.js
const { JobAlert } = require("../../models");
const { getSafeBackRedirect, wantsJson } = require("../../utils/securityHelpers");
const logger = require("../../utils/logger");
const { parseJobAlertInput, subscribeJobAlert } = require("../../services/jobAlertSub.service");

function sendAlertResponse(req, res, { status = 200, success, message, flashMessage, code }) {
  if (wantsJson(req)) {
    const payload = { success, message };
    if (code) payload.code = code;
    return res.status(status).json(payload);
  }
  req.flash(success ? "success" : "error", flashMessage || message);
  return res.redirect(getSafeBackRedirect(req, "/"));
}

/**
 * Đăng ký nhận thông báo việc làm mới (Hỗ trợ cả AJAX và submit form)
 */
async function postSubscribeJobAlert(req, res) {
  try {
    const parsed = parseJobAlertInput(req.body, req.user, req.role);
    if (parsed.error) {
      return sendAlertResponse(req, res, { status: 400, success: false, message: parsed.error });
    }

    const result = await subscribeJobAlert(parsed);
    if (!result.ok) {
      return sendAlertResponse(req, res, {
        status: result.statusCode || 400,
        success: false,
        code: result.code,
        message: result.message,
      });
    }

    return sendAlertResponse(req, res, {
      status: 200,
      success: true,
      message: "🎉 Đăng ký nhận thông báo việc làm thành công! Hệ thống sẽ gửi email cho bạn ngay khi có cơ hội mới.",
    });
  } catch (error) {
    logger.error({ err: error }, "Lỗi đăng ký Job Alert");
    return sendAlertResponse(req, res, {
      status: 500,
      success: false,
      message: "Có lỗi xảy ra, vui lòng thử lại sau!",
      flashMessage: "Có lỗi xảy ra khi đăng ký thông báo!",
    });
  }
}

/**
 * Hủy đăng ký nhận thông báo việc làm qua Token 1-Click
 */
async function getUnsubscribeJobAlert(req, res) {
  try {
    const { token } = req.params;
    const alert = typeof token === "string" && token.trim()
      ? await JobAlert.findOne({ unsubscribeToken: token.trim() })
      : null;

    if (!alert) {
      return res.render("pages/job-alert-unsubscribed", {
        title: "Hủy Thông Báo Việc Làm | VN.ITJobs",
        status: "not_found",
        message: "Không tìm thấy thông báo việc làm hoặc liên kết đã hết hạn.",
      });
    }

    alert.isActive = false;
    await alert.save();

    return res.render("pages/job-alert-unsubscribed", {
      title: "Đã Hủy Nhận Thông Báo | VN.ITJobs",
      status: "success",
      email: alert.email,
      message: `Bạn đã hủy nhận thông báo việc làm thành công cho email: ${alert.email}. Bạn có thể đăng ký lại bất kỳ lúc nào trên website.`,
    });
  } catch (error) {
    logger.error({ err: error }, "Lỗi hủy Job Alert");
    return res.render("pages/job-alert-unsubscribed", {
      title: "Lỗi Hủy Thông Báo | VN.ITJobs",
      status: "error",
      message: "Đã có lỗi xảy ra trong quá trình hủy đăng ký.",
    });
  }
}

module.exports = {
  postSubscribeJobAlert,
  getUnsubscribeJobAlert,
};
