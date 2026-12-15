// src/controllers/candidate/profile/itProfileParser.helper.js
const { CITIES } = require("../../../config/constants");
const { safeUrl } = require("../../../utils/securityHelpers");

const VALID_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const VALID_WORKING_FORMS = new Set(["", "office", "remote", "flexible"]);
const VALID_NOTICE_PERIODS = new Set(["", "immediate", "2_weeks", "1_month", "negotiable"]);
const NOTICE_PERIOD_OPTIONS = [
  { value: "", label: "Chưa chọn" },
  { value: "immediate", label: "Có thể nhận việc ngay" },
  { value: "2_weeks", label: "Sau 2 tuần" },
  { value: "1_month", label: "Sau 1 tháng" },
  { value: "negotiable", label: "Thương lượng" },
];
const TRUTHY_FLAG_VALUES = new Set(["true", "on", true, 1, "1"]);

const safeStr = (val, maxLen = 500) => (typeof val === "string" ? val.trim().slice(0, maxLen) : "");

function safeParseArray(data) {
  if (Array.isArray(data)) return data;
  if (typeof data !== "string") return [];
  try {
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseSkillsInput(skills) {
  if (typeof skills === "string") {
    return skills.split(",").map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 50);
  }
  if (Array.isArray(skills)) {
    return skills
      .filter((s) => typeof s === "string")
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 50);
  }
  return [];
}

function parseWorkExperienceList(raw) {
  return safeParseArray(raw)
    .filter((w) => w && typeof w === "object" && (w.company || w.position || w.description))
    .slice(0, 20)
    .map((w) => {
      const isCurrent = w.isCurrent === true || w.isCurrent === "true" || w.isCurrent === "on";
      return {
        company: safeStr(w.company, 150),
        position: safeStr(w.position, 150),
        startDate: safeStr(w.startDate, 30),
        endDate: isCurrent ? "" : safeStr(w.endDate, 30),
        isCurrent,
        description: safeStr(w.description, 2000),
      };
    });
}

function parseProjectsList(raw) {
  return safeParseArray(raw)
    .filter((p) => p && typeof p === "object" && (p.name || p.role || p.techStack || p.description))
    .slice(0, 20)
    .map((p) => ({
      name: safeStr(p.name, 150),
      role: safeStr(p.role, 120),
      techStack: safeStr(p.techStack, 300),
      link: safeUrl(p.link),
      description: safeStr(p.description, 2000),
    }));
}

function parseEducationList(raw) {
  return safeParseArray(raw)
    .filter((e) => e && typeof e === "object" && (e.school || e.major || e.gradYear))
    .slice(0, 20)
    .map((e) => ({
      school: safeStr(e.school, 150),
      major: safeStr(e.major, 150),
      gradYear: safeStr(e.gradYear, 30),
    }));
}

function parseCertificatesList(raw) {
  return safeParseArray(raw)
    .filter((c) => c && typeof c === "object" && (c.name || c.organization || c.year))
    .slice(0, 20)
    .map((c) => ({
      name: safeStr(c.name, 150),
      organization: safeStr(c.organization, 150),
      year: safeStr(c.year, 30),
    }));
}

function parseLanguagesList(raw) {
  return safeParseArray(raw)
    .filter((l) => l && typeof l === "object" && (l.name || l.level))
    .slice(0, 15)
    .map((l) => ({
      name: safeStr(l.name, 80),
      level: safeStr(l.level, 80),
    }));
}

const hasValidArrayItem = (arr, predicate) => Array.isArray(arr) && arr.some(predicate);

const COMPLETENESS_RULES = [
  { weight: 15, label: "Chức danh chuyên môn", check: (p) => Boolean(typeof p.title === "string" && p.title.trim()) },
  {
    weight: 15,
    label: "Kỹ năng công nghệ cốt lõi",
    check: (p) => hasValidArrayItem(p.skills, (s) => typeof s === "string" && s.trim()),
  },
  {
    weight: 10,
    label: "Giới thiệu bản thân (Bio ≥ 20 ký tự)",
    check: (p) => typeof p.bio === "string" && p.bio.trim().length >= 20,
  },
  {
    weight: 15,
    label: "Kinh nghiệm làm việc",
    check: (p) => hasValidArrayItem(p.workExperience, (w) => w && (w.company || w.position)),
  },
  { weight: 10, label: "Dự án tiêu biểu", check: (p) => hasValidArrayItem(p.projects, (pr) => pr && pr.name) },
  { weight: 10, label: "Học vấn", check: (p) => hasValidArrayItem(p.education, (e) => e && e.school) },
  { weight: 10, label: "Ngoại ngữ", check: (p) => hasValidArrayItem(p.languages, (l) => l && l.name) },
  {
    weight: 5,
    label: "Liên kết GitHub / LinkedIn / Portfolio",
    check: (p) => Boolean(p.githubUrl || p.linkedinUrl || p.portfolioUrl),
  },
  {
    weight: 5,
    label: "Hình thức làm việc mong muốn",
    check: (p) => Boolean(p.preferredWorkingForm && VALID_WORKING_FORMS.has(p.preferredWorkingForm)),
  },
  {
    weight: 5,
    label: "Thời gian có thể nhận việc",
    check: (p) => Boolean(p.noticePeriod && VALID_NOTICE_PERIODS.has(p.noticePeriod)),
  },
];

function computeItProfileCompleteness(candidate) {
  const p = (candidate && candidate.itProfile) || {};
  let score = 0;
  const missingItems = [];
  for (const rule of COMPLETENESS_RULES) {
    if (rule.check(p)) {
      score += rule.weight;
    } else {
      missingItems.push(rule.label);
    }
  }
  return { score: Math.min(100, score), missingItems };
}

function pickAllowedString(raw, allowedSet, fallback = "") {
  const clean = typeof raw === "string" ? raw.trim() : "";
  return clean && allowedSet.has(clean) ? clean : fallback;
}

function parseNonNegativeNumber(raw, maxVal = Infinity) {
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? Math.min(maxVal, num) : 0;
}

function buildItProfilePayload(body, existingCity) {
  return {
    title: safeStr(body.title, 200),
    level: safeStr(body.level, 50) || "junior",
    yearsOfExperience: parseNonNegativeNumber(body.yearsOfExperience, 50),
    openToWork: TRUTHY_FLAG_VALUES.has(body.openToWork),
    expectedSalary: parseNonNegativeNumber(body.expectedSalary),
    preferredCity: pickAllowedString(body.preferredCity, VALID_CITY_VALUES, existingCity),
    preferredWorkingForm: pickAllowedString(body.preferredWorkingForm, VALID_WORKING_FORMS, ""),
    noticePeriod: pickAllowedString(body.noticePeriod, VALID_NOTICE_PERIODS, ""),
    hideFromCurrentCompany: safeStr(body.hideFromCurrentCompany, 200),
    bio: safeStr(body.bio, 5000),
    githubUrl: safeUrl(body.githubUrl),
    linkedinUrl: safeUrl(body.linkedinUrl),
    portfolioUrl: safeUrl(body.portfolioUrl),
    skills: parseSkillsInput(body.skills),
    workExperience: parseWorkExperienceList(body.workExperience),
    projects: parseProjectsList(body.projects),
    education: parseEducationList(body.education),
    certificates: parseCertificatesList(body.certificates),
    languages: parseLanguagesList(body.languages),
    updatedAt: new Date(),
  };
}

module.exports = {
  NOTICE_PERIOD_OPTIONS,
  safeStr,
  computeItProfileCompleteness,
  buildItProfilePayload,
};
