// src/services/storage/imageProcessor.js
// Xác thực magic bytes ảnh & xử lý WebP an toàn bằng Sharp (giới hạn pixel chống decompression bomb)
const sharp = require("sharp");

const LOGO_MAX_DIMENSION = 220;
const SHARP_PIXEL_LIMIT = 25_000_000;

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function hasBytePrefix(buffer, prefix) {
  return buffer.length >= prefix.length && buffer.subarray(0, prefix.length).equals(prefix);
}

/**
 * Kiểm tra trực tiếp chữ ký nhị phân (magic bytes) ở đầu Buffer cho ảnh JPG, PNG, WebP.
 * Hoạt động tức thì trên RAM (L1 cache friendly) và không phụ thuộc ESM dynamic import trong Jest VM.
 */
function detectImageMimeFromMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) return null;

  if (hasBytePrefix(buffer, JPEG_MAGIC)) return "image/jpeg";
  if (hasBytePrefix(buffer, PNG_MAGIC)) return "image/png";

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  const isWebp =
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  return isWebp ? "image/webp" : null;
}

/**
 * Kiểm tra magic bytes thực tế của buffer để xác thực định dạng file ảnh (chặn SVG, HTML, EXE giả mạo)
 */
async function checkFileType(buffer, allowedMimes = ["image/jpeg", "image/png", "image/webp"]) {
  const magicMime = detectImageMimeFromMagicBytes(buffer);
  if (!magicMime || !allowedMimes.includes(magicMime)) {
    return null;
  }

  try {
    const { fileTypeFromBuffer } = await import("file-type");
    const detected = await fileTypeFromBuffer(buffer);
    if (!detected || !allowedMimes.includes(detected.mime)) {
      return null;
    }
    return detected;
  } catch {
    // Trong Jest CJS VM khi dynamic import("file-type") không khả dụng, dựa vào magic bytes nhị phân đã xác thực ở trên
    return { mime: magicMime };
  }
}

async function convertImageToWebp(buffer, { width, height = null, fit = "inside", quality = 85 }) {
  const sharpOptions = height
    ? { fit, ...(fit === "inside" ? { withoutEnlargement: true } : {}) }
    : { withoutEnlargement: true };

  return sharp(buffer, { limitInputPixels: SHARP_PIXEL_LIMIT })
    .resize(width, height, sharpOptions)
    .webp({ quality })
    .toBuffer();
}

/**
 * Tự động downscale logo cũ còn quá khổ (>220px) khi phục hồi từ StoredFile
 * để tránh tải dư băng thông mà không cần migrate dữ liệu gốc trong DB.
 */
async function optimizeStoredLogoBuffer(buf, contentType) {
  try {
    const image = sharp(buf, { limitInputPixels: SHARP_PIXEL_LIMIT });
    const meta = await image.metadata();
    if (
      (meta.width && meta.width > LOGO_MAX_DIMENSION) ||
      (meta.height && meta.height > LOGO_MAX_DIMENSION)
    ) {
      const resized = await image
        .resize(LOGO_MAX_DIMENSION, LOGO_MAX_DIMENSION, {
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer();
      return { buffer: resized, contentType: "image/webp" };
    }
  } catch {
    // Fail-safe: nếu không phải ảnh raster chuẩn (vd SVG) thì giữ nguyên buffer gốc
  }
  return { buffer: buf, contentType };
}

module.exports = {
  LOGO_MAX_DIMENSION,
  detectImageMimeFromMagicBytes,
  checkFileType,
  convertImageToWebp,
  optimizeStoredLogoBuffer,
};
