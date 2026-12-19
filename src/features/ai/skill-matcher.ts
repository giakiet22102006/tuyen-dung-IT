export type SkillRequirementType = "must_have" | "nice_to_have";

export interface MatchableSkill {
  name: string;
  canonicalSlug: string;
  aliases?: readonly string[] | null;
}

export interface JobMatchSkill extends MatchableSkill {
  requirementType: SkillRequirementType;
}

export interface DeterministicSkillMatchResult {
  score: number;
  mustHaveMatched: string[];
  mustHaveMissing: string[];
  niceToHaveMatched: string[];
  niceToHaveMissing: string[];
  matchedMustCount: number;
  totalMustCount: number;
  matchedNiceCount: number;
  totalNiceCount: number;
  hasSignal: boolean;
  isNonIt: boolean;
}

/**
 * Common English words that double as IT skill names/aliases.
 * Matching these case-insensitively on general prose causes false positives on non-IT CVs
 * (e.g. "next month", "go to work", "rest of team").
 */
export const AMBIGUOUS_LOWERCASE_SKILL_TERMS: ReadonlySet<string> = new Set([
  "go",
  "next",
  "express",
  "spring",
  "rust",
  "swift",
  "dart",
  "spark",
  "rest",
]);

const ZERO_WIDTH_AND_BOM_REGEX = /[\u200B-\u200D\uFEFF]/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanRawForCaseSensitiveMatch(raw: string): string {
  return raw.normalize("NFKC").replace(ZERO_WIDTH_AND_BOM_REGEX, "");
}

/**
 * Normalizes text for accent-insensitive, case-insensitive skill matching:
 * NFKC -> strip zero-width/BOM -> Vietnamese đ/Đ -> strip combining diacritics -> lowercase.
 */
