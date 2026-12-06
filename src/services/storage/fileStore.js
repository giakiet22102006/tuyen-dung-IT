// src/services/storage/fileStore.js
// Lưu trữ, phục hồi và xóa file trên local disk / Vercel /tmp, MongoDB StoredFile và Cloudinary
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");
const env = require("../../config/env");
const StoredFile = require("../../models/storedFile.model");
const logger = require("../../utils/logger");
const { optimizeStoredLogoBuffer } = require("./imageProcessor");

const isVercel = Boolean(process.env.VERCEL);
const BASE_UPLOAD_DIR = isVercel ? "/tmp/uploads" : path.join(__dirname, "../../../public/uploads");
const BASE_STORAGE_DIR = isVercel ? "/tmp/storage" : path.join(__dirname, "../../../storage");

const AVATARS_DIR = path.join(BASE_UPLOAD_DIR, "avatars");
const LOGOS_DIR = path.join(BASE_UPLOAD_DIR, "logos");
const JOBS_DIR = path.join(BASE_UPLOAD_DIR, "jobs");
const ARTICLES_DIR = path.join(BASE_UPLOAD_DIR, "articles");
const CV_STORAGE_DIR = path.join(BASE_STORAGE_DIR, "private/cv");

const ALLOWED_UPLOAD_SUBFOLDERS = new Set(["logos", "avatars", "jobs", "articles"]);
const SAFE_CV_KEY_REGEX = /^[a-zA-Z0-9._-]+\.pdf$/i;
const SAFE_PUBLIC_KEY_REGEX = /^[a-zA-Z0-9._-]+\.(?:webp|png|jpg|jpeg)$/i;

// Đảm bảo các thư mục upload và storage tồn tại (bọc try-catch an toàn cho môi trường Serverless)
[AVATARS_DIR, LOGOS_DIR, JOBS_DIR, ARTICLES_DIR, CV_STORAGE_DIR].forEach((dir) => {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch (err) {
    // Trên môi trường Serverless (Vercel) filesystem gốc là read-only, không làm sập ứng dụng
    logger.warn({ err, dir }, "[Storage] Lưu ý tạo thư mục");
  }
});

/**
 * Làm sạch tên file gốc từ client để chống Path Traversal, Null-byte, CRLF Header Injection & XSS
 */
function sanitizeOriginalFilename(rawName, fallback = "CV.pdf") {
  if (!rawName || typeof rawName !== "string") return fallback;
  const base = rawName.replace(/\\/g, "/").split("/").pop() || "";
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[<>"'`;]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 150);

  return cleaned || fallback;
}

function isCloudinaryReady() {
  return Boolean(
    env.STORAGE_DRIVER === "cloudinary" &&
      env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET
  );
}

function isServerlessRuntime() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

function shouldFailLoudOnStorageError() {
  return isServerlessRuntime() || process.env.NODE_ENV === "production" || env.NODE_ENV === "production";
}

async function persistStoredFile(key, folder, contentType, buffer) {
  if (!Buffer.isBuffer(buffer)) return;
  if (mongoose.connection.readyState !== 1) {
    if (isServerlessRuntime()) {
      const dbErr = new Error("MongoDB connection unavailable for serverless file persistence");
      logger.error({ err: dbErr, key, folder }, "[Storage] Không thể lưu file vào DB trên môi trường serverless");
      throw dbErr;
    }
    return;
  }
  try {
    await StoredFile.findOneAndUpdate(
      { key },
      {
        $set: {
          folder,
          contentType,
          size: buffer.length,
          data: buffer,
        },
      },
      { upsert: true, new: false }
    );
  } catch (err) {
    if (shouldFailLoudOnStorageError()) {
      logger.error({ err, key, folder }, "[Storage] Lỗi lưu bản sao DB trên production/serverless");
      throw err;
    }
    logger.warn({ err, key, folder }, "[Storage] Không thể lưu bản sao DB");
  }
}

function buildCloudinarySignature(params) {
  const sortedPayload = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${sortedPayload}${env.CLOUDINARY_API_SECRET}`).digest("hex");
}

function buildCloudinaryPublicId(folder, filename, resourceType = "image") {
  const cleanName = resourceType === "raw" ? filename : filename.replace(/\.[^.]+$/, "");
  return `${folder}/${cleanName}`;
}

async function uploadToCloudinary(buffer, folder, filename, resourceType = "image", options = {}) {
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = buildCloudinaryPublicId(folder, filename, resourceType);
  const accessType = options.accessType || "";
  const signParams = { public_id: publicId, timestamp };
  if (accessType) signParams.type = accessType;
  const signature = buildCloudinarySignature(signParams);

  const form = new FormData();
  const mime = resourceType === "raw" ? "application/pdf" : "image/webp";
  form.append("file", new Blob([buffer], { type: mime }), filename);
  form.append("api_key", env.CLOUDINARY_API_KEY);
  form.append("timestamp", String(timestamp));
  form.append("public_id", publicId);
  if (accessType) form.append("type", accessType);
  form.append("signature", signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/${resourceType}/upload`;
  const resp = await fetch(endpoint, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => resp.statusText);
    throw new Error(`Cloudinary upload failed (${resp.status}): ${errText.slice(0, 120)}`);
  }
  return resp.json();
}

