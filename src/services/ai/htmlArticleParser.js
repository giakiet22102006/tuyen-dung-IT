// src/services/ai/htmlArticleParser.js
// Linear-time O(N) HTML parser & image extractor (ReDoS-safe, no backtracking HTML regexes)
let HtmlParser = null;
try {
  ({ Parser: HtmlParser } = require("htmlparser2"));
} catch {
  // Trong Jest CJS VM, htmlparser2 v12 (pure ESM) không require trực tiếp được;
  // sử dụng bộ tokenizer HTML tuyến tính O(N) tương thích cùng callback interface bên dưới.
  HtmlParser = null;
}
const logger = require("../../utils/logger");

const MAX_EXTRACTED_IMAGES = 20;
const MAX_FETCHED_TEXT_CHARS = 10000;
const TEXT_BUFFER_CAP = MAX_FETCHED_TEXT_CHARS + 500;
const SKIP_TAGS = new Set(["script", "style", "header", "nav", "footer", "aside", "form", "svg"]);
const CONTENT_DIV_CLASSES = ["td-post-content", "entry-content", "post-content", "article-content", "blog-content"];
const AUTHOR_CLASSES = ["author-name", "author vcard", "author__name"];
const MD_IMAGE_REGEX = /!\[([^\]\n]{0,300})\]\((https?:\/\/[^\s)]{1,2048})\)/g;
const VOID_HTML_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

function isAcceptableArticleImage(src) {
  if (!src) return false;
  const lower = src.toLowerCase();
  const isExcluded =
    lower.includes("avatar") ||
    lower.includes("logo") ||
    lower.includes("icon") ||
    lower.includes("badge") ||
    lower.endsWith(".svg") ||
    lower.startsWith("data:image");
  if (isExcluded) return false;
  return lower.includes("wp-content") || lower.includes("uploads") || /\.(?:jpe?g|png|webp|avif)/i.test(lower);
}

function pushUniqueImage(list, src, alt, maxCount = MAX_EXTRACTED_IMAGES) {
  if (!src || list.length >= maxCount) return;
  if (!list.some((img) => img.src === src)) {
    list.push({ src, alt: (alt || "").trim() });
  }
}

function resolveImageUrl(src, baseUrl) {
  let resolved = (src || "").trim();
  if (!resolved) return "";
  if (baseUrl) {
    try {
      resolved = new URL(resolved, baseUrl).href;
    } catch (err) {
      logger.debug({ err, src: resolved }, "[AI Curate] Không thể chuẩn hóa URL ảnh tương đối");
    }
  }
  return resolved;
}

function cleanPageTitle(rawTitle) {
  return String(rawTitle || "")
    .replace(/\|.*$/i, "")
    .replace(/-.*$/i, "")
    .trim();
}

function hasAnyClassFragment(classAttr, fragments) {
  if (!classAttr) return false;
  const lower = classAttr.toLowerCase();
  return fragments.some((frag) => lower.includes(frag));
}

function skipWhitespace(str, index) {
  let i = index;
  while (i < str.length && str.charCodeAt(i) <= 32) i += 1;
  return i;
}

function readAttrValue(attrStr, startIdx) {
  const len = attrStr.length;
  let i = skipWhitespace(attrStr, startIdx);
  if (i >= len) return { value: "", nextIndex: i };

  if (attrStr[i] === '"' || attrStr[i] === "'") {
    const quote = attrStr[i];
    const valStart = i + 1;
    const endQuote = attrStr.indexOf(quote, valStart);
    if (endQuote === -1) {
      return { value: attrStr.slice(valStart), nextIndex: len };
    }
    return { value: attrStr.slice(valStart, endQuote), nextIndex: endQuote + 1 };
  }

  const valStart = i;
  while (i < len && attrStr.charCodeAt(i) > 32 && attrStr[i] !== ">") i += 1;
  return { value: attrStr.slice(valStart, i), nextIndex: i };
}