export function normalizeTextForSkillMatching(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(ZERO_WIDTH_AND_BOM_REGEX, "")
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Builds a strict boundary regex that preserves technical symbol tokens such as
 * `.NET`, `C++`, `C#`, `Node.js`, and `Next.js` while blocking substring collisions
 * (e.g. `C` inside `C++`/`C#` or `.NET` inside `example.net`).
 */
function buildBoundaryRegex(term: string, caseInsensitive: boolean): RegExp {
  const trimmed = term.trim();
  const escaped = escapeRegExp(trimmed).replace(/\s+/g, "\\s+");
  const startsWord = /^[a-z0-9]/i.test(trimmed);
  const endsWord = /[a-z0-9]$/i.test(trimmed);
  const prefix = startsWord ? "(?<![a-z0-9+#.])" : "(?<![a-z0-9])";
  const suffix = endsWord ? "(?![a-z0-9+#])" : "(?![a-z0-9])";
  return new RegExp(`${prefix}${escaped}${suffix}`, caseInsensitive ? "i" : "");
}

function matchesTermInText(cleanRawText: string, normalizedText: string, term: string): boolean {
  const cleaned = term.trim();
  if (!cleaned) {
    return false;
  }

  const lower = normalizeTextForSkillMatching(cleaned);
  if (!lower) {
    return false;
  }

  // Never match bare "next" alias (Next.js / nextjs / next.js cover actual framework mentions)
  if (lower === "next") {
    return false;
  }

  // For ambiguous words (e.g. "go", "spring", "express", "rest"), require capitalized match
  // in raw text so regular lowercase prose in non-IT CVs never triggers a false skill match.
  if (AMBIGUOUS_LOWERCASE_SKILL_TERMS.has(lower)) {
    const capitalized = lower === "rest" ? "REST" : `${lower[0]!.toUpperCase()}${lower.slice(1)}`;
    return buildBoundaryRegex(capitalized, false).test(cleanRawText);
  }

  return buildBoundaryRegex(lower, true).test(normalizedText);
}

/**
 * Returns true if `rawText` / `normalizedText` mentions the given skill by name,
 * canonical slug, hyphen-spaced slug, or any alias with strict symbol/word boundaries.
 */
export function textMatchesSkill(
  rawText: string,
  normalizedText: string,
  skill: MatchableSkill
): boolean {
  const cleanRawText = cleanRawForCaseSensitiveMatch(rawText);
  const candidates = new Set<string>([
    skill.name,
    skill.canonicalSlug,
    skill.canonicalSlug.replace(/-/g, " "),
    ...(skill.aliases ?? []),
  ]);

  for (const term of candidates) {
    if (matchesTermInText(cleanRawText, normalizedText, term)) {
      return true;
    }
  }
  return false;
}

/**
 * Pure-TS weighted 70/30 deterministic skill scorer (70% Must-Have + 30% Nice-to-Have).
 * Reused across JD–CV Fit, ATS Instant Skill-Match Badge, Screening Kit, and JD Assistant.
 */
export function computeDeterministicSkillMatch(params: {
  rawText: string;
  jobSkills: readonly JobMatchSkill[];
  allCatalogSkills?: readonly MatchableSkill[];
}): DeterministicSkillMatchResult {
  const cleanRawText = cleanRawForCaseSensitiveMatch(params.rawText);
  const normalizedText = normalizeTextForSkillMatching(params.rawText);
  const hasText = normalizedText.trim().length > 0;

  const mustHaveMatched: string[] = [];
  const mustHaveMissing: string[] = [];
  const niceToHaveMatched: string[] = [];
  const niceToHaveMissing: string[] = [];

  for (const skill of params.jobSkills) {
    const matched = hasText && textMatchesSkill(cleanRawText, normalizedText, skill);
    if (skill.requirementType === "must_have") {
      if (matched) {
        mustHaveMatched.push(skill.name);
      } else {
        mustHaveMissing.push(skill.name);
      }
    } else if (matched) {
      niceToHaveMatched.push(skill.name);
    } else {
      niceToHaveMissing.push(skill.name);
    }
  }

  const matchedMustCount = mustHaveMatched.length;
  const totalMustCount = matchedMustCount + mustHaveMissing.length;
  const matchedNiceCount = niceToHaveMatched.length;
  const totalNiceCount = matchedNiceCount + niceToHaveMissing.length;
  const totalJobSkills = totalMustCount + totalNiceCount;

  let totalItSkillsDetected = matchedMustCount + matchedNiceCount;
  if (hasText && params.allCatalogSkills && params.allCatalogSkills.length > 0) {
    let catalogMatches = 0;
    for (const catalogSkill of params.allCatalogSkills) {
      if (textMatchesSkill(cleanRawText, normalizedText, catalogSkill)) {
        catalogMatches += 1;
      }
    }
    totalItSkillsDetected = Math.max(totalItSkillsDetected, catalogMatches);
  }

  let rawScore: number;
  if (totalMustCount > 0 && totalNiceCount > 0) {
    const mustRatio = matchedMustCount / totalMustCount;
    const niceRatio = matchedNiceCount / totalNiceCount;
    rawScore = Math.round(mustRatio * 70 + niceRatio * 30);
  } else if (totalMustCount > 0) {
    rawScore = Math.round((matchedMustCount / totalMustCount) * 100);
  } else if (totalNiceCount > 0) {
    rawScore = Math.round((matchedNiceCount / totalNiceCount) * 100);
  } else if (params.allCatalogSkills && params.allCatalogSkills.length > 0) {
    rawScore = totalItSkillsDetected > 0 ? 50 : hasText ? 10 : 0;
  } else {
    rawScore = 0;
  }

  const score = Math.max(0, Math.min(100, rawScore));
  const hasSignal = totalJobSkills > 0 && hasText;
  const isNonIt = totalItSkillsDetected === 0;

  return {
    score,
    mustHaveMatched,
    mustHaveMissing,
    niceToHaveMatched,
    niceToHaveMissing,
    matchedMustCount,
    totalMustCount,
    matchedNiceCount,
    totalNiceCount,
    hasSignal,
    isNonIt,
  };
}
