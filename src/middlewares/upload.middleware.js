// src/middlewares/upload.middleware.js
const path = require("path");
const multer = require("multer");
const {
  sanitizeOriginalFilename,
  checkFileType,
  checkPdf,
} = require("../services/storage.service");
const { UPLOAD_LIMITS } = require("../config/constants");
const env = require("../config/env");
const isSafeRedirect = require("../utils/sanitizeRedirect");
const { stripMongoOperators } = require("../utils/securityHelpers");

const CLIENT_SAFE_UPLOAD_ERROR_CODES = new Set([
  "INVALID_FILE_NAME",
  "INVALID_FILE_TYPE",
  "INVALID_UPLOAD",
]);

const storage = multer.memoryStorage();

const IMAGE_ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const IMAGE_ALLOWED_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

const CV_ALLOWED_MIMES = new Set(["application/pdf"]);
const CV_ALLOWED_EXTS = new Set([".pdf"]);

function createUploadError(message, code = "INVALID_UPLOAD") {
  const err = new Error(message);
  err.code = code;
  return err;
}

function buildFileFilter({ allowedMimes, allowedExts, defaultFallbackName, invalidMessage }) {
  return (_req, file, cb) => {
    const rawName = typeof file.originalname === "string" ? file.originalname : "";
    if (!rawName || rawName.includes("\0")) {
      return cb(createUploadError(invalidMessage, "INVALID_FILE_NAME"));
    }

    const safeName = sanitizeOriginalFilename(rawName, defaultFallbackName);
    const ext = path.extname(safeName).toLowerCase();
    const mime = typeof file.mimetype === "string" ? file.mimetype.toLowerCase().trim() : "";

    if (!allowedExts.has(ext) || !allowedMimes.has(mime)) {
      return cb(createUploadError(invalidMessage, "INVALID_FILE_TYPE"));
    }

    // Ghi đè tên file đã làm sạch để controller phía sau không bao giờ nhận chuỗi traversal/control chars
    file.originalname = safeName;
    return cb(null, true);
  };
}

function isApiUploadRequest(req) {
  return Boolean(
    req.originalUrl?.startsWith("/api") ||
      req.baseUrl?.startsWith("/api") ||
      req.path?.startsWith("/api") ||
      req.xhr ||
      req.headers?.accept?.includes("json")
  );
}

function formatUploadErrorMessage(err, maxMb) {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return `Kích thước file tải lên vượt quá giới hạn tối đa (${maxMb}MB).`;
    }
    if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
      return "Số lượng hoặc trường file tải lên không hợp lệ.";
    }
    return "Dữ liệu biểu mẫu tải lên vượt quá giới hạn cho phép.";
  }
  if (CLIENT_SAFE_UPLOAD_ERROR_CODES.has(err?.code) || env.NODE_ENV !== "production") {
    return err?.message || "File tải lên không hợp lệ.";
  }
  return "Không thể tải tệp lên lúc này. Vui lòng thử lại sau.";
}

function resolveFormFallbackUrl(req) {
  const rawUrl = (req.originalUrl || "/")
    .replace(/\/apply(?:\?.*)?$/, "")
    .replace(/\/default-cv(?:\?.*)?$/, "");
  return isSafeRedirect(rawUrl) ? rawUrl : "/";
}

function respondUploadRejection(req, res, { statusCode, code, message }) {
  req.file = undefined;
  req.files = undefined;
  if (isApiUploadRequest(req)) {
    return res.status(statusCode).json({ success: false, code, message });
  }
  if (req.flash) {
    req.flash("error", message);
  }
  return res.redirect(resolveFormFallbackUrl(req));
}

function collectUploadedFiles(req) {
  const files = [];
  if (req.file) files.push(req.file);
  if (Array.isArray(req.files)) files.push(...req.files);
  return files;
}

async function verifyUploadedMagicBytes(files, kind) {
  for (const f of files) {
    if (!f || !Buffer.isBuffer(f.buffer)) continue;
    const ok =
      kind === "pdf"
        ? await checkPdf(f.buffer)
        : Boolean(await checkFileType(f.buffer, ["image/jpeg", "image/png", "image/webp"]));
    if (!ok) return false;
  }
  return true;
}

/**
 * Bọc Multer middleware bằng 2 lớp kiểm soát:
 * 1. Pre-buffer stream filter (extension + MIME + giới hạn kích thước/số file/số field)
 * 2. Post-buffer magic-byte verification (đối chiếu chữ ký nhị phân thực tế trong RAM trước khi vào controller)
 */
function wrapSafeUpload(multerInstance, { kind, maxMb, invalidMagicMessage }) {
  return (req, res, next) => {
    multerInstance(req, res, async (err) => {
      if (err) {
        return respondUploadRejection(req, res, {
          statusCode: err.code === "LIMIT_FILE_SIZE" ? 413 : 400,
          code: err.code || "INVALID_UPLOAD",
          message: formatUploadErrorMessage(err, maxMb),
        });
      }

      try {
        const isMagicValid = await verifyUploadedMagicBytes(collectUploadedFiles(req), kind);
        if (!isMagicValid) {
          return respondUploadRejection(req, res, {
            statusCode: 400,
            code: "INVALID_MAGIC_BYTES",
            message: invalidMagicMessage,
          });
        }

        if (req.body && typeof req.body === "object") {
          stripMongoOperators(req.body);
        }

        return next();
      } catch (verifyErr) {
        req.file = undefined;
        req.files = undefined;
        return next(verifyErr);
      }
    });
  };
}

