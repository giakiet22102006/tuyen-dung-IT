// src/utils/sanitizeHtml.js
let sanitizeHtmlLib = null;
try {
  sanitizeHtmlLib = require("sanitize-html");
} catch {
  // Trong Jest CJS VM, htmlparser2 (pure ESM) có thể không require trực tiếp được;
  // khi đó sử dụng bộ lọc allowlist tuyến tính O(N) nghiêm ngặt bên dưới (tuyệt đối không dùng regex chỉ xóa <script>).
  sanitizeHtmlLib = null;
}

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "p", "a", "ul", "ol",
  "nl", "li", "b", "i", "strong", "em", "strike", "code", "hr", "br", "div",
  "span", "u",
];
const ARTICLE_EXTRA_TAGS = ["pre", "table", "thead", "tbody", "tr", "th", "td", "img", "figure", "figcaption"];
const ARTICLE_ALLOWED_TAGS = [...ALLOWED_TAGS, ...ARTICLE_EXTRA_TAGS];
const ALLOWED_TAGS_SET = new Set(ALLOWED_TAGS);
const ARTICLE_ALLOWED_TAGS_SET = new Set(ARTICLE_ALLOWED_TAGS);
const VOID_TAGS_SET = new Set(["br", "hr", "img"]);
// Các thẻ nguy hiểm cần loại bỏ luôn toàn bộ nội dung bên trong
const DROP_CONTENT_TAGS_SET = new Set([
  "script", "style", "iframe", "object", "embed", "svg", "math",
  "noscript", "template", "textarea", "title", "xmp",
]);
const SAFE_REL_TOKENS = new Set(["noopener", "noreferrer", "nofollow"]);

