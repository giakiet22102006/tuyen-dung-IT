// src/utils/mediaHelpers.js
// Nguồn duy nhất chuẩn hóa URL logo công ty và ảnh việc làm (thay thế các hack demo4/demo123/image1 rải rác trong Pug)

const INVALID_DEMO_LOGO_PATTERNS = [
  "/assets/images/demo/demo4.png",
  "/assets/images/demo/demo123.png",
];

const DEMO_OFFICE_IMAGE_REGEX = /\/assets\/images\/demo\/demo[1-3]\.png/i;

function isLgCompanyName(companyName) {
  return Boolean(companyName && String(companyName).toLowerCase().includes("lg"));
}

function isSafeMediaUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed);
}

function extractRawLogoUrl(company) {
  if (!company || typeof company !== "object") return "";
  if (typeof company.logo === "string") return company.logo;
  if (company.logo && typeof company.logo.url === "string") return company.logo.url;
  return "";
}

/**
 * Trả về URL logo công ty hợp lệ hoặc chuỗi rỗng (để template render avatar chữ cái đầu).
 * Loại bỏ các ảnh placeholder cũ (demo4.png, demo123.png) và image1.png gắn nhầm cho công ty không phải LG.
 */
function resolveCompanyLogoUrl(company) {
  const rawUrl = extractRawLogoUrl(company);

  if (!isSafeMediaUrl(rawUrl)) return "";
  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();

  if (INVALID_DEMO_LOGO_PATTERNS.some((pattern) => lower.includes(pattern))) {
    return "";
  }

  if (lower.includes("/assets/images/demo/image1.png") && !isLgCompanyName(company.companyName)) {
    return "";
  }

  return trimmed;
}

/**
 * Lọc danh sách ảnh hợp lệ của một tin tuyển dụng, loại bỏ ảnh rỗng và ảnh demo văn phòng gắn nhầm.
 */
function resolveJobImages(job, company = null) {
  if (!job || !Array.isArray(job.images) || job.images.length === 0) return [];

  const targetCompany =
    company || (job.employerId && typeof job.employerId === "object" ? job.employerId : null);
  const companyName = targetCompany && targetCompany.companyName ? targetCompany.companyName : "";
  const allowLgDemo = isLgCompanyName(companyName);

  return job.images
    .map((img) => {
      if (typeof img === "string") return { url: img.trim(), key: "" };
      if (!img || typeof img !== "object") return null;
      return { ...img, url: typeof img.url === "string" ? img.url.trim() : "" };
    })
    .filter((img) => {
      if (!img || !isSafeMediaUrl(img.url)) return false;
      const lower = img.url.toLowerCase();
      if (INVALID_DEMO_LOGO_PATTERNS.some((pattern) => lower.includes(pattern))) return false;
      if (!allowLgDemo && DEMO_OFFICE_IMAGE_REGEX.test(lower)) return false;
      return true;
    });
}

module.exports = {
  resolveCompanyLogoUrl,
  resolveJobImages,
};
