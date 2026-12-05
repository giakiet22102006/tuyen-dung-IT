// src/services/notification.service.js
const { Notification } = require("../models");
const logger = require("../utils/logger");

/**
 * Tạo thông báo mới trong hệ thống
 */
async function createNotification({ recipientId, recipientType, title, message, link = "#", type = "system" }) {
  try {
    if (!recipientId || !recipientType || !title || !message) {
      return null;
    }
    const notif = await Notification.create({
      recipientId,
      recipientType,
      title,
      message,
      link,
      type,
      isRead: false,
    });
    return notif;
  } catch (err) {
    logger.error({ err }, "Lỗi tạo thông báo");
    return null;
  }
}

/**
 * Tạo thông báo mới có chống trùng lặp nguyên tử qua sparse unique dedupeKey
 */
async function createUniqueNotification({
  recipientId,
  recipientType,
  title,
  message,
  link = "#",
  type = "system",
  dedupeKey,
}) {
  try {
    if (!recipientId || !recipientType || !title || !message) {
      return { notification: null, duplicate: false };
    }
    const payload = {
      recipientId,
      recipientType,
      title,
      message,
      link,
      type,
      isRead: false,
    };
    if (typeof dedupeKey === "string" && dedupeKey.trim()) {
      payload.dedupeKey = dedupeKey.trim();
    }
    const notification = await Notification.create(payload);
    return { notification, duplicate: false };
  } catch (err) {
    if (err && err.code === 11000) {
      return { notification: null, duplicate: true };
    }
    logger.error({ err }, "Lỗi tạo thông báo duy nhất");
    return { notification: null, duplicate: false };
  }
}

/**
 * Lấy danh sách thông báo của người dùng
 */
async function getNotifications(recipientId, recipientType, limit = 15) {
  try {
    return await Notification.find({
      recipientId,
      recipientType,
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  } catch (err) {
    logger.error({ err }, "Lỗi lấy thông báo");
    return [];
  }
}

/**
 * Đếm số lượng thông báo chưa đọc
 */
async function getUnreadCount(recipientId, recipientType) {
  try {
    return await Notification.countDocuments({
      recipientId,
      recipientType,
      isRead: false,
    });
  } catch (err) {
    logger.error({ err }, "Lỗi đếm thông báo chưa đọc");
    return 0;
  }
}

/**
 * Đánh dấu một thông báo là đã đọc
 */
async function markAsRead(notificationId, recipientId) {
  try {
    return await Notification.findOneAndUpdate(
      { _id: notificationId, recipientId },
      { isRead: true },
      { new: true }
    );
  } catch (err) {
    logger.error({ err }, "Lỗi đánh dấu đã đọc thông báo");
    return null;
  }
}

/**
 * Đánh dấu tất cả thông báo là đã đọc
 */
async function markAllAsRead(recipientId, recipientType) {
  try {
    await Notification.updateMany(
      { recipientId, recipientType, isRead: false },
      { isRead: true }
    );
    return true;
  } catch (err) {
    logger.error({ err }, "Lỗi đánh dấu tất cả thông báo đã đọc");
    return false;
  }
}

module.exports = {
  createNotification,
  createUniqueNotification,
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
};