function escapeHtmlEntities(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeNumericAndNamedEntities(str) {
  return String(str)
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n")
    .replace(/&amp;/gi, "&");
}

/**
 * Kiểm tra href an toàn: chỉ cho phép http:, https:, mailto:, anchor # hoặc đường dẫn nội bộ bắt đầu bằng 1 dấu '/'
 */
function isSafeHref(rawHref) {
  if (!rawHref || typeof rawHref !== "string") return false;
  const decoded = decodeNumericAndNamedEntities(rawHref)
    // Loại bỏ ký tự điều khiển và khoảng trắng ẩn dùng để lách scheme (vd: java\tscript:)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0020\u007F]/g, "");

  if (!decoded) return false;
  if (decoded.startsWith("#")) return true;
  if (decoded.startsWith("/")) {
    return !decoded.startsWith("//") && !decoded.startsWith("/\\");
  }

  try {
    const parsed = new URL(decoded);
    return ["http:", "https:", "mailto:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

const IMG_ALLOWED_ATTRS = new Set(["src", "alt", "title"]);
const ANCHOR_ALLOWED_ATTRS = new Set(["href", "target", "rel"]);

function extractAllowedAttrs(attrSegment, allowedSet) {
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const extracted = {};
  let match;
  while ((match = attrRegex.exec(attrSegment)) !== null) {
    const attrName = match[1].toLowerCase();
    if (allowedSet.has(attrName)) {
      extracted[attrName] = match[2] ?? match[3] ?? match[4] ?? "";
    }
  }
  return extracted;
}

function isSafeImgSrc(src) {
  if (!src || !isSafeHref(src)) return false;
  const trimmed = src.trim();
  return !trimmed.toLowerCase().startsWith("mailto:") && !trimmed.startsWith("#");
}

function filterSafeRel(rel) {
  if (!rel) return "";
  return rel
    .split(/\s+/)
    .map((t) => t.toLowerCase())
    .filter((t) => SAFE_REL_TOKENS.has(t))
    .join(" ");
}

function renderSafeImgTag(attrSegment) {
  const extracted = extractAllowedAttrs(attrSegment.replace(/\/$/, ""), IMG_ALLOWED_ATTRS);
  const safeImgAttrs = [];
  if (isSafeImgSrc(extracted.src)) {
    safeImgAttrs.push(`src="${escapeHtmlEntities(extracted.src.trim())}"`);
  }
  if (extracted.alt) {
    safeImgAttrs.push(`alt="${escapeHtmlEntities(String(extracted.alt).slice(0, 300))}"`);
  }
  if (extracted.title) {
    safeImgAttrs.push(`title="${escapeHtmlEntities(String(extracted.title).slice(0, 300))}"`);
  }
  return safeImgAttrs.length > 0 ? `<img ${safeImgAttrs.join(" ")} />` : "<img />";
}

function renderSafeAnchorTag(attrSegment) {
  const extracted = extractAllowedAttrs(attrSegment, ANCHOR_ALLOWED_ATTRS);
  const safeAttrs = [];
  if (extracted.href && isSafeHref(extracted.href)) {
    safeAttrs.push(`href="${escapeHtmlEntities(extracted.href.trim())}"`);
  }
  if (extracted.target === "_blank") {
    safeAttrs.push(`target="_blank"`, `rel="noopener noreferrer"`);
  } else {
    if (extracted.target === "_self") {
      safeAttrs.push(`target="_self"`);
    }
    const safeRel = filterSafeRel(extracted.rel);
    if (safeRel) {
      safeAttrs.push(`rel="${safeRel}"`);
    }
  }
  return safeAttrs.length > 0 ? `<a ${safeAttrs.join(" ")}>` : "<a>";
}

function findDropTagResumeIndex(withoutComments, tagName, fromIndex) {
  const closeNeedle = `</${tagName}`;
  const closeIdx = withoutComments.toLowerCase().indexOf(closeNeedle, fromIndex);
  if (closeIdx === -1) {
    return withoutComments.length;
  }
  const closeEnd = withoutComments.indexOf(">", closeIdx + closeNeedle.length);
  return closeEnd === -1 ? withoutComments.length : closeEnd + 1;
}

function renderAllowedTag(tagName, isClosing, attrSegment, allowArticleTags) {
  if (isClosing) {
    return VOID_TAGS_SET.has(tagName) ? "" : `</${tagName}>`;
  }
  if (tagName === "img" && allowArticleTags) {
    return renderSafeImgTag(attrSegment);
  }
  if (VOID_TAGS_SET.has(tagName)) {
    return `<${tagName} />`;
  }
  if (tagName === "a") {
    return renderSafeAnchorTag(attrSegment);
  }
  // Toàn bộ thẻ định dạng văn bản chỉ giữ tên thẻ sạch, loại bỏ mọi thuộc tính (style, class, on*, id...)
  return `<${tagName}>`;
}

function parseTagToken(rawTagBody) {
  if (!rawTagBody || rawTagBody.startsWith("!") || rawTagBody.startsWith("?")) {
    return { kind: "skip" };
  }
  const isClosing = rawTagBody.startsWith("/");
  const tagContent = isClosing ? rawTagBody.slice(1).trim() : rawTagBody;
  const nameMatch = tagContent.match(/^([a-zA-Z0-9]+)/);
  if (!nameMatch) {
    return { kind: "literal", html: `&lt;${escapeHtmlEntities(rawTagBody)}&gt;` };
  }
  return {
    kind: "tag",
    tagName: nameMatch[1].toLowerCase(),
    isClosing,
    attrSegment: tagContent.slice(nameMatch[0].length),
  };
}

/**
 * Bộ lọc HTML allowlist tuyến tính O(N) dự phòng khi chạy trong môi trường VM không nạp được ESM parser.
 * Đảm bảo hành vi bảo mật đồng nhất: loại bỏ toàn bộ style/class tùy ý, event handler on*, javascript:/data: URI,
 * đóng gói chống Reverse Tabnabbing (rel="noopener noreferrer") và chống ReDoS / mXSS thẻ mở dở.
 */
function strictFallbackSanitize(dirty, options = {}) {
  const { allowArticleTags = false } = options;
  const activeAllowedTags = allowArticleTags ? ARTICLE_ALLOWED_TAGS_SET : ALLOWED_TAGS_SET;
  const withoutComments = dirty.replace(/<!--[\s\S]*?-->/g, "");
  const len = withoutComments.length;
  let out = "";
  let i = 0;

  while (i < len) {
    const lt = withoutComments.indexOf("<", i);
    if (lt === -1) {
      out += withoutComments.slice(i);
      break;
    }
    if (lt > i) {
      out += withoutComments.slice(i, lt);
    }

    const gt = withoutComments.indexOf(">", lt + 1);
    if (gt === -1) {
      const trailing = withoutComments.slice(lt + 1);
      // Nếu là thẻ HTML mở dở dang cuối chuỗi (vd: <img src=x onerror=alert(1)) -> loại bỏ hẳn như htmlparser2;
      // nếu chỉ là dấu so sánh văn bản thường (vd: lương < 2000$) -> giữ lại dạng &lt; an toàn
      if (!/^[a-zA-Z!?/]/.test(trailing)) {
        out += "&lt;" + escapeHtmlEntities(trailing);
      }
      break;
    }

    const token = parseTagToken(withoutComments.slice(lt + 1, gt).trim());
    if (token.kind === "literal") {
      out += token.html;
    } else if (token.kind === "tag") {
      // Nếu là thẻ nguy hiểm chứa mã thực thi / style -> nhảy qua tới tận thẻ đóng tương ứng
      if (!token.isClosing && DROP_CONTENT_TAGS_SET.has(token.tagName)) {
        i = findDropTagResumeIndex(withoutComments, token.tagName, gt + 1);
        continue;
      }
      if (activeAllowedTags.has(token.tagName)) {
        out += renderAllowedTag(token.tagName, token.isClosing, token.attrSegment, allowArticleTags);
      }
    }
    i = gt + 1;
  }

  return out;
}

const SANITIZE_OPTIONS = {
  allowedTags: ALLOWED_TAGS,
  // Loại bỏ hoàn toàn style và class tùy ý trên '*' để chặn CSS Injection / UI Redressing / Phishing overlay
  allowedAttributes: {
    a: ["href", "target", "rel"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  transformTags: {
    a: (tagName, attribs) => {
      const safeAttribs = {};
      if (attribs.href && isSafeHref(attribs.href)) {
        safeAttribs.href = attribs.href.trim();
      }
      if (attribs.target === "_blank") {
        safeAttribs.target = "_blank";
        safeAttribs.rel = "noopener noreferrer";
      } else {
        if (attribs.target === "_self") {
          safeAttribs.target = "_self";
        }
        if (attribs.rel) {
          const safeRel = attribs.rel
            .split(/\s+/)
            .map((t) => t.toLowerCase())
            .filter((t) => SAFE_REL_TOKENS.has(t))
            .join(" ");
          if (safeRel) safeAttribs.rel = safeRel;
        }
      }
      return { tagName, attribs: safeAttribs };
    },
  },
};

function sanitizeHtml(dirtyHtml) {
  if (!dirtyHtml || typeof dirtyHtml !== "string") return "";
  if (typeof sanitizeHtmlLib === "function") {
    try {
      return sanitizeHtmlLib(dirtyHtml, SANITIZE_OPTIONS);
    } catch {
      return strictFallbackSanitize(dirtyHtml);
    }
  }
  return strictFallbackSanitize(dirtyHtml);
}

const ARTICLE_SANITIZE_OPTIONS = {
  ...SANITIZE_OPTIONS,
  allowedTags: ARTICLE_ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href", "target", "rel"],
    img: ["src", "alt", "title"],
  },
  allowedSchemesAppliedToAttributes: ["href", "src"],
  transformTags: {
    ...SANITIZE_OPTIONS.transformTags,
    img: (tagName, attribs) => {
      const safeAttribs = {};
      if (
        attribs.src &&
        isSafeHref(attribs.src) &&
        !attribs.src.trim().toLowerCase().startsWith("mailto:") &&
        !attribs.src.trim().startsWith("#")
      ) {
        safeAttribs.src = attribs.src.trim();
      }
      if (attribs.alt) safeAttribs.alt = String(attribs.alt).slice(0, 300);
      if (attribs.title) safeAttribs.title = String(attribs.title).slice(0, 300);
      return { tagName, attribs: safeAttribs };
    },
  },
};

/**
 * Sanitize HTML cho bài viết Blog/Cẩm nang (cho phép thêm <table>, <pre>, <figure>, <img src="https://..."> an toàn)
 */
function sanitizeArticleHtml(dirtyHtml) {
  if (!dirtyHtml || typeof dirtyHtml !== "string") return "";
  if (typeof sanitizeHtmlLib === "function") {
    try {
      return sanitizeHtmlLib(dirtyHtml, ARTICLE_SANITIZE_OPTIONS);
    } catch {
      return strictFallbackSanitize(dirtyHtml, { allowArticleTags: true });
    }
  }
  return strictFallbackSanitize(dirtyHtml, { allowArticleTags: true });
}

sanitizeHtml.strictFallbackSanitize = strictFallbackSanitize;
sanitizeHtml.sanitizeArticleHtml = sanitizeArticleHtml;
module.exports = sanitizeHtml;
