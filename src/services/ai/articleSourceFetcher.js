// src/services/ai/articleSourceFetcher.js
// Tải và trích xuất nội dung/metadata bài viết từ URL ngoài (bảo vệ SSRF DNS & Redirect)
const { MAX_RESPONSE_BYTES, resolveAndVerifySafeExternalUrl, safeExternalFetch } = require("./safeFetch");
const {
  MAX_EXTRACTED_IMAGES,
  MAX_FETCHED_TEXT_CHARS,
  MD_IMAGE_REGEX,
  isAcceptableArticleImage,
  pushUniqueImage,
  cleanPageTitle,
  parseHtmlArticle,
} = require("./htmlArticleParser");
const logger = require("../../utils/logger");

const KNOWN_SOURCE_HOSTS = [
  ["medium.com", "Medium"],
  ["viblo.asia", "Viblo"],
  ["dev.to", "Dev.to"],
  ["techcrunch.com", "TechCrunch"],
  ["itviec.com", "ITviec Blog"],
  ["topdev.vn", "TopDev Blog"],
  ["topcv.vn", "TopCV"],
  ["github.com", "GitHub Blog"],
];

function detectSourceName(sourceUrl) {
  if (!sourceUrl) return "";
  try {
    const host = new URL(sourceUrl).hostname.replace(/^www\./, "");
    const known = KNOWN_SOURCE_HOSTS.find(([domain]) => host.includes(domain));
    return known ? known[1] : host;
  } catch {
    return "Internet";
  }
}

function inferTitleFromUrlSlug(sourceUrl) {
  if (!sourceUrl) return "";
  try {
    const urlObj = new URL(sourceUrl);
    const slugPart = urlObj.pathname.split("/").filter(Boolean).pop() || "";
    const words = slugPart.replace(/[-_]+/g, " ").replace(/\.html?$/i, "").trim().split(/\s+/);
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  } catch (err) {
    logger.debug({ err, sourceUrl }, "[AI Curate] Không thể suy luận tiêu đề từ URL nguồn");
    return "";
  }
}

async function tryDirectFetch(url) {
  try {
    const res = await safeExternalFetch(url, {
      timeoutMs: 4000,
      maxBytes: MAX_RESPONSE_BYTES,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
      },
    });
    if (res.ok) return await res.text();
    logger.warn({ status: res.status }, "[AI Curate] Direct fetch trả về HTTP lỗi, chuyển sang Reader Proxy");
  } catch (fetchErr) {
    logger.warn({ err: fetchErr }, "[AI Curate] Direct fetch không thành công, chuyển sang Reader Proxy");
  }
  return "";
}

async function tryJinaReaderFetch(url) {
  try {
    const jinaRes = await safeExternalFetch(`https://r.jina.ai/${url}`, {
      timeoutMs: 22000,
      maxBytes: 2 * 1024 * 1024,
      maxRedirects: 1,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: "text/plain,text/markdown,*/*",
        "X-No-Cache": "true",
      },
    });
    if (!jinaRes.ok) return "";
    const jinaText = await jinaRes.text();
    if (jinaText && jinaText.length > 200) {
      logger.info({ length: jinaText.length }, "[AI Curate] Đã trích xuất thành công qua Jina Reader proxy");
      return jinaText;
    }
  } catch (jinaErr) {
    logger.warn({ err: jinaErr }, "[AI Curate] Jina proxy cảnh báo");
  }
  return "";
}

function parseJinaMarkdownResponse(rawText) {
  const jinaHeader = rawText.slice(0, 4000);
  const titleMatch = jinaHeader.match(/^Title:\s*([^\n]{1,500})$/m);
  const pageTitle = titleMatch && titleMatch[1] ? cleanPageTitle(titleMatch[1]) : "";

  const authorMatch =
    jinaHeader.match(/^Author:\s*([^\n]{1,200})$/m) ||
    jinaHeader.match(/Published Time:[^\n]{0,120}\n+By\s+([^\n]{1,200})/i);
  const originalAuthor = authorMatch && authorMatch[1] ? authorMatch[1].trim() : "";

  const images = [];
  const mdImgRegex = new RegExp(MD_IMAGE_REGEX.source, "g");
  let mdMatch;
  while ((mdMatch = mdImgRegex.exec(rawText)) !== null) {
    if (images.length >= MAX_EXTRACTED_IMAGES) break;
    const alt = mdMatch[1] ? mdMatch[1].replace(/^Image\s*\d*:\s*/i, "").trim() : "";
    const src = mdMatch[2].trim();
    if (isAcceptableArticleImage(src)) {
      pushUniqueImage(images, src, alt);
    }
  }

  const contentIdx = rawText.indexOf("Markdown Content:");
  const body = contentIdx !== -1 ? rawText.substring(contentIdx + 17).trim() : rawText;

  return {
    thumbnail: "",
    originalAuthor,
    pageTitle,
    fetchedText: body.substring(0, MAX_FETCHED_TEXT_CHARS),
    images,
  };
}

/**
 * Xác thực SSRF, tải nội dung bài viết (direct hoặc Jina Reader proxy) và phân tích metadata + ảnh.
 */
async function fetchAndExtractSourceArticle(sourceUrl) {
  const empty = {
    fetchedText: "",
    thumbnail: "",
    originalAuthor: "",
    pageTitle: "",
    images: [],
  };

  if (!sourceUrl || !(await resolveAndVerifySafeExternalUrl(sourceUrl))) {
    return empty;
  }

  let rawPayload = await tryDirectFetch(sourceUrl);
  let isJinaContent = false;

  if (!rawPayload || rawPayload.length < 300) {
    const jinaPayload = await tryJinaReaderFetch(sourceUrl);
    if (jinaPayload) {
      rawPayload = jinaPayload;
      isJinaContent = true;
    }
  }

  if (!rawPayload) return empty;
  return isJinaContent
    ? parseJinaMarkdownResponse(rawPayload)
    : parseHtmlArticle(rawPayload, sourceUrl);
}

module.exports = {
  detectSourceName,
  inferTitleFromUrlSlug,
  fetchAndExtractSourceArticle,
};
