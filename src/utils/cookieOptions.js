// src/utils/cookieOptions.js
const env = require("../config/env");

/**
 * Xác định cờ `secure` thống nhất cho mọi cookie trên toàn ứng dụng
 * (Production hoặc deploy trên Vercel luôn chạy qua HTTPS)
 */
function isSecureCookie() {
  return env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
}

module.exports = {
  isSecureCookie,
};
