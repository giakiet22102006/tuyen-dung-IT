// src/utils/serverlessTask.js
const logger = require("./logger");

/**
 * Thực thi tác vụ nền (email, notification, job alert) với timeout giới hạn và error boundary.
 * Caller `await runBackgroundTask(...)` để ngăn Vercel Lambda freeze cắt ngang tác vụ trước khi hoàn tất,
 * đồng thời không làm hỏng HTTP response chính nếu tác vụ nền gặp lỗi hoặc vượt timeout.
 */
async function runBackgroundTask(promiseOrFn, label = "background_task", { timeoutMs = 8000 } = {}) {
  let timer;
  try {
    const taskPromise = Promise.resolve().then(() =>
      typeof promiseOrFn === "function" ? promiseOrFn() : promiseOrFn
    );
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Background task "${label}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      if (timer && typeof timer.unref === "function") {
        timer.unref();
      }
    });

    const value = await Promise.race([taskPromise, timeoutPromise]);
    return { ok: true, value };
  } catch (err) {
    logger.warn({ err, taskLabel: label, timeoutMs }, `[ServerlessTask] Background task failed: ${label}`);
    return { ok: false, error: err };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = {
  runBackgroundTask,
};