function parseTagAttributesLinear(attrStr) {
  const attribs = {};
  const len = attrStr.length;
  let i = 0;

  while (i < len) {
    i = skipWhitespace(attrStr, i);
    if (i >= len || attrStr[i] === "/") break;

    const nameStart = i;
    while (i < len && attrStr[i] !== "=" && attrStr[i] !== "/" && attrStr.charCodeAt(i) > 32) {
      i += 1;
    }
    const attrName = attrStr.slice(nameStart, i).toLowerCase();
    if (!attrName) {
      i += 1;
      continue;
    }

    i = skipWhitespace(attrStr, i);
    let attrVal = "";
    if (i < len && attrStr[i] === "=") {
      const parsed = readAttrValue(attrStr, i + 1);
      attrVal = parsed.value;
      i = parsed.nextIndex;
    }
    attribs[attrName] = attrVal;
  }

  return attribs;
}

function parseOpenTagBody(rawBody) {
  let nameEnd = 0;
  while (nameEnd < rawBody.length && rawBody[nameEnd] !== "/" && rawBody.charCodeAt(nameEnd) > 32) {
    nameEnd += 1;
  }
  const tagName = rawBody.slice(0, nameEnd).toLowerCase();
  if (!tagName) return null;

  const isSelfClosing = rawBody.endsWith("/");
  const attrSlice = rawBody.slice(nameEnd, isSelfClosing ? rawBody.length - 1 : rawBody.length);
  const attribs = attrSlice.trim() ? parseTagAttributesLinear(attrSlice) : {};
  return { tagName, isSelfClosing, attribs };
}

function skipRawTextTag(input, lowerInput, tagName, startIdx, handlers) {
  const closeNeedle = `</${tagName}`;
  const closeIdx = lowerInput.indexOf(closeNeedle, startIdx);
  if (closeIdx === -1) return input.length;

  const closeGt = input.indexOf(">", closeIdx + closeNeedle.length);
  if (handlers.onclosetag) handlers.onclosetag(tagName);
  return closeGt === -1 ? input.length : closeGt + 1;
}

function dispatchHtmlTag(rawBody, input, lowerInput, afterGtIdx, handlers) {
  if (!rawBody || rawBody.startsWith("!") || rawBody.startsWith("?")) return afterGtIdx;

  if (rawBody.startsWith("/")) {
    const closeName = rawBody.slice(1).trim().split(/\s+/)[0].toLowerCase();
    if (closeName && handlers.onclosetag) handlers.onclosetag(closeName);
    return afterGtIdx;
  }

  const openTag = parseOpenTagBody(rawBody);
  if (!openTag) return afterGtIdx;

  const { tagName, isSelfClosing, attribs } = openTag;
  if (handlers.onopentag) handlers.onopentag(tagName, attribs);

  if (tagName === "script" || tagName === "style") {
    return skipRawTextTag(input, lowerInput, tagName, afterGtIdx, handlers);
  }
  if ((isSelfClosing || VOID_HTML_TAGS.has(tagName)) && handlers.onclosetag) {
    handlers.onclosetag(tagName);
  }
  return afterGtIdx;
}

/**
 * Single-pass O(N) HTML tokenizer fallback when Jest CJS VM cannot load pure-ESM htmlparser2.
 * Mirrors htmlparser2's onopentag/ontext/onclosetag contract without any backtracking regexes.
 */
function runLinearHtmlTokenizer(html, handlers) {
  const input = String(html || "");
  const lowerInput = input.toLowerCase();
  const len = input.length;
  let i = 0;

  while (i < len) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      if (handlers.ontext) handlers.ontext(input.slice(i));
      break;
    }
    if (lt > i && handlers.ontext) {
      handlers.ontext(input.slice(i, lt));
    }
    if (input.startsWith("<!--", lt)) {
      const commentEnd = input.indexOf("-->", lt + 4);
      if (commentEnd === -1) break;
      i = commentEnd + 3;
      continue;
    }

    const gt = input.indexOf(">", lt + 1);
    if (gt === -1) break;
    const rawBody = input.slice(lt + 1, gt).trim();
    i = dispatchHtmlTag(rawBody, input, lowerInput, gt + 1, handlers);
  }
}

