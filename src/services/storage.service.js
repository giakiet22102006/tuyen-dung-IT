// src/services/storage.service.js
// Facade thống nhất cho lưu trữ ảnh WebP, PDF CV, kiểm duyệt bảo mật và phục hồi file
const path = require("path");
const crypto = require("crypto");
const logger = require("../utils/logger");
const { stripPdfStreams, checkPdf } = require("./storage/pdfScanner");
const {
  LOGO_MAX_DIMENSION,
  detectImageMimeFromMagicBytes,
  checkFileType,
  convertImageToWebp,
} = require("./storage/imageProcessor");
const {
  BASE_UPLOAD_DIR,
  CV_STORAGE_DIR,
  sanitizeOriginalFilename,
  isCloudinaryReady,
  persistStoredFile,
  uploadToCloudinary,
  deleteFromCloudinary,
  cacheCvBufferToDisk,
  writeBufferToDisk,
  getCVPath,
  hasCVFile,
  ensureCVBuffer,
  getStoredPublicFile,
  setPdfInlineHeaders,
  deleteCV,
  deleteFile,
} = require("./storage/fileStore");

async function savePublicWebpAsset(file, { subfolder, prefix, width, height = null, fit = "inside" }) {
  if (!file || !file.buffer) return null;

  const valid = await checkFileType(file.buffer, ["image/jpeg", "image/png", "image/webp"]);
  if (!valid) {
    throw new Error("Định dạng file không hợp lệ. Chỉ chấp nhận JPG, PNG hoặc WebP.");
  }

  const filename = `${prefix}-${crypto.randomBytes(12).toString("hex")}.webp`;
  const targetDir = path.join(BASE_UPLOAD_DIR, subfolder);
  const absolutePath = path.join(targetDir, filename);
  const webpBuffer = await convertImageToWebp(file.buffer, { width, height, fit, quality: 85 });

  if (isCloudinaryReady()) {
    try {
      const cloudRes = await uploadToCloudinary(webpBuffer, `vnitjobs/${subfolder}`, filename, "image");
      return {
        url: cloudRes.secure_url || `/uploads/${subfolder}/${filename}`,
        key: filename,
      };
    } catch (err) {
      logger.warn({ err, subfolder }, "[Storage] Fallback local/DB");
    }
  }

  await writeBufferToDisk(targetDir, absolutePath, webpBuffer, "[Storage] Ghi file thất bại");
  // Lưu kèm vào MongoDB để không bị mất sau cold-start Vercel /tmp
  await persistStoredFile(filename, subfolder, "image/webp", webpBuffer);

  return {
    url: `/uploads/${subfolder}/${filename}`,
    key: filename,
  };
}

/**
 * Xử lý và lưu trữ ảnh Logo (resize tối đa 220x220 — đủ chuẩn 2x Retina cho box 100-110px, format WebP)
 */
async function uploadLogo(file) {
  return savePublicWebpAsset(file, {
    subfolder: "logos",
    prefix: "logo",
    width: LOGO_MAX_DIMENSION,
    height: LOGO_MAX_DIMENSION,
    fit: "inside",
  });
}

/**
 * Xử lý và lưu trữ ảnh Avatar Ứng viên (resize tối đa 400x400, format WebP)
 */
async function uploadAvatar(file) {
  return savePublicWebpAsset(file, {
    subfolder: "avatars",
    prefix: "avatar",
    width: 400,
    height: 400,
    fit: "cover",
  });
}

/**
 * Xử lý và lưu trữ ảnh Thumbnail bài viết Cẩm Nang IT (resize 1200x675 tỉ lệ 16:9, format WebP)
 */
async function uploadArticleThumbnail(file) {
  return savePublicWebpAsset(file, {
    subfolder: "articles",
    prefix: "article-thumb",
    width: 1200,
    height: 675,
    fit: "cover",
  });
}

/**
 * Xử lý và lưu trữ ảnh Job (chiều rộng tối đa 1280px, format WebP)
 */
async function uploadJobImage(file) {
  return savePublicWebpAsset(file, {
    subfolder: "jobs",
    prefix: "job",
    width: 1280,
    height: null,
  });
}

async function persistPrivateCvBuffer(pdfBuffer, filename, originalName, fallbackName, size) {
  if (isCloudinaryReady()) {
    try {
      await uploadToCloudinary(pdfBuffer, "vnitjobs/cv", filename, "raw", {
        accessType: "authenticated",
      });
      await cacheCvBufferToDisk(filename, pdfBuffer);
      return {
        key: filename,
        originalName: sanitizeOriginalFilename(originalName, fallbackName),
        size: size || pdfBuffer.length,
      };
    } catch (err) {
      logger.warn({ err, filename }, "[Storage] Cloudinary private CV upload failed, fallback local/DB");
    }
  }

  const absolutePath = path.join(CV_STORAGE_DIR, filename);
  await writeBufferToDisk(CV_STORAGE_DIR, absolutePath, pdfBuffer, "[Storage] Ghi CV thất bại");
  await persistStoredFile(filename, "cv", "application/pdf", pdfBuffer);

  return {
    key: filename,
    originalName: sanitizeOriginalFilename(originalName, fallbackName),
    size: size || pdfBuffer.length,
  };
}

/**
 * Lưu trữ file PDF CV vào Cloudinary private raw (khi bật STORAGE_DRIVER=cloudinary) hoặc thư mục riêng + bản sao DB bền vững
 */
async function uploadCV(file) {
  if (!file || !file.buffer) return null;

  const isValidPdf = await checkPdf(file.buffer);
  if (!isValidPdf) {
    throw new Error("File CV không đúng định dạng PDF hợp lệ.");
  }

  const filename = `cv-${crypto.randomBytes(16).toString("hex")}.pdf`;
  return persistPrivateCvBuffer(file.buffer, filename, file.originalname, "CV.pdf", file.size);
}

/**
 * Lưu trực tiếp buffer PDF (sinh từ IT Profile trực tuyến)
 */
async function saveCvBuffer(buffer, originalName = "IT_Profile_CV.pdf") {
  if (!buffer) return null;

  const filename = `cv-${crypto.randomBytes(16).toString("hex")}.pdf`;
  const pdfBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  return persistPrivateCvBuffer(pdfBuffer, filename, originalName, "IT_Profile_CV.pdf", pdfBuffer.length);
}

module.exports = {
  sanitizeOriginalFilename,
  detectImageMimeFromMagicBytes,
  checkFileType,
  stripPdfStreams,
  checkPdf,
  uploadLogo,
  uploadAvatar,
  uploadArticleThumbnail,
  uploadJobImage,
  uploadCV,
  saveCvBuffer,
  getCVPath,
  hasCVFile,
  ensureCVBuffer,
  getStoredPublicFile,
  setPdfInlineHeaders,
  deleteFromCloudinary,
  deleteCV,
  deleteFile,
};
