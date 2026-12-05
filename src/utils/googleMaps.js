// src/utils/googleMaps.js
const { CITIES } = require("../config/constants");

const ALLOWED_GMAPS_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.com.vn",
  "www.google.com.vn",
  "maps.google.com.vn",
  "goo.gl",
  "maps.app.goo.gl",
]);

function isAllowedGoogleMapsHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (ALLOWED_GMAPS_HOSTS.has(host)) return true;
  return host.endsWith(".google.com") || host.endsWith(".google.com.vn");
}

function isGoogleEmbedUrl(parsed) {
  const host = parsed.hostname.toLowerCase();
  const isGoogleDomain =
    host === "google.com" ||
    host.endsWith(".google.com") ||
    host === "google.com.vn" ||
    host.endsWith(".google.com.vn");
  if (!isGoogleDomain) return false;
  return (
    parsed.pathname.startsWith("/maps/embed") ||
    (parsed.pathname.startsWith("/maps") && parsed.searchParams.get("output") === "embed")
  );
}

/**
 * Validate một URL Google Maps tùy chỉnh:
 * - Bắt buộc https:
 * - Hostname nằm trong allowlist Google Maps (chặn javascript:, data:, iframe phishing)
 * - Với chế độ embed, chỉ cho phép đường dẫn /maps/embed hoặc /maps?...output=embed trên *.google.com
 */
function validateGoogleMapsUrl(rawUrl, { forEmbed = false } = {}) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return "";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return "";

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" || !isAllowedGoogleMapsHost(parsed.hostname)) {
      return "";
    }
    if (forEmbed && !isGoogleEmbedUrl(parsed)) {
      return "";
    }
    return parsed.href;
  } catch {
    return "";
  }
}

/**
 * Chuẩn hóa chuỗi googleMapsUrl trước khi lưu vào DB (trích xuất src nếu là iframe nhúng hợp lệ)
 */
function sanitizeGoogleMapsInput(rawInput) {
  if (!rawInput || typeof rawInput !== "string") return "";
  const trimmed = rawInput.trim();
  if (!trimmed) return "";

  const iframeSrcMatch = trimmed.match(/src=["']([^"']+)["']/i);
  if (iframeSrcMatch && iframeSrcMatch[1]) {
    return validateGoogleMapsUrl(iframeSrcMatch[1], { forEmbed: true });
  }

  return (
    validateGoogleMapsUrl(trimmed, { forEmbed: true }) ||
    validateGoogleMapsUrl(trimmed, { forEmbed: false })
  );
}

function resolveCityLabel(cityCode) {
  // "khac" (tỉnh/thành khác) không phải địa danh thật => không nối ", Khác" vào địa chỉ
  if (cityCode === "khac") return "";
  const cityObj = CITIES.find((c) => c.value === cityCode);
  return cityObj ? cityObj.label : cityCode;
}

function buildFullAddress(address, cityLabel) {
  if (address && cityLabel && !address.toLowerCase().includes(cityLabel.toLowerCase())) {
    return `${address}, ${cityLabel}`;
  }
  if (!address && cityLabel) {
    return cityLabel;
  }
  return address;
}

function parseCustomMapUrls(customMapUrl) {
  if (!customMapUrl) {
    return { embedUrl: "", searchUrl: "" };
  }
  const iframeSrcMatch = customMapUrl.match(/src=["']([^"']+)["']/i);
  if (iframeSrcMatch && iframeSrcMatch[1]) {
    return {
      embedUrl: validateGoogleMapsUrl(iframeSrcMatch[1], { forEmbed: true }),
      searchUrl: "",
    };
  }
  const validEmbed = validateGoogleMapsUrl(customMapUrl, { forEmbed: true });
  if (validEmbed) {
    return { embedUrl: validEmbed, searchUrl: "" };
  }
  return {
    embedUrl: "",
    searchUrl: validateGoogleMapsUrl(customMapUrl, { forEmbed: false }),
  };
}

function resolveAddressInputs(company, job) {
  return {
    address: (job?.address || company.address || "").trim(),
    cityCode: (job?.city || company.city || "").trim(),
    customMapUrl: (company.googleMapsUrl || "").trim(),
  };
}

function buildMapQuery(company, address, fullAddress) {
  if (company.companyName && address) {
    return `${company.companyName}, ${fullAddress}`;
  }
  return fullAddress || company.companyName;
}

/**
 * Trích xuất và chuẩn hóa thông tin bản đồ Google Maps cho công ty
 * @param {Object} company - Đối tượng thông tin công ty (Employer)
 * @param {Object} [job] - Đối tượng công việc (tùy chọn)
 * @returns {Object|null} - Trả về null nếu công ty không có địa chỉ cụ thể
 */
function getCompanyMapData(company, job = null) {
  if (!company) return null;

  const { address, cityCode, customMapUrl } = resolveAddressInputs(company, job);
  const cityLabel = resolveCityLabel(cityCode);
  const fullAddress = buildFullAddress(address, cityLabel);
  let { embedUrl, searchUrl } = parseCustomMapUrls(customMapUrl);

  // Nếu không có địa chỉ cụ thể và customMapUrl không hợp lệ => trả về null
  if (!address && !embedUrl && !searchUrl) {
    return null;
  }

  const encodedQuery = encodeURIComponent(buildMapQuery(company, address, fullAddress));

  // 2. Tự động tạo link Embed chuẩn của Google Maps (không phụ thuộc billing key)
  if (!embedUrl) {
    embedUrl = `https://maps.google.com/maps?q=${encodedQuery}&t=&z=16&ie=UTF8&iwloc=&output=embed`;
  }

  // 3. Tự động tạo URL mở ứng dụng Google Maps / Chỉ đường
  if (!searchUrl) {
    searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;
  }

  return {
    embedUrl,
    searchUrl,
    fullAddress,
    hasAddress: Boolean(address),
    companyName: company.companyName,
  };
}

module.exports = {
  getCompanyMapData,
  validateGoogleMapsUrl,
  sanitizeGoogleMapsInput,
};