function runHtmlParser(html, handlers) {
  if (HtmlParser) {
    const parser = new HtmlParser(handlers, {
      decodeEntities: true,
      lowerCaseTags: true,
      lowerCaseAttributeNames: true,
    });
    parser.write(String(html || ""));
    parser.end();
    return;
  }
  runLinearHtmlTokenizer(html, handlers);
}

function createArticleParseState() {
  return {
    thumbnail: "",
    originalAuthor: "",
    ogTitle: "",
    inTitle: false,
    titleText: "",
    skipDepth: 0,
    authorDepth: 0,
    authorText: "",
    article: { state: "idle", depth: 0, chunks: [], len: 0, images: [] },
    contentDiv: { state: "idle", depth: 0, chunks: [], len: 0, images: [] },
    seenH1: false,
    afterH1: { chunks: [], len: 0, images: [] },
    body: { chunks: [], len: 0, images: [] },
  };
}

function appendChunkToSection(section, text) {
  if (section.len >= TEXT_BUFFER_CAP) return;
  section.chunks.push(text);
  section.len += text.length + 1;
}

function handleMetaTag(state, attribs) {
  const prop = (attribs.property || "").toLowerCase();
  const metaName = (attribs.name || "").toLowerCase();
  const content = (attribs.content || "").trim();
  if (!content) return;

  if (!state.thumbnail && prop === "og:image") state.thumbnail = content;
  if (!state.originalAuthor && (metaName === "author" || prop === "article:author")) {
    state.originalAuthor = content;
  }
  if (!state.ogTitle && prop === "og:title") state.ogTitle = content;
}

function handleImageTag(state, attribs, baseUrl) {
  const rawSrc = attribs["data-src"] || attribs["data-lazy-src"] || attribs.src || "";
  const resolvedSrc = resolveImageUrl(rawSrc, baseUrl);
  if (!isAcceptableArticleImage(resolvedSrc)) return;

  const alt = (attribs.alt || "").trim();
  if (state.article.state === "inside") pushUniqueImage(state.article.images, resolvedSrc, alt);
  if (state.contentDiv.state === "inside") pushUniqueImage(state.contentDiv.images, resolvedSrc, alt);
  if (state.seenH1) pushUniqueImage(state.afterH1.images, resolvedSrc, alt);
  pushUniqueImage(state.body.images, resolvedSrc, alt);
}

function trackSectionOpen(section, matchesStart) {
  if (section.state === "inside") {
    section.depth += 1;
    return;
  }
  if (section.state === "idle" && matchesStart) {
    section.state = "inside";
    section.depth = 1;
  }
}

function trackSectionClose(section) {
  if (section.state !== "inside") return;
  section.depth -= 1;
  if (section.depth <= 0) section.state = "done";
}

function handleOpenTag(state, name, attribs, baseUrl) {
  if (SKIP_TAGS.has(name)) {
    state.skipDepth += 1;
    return;
  }
  if (name === "meta") {
    handleMetaTag(state, attribs);
    return;
  }
  if (name === "title") {
    state.inTitle = true;
    return;
  }
  if (state.skipDepth > 0) return;

  if (state.authorDepth > 0) {
    state.authorDepth += 1;
  } else if (!state.originalAuthor && hasAnyClassFragment(attribs.class, AUTHOR_CLASSES)) {
    state.authorDepth = 1;
  }

  trackSectionOpen(state.article, name === "article");
  trackSectionOpen(
    state.contentDiv,
    name === "div" && hasAnyClassFragment(attribs.class, CONTENT_DIV_CLASSES)
  );

  if (!state.seenH1 && name === "h1") state.seenH1 = true;
  if (name === "img") handleImageTag(state, attribs, baseUrl);
}

