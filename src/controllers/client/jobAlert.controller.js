// src/controllers/client/jobAlert.controller.js
const { JobAlert } = require("../../models");
const { getSafeBackRedirect } = require("../../utils/securityHelpers");
const logger = require("../../utils/logger");

/**
 * Đăng ký nhận thông báo việc làm mới (Hỗ trợ cả AJAX và submit form)
 */
async function postSubscribeJobAlert(req, res) {
  try {
    const { email, keyword = "", city = "", position = "", frequency = "instant" } = req.body;

    if (typeof email !== "string" || !email.trim() || !email.includes("@")) {
      if (req.xhr || req.headers.accept?.includes("application/json")) {
        return res.status(400).json({ success: false, message: "Vui lòng nhập địa chỉ email hợp lệ!" });
      }
      req.flash("error", "Vui lòng nhập địa chỉ email hợp lệ!");
      return res.redirect(getSafeBackRedirect(req, "/"));
    }

    const cleanEmail = email.toLowerCase().trim().slice(0, 150);
    const cleanKeyword = typeof keyword === "string" ? keyword.trim().slice(0, 100) : "";
    const cleanCity = typeof city === "string" ? city.trim().slice(0, 50) : "";
    const cleanPosition = typeof position === "string" ? position.trim().slice(0, 50) : "";
    const cleanFrequency = ["instant", "daily", "weekly"].includes(frequency) ? frequency : "instant";
    // Chỉ gắn candidateId khi email đăng ký khớp chính xác email đã xác thực của ứng viên hiện tại
    const callerEmail = req.user && req.role === "candidate" ? (req.user.email || "").toLowerCase().trim() : "";
    const candidateId = req.user && req.role === "candidate" && cleanEmail === callerEmail ? req.user._id : null;

    let alert = await JobAlert.findOne({
      email: cleanEmail,
      keyword: cleanKeyword,
      city: cleanCity,
      position: cleanPosition,
    });

    let ownedByAnother = false;

    if (alert) {
      ownedByAnother =
        Boolean(alert.candidateId) &&
        (!candidateId || String(alert.candidateId) !== String(candidateId));
      // Tuyệt đối không ghi đè chủ sở hữu hoặc kích hoạt lại alert thuộc về tài khoản khác
      if (!ownedByAnother) {
        alert.isActive = true;
        if (!alert.candidateId && candidateId) {
          alert.candidateId = candidateId;
        }
        await alert.save();
      }
    } else {
      alert = await JobAlert.create({
        email: cleanEmail,
        keyword: cleanKeyword,
        city: cleanCity,
        position: cleanPosition,
        frequency: cleanFrequency,
        candidateId,
        isActive: true,
      });
    }

    const successMsg = "🎉 Đăng ký nhận thông báo việc làm thành công! Hệ thống sẽ gửi email cho bạn ngay khi có cơ hội mới.";

    if (req.xhr || req.headers.accept?.includes("application/json")) {
      const payload = { success: true, message: successMsg };
      if (!ownedByAnother && alert && alert._id) {
        payload.alertId = alert._id;
      }
      return res.json(payload);
    }

    req.flash("success", successMsg);
    return res.redirect(getSafeBackRedirect(req, "/"));
  } catch (error) {
    logger.error({ err: error }, "Lỗi đăng ký Job Alert");
    if (req.xhr || req.headers.accept?.includes("application/json")) {
      return res.status(500).json({ success: false, message: "Có lỗi xảy ra, vui lòng thử lại sau!" });
    }
    req.flash("error", "Có lỗi xảy ra khi đăng ký thông báo!");
    return res.redirect(getSafeBackRedirect(req, "/"));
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