async function deleteFromCloudinary(folder, key, resourceType = "image", options = {}) {
  if (!isCloudinaryReady() || !folder || !key) return false;
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = buildCloudinaryPublicId(folder, key, resourceType);
  const accessType = options.accessType || "";
  const signParams = { public_id: publicId, timestamp };
  if (accessType) signParams.type = accessType;
  const signature = buildCloudinarySignature(signParams);

  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: env.CLOUDINARY_API_KEY,
    signature,
  });
  if (accessType) body.set("type", accessType);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/${resourceType}/destroy`;
  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      logger.warn({ status: resp.status, publicId, resourceType }, "[Storage] Cloudinary destroy returned non-2xx");
      return false;
    }
    return true;
  } catch (err) {
    logger.warn({ err, publicId, resourceType }, "[Storage] Cloudinary destroy failed");
    return false;
  }
}

async function downloadFromCloudinary(folder, key, resourceType = "raw", options = {}) {
  if (!isCloudinaryReady() || !folder || !key) return null;
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = buildCloudinaryPublicId(folder, key, resourceType);
  const accessType = options.accessType || "authenticated";
  const signature = buildCloudinarySignature({
    public_id: publicId,
    timestamp,
    type: accessType,
  });

  const params = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    type: accessType,
    api_key: env.CLOUDINARY_API_KEY,
    signature,
  });
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/${resourceType}/download?${params.toString()}`;
  try {
    const resp = await fetch(endpoint, {
      method: "GET",
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) {
      logger.warn({ status: resp.status, publicId }, "[Storage] Cloudinary download returned non-2xx");
      return null;
    }
    return Buffer.from(await resp.arrayBuffer());
  } catch (err) {
    logger.warn({ err, publicId }, "[Storage] Cloudinary download failed");
    return null;
  }
}

async function writeBufferToDisk(targetDir, absolutePath, buffer, warnMessage) {
  try {
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    await fs.promises.writeFile(absolutePath, buffer);
  } catch (err) {
    if (shouldFailLoudOnStorageError()) {
      logger.error({ err, absolutePath }, warnMessage);
      throw err;
    }
    logger.warn({ err, absolutePath }, warnMessage);
  }
}

/**
 * Lấy đường dẫn tuyệt đối an toàn của file CV (chống Path Traversal, Null-byte & EISDIR)
 */
function getCVPath(key) {
  if (!key || typeof key !== "string" || key.length > 255) return null;
  if (/[\0/\\]/.test(key) || key.includes("..")) return null;
  if (!SAFE_CV_KEY_REGEX.test(key)) return null;

  const baseDir = path.resolve(CV_STORAGE_DIR);
  const targetPath = path.resolve(baseDir, key);
  if (!targetPath.startsWith(baseDir + path.sep)) {
    return null;
  }

  try {
    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      return targetPath;
    }
  } catch (err) {
    logger.debug({ err, key }, "[Storage] Không thể kiểm tra file CV trên ổ đĩa");
    return null;
  }
  return null;
}

