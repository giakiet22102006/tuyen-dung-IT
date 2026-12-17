import sanitizeHtml, { type IOptions } from "sanitize-html";

const ALLOWED_RICH_HTML_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "h2",
  "h3",
  "h4",
  "blockquote",
  "code",
  "pre",
  "a",
];

const ALLOWED_LINK_SCHEMES = ["https", "http", "mailto"];
const SAFE_LINK_REL = "noopener noreferrer nofollow";

const RICH_HTML_SANITIZE_OPTIONS: IOptions = {
  allowedTags: ALLOWED_RICH_HTML_TAGS,
  allowedAttributes: {
    a: ["href", "target", "rel"],
  },
  allowedSchemes: ALLOWED_LINK_SCHEMES,
  allowedSchemesByTag: {
    a: ALLOWED_LINK_SCHEMES,
  },
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  transformTags: {
    a: (tagName, attribs) => {
      const nextAttribs: Record<string, string> = {};
      if (attribs.href) {
        nextAttribs.href = attribs.href;
      }
      if (attribs.target === "_blank") {
        nextAttribs.target = "_blank";
      }
      nextAttribs.rel = SAFE_LINK_REL;
      return {
        tagName,
        attribs: nextAttribs,
      };
    },
  },
};

const BLOCK_TAG_BOUNDARY_RE =
  /<\/?(?:p|br|div|li|ul|ol|h[1-6]|blockquote|pre|tr|td|th|section|article|header|footer)\b[^>]*>/gi;

const NAMED_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeBasicHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith("#x")) {
      const codePoint = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match;
    }
    if (lower.startsWith("#")) {
      const codePoint = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match;
    }
    return NAMED_ENTITY_MAP[lower] ?? match;
  });
}

/**
 * Single-sanitize contract for rich HTML fields (e.g. jobs.description_html,
 * organizations.description_html). Safe to call on raw editor HTML without
 * double-escaping Vietnamese text or valid HTML entities.
 */
export function sanitizeRichHtml(rawHtml: string): string {
  if (!rawHtml) {
    return "";
  }
  return sanitizeHtml(rawHtml, RICH_HTML_SANITIZE_OPTIONS).trim();
}

/**
 * Extracts clean plain text from rich HTML for search indexing, scam scanning,
 * SEO meta descriptions, and JSON-LD summaries.
 */
export function stripHtmlToPlainText(rawHtml: string): string {
  if (!rawHtml) {
    return "";
  }
  const withBlockSpacing = rawHtml.replace(BLOCK_TAG_BOUNDARY_RE, " ");
  const withoutTags = sanitizeHtml(withBlockSpacing, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: "discard",
  });
  return decodeBasicHtmlEntities(withoutTags).replace(/\s+/g, " ").trim();
}

/**
 * Converts Vietnamese text (including đ/Đ and combining diacritics) into a
 * URL-safe lowercase ASCII slug.
 */
export function slugifyVietnamese(input: string): string {
  if (!input) {
    return "";
  }
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
