// src/controllers/candidate/candidateJobAlert.controller.js
const { JobAlert } = require("../../models");
const { CITIES, POSITIONS } = require("../../config/constants");
const { parseJobAlertInput, subscribeJobAlert } = require("../../services/jobAlertSub.service");
const logger = require("../../utils/logger");

const VALID_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const VALID_POSITION_VALUES = new Set(POSITIONS.map((p) => p.value));
const VALID_FREQUENCIES = new Set(["instant", "daily", "weekly"]);
const FREQUENCY_LABELS = {
  instant: "Tức thì",
  daily: "Hàng ngày",
  weekly: "Hàng tuần",
};

function isJsonRequest(req) {
  return Boolean(req.xhr || req.headers.accept?.includes("application/json"));
}

function buildCandidateAlertOwnershipFilter(user) {
  const cleanEmail = (user.email || "").toLowerCase().trim();
  return {
    $or: [{ candidateId: user._id }, { email: cleanEmail, candidateId: null }],
  };
}

/**
 * Hiển thị trang quản lý thông báo việc làm của ứng viên
 */
async function renderCandidateJobAlerts(req, res) {
  const alerts = await JobAlert.find(buildCandidateAlertOwnershipFilter(req.user))
    .sort({ createdAt: -1 })
    .lean();

  res.render("pages/candidate-job-alerts", {
    title: "Thông Báo Việc Làm (Job Alerts) | VN.ITJobs",
    alerts,
    cities: CITIES,
    positions: POSITIONS,
  });
}

function respondAlertAction(req, res, { statusCode = 200, ok, message, extra = {} }) {
  if (isJsonRequest(req)) {
    return res.status(statusCode).json({ success: ok, message, ...extra });
  }
  req.flash(ok ? "success" : "error", message);
  return res.redirect("/candidate/job-alerts");
}

function buildCreateAlertBody(req) {
  const body = req.body || {};
  const rawCity = typeof body.city === "string" ? body.city.trim() : "";
  const rawPos = typeof body.position === "string" ? body.position.trim() : "";
  return {
    email: req.user.email,
    keyword: body.keyword || "",
    city: VALID_CITY_VALUES.has(rawCity) ? rawCity : "",
    position: VALID_POSITION_VALUES.has(rawPos) ? rawPos : "",
    frequency: body.frequency || "instant",
  };
}

/**
 * Tạo mới thông báo việc làm trực tiếp từ trang /candidate/job-alerts
 */
async function postCreateJobAlert(req, res) {
  try {
    const parsed = parseJobAlertInput(buildCreateAlertBody(req), req.user, "candidate");
    if (parsed.error) {
      return respondAlertAction(req, res, { statusCode: 400, ok: false, message: parsed.error });
    }

    const result = await subscribeJobAlert(parsed);
    if (!result.ok) {
      return respondAlertAction(req, res, {
        statusCode: result.statusCode || 400,
        ok: false,
        message: result.message,
      });
    }

    return respondAlertAction(req, res, {
      statusCode: 201,
      ok: true,
      message: "Đã tạo thông báo việc làm mới thành công!",
      extra: { alert: result.alert },
    });
  } catch (error) {
    logger.error({ err: error }, "Lỗi tạo Job Alert từ trang ứng viên");
    return respondAlertAction(req, res, {
      statusCode: 500,
      ok: false,
      message: "Có lỗi xảy ra khi tạo thông báo việc làm!",
    });
  }
}

/**
 * Chuyển đổi tần suất nhận thông báo (instant / daily / weekly)
 */
async function postUpdateJobAlertFrequency(req, res) {
  try {
    const frequency = typeof req.body?.frequency === "string" ? req.body.frequency.trim() : "";
    if (!VALID_FREQUENCIES.has(frequency)) {
      if (isJsonRequest(req)) {
        return res.status(400).json({ success: false, message: "Tần suất nhận thông báo không hợp lệ!" });
      }
      req.flash("error", "Tần suất nhận thông báo không hợp lệ!");
      return res.redirect("/candidate/job-alerts");
    }

    const alert = await JobAlert.findOne({
      _id: req.params.id,
      ...buildCandidateAlertOwnershipFilter(req.user),
    });

    if (!alert) {
      if (isJsonRequest(req)) {
        return res.status(404).json({ success: false, message: "Không tìm thấy thông báo việc làm!" });
      }
      req.flash("error", "Không tìm thấy thông báo việc làm!");
      return res.redirect("/candidate/job-alerts");
    }

    alert.frequency = frequency;
    await alert.save();

    const msg = `Đã chuyển tần suất thông báo sang "${FREQUENCY_LABELS[frequency]}"!`;
    if (isJsonRequest(req)) {
      return res.json({ success: true, frequency: alert.frequency, message: msg });
    }

    req.flash("success", msg);
    return res.redirect("/candidate/job-alerts");
  } catch (error) {
    logger.error({ err: error }, "Lỗi cập nhật tần suất Job Alert");
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, message: "Có lỗi xảy ra!" });
    }
    req.flash("error", "Có lỗi xảy ra khi cập nhật tần suất!");
    return res.redirect("/candidate/job-alerts");
  }
}

/**
 * Bật / tắt kích hoạt thông báo việc làm
 */
async function postToggleJobAlert(req, res) {
  try {
    const { id } = req.params;
    const alert = await JobAlert.findOne({
      _id: id,
      ...buildCandidateAlertOwnershipFilter(req.user),
    });

    if (!alert) {
      if (isJsonRequest(req)) {
        return res.status(404).json({ success: false, message: "Không tìm thấy thông báo việc làm!" });
      }
      req.flash("error", "Không tìm thấy thông báo việc làm!");
      return res.redirect("/candidate/job-alerts");
    }

    alert.isActive = !alert.isActive;
    await alert.save();

    if (isJsonRequest(req)) {
      return res.json({
        success: true,
        isActive: alert.isActive,
        message: alert.isActive ? "Đã bật thông báo việc làm" : "Đã tạm dừng thông báo việc làm",
      });
    }

    req.flash("success", alert.isActive ? "Đã kích hoạt lại thông báo việc làm!" : "Đã tạm dừng thông báo việc làm!");
    return res.redirect("/candidate/job-alerts");
  } catch (error) {
    logger.error({ err: error }, "Lỗi toggle Job Alert");
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, message: "Có lỗi xảy ra!" });
    }
    req.flash("error", "Có lỗi xảy ra!");
    return res.redirect("/candidate/job-alerts");
  }
}

/**
 * Xóa thông báo việc làm
 */
async function postDeleteJobAlert(req, res) {
  try {
    const { id } = req.params;
    await JobAlert.deleteOne({
      _id: id,
      ...buildCandidateAlertOwnershipFilter(req.user),
    });

    if (isJsonRequest(req)) {
      return res.json({ success: true, message: "Đã xóa thông báo việc làm!" });
    }

    req.flash("success", "Đã xóa thông báo việc làm!");
    return res.redirect("/candidate/job-alerts");
  } catch (error) {
    logger.error({ err: error }, "Lỗi xóa Job Alert");
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, message: "Có lỗi xảy ra!" });
    }
    req.flash("error", "Có lỗi xảy ra khi xóa thông báo!");
    return res.redirect("/candidate/job-alerts");
  }
}

module.exports = {
  renderCandidateJobAlerts,
  postCreateJobAlert,
  postUpdateJobAlertFrequency,
  postToggleJobAlert,
  postDeleteJobAlert,
};