/**
 * Kiểm tra nhanh sự tồn tại của file CV (ưu tiên disk stat O(1), fallback StoredFile.exists không tải binary buffer vào RAM)
 */
async function hasCVFile(key) {
  if (!key || typeof key !== "string" || key.length > 255) return false;
  if (/[\0/\\]/.test(key) || key.includes("..") || !SAFE_CV_KEY_REGEX.test(key)) return false;

  if (getCVPath(key)) return true;
  if (mongoose.connection.readyState === 1) {
    try {
      if (await StoredFile.exists({ key, folder: "cv" })) return true;
    } catch (err) {
      logger.warn({ err, key }, "[Storage] Lỗi kiểm tra tồn tại CV trong DB");
    }
  }
  if (isCloudinaryReady()) {
    const buf = await ensureCVBuffer(key);
    return Boolean(buf);
  }
  return false;
}

async function cacheCvBufferToDisk(key, buf) {
  try {
    if (!fs.existsSync(CV_STORAGE_DIR)) fs.mkdirSync(CV_STORAGE_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(CV_STORAGE_DIR, key), buf);
  } catch (cacheErr) {
    logger.debug({ err: cacheErr, key }, "[Storage] Không thể ghi cache CV xuống ổ đĩa");
  }
}

function isSafeCvKey(key) {
  if (!key || typeof key !== "string" || key.length > 255) return false;
  if (/[\0/\\]/.test(key) || key.includes("..")) return false;
  return SAFE_CV_KEY_REGEX.test(key);
}

function isSafePublicKey(key, subfolder) {
  if (!ALLOWED_UPLOAD_SUBFOLDERS.has(subfolder)) return false;
  if (!key || typeof key !== "string" || key.length > 255) return false;
  if (/[\0/\\]/.test(key) || key.includes("..")) return false;
  return SAFE_PUBLIC_KEY_REGEX.test(key);
}

async function readStoredCvFromDb(key) {
  if (mongoose.connection.readyState !== 1) return null;
  try {
    const stored = await StoredFile.findOne({ key, folder: "cv" }).lean();
    if (!stored || !stored.data) return null;
    const buf = Buffer.isBuffer(stored.data) ? stored.data : Buffer.from(stored.data.buffer || stored.data);
    await cacheCvBufferToDisk(key, buf);
    return buf;
  } catch (err) {
    logger.warn({ err, key }, "[Storage] Lỗi khôi phục CV từ DB");
    return null;
  }
}

/**
 * Đọc Buffer PDF an toàn: ưu tiên ổ đĩa/tmp cache, sau đó Cloudinary (nếu bật) và fallback MongoDB StoredFile
 */
async function ensureCVBuffer(key) {
  if (!isSafeCvKey(key)) return null;

  const diskPath = getCVPath(key);
  if (diskPath) {
    try {
      return await fs.promises.readFile(diskPath);
    } catch (err) {
      logger.debug({ err, key }, "[Storage] Đọc CV từ ổ đĩa thất bại, fallback sang object storage/DB");
    }
  }

  if (isCloudinaryReady()) {
    const cloudBuf = await downloadFromCloudinary("vnitjobs/cv", key, "raw", {
      accessType: "authenticated",
    });
    if (cloudBuf && cloudBuf.length > 0) {
      await cacheCvBufferToDisk(key, cloudBuf);
      return cloudBuf;
    }
  }

  return readStoredCvFromDb(key);
}

/**
 * Phục hồi file ảnh public từ StoredFile khi Vercel /tmp bị xóa sau cold start
 */
