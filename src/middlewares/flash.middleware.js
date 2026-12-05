// src/middlewares/flash.middleware.js
const crypto = require("crypto");
const env = require("../config/env");
const { isSecureCookie } = require("../utils/cookieOptions");

const FLASH_COOKIE_NAME = "itj_flash";
const FLASH_VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function getFlashEncryptionKey() {
  return crypto.createHash("sha256").update(`${env.COOKIE_SECRET}:flash`).digest();
}

function encryptFlashPayload(payload) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", getFlashEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${FLASH_VERSION}.${iv.toString("base64url")}.${authTag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

function decryptFlashPayload(encoded) {
  if (typeof encoded !== "string" || !encoded.startsWith(`${FLASH_VERSION}.`)) {
    return null;
  }
  const parts = encoded.split(".");
  if (parts.length !== 4) {
    return null;
  }
  const [, ivB64, tagB64, ctB64] = parts;
  try {
    const iv = Buffer.from(ivB64, "base64url");
    const authTag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(ctB64, "base64url");
    if (iv.length !== IV_BYTES || authTag.length !== TAG_BYTES) {
      return null;
    }
    const decipher = crypto.createDecipheriv("aes-256-gcm", getFlashEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plaintext);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Flash message qua signed + AES-256-GCM encrypted cookie, tồn tại trong 1 request
 * Không để lộ dữ liệu nhạy cảm (VD: mật khẩu tạm thời) dạng plaintext trong cookie
 */
function flashMiddleware(req, res, next) {
  let flashData = { success: null, error: null };

  if (req.signedCookies && req.signedCookies[FLASH_COOKIE_NAME]) {
    const decrypted = decryptFlashPayload(req.signedCookies[FLASH_COOKIE_NAME]);
    if (decrypted) {
      flashData = decrypted;
      res.set("Cache-Control", "no-store");
    }
    // Xóa cookie flash sau khi đọc với tùy chọn đồng bộ
    res.clearCookie(FLASH_COOKIE_NAME, {
      httpOnly: true,
      secure: isSecureCookie(),
      signed: true,
      sameSite: "lax",
      path: "/",
    });
  }

  res.locals.flash = flashData;

  req.flash = (type, message) => {
    const current = { [type]: message };
    res.set("Cache-Control", "no-store");
    res.cookie(FLASH_COOKIE_NAME, encryptFlashPayload(current), {
      httpOnly: true,
      secure: isSecureCookie(),
      signed: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 1000, // 1 phút
    });
  };

  next();
}

module.exports = flashMiddleware;