function handleTextNode(state, text) {
  if (!text) return;
  if (state.inTitle && state.titleText.length < 500) {
    state.titleText += text;
    return;
  }
  if (state.skipDepth > 0) return;

  if (state.authorDepth > 0 && !state.originalAuthor && state.authorText.length < 200) {
    state.authorText += text;
  }
  if (state.article.state === "inside") appendChunkToSection(state.article, text);
  if (state.contentDiv.state === "inside") appendChunkToSection(state.contentDiv, text);
  if (state.seenH1) appendChunkToSection(state.afterH1, text);
  appendChunkToSection(state.body, text);
}

function handleCloseTag(state, name) {
  if (SKIP_TAGS.has(name)) {
    if (state.skipDepth > 0) state.skipDepth -= 1;
    return;
  }
  if (name === "title") {
    state.inTitle = false;
    return;
  }
  if (state.skipDepth > 0) return;

  if (state.authorDepth > 0) {
    state.authorDepth -= 1;
    if (state.authorDepth === 0 && !state.originalAuthor && state.authorText.trim()) {
      state.originalAuthor = state.authorText.trim();
    }
  }
  trackSectionClose(state.article);
  trackSectionClose(state.contentDiv);
}

function selectPrimarySection(state) {
  if (state.article.state !== "idle" && (state.article.chunks.length > 0 || state.article.images.length > 0)) {
    return state.article;
  }
  if (
    state.contentDiv.state !== "idle" &&
    (state.contentDiv.chunks.length > 0 || state.contentDiv.images.length > 0)
  ) {
    return state.contentDiv;
  }
  if (state.seenH1) return state.afterH1;
  return state.body;
}

/**
 * Linear-time O(N) HTML parser (htmlparser2) replacing backtracking HTML regexes.
 * Extracts metadata (og:image, author, title), main content text, and article images.
 */
function parseHtmlArticle(rawHtml, baseUrl = "") {
  const state = createArticleParseState();

  runHtmlParser(rawHtml, {
    onopentag: (name, attribs = {}) => handleOpenTag(state, name, attribs, baseUrl),
    ontext: (text) => handleTextNode(state, text),
    onclosetag: (name) => handleCloseTag(state, name),
  });

  const selected = selectPrimarySection(state);
  const fetchedText = selected.chunks
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, MAX_FETCHED_TEXT_CHARS);

  return {
    thumbnail: state.thumbnail,
    originalAuthor: state.originalAuthor,
    pageTitle: cleanPageTitle(state.ogTitle || state.titleText),
    fetchedText,
    images: selected.images.slice(0, MAX_EXTRACTED_IMAGES),
  };
}

/**
 * Linear-time O(N) extraction of HTML <img> and Markdown images from rawContent.
 */
function extractImagesFromRawContent(rawContent, targetImages = []) {
  const text = String(rawContent || "");
  if (!text.trim()) return targetImages;

  runHtmlParser(text, {
    onopentag(name, attribs = {}) {
      if (name !== "img" || targetImages.length >= MAX_EXTRACTED_IMAGES) return;
      const src = (attribs["data-src"] || attribs["data-lazy-src"] || attribs.src || "").trim();
      if (src) pushUniqueImage(targetImages, src, attribs.alt || "");
    },
  });

  const mdRegex = new RegExp(MD_IMAGE_REGEX.source, "g");
  let mdMatch;
  while ((mdMatch = mdRegex.exec(text)) !== null) {
    if (targetImages.length >= MAX_EXTRACTED_IMAGES) break;
    const alt = mdMatch[1] ? mdMatch[1].trim() : "";
    pushUniqueImage(targetImages, mdMatch[2].trim(), alt);
  }

  return targetImages;
}

module.exports = {
  MAX_EXTRACTED_IMAGES,
  MAX_FETCHED_TEXT_CHARS,
  MD_IMAGE_REGEX,
  isAcceptableArticleImage,
  pushUniqueImage,
  cleanPageTitle,
  parseHtmlArticle,
  extractImagesFromRawContent,
};