async function getStoredPublicFile(subfolder, key) {
  if (!isSafePublicKey(key, subfolder)) return null;
  if (mongoose.connection.readyState !== 1) return null;

  try {
    const stored = await StoredFile.findOne({ key, folder: subfolder }).lean();
    if (!stored || !stored.data) return null;
    const rawBuf = Buffer.isBuffer(stored.data) ? stored.data : Buffer.from(stored.data.buffer || stored.data);
    let contentType = stored.contentType || "image/webp";
    let buf = rawBuf;

    if (subfolder === "logos") {
      const optimized = await optimizeStoredLogoBuffer(rawBuf, contentType);
      buf = optimized.buffer;
      contentType = optimized.contentType;
    }

    try {
      const targetDir = path.join(BASE_UPLOAD_DIR, subfolder);
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      await fs.promises.writeFile(path.join(targetDir, key), buf);
    } catch (cacheErr) {
      logger.debug({ err: cacheErr, subfolder, key }, "[Storage] Không thể ghi cache ảnh xuống ổ đĩa");
    }
    return { buffer: buf, contentType };
  } catch (err) {
    logger.warn({ err, subfolder, key }, "[Storage] Lỗi khôi phục file ảnh từ DB");
    return null;
  }
}

/**
 * Thiết lập HTTP response headers an toàn cho phép nhúng <iframe> cùng origin khi xem PDF CV
 */
function setPdfInlineHeaders(res, filename = "CV.pdf") {
  const safeName = sanitizeOriginalFilename(filename, "CV.pdf");
  const asciiName = safeName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
  );
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'none'; base-uri 'none'; frame-ancestors 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'self' blob:"
  );
  res.setHeader("Cache-Control", "private, max-age=300");
}

/**
 * Xóa file CV trong storage riêng
 */
async function deleteCV(key) {
  if (!key) return;
  try {
    const targetPath = getCVPath(key);
    if (targetPath && fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  } catch (err) {
    logger.error({ err, key }, "Không thể xóa CV");
  }
  if (mongoose.connection.readyState === 1 && typeof key === "string") {
    const folder = "cv";
    try {
      await StoredFile.deleteOne({ key, folder });
    } catch (err) {
      logger.warn({ err, key, folder }, "[Storage] Không thể xóa bản sao CV trong DB");
    }
  }
  if (isCloudinaryReady() && typeof key === "string" && SAFE_CV_KEY_REGEX.test(key)) {
    await deleteFromCloudinary("vnitjobs/cv", key, "raw", { accessType: "authenticated" });
  }
}

/**
 * Xóa file ảnh public cũ khi thay ảnh mới (kiểm soát chặt subfolder & key)
 */
async function deleteFile(key, subfolder = "logos") {
  if (!isSafePublicKey(key, subfolder)) return;

  try {
    const allowedDir = path.resolve(BASE_UPLOAD_DIR, subfolder);
    const filePath = path.resolve(allowedDir, key);
    if (!filePath.startsWith(allowedDir + path.sep)) return;
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    logger.error({ err, key, subfolder }, "Không thể xóa file");
  }
  if (mongoose.connection.readyState === 1) {
    try {
      await StoredFile.deleteOne({ key, folder: subfolder });
    } catch (err) {
      logger.warn({ err, key, folder: subfolder }, "[Storage] Không thể xóa bản sao file ảnh trong DB");
    }
  }
  if (isCloudinaryReady()) {
    await deleteFromCloudinary(`vnitjobs/${subfolder}`, key, "image");
  }
}

module.exports = {
  BASE_UPLOAD_DIR,
  CV_STORAGE_DIR,
  isServerlessRuntime,
  sanitizeOriginalFilename,
  isCloudinaryReady,
  persistStoredFile,
  buildCloudinarySignature,
  uploadToCloudinary,
  deleteFromCloudinary,
  downloadFromCloudinary,
  cacheCvBufferToDisk,
  writeBufferToDisk,
  getCVPath,
  hasCVFile,
  ensureCVBuffer,
  getStoredPublicFile,
  setPdfInlineHeaders,
  deleteCV,
  deleteFile,
};