const imageFilter = buildFileFilter({
  allowedMimes: IMAGE_ALLOWED_MIMES,
  allowedExts: IMAGE_ALLOWED_EXTS,
  defaultFallbackName: "image.webp",
  invalidMessage: "Định dạng ảnh không hợp lệ. Chỉ chấp nhận JPG, PNG hoặc WebP.",
});

const cvPdfFilter = buildFileFilter({
  allowedMimes: CV_ALLOWED_MIMES,
  allowedExts: CV_ALLOWED_EXTS,
  defaultFallbackName: "CV.pdf",
  invalidMessage: "File CV không đúng định dạng PDF hợp lệ.",
});

const MB = 1024 * 1024;

// Upload Logo: tối đa 1 ảnh, theo UPLOAD_LIMITS.LOGO_MAX_MB
const uploadLogoMulter = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: UPLOAD_LIMITS.LOGO_MAX_MB * MB, files: 1, fields: 50, fieldSize: 512 * 1024 },
});

// Upload Avatar: tối đa 1 ảnh, theo UPLOAD_LIMITS.AVATAR_MAX_MB
const uploadAvatarMulter = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: UPLOAD_LIMITS.AVATAR_MAX_MB * MB, files: 1, fields: 50, fieldSize: 512 * 1024 },
});

// Upload Job Images: tối đa UPLOAD_LIMITS.JOB_IMAGE_MAX_COUNT ảnh, mỗi ảnh tối đa UPLOAD_LIMITS.JOB_IMAGE_MAX_MB
const uploadJobImagesMulter = multer({
  storage,
  fileFilter: imageFilter,
  limits: {
    fileSize: UPLOAD_LIMITS.JOB_IMAGE_MAX_MB * MB,
    files: UPLOAD_LIMITS.JOB_IMAGE_MAX_COUNT,
    fields: 50,
    fieldSize: 512 * 1024,
  },
});

// Upload CV PDF: tối đa 1 file PDF, theo UPLOAD_LIMITS.CV_MAX_MB (< 4.5MB giới hạn payload Vercel)
const uploadCvMulter = multer({
  storage,
  fileFilter: cvPdfFilter,
  limits: { fileSize: UPLOAD_LIMITS.CV_MAX_MB * MB, files: 1, fields: 30, fieldSize: 256 * 1024 },
});

// Upload Article Thumbnail: tối đa 1 ảnh, theo UPLOAD_LIMITS.ARTICLE_THUMB_MAX_MB (< 4.5MB giới hạn payload Vercel)
const uploadArticleThumbnailMulter = multer({
  storage,
  fileFilter: imageFilter,
  limits: { fileSize: UPLOAD_LIMITS.ARTICLE_THUMB_MAX_MB * MB, files: 1, fields: 50, fieldSize: 512 * 1024 },
});

const INVALID_IMAGE_MAGIC_MSG = "Nội dung file ảnh không khớp định dạng thực tế (chỉ chấp nhận JPG, PNG hoặc WebP).";
const INVALID_PDF_MAGIC_MSG = "File CV không đúng định dạng PDF hợp lệ hoặc chứa nội dung không an toàn.";

module.exports = {
  uploadLogoMiddleware: wrapSafeUpload(uploadLogoMulter.single("logo"), {
    kind: "image",
    maxMb: UPLOAD_LIMITS.LOGO_MAX_MB,
    invalidMagicMessage: INVALID_IMAGE_MAGIC_MSG,
  }),
  uploadAvatarMiddleware: wrapSafeUpload(uploadAvatarMulter.single("avatar"), {
    kind: "image",
    maxMb: UPLOAD_LIMITS.AVATAR_MAX_MB,
    invalidMagicMessage: INVALID_IMAGE_MAGIC_MSG,
  }),
  uploadArticleThumbnailMiddleware: wrapSafeUpload(uploadArticleThumbnailMulter.single("thumbnailFile"), {
    kind: "image",
    maxMb: UPLOAD_LIMITS.ARTICLE_THUMB_MAX_MB,
    invalidMagicMessage: INVALID_IMAGE_MAGIC_MSG,
  }),
  uploadJobImagesMiddleware: wrapSafeUpload(
    uploadJobImagesMulter.array("images", UPLOAD_LIMITS.JOB_IMAGE_MAX_COUNT),
    {
      kind: "image",
      maxMb: UPLOAD_LIMITS.JOB_IMAGE_MAX_MB,
      invalidMagicMessage: INVALID_IMAGE_MAGIC_MSG,
    }
  ),
  uploadCvMiddleware: wrapSafeUpload(uploadCvMulter.single("cv"), {
    kind: "pdf",
    maxMb: UPLOAD_LIMITS.CV_MAX_MB,
    invalidMagicMessage: INVALID_PDF_MAGIC_MSG,
  }),
  formatUploadErrorMessage,
};
