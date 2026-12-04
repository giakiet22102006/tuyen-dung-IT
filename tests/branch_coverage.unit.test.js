// tests/branch_coverage.unit.test.js
// Focused unit tests targeting uncovered branches in aiRecruitment sub-modules,
// job.service.js, fuzzySearch.service.js, and menu.service.js.

jest.mock("../src/services/ai/aiClient", () => {
  const actual = jest.requireActual("../src/services/ai/aiClient");
  return {
    ...actual,
    callGemini: jest.fn(),
    callGeminiWithTools: jest.fn(),
  };
});

jest.mock("../src/models", () => ({
  Job: {
    countDocuments: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    aggregate: jest.fn(),
  },
  Employer: {
    countDocuments: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
  },
  Skill: {
    find: jest.fn(),
  },
}));

const { callGemini, callGeminiWithTools, parseJsonFromLlm } = require("../src/services/ai/aiClient");
const { analyzeCvSuitability, matchCvWithJob } = require("../src/services/ai/cvMatcher");
const { buildDomainInterviewFallback, generateInterviewPrep } = require("../src/services/ai/interviewGenerator");
const {
  screenAndSummarizeCv,
  moderateJobContent,
  generateMarketInsights,
} = require("../src/services/ai/applicantScreening");
const {
  generateJobDescription,
  draftInterviewInvitation,
  draftRejectionLetter,
} = require("../src/services/ai/emailDrafter");
const aiRecruitmentFacade = require("../src/services/ai/aiRecruitment");
const { Job, Employer, Skill } = require("../src/models");
const fuzzySearch = require("../src/services/fuzzySearch.service");
const jobService = require("../src/services/job.service");
const menuService = require("../src/services/menu.service");

function makeChain(resolvedValue) {
  return {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(resolvedValue),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

// =========================================================================
// 1. aiRecruitment facade & cvMatcher.js
// =========================================================================
describe("aiRecruitment facade & cvMatcher branches", () => {
  test("facade re-exports all 8 original symbols", () => {
    expect(typeof aiRecruitmentFacade.matchCvWithJob).toBe("function");
    expect(typeof aiRecruitmentFacade.generateInterviewPrep).toBe("function");
    expect(typeof aiRecruitmentFacade.generateJobDescription).toBe("function");
    expect(typeof aiRecruitmentFacade.screenAndSummarizeCv).toBe("function");
    expect(typeof aiRecruitmentFacade.moderateJobContent).toBe("function");
    expect(typeof aiRecruitmentFacade.generateMarketInsights).toBe("function");
    expect(typeof aiRecruitmentFacade.draftInterviewInvitation).toBe("function");
    expect(typeof aiRecruitmentFacade.draftRejectionLetter).toBe("function");
  });

  test("analyzeCvSuitability handles unrelated non-IT, zero-skill, general-IT-only, consider, and hire_interview", () => {
    const job = {
      title: "Backend Developer",
      skills: [
        { name: "NodeJS", slug: "nodejs" },
        { name: "Docker", slug: "docker" },
        { name: "PostgreSQL", slug: "postgresql" },
        { name: "Redis", slug: "redis" },
      ],
    };

    // Completely unrelated non-IT domain (Finance/Banking)
    const nonIt = analyzeCvSuitability("Chuyên viên tài chính ngân hàng thẩm định tín dụng cho vay", job);
    expect(nonIt.isCompletelyUnrelated).toBe(true);
    expect(nonIt.calculatedScore).toBe(5);
    expect(nonIt.recommendation).toBe("reject");

    // Zero skills (empty CV, no non-IT domain)
    const zero = analyzeCvSuitability("", null);
    expect(zero.calculatedScore).toBe(10);
    expect(zero.recommendation).toBe("reject");
    expect(zero.missingJobSkills).toEqual(["Kỹ năng lập trình chuyên môn"]);

    // General IT skills only, no matched job skills
    const generalOnly = analyzeCvSuitability("Kinh nghiệm HTML, CSS, JavaScript, Git", job);
    expect(generalOnly.matchedJobSkills).toHaveLength(0);
    expect(generalOnly.calculatedScore).toBeGreaterThan(15);
    expect(generalOnly.calculatedScore).toBeLessThanOrEqual(30);
    expect(generalOnly.recommendation).toBe("reject");

    // Partial match -> consider (50..74)
    const partial = analyzeCvSuitability("Kinh nghiệm nodejs và postgresql", job);
    expect(partial.matchedJobSkills).toEqual(["NodeJS", "PostgreSQL"]);
    expect(partial.recommendation).toBe("consider");

    // Low match -> reject (< 50)
    const lowMatch = analyzeCvSuitability("Biết sơ qua về slug-only", {
      title: "Custom",
      skills: [
        { name: "Alpha", slug: "slug-only" },
        { name: "Beta", slug: "beta" },
        { name: "Gamma", slug: "gamma" },
        { name: "Delta", slug: "delta" },
      ],
    });
    expect(lowMatch.matchedJobSkills).toEqual(["Alpha"]);
    expect(lowMatch.calculatedScore).toBeLessThan(50);
    expect(lowMatch.recommendation).toBe("reject");

    // High match -> hire_interview (>= 75)
    const high = analyzeCvSuitability(
      "Senior developer: NodeJS, Docker, PostgreSQL, Redis, Git, AWS, RESTful API, Microservices",
      job
    );
    expect(high.calculatedScore).toBeGreaterThanOrEqual(75);
    expect(high.recommendation).toBe("hire_interview");
  });

  test("matchCvWithJob covers LLM JSON paths (improvements migration, empty advice, unrelated guardrail) and fallbacks", async () => {
    const job = {
      title: "Backend NodeJS",
      position: "Senior",
      skills: [{ name: "NodeJS", slug: "nodejs" }],
      description: "<p>Build APIs</p>",
    };

    // LLM returns valid JSON with legacy `improvements` field
    callGemini.mockResolvedValueOnce(
      JSON.stringify({
        matchScore: 82,
        matchedSkills: ["NodeJS"],
        missingSkills: [],
        strengths: ["Good API design"],
        improvements: ["Add Docker"],
        summary: "Strong fit",
      })
    );
    const res1 = await matchCvWithJob("NodeJS backend engineer", job);
    expect(res1.matchScore).toBe(82);
    expect(res1.advice).toEqual(["Add Docker"]);
    expect(res1.improvements).toBeUndefined();

    // LLM returns valid JSON for unrelated CV -> guardrail caps at 10
    callGemini.mockResolvedValueOnce(
      JSON.stringify({
        matchScore: 88,
        matchedSkills: ["Fake"],
        missingSkills: [],
        strengths: [],
        summary: "Great!",
      })
    );
    const res2 = await matchCvWithJob("Kế toán viên lập hóa đơn báo cáo tài chính thuế", job);
    expect(res2.matchScore).toBe(10);
    expect(res2.advice).toEqual([]);
    expect(res2.summary).toContain("Kế toán");

    // LLM fails -> fallback for unrelated CV
    callGemini.mockResolvedValueOnce(null);
    const res3 = await matchCvWithJob("Bác sĩ điều dưỡng làm việc tại bệnh viện phòng khám", job);
    expect(res3.matchScore).toBe(5);
    expect(res3.matchedSkills).toEqual([]);

    // LLM fails -> fallback for normal CV with no matched skills and job without description/position
    callGemini.mockResolvedValueOnce(null);
    const res4 = await matchCvWithJob("Python developer", { title: "Go Dev", skills: [{ name: "Golang", slug: "golang" }] });
    expect(res4.matchedSkills).toEqual([]);
    expect(res4.missingSkills).toEqual(["Golang"]);
  });
});

// =========================================================================
// 2. interviewGenerator.js
// =========================================================================
describe("interviewGenerator branches", () => {
  test("buildDomainInterviewFallback covers all 5 tech domains and null job", () => {
    const ds = buildDomainInterviewFallback({
      title: "AI Engineer",
      skills: [{ name: "Python" }, { name: "NLP" }],
    });
    expect(ds).toHaveLength(7);
    expect(ds[2].question).toContain("PyTorch/TensorFlow");

    const fe = buildDomainInterviewFallback({
      title: "Frontend React",
      skills: [{ name: "ReactJS" }, { name: "TypeScript" }],
    });
    expect(fe).toHaveLength(7);
    expect(fe[0].question).toContain("ReactJS");

    const mob = buildDomainInterviewFallback({
      title: "Mobile Flutter Dev",
      skills: [{ name: "Flutter" }],
    });
    expect(mob).toHaveLength(7);
    expect(mob[0].question).toContain("Flutter");

    const devops = buildDomainInterviewFallback({
      title: "SRE / DevOps",
      skills: [{ name: "Kubernetes" }, { name: "AWS" }],
    });
    expect(devops).toHaveLength(7);
    expect(devops[0].question).toContain("Kubernetes");

    const def = buildDomainInterviewFallback(null);
    expect(def).toHaveLength(7);
    expect(def[0].question).toContain("Kỹ sư Phần mềm");
  });

  test("generateInterviewPrep handles >=7 array, wrapped {questions} partial merge, and empty fallback", async () => {
    const job = { title: "Backend Dev", skills: [{ name: "NodeJS" }], description: "<p>API</p>" };

    // >= 7 questions returned directly as array
    const sevenQs = Array.from({ length: 8 }, (_, i) => ({
      type: i >= 5 ? "behavioral" : "technical",
      question: `Question ${i + 1}`,
      suggestedAnswer: `Answer ${i + 1}`,
      keyPoints: i === 0 ? "not-an-array" : ["kp1"],
    }));
    callGemini.mockResolvedValueOnce(JSON.stringify(sevenQs));
    const full = await generateInterviewPrep(job);
    expect(full).toHaveLength(7);
    expect(full[0].keyPoints).toEqual([]);
    expect(full[5].type).toBe("behavioral");

    // Partial wrapped object { questions: [...] } merged with fallback up to 7
    callGemini.mockResolvedValueOnce(
      JSON.stringify({
        questions: [
          { type: "technical", question: "Custom Q1", suggestedAnswer: "A1", keyPoints: ["k1"] },
          { type: "invalid" }, // filtered out because missing question
        ],
      })
    );
    const partial = await generateInterviewPrep(job);
    expect(partial).toHaveLength(7);
    expect(partial[0].question).toBe("Custom Q1");

    // Null response -> full fallback
    callGemini.mockResolvedValueOnce(null);
    const fb = await generateInterviewPrep({ title: "Frontend Vue" });
    expect(fb).toHaveLength(7);
  });
});

// =========================================================================
// 3. applicantScreening.js
// =========================================================================
describe("applicantScreening branches", () => {
  test("screenAndSummarizeCv covers LLM JSON paths (guardrail, missing recommendation, aliases) and fallbacks", async () => {
    const job = { title: "NodeJS Dev", skills: [{ name: "NodeJS", slug: "nodejs" }] };

    // LLM returns valid JSON without recommendation (auto-derived: hire_interview / consider / reject)
    callGemini.mockResolvedValueOnce(
      JSON.stringify({
        candidateSummary: "Good engineer",
        matchScore: 80,
        pros: ["NodeJS"],
        cons: ["No K8s"],
      })
    );
    const r1 = await screenAndSummarizeCv("NodeJS dev", job);
    expect(r1.recommendation).toBe("hire_interview");
    expect(r1.hiringRecommendation).toContain("vòng chuyên môn");

    callGemini.mockResolvedValueOnce(JSON.stringify({ executiveSummary: "Mid", matchScore: 60 }));
    const r2 = await screenAndSummarizeCv("NodeJS dev", job);
    expect(r2.recommendation).toBe("consider");
    expect(r2.hiringRecommendation).toContain("sơ bộ");

    callGemini.mockResolvedValueOnce(JSON.stringify({ executiveSummary: "Low", matchScore: 30 }));
    const r3 = await screenAndSummarizeCv("NodeJS dev", job);
    expect(r3.recommendation).toBe("reject");

    // Unrelated CV guardrail on LLM response
    callGemini.mockResolvedValueOnce(
      JSON.stringify({ executiveSummary: "Great", matchScore: 95, recommendation: "hire_interview" })
    );
    const r4 = await screenAndSummarizeCv("Nhân viên lễ tân khách sạn phục vụ pha chế đầu bếp", job);
    expect(r4.matchScore).toBe(10);
    expect(r4.recommendation).toBe("reject");

    // Fallback: unrelated CV
    callGemini.mockResolvedValueOnce(null);
    const r5 = await screenAndSummarizeCv("Kỹ sư xây dựng thi công công trình kết cấu thép", job);
    expect(r5.matchScore).toBe(5);
    expect(r5.recommendation).toBe("reject");

    // Fallback: normal CV (hire_interview, consider, reject) & null job
    callGemini.mockResolvedValueOnce(null);
    const r6 = await screenAndSummarizeCv("NodeJS React Docker AWS Redis Git SQL", job);
    expect(r6.recommendation).toBe("hire_interview");

    callGemini.mockResolvedValueOnce(null);
    const r7 = await screenAndSummarizeCv("No tech skills at all", null);
    expect(r7.recommendation).toBe("reject");
    expect(r7.topSkills).toEqual(["Kỹ năng cơ bản"]);
  });

  test("moderateJobContent & generateMarketInsights cover LLM success and fallback paths", async () => {
    // LLM returns valid moderation JSON
    callGemini.mockResolvedValueOnce(
      JSON.stringify({ isSafe: true, riskLevel: "safe", score: 98, flags: [], assessment: "Clean" })
    );
    const m1 = await moderateJobContent({
      title: "Backend Dev",
      description: "<p>Clean job</p>",
      employerId: { companyName: "Acme" },
      salary: "2000$",
    });
    expect(m1.score).toBe(98);

    // Fallback danger
    callGemini.mockResolvedValueOnce(null);
    const m2 = await moderateJobContent({
      title: "Việc nhẹ lương cao",
      description: "Chuyển khoản trước để đặt cọc",
    });
    expect(m2.isSafe).toBe(false);
    expect(m2.riskLevel).toBe("danger");

    // Fallback safe
    callGemini.mockResolvedValueOnce(null);
    const m3 = await moderateJobContent({ title: "DevOps Engineer" });
    expect(m3.isSafe).toBe(true);

    // Market insights LLM success
    callGemini.mockResolvedValueOnce(
      JSON.stringify({
        hotSkills: ["Rust", "Go"],
        salaryTrends: "Up",
        hiringDemand: "High",
        strategicAdvice: "Hire",
      })
    );
    const i1 = await generateMarketInsights({ totalJobs: 10, totalEmployers: 5 });
    expect(i1.hotSkills).toEqual(["Rust", "Go"]);

    // Market insights fallback
    callGemini.mockResolvedValueOnce(null);
    const i2 = await generateMarketInsights({ totalJobs: 10, totalEmployers: 5 });
    expect(i2.hotSkills.length).toBeGreaterThan(0);
  });
});

// =========================================================================
// 4. emailDrafter.js
// =========================================================================
describe("emailDrafter branches", () => {
  test("generateJobDescription handles LLM HTML, short/non-h3 fallback, and string/array skills", async () => {
    callGemini.mockResolvedValueOnce("<h3>Trách nhiệm công việc:</h3><ul><li>Code NodeJS microservices</li></ul>");
    const jd1 = await generateJobDescription({
      title: "Senior NodeJS",
      skills: ["NodeJS", "Redis"],
      position: "Senior",
      workingForm: "Remote",
      companyName: "TechCorp",
      address: "HN",
    });
    expect(jd1.descriptionHtml).toContain("<h3>");

    // Short / invalid LLM output -> fallback
    callGemini.mockResolvedValueOnce("short");
    const jd2 = await generateJobDescription({
      title: "Junior Dev",
      skills: "Python, FastAPI",
    });
    expect(jd2.descriptionHtml).toContain("Python, FastAPI");

    // No skills provided -> default label
    callGemini.mockResolvedValueOnce(null);
    const jd3 = await generateJobDescription({ title: "Intern" });
    expect(jd3.descriptionHtml).toContain("Công nghệ phần mềm");
  });

  test("draftInterviewInvitation handles LLM JSON and fallback (with/without optional fields)", async () => {
    callGemini.mockResolvedValueOnce(JSON.stringify({ subject: "Invite", content: "Hello" }));
    const inv1 = await draftInterviewInvitation({
      candidateName: "An",
      jobTitle: "SWE",
      companyName: "VNTech",
      interviewDate: "2026-05-01",
      location: "Google Meet",
      notes: "Bring laptop",
    });
    expect(inv1).toEqual({ subject: "Invite", content: "Hello" });

    callGemini.mockResolvedValueOnce(null);
    const inv2 = await draftInterviewInvitation({});
    expect(inv2.subject).toContain("Công ty");
    expect(inv2.content).toContain("Thứ Hai tuần tới");
  });

  test("draftRejectionLetter handles LLM JSON, partial JSON, thrown error, and fallback", async () => {
    callGemini.mockResolvedValueOnce(JSON.stringify({ reason: "Short reason", content: "Polite note" }));
    const r1 = await draftRejectionLetter({ candidateName: "Binh", customNote: "Apply again" });
    expect(r1).toEqual({ reason: "Short reason", content: "Polite note" });

    callGemini.mockResolvedValueOnce(JSON.stringify({ content: "Only content" }));
    const r2 = await draftRejectionLetter({ reasonType: "Custom reason" });
    expect(r2.reason).toBe("Custom reason");
    expect(r2.content).toBe("Only content");

    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    callGemini.mockRejectedValueOnce(new Error("API down"));
    const r3 = await draftRejectionLetter({});
    expect(r3.content).toContain("Cảm ơn bạn");
    errSpy.mockRestore();
  });
});

// =========================================================================
// 5. fuzzySearch.service.js
// =========================================================================
describe("fuzzySearch.service branches", () => {
  beforeEach(() => {
    fuzzySearch.clearVocabCache();
  });

  test("damerauLevenshtein handles equality, empty strings, and transposition", () => {
    expect(fuzzySearch.damerauLevenshtein("react", "react")).toBe(0);
    expect(fuzzySearch.damerauLevenshtein("", "abc")).toBe(3);
    expect(fuzzySearch.damerauLevenshtein("abc", "")).toBe(3);
    expect(fuzzySearch.damerauLevenshtein("", "")).toBe(0);
    expect(fuzzySearch.damerauLevenshtein("raect", "react")).toBe(1);
  });

  test("findClosestWord covers short word, exact match, typo with sameFirstChar tie-breaker, and long words", () => {
    const vocab = ["react", "reach", "javascript", "microservices", "go"];
    expect(fuzzySearch.findClosestWord("a", vocab)).toBeNull();
    expect(fuzzySearch.findClosestWord("react", vocab)).toEqual({ term: "react", distance: 0 });
    expect(fuzzySearch.findClosestWord("raect", vocab).term).toBe("react");
    // Length > 11 allows maxDist = 3
    expect(fuzzySearch.findClosestWord("microservics", vocab).term).toBe("microservices");
    // No match within distance
    expect(fuzzySearch.findClosestWord("zzzzzzzzzz", vocab)).toBeNull();
  });

  test("getVocabulary loads from DB, caches, and falls back safely on DB error", async () => {
    Skill.find.mockReturnValue(makeChain([{ name: "GraphQL", slug: "graphql" }, { name: "", slug: "only-slug" }]));
    Job.find.mockReturnValue(
      makeChain([
        { title: "Senior Rust (Systems) Engineer", skills: [{ name: "Rust" }] },
        { title: "", skills: null },
      ])
    );
    Employer.find.mockReturnValue(makeChain([{ companyName: "FPT Software" }, { companyName: "" }]));

    const vocab1 = await fuzzySearch.getVocabulary();
    expect(vocab1.terms).toContain("graphql");
    expect(vocab1.terms).toContain("fpt software");
    expect(Skill.find).toHaveBeenCalledTimes(1);

    // Cache hit
    const vocab2 = await fuzzySearch.getVocabulary();
    expect(vocab2.terms).toEqual(vocab1.terms);
    expect(Skill.find).toHaveBeenCalledTimes(1);

    // DB error fallback
    fuzzySearch.clearVocabCache();
    Skill.find.mockImplementation(() => {
      throw new Error("DB down");
    });
    const vocab3 = await fuzzySearch.getVocabulary();
    expect(vocab3.terms).toContain("javascript");
  });

  test("findDidYouMean & getAutocompleteSuggestions cover invalid inputs, phrase match, token match, prefix/substring", async () => {
    Skill.find.mockReturnValue(makeChain([]));
    Job.find.mockReturnValue(makeChain([]));
    Employer.find.mockReturnValue(makeChain([]));

    expect(await fuzzySearch.findDidYouMean(null)).toBeNull();
    expect(await fuzzySearch.findDidYouMean("a")).toBeNull();
    expect(await fuzzySearch.findDidYouMean("a".repeat(101))).toBeNull();

    // Multi-word phrase match
    const phrase = await fuzzySearch.findDidYouMean("lap trinh vein");
    expect(phrase).not.toBeNull();
    expect(phrase.suggestion).toBe("lap trinh vien");

    // Token-based correction
    const token = await fuzzySearch.findDidYouMean("raectjs develper");
    expect(token).not.toBeNull();
    expect(token.suggestion).toContain("reactjs");

    // Autocomplete invalid/empty
    expect(await fuzzySearch.getAutocompleteSuggestions(null)).toEqual({ suggestions: [], didYouMean: null });
    expect(await fuzzySearch.getAutocompleteSuggestions("   ")).toEqual({ suggestions: [], didYouMean: null });

    // Autocomplete prefix + substring
    const auto = await fuzzySearch.getAutocompleteSuggestions("react", 5);
    expect(auto.suggestions.length).toBeGreaterThan(0);
    expect(auto.suggestions.some((s) => s.query === "react")).toBe(false); // exact skipped
  });
});

// =========================================================================
// 6. job.service.js
// =========================================================================
describe("job.service branches", () => {
  beforeEach(() => {
    jobService.clearStatsCache();
  });

  test("pickFirstString & normalizeFilterArray handle edge cases", () => {
    expect(jobService.pickFirstString(["", "  ", "hello", "world"])).toBe("hello");
    expect(jobService.pickFirstString({ nested: "obj" })).toBe("");
    expect(jobService.normalizeFilterArray(["a", "a", 123, "  b  ", "c"], { max: 2, maxLen: 5 })).toEqual(["a", "b"]);
  });

  test("getTotalPublicJobsCount & getTopEmployers cover cache miss, filler employers, and cache hit", async () => {
    Job.countDocuments.mockResolvedValueOnce(42);
    expect(await jobService.getTotalPublicJobsCount()).toBe(42);
    expect(await jobService.getTotalPublicJobsCount()).toBe(42);
    expect(Job.countDocuments).toHaveBeenCalledTimes(1);

    Job.aggregate.mockResolvedValueOnce([{ _id: "e1", count: 5 }]);
    Employer.find
      .mockReturnValueOnce(makeChain([{ _id: "e1", companyName: "Alpha" }]))
      .mockReturnValueOnce(makeChain([{ _id: "e2", companyName: "Beta" }]));

    const top = await jobService.getTopEmployers(2);
    expect(top).toHaveLength(2);
    expect(top[0].jobCount).toBe(5);
    expect(top[1].jobCount).toBe(0);

    // Cache hit
    const topCached = await jobService.getTopEmployers(2);
    expect(topCached).toEqual(top);
    expect(Job.aggregate).toHaveBeenCalledTimes(1);
  });

  test("searchJobs covers company filter, keyword+employer match, page clamping, and fuzzy search branches", async () => {
    // Non-existent company -> early empty return
    Employer.findOne.mockResolvedValueOnce(null);
    const noComp = await jobService.searchJobs({ company: "missing-co" });
    expect(noComp.jobs).toEqual([]);
    expect(noComp.pagination.totalItems).toBe(0);

    // Valid company + multi-value filters + keyword matching employer + page clamping
    Employer.findOne.mockResolvedValueOnce({ _id: "emp1" });
    Employer.find.mockReturnValue(makeChain([{ _id: "emp1" }]));
    Skill.find.mockReturnValue(makeChain([]));
    Job.countDocuments.mockResolvedValue(2);
    Job.find.mockReturnValue(makeChain([{ _id: "j1", title: "NodeJS Dev" }]));

    const res = await jobService.searchJobs({
      city: ["ha-noi", "da-nang"],
      position: ["junior", "senior"],
      workingForm: ["remote", "office"],
      benefit: ["laptop", "bonus"],
      skill: ["nodejs", "docker"],
      company: "acme",
      keyword: "raectjs",
      page: "5", // exceeds lastPage (1) -> triggers clampPage
    });
    expect(res.pagination.currentPage).toBe(1);
    expect(res.didYouMean).toBeTruthy();

    // 0 exact results + fuzzy search finds jobs (isFuzzyApplied = true)
    Job.countDocuments.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    Job.find
      .mockReturnValueOnce(makeChain([]))
      .mockReturnValueOnce(makeChain([{ _id: "j2", title: "ReactJS Dev" }]));
    const fuzzyHit = await jobService.searchJobs({ keyword: "raectjs" });
    expect(fuzzyHit.isFuzzyApplied).toBe(true);
    expect(fuzzyHit.jobs).toHaveLength(1);

    // 0 exact results + fuzzy search also 0 -> didYouMean set, isFuzzyApplied false
    Job.countDocuments.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    Job.find.mockReturnValueOnce(makeChain([])).mockReturnValueOnce(makeChain([]));
    const fuzzyMiss = await jobService.searchJobs({ keyword: "raectjs" });
    expect(fuzzyMiss.isFuzzyApplied).toBe(false);
    expect(fuzzyMiss.didYouMean).toBeTruthy();

    // exact="true" skips fuzzy
    Job.countDocuments.mockResolvedValueOnce(0);
    Job.find.mockReturnValueOnce(makeChain([]));
    const exactOnly = await jobService.searchJobs({ keyword: "raectjs", exact: "true" });
    expect(exactOnly.isFuzzyApplied).toBe(false);
    expect(exactOnly.didYouMean).toBeNull();
  });

  test("getCompanyList, getCompanyDetails, and getJobDetails cover empty, clamping, and valid paths", async () => {
    // getCompanyList empty
    Employer.countDocuments.mockResolvedValueOnce(0);
    Employer.find.mockReturnValueOnce(makeChain([]));
    const emptyList = await jobService.getCompanyList(1, 9);
    expect(emptyList.employers).toEqual([]);

    // getCompanyList with page clamping and aggregate counts
    Employer.countDocuments.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
    Employer.find
      .mockReturnValueOnce(makeChain([]))
      .mockReturnValueOnce(makeChain([{ _id: "e1", companyName: "Co1" }]));
    Job.aggregate.mockResolvedValueOnce([{ _id: "e1", count: 3 }]);
    const clamped = await jobService.getCompanyList(5, 9);
    expect(clamped.employers[0].jobCount).toBe(3);

    // getCompanyDetails invalid / missing / valid
    expect(await jobService.getCompanyDetails("")).toBeNull();
    Employer.findOne.mockReturnValueOnce(makeChain(null));
    expect(await jobService.getCompanyDetails("unknown")).toBeNull();
    Employer.findOne.mockReturnValueOnce(makeChain({ _id: "e1", companyName: "Co1" }));
    Job.find.mockReturnValueOnce(makeChain([{ _id: "j1" }]));
    const compDet = await jobService.getCompanyDetails("co1");
    expect(compDet.company.companyName).toBe("Co1");
    expect(compDet.jobs).toHaveLength(1);

    // getJobDetails invalid / missing / valid
    expect(await jobService.getJobDetails(null)).toBeNull();
    Job.findOne.mockReturnValueOnce(makeChain(null));
    expect(await jobService.getJobDetails("missing")).toBeNull();
    Job.findOne.mockReturnValueOnce(makeChain({ _id: "j1", employerId: { _id: "e1" } }));
    Job.countDocuments.mockResolvedValueOnce(4);
    const jobDet = await jobService.getJobDetails("job-1");
    expect(jobDet.companyJobCount).toBe(4);
  });
});

// =========================================================================
// 7. menu.service.js
// =========================================================================
describe("menu.service branches", () => {
  beforeEach(() => {
    menuService.clearMenuCache();
  });

  test("getMenuData caches DB result, clears cache, and falls back on DB error", async () => {
    Skill.find.mockReturnValueOnce(makeChain([{ name: "NodeJS", slug: "nodejs" }]));
    Employer.find.mockReturnValueOnce(makeChain([{ companyName: "Co1", slug: "co1" }]));

    const d1 = await menuService.getMenuData();
    expect(d1.skills).toHaveLength(1);
    expect(d1.topEmployers).toHaveLength(1);

    // Cache hit
    const d2 = await menuService.getMenuData();
    expect(d2).toEqual(d1);
    expect(Skill.find).toHaveBeenCalledTimes(1);

    // Clear cache and trigger DB error fallback
    menuService.clearMenuCache();
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    Skill.find.mockImplementationOnce(() => {
      throw new Error("DB error");
    });
    const d3 = await menuService.getMenuData();
    expect(d3.skills.length).toBe(5);
    expect(d3.topEmployers).toEqual([]);
    errSpy.mockRestore();
  });
});

// =========================================================================
// 8. mcp.controller.js (JSON-RPC 2.0, batch, SSE timers & cleanup, manifest)
// =========================================================================
describe("mcp.controller branches", () => {
  const mcpController = require("../src/controllers/mcp.controller");

  function makeRes() {
    const listeners = {};
    const res = {
      statusCode: 200,
      headers: {},
      body: undefined,
      writableEnded: false,
      written: [],
      status: jest.fn(function (code) {
        this.statusCode = code;
        return this;
      }),
      json: jest.fn(function (payload) {
        this.body = payload;
        return this;
      }),
      end: jest.fn(function () {
        this.writableEnded = true;
        return this;
      }),
      setHeader: jest.fn(function (k, v) {
        this.headers[k] = v;
      }),
      writeHead: jest.fn(function (code, headers) {
        this.statusCode = code;
        this.headers = headers;
      }),
      write: jest.fn(function (chunk) {
        this.written.push(chunk);
      }),
      on: jest.fn(function (evt, cb) {
        listeners[evt] = cb;
      }),
      _emit: (evt) => listeners[evt] && listeners[evt](),
    };
    return res;
  }

  test("postMcp covers invalid body, empty/oversized batch, notification 202, and all JSON-RPC methods", async () => {
    // Non-object body
    let res = makeRes();
    await mcpController.postMcp({ body: null }, res);
    expect(res.statusCode).toBe(400);

    // Empty batch
    res = makeRes();
    await mcpController.postMcp({ body: [] }, res);
    expect(res.statusCode).toBe(400);

    // Oversized batch (> 10)
    res = makeRes();
    await mcpController.postMcp({ body: Array(11).fill({ jsonrpc: "2.0", method: "ping", id: 1 }) }, res);
    expect(res.statusCode).toBe(400);

    // Batch of only notifications -> 202
    res = makeRes();
    await mcpController.postMcp({ body: [{ jsonrpc: "2.0", method: "notifications/initialized" }] }, res);
    expect(res.statusCode).toBe(202);

    // Single notification -> 202
    res = makeRes();
    await mcpController.postMcp({ body: { jsonrpc: "2.0", method: "notifications/cancelled" } }, res);
    expect(res.statusCode).toBe(202);

    // Mixed batch covering invalid item, bad jsonrpc version, bad method, initialize,
    // notifications/initialized with id, ping, tools/list, tools/call missing name, unknown method
    res = makeRes();
    await mcpController.postMcp(
      {
        body: [
          null,
          { jsonrpc: "1.0", method: "ping", id: 1 },
          { jsonrpc: "2.0", method: "   ", id: 2 },
          { jsonrpc: "2.0", method: "initialize", id: 3 },
          { jsonrpc: "2.0", method: "notifications/initialized", id: 4 },
          { jsonrpc: "2.0", method: "ping", id: 5 },
          { jsonrpc: "2.0", method: "tools/list", id: 6 },
          { jsonrpc: "2.0", method: "tools/call", id: 7, params: {} },
          { jsonrpc: "2.0", method: "unknown/method", id: 8 },
        ],
      },
      res
    );
    expect(res.body).toHaveLength(9);
    expect(res.body[0].error.code).toBe(-32600);
    expect(res.body[1].error.code).toBe(-32600);
    expect(res.body[2].error.code).toBe(-32600);
    expect(res.body[3].result.protocolVersion).toBeDefined();
    expect(res.body[4].result).toEqual({});
    expect(res.body[5].result).toEqual({});
    expect(Array.isArray(res.body[6].result.tools)).toBe(true);
    expect(res.body[7].error.code).toBe(-32602);
    expect(res.body[8].error.code).toBe(-32601);

    // tools/call success & error
    res = makeRes();
    await mcpController.postMcp(
      { body: { jsonrpc: "2.0", method: "tools/call", id: 9, params: { name: "get_platform_info" } } },
      res
    );
    expect(res.body.result.content[0].text).toContain("VN.ITJobs");

    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    Job.countDocuments.mockRejectedValueOnce(new Error("boom"));
    Job.find.mockReturnValueOnce(makeChain([]));
    res = makeRes();
    await mcpController.postMcp(
      { body: { jsonrpc: "2.0", method: "tools/call", id: 10, params: { name: "search_jobs", arguments: {} } } },
      res
    );
    expect(res.body.result.isError).toBe(true);
    errSpy.mockRestore();
  });

  test("getMcp (JSON + SSE timers & res/req close cleanup) and getMcpManifest", () => {
    // Non-SSE JSON info
    let res = makeRes();
    mcpController.getMcp({ get: () => "application/json" }, res);
    expect(res.body.status).toBe("ok");

    // SSE with fake timers + cleanup on res close and timeout
    jest.useFakeTimers();
    const reqListeners = {};
    const req = {
      get: () => "text/event-stream",
      on: jest.fn((evt, cb) => {
        reqListeners[evt] = cb;
      }),
    };
    res = makeRes();
    mcpController.getMcp(req, res);
    expect(res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ "Content-Type": expect.stringContaining("text/event-stream") }));
    jest.advanceTimersByTime(15000);
    expect(res.written.some((w) => w.includes(": ping"))).toBe(true);
    // Emit res close -> cleans up timers
    res._emit("close");

    // Second SSE stream letting closeTimer fire
    const res2 = makeRes();
    mcpController.getMcp(req, res2);
    jest.advanceTimersByTime(60000);
    expect(res2.end).toHaveBeenCalled();
    jest.useRealTimers();

    // Manifest
    const res3 = makeRes();
    mcpController.getMcpManifest({}, res3);
    expect(res3.body.mcpVersion).toBeDefined();
    expect(res3.body.transport.endpoint).toBe("/mcp");
  });
});

// =========================================================================
// 9. utils/labels.js, utils/calendar.js, utils/pagination.js
// =========================================================================
describe("utility branch coverage (labels, calendar, pagination)", () => {
  const labels = require("../src/utils/labels");
  const { generateIcsEvent } = require("../src/utils/calendar");
  const paginate = require("../src/utils/pagination");

  test("labels helpers cover found, unknown fallback, and empty/null fallback", () => {
    expect(labels.getCityLabel("ha-noi")).toBeTruthy();
    expect(labels.getCityLabel("unknown-city")).toBe("unknown-city");
    expect(labels.getCityLabel("")).toBe("Khác");

    expect(labels.getPositionLabel("senior")).toBeTruthy();
    expect(labels.getPositionLabel("custom")).toBe("custom");
    expect(labels.getPositionLabel("")).toBe("");

    expect(labels.getWorkingFormLabel("remote")).toBeTruthy();
    expect(labels.getWorkingFormLabel("other")).toBe("other");
    expect(labels.getWorkingFormLabel("")).toBe("");

    expect(labels.getBenefitLabel("laptop")).toBeTruthy();
    expect(labels.getBenefitLabel("other")).toBe("other");
    expect(labels.getBenefitLabel("")).toBe("");

    expect(labels.getBenefitShortLabel("laptop")).toBeTruthy();
    expect(labels.getBenefitShortLabel("other")).toBe("other");
    expect(labels.getBenefitShortLabel("")).toBe("");

    expect(labels.getBenefitIcon("laptop")).toBeTruthy();
    expect(labels.getBenefitIcon("unknown")).toBe("fa-solid fa-gift");

    expect(labels.getCandidateStatusLabel("active")).toBeTruthy();
    expect(labels.getCandidateStatusLabel("x")).toBe("x");
    expect(labels.getCandidateStatusLabel("")).toBe("");

    expect(labels.getEmployerStatusLabel("active")).toBeTruthy();
    expect(labels.getEmployerStatusLabel("x")).toBe("x");
    expect(labels.getEmployerStatusLabel("")).toBe("");

    expect(labels.getAdminRoleLabel("superadmin")).toBeTruthy();
    expect(labels.getAdminRoleLabel("x")).toBe("x");
    expect(labels.getAdminRoleLabel("")).toBe("");

    expect(labels.getJobModerationLabel("visible")).toBeTruthy();
    expect(labels.getJobModerationLabel("x")).toBe("x");
    expect(labels.getJobModerationLabel("")).toBe("");

    expect(labels.getApplicationStatusLabel("pending")).toBeTruthy();
    expect(labels.getApplicationStatusLabel("x")).toBe("x");
    expect(labels.getApplicationStatusLabel("")).toBe("");
  });

  test("generateIcsEvent covers defaults, invalid email, and valid meetingUrl", () => {
    const ics1 = generateIcsEvent({
      startDate: "2026-06-01T09:00:00Z",
      organizerEmail: "not-an-email",
      attendeeEmail: "",
      meetingUrl: "https://meet.google.com/abc-defg-hij",
    });
    expect(ics1).toContain("SUMMARY:Lịch phỏng vấn");
    expect(ics1).toContain("recruitment@vn-itjobs.com");
    expect(ics1).toContain("Link phỏng vấn:");

    const ics2 = generateIcsEvent({
      title: "Phỏng vấn, vòng 1; kỹ thuật\nLine2",
      description: "Chi tiết\r\nDòng 2",
      location: "",
      startDate: "2026-06-01T09:00:00Z",
      organizerName: "HR",
      organizerEmail: "hr@acme.com",
      attendeeName: "Dev",
      attendeeEmail: "dev@acme.com",
      meetingUrl: "javascript:alert(1)",
    });
    expect(ics2).toContain("LOCATION:Online");
    expect(ics2).not.toContain("javascript:");
  });

  test("paginate covers default params, invalid strings, and first/middle/last pages", () => {
    const p1 = paginate(0);
    expect(p1.currentPage).toBe(1);
    expect(p1.hasNext).toBe(false);
    expect(p1.hasPrev).toBe(false);

    const p2 = paginate(30, "2", "10");
    expect(p2.hasNext).toBe(true);
    expect(p2.hasPrev).toBe(true);
    expect(p2.nextPage).toBe(3);
    expect(p2.prevPage).toBe(1);

    const p3 = paginate(30, "invalid", "invalid");
    expect(p3.currentPage).toBe(1);
    expect(p3.limit).toBe(9);
  });
});

// =========================================================================
// 10. aiTools.service.js, aiChat.js, and aiClient.parseJsonFromLlm
// =========================================================================
describe("aiTools, aiChat, and parseJsonFromLlm branches", () => {
  const aiTools = require("../src/services/aiTools.service");
  const { chatWithSupportAssistant } = require("../src/services/ai/aiChat");

  test("parseJsonFromLlm handles fenced JSON, embedded JSON, broken JSON, and empty input", () => {
    expect(parseJsonFromLlm("")).toBeNull();
    expect(parseJsonFromLlm("```json\n{\"ok\":true}\n```")).toEqual({ ok: true });
    expect(parseJsonFromLlm("Here is result: {\"score\": 90} thanks")).toEqual({ score: 90 });
    expect(parseJsonFromLlm("broken { json")).toBeNull();
    expect(parseJsonFromLlm("plain text without braces")).toBeNull();
  });

  test("aiTools.getGeminiFunctionDeclarations and executeTool cover all tools and edge cases", async () => {
    const decls = aiTools.getGeminiFunctionDeclarations();
    expect(decls.length).toBeGreaterThanOrEqual(5);
    expect(aiTools.stripHtml("<p>Hello <b>World</b></p>")).toBe("Hello World");
    expect(aiTools.stripHtml("")).toBe("");

    // search_jobs with company not found
    Employer.findOne.mockReturnValueOnce(makeChain(null)).mockReturnValueOnce(makeChain(null));
    const s1 = await aiTools.executeTool("search_jobs", { company: "NoSuchCo" });
    expect(s1).toEqual({ totalItems: 0, jobs: [] });

    // search_jobs with company matched by regex fallback
    Employer.findOne
      .mockReturnValueOnce(makeChain(null))
      .mockReturnValueOnce(makeChain({ _id: "e1", slug: "fpt-soft", companyName: "FPT Soft" }))
      .mockResolvedValueOnce({ _id: "e1" });
    Job.countDocuments.mockResolvedValueOnce(1);
    Job.find.mockReturnValueOnce(
      makeChain([
        {
          _id: "j1",
          title: "React Dev",
          slug: "react-dev",
          employerId: { companyName: "FPT Soft", slug: "fpt-soft" },
          salaryMin: 1000,
          salaryMax: 2000,
          skills: [{ name: "React" }],
        },
      ])
    );
    const s2 = await aiTools.executeTool("search_jobs", { company: "FPT Soft", limit: 5 });
    expect(s2.jobs).toHaveLength(1);

    // search_jobs keyword fallback to employer name when 0 job hits
    Job.countDocuments.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    Job.find
      .mockReturnValueOnce(makeChain([]))
      .mockReturnValueOnce(makeChain([{ _id: "j2", title: "Go Dev", slug: "go-dev", employerId: { companyName: "CGV", slug: "cgv" } }]));
    Employer.find.mockReturnValue(makeChain([]));
    Skill.find.mockReturnValue(makeChain([]));
    Employer.findOne
      .mockReturnValueOnce(makeChain({ _id: "e2", slug: "cgv", companyName: "CGV" }))
      .mockResolvedValueOnce({ _id: "e2" });
    const s3 = await aiTools.executeTool("search_jobs", { keyword: "CGV" });
    expect(s3.jobs).toHaveLength(1);

    // get_job_details invalid slug / not found / found
    await expect(aiTools.executeTool("get_job_details", { slug: "" })).rejects.toThrow();
    Job.findOne.mockReturnValueOnce(makeChain(null));
    await expect(aiTools.executeTool("get_job_details", { slug: "missing" })).rejects.toThrow();
    Job.findOne.mockReturnValueOnce(
      makeChain({
        _id: "j1",
        title: "SWE",
        slug: "swe",
        employerId: { _id: "e1", companyName: "Acme", slug: "acme", address: "HN", city: "ha-noi" },
        salaryMin: 1000,
        salaryMax: 2000,
        skills: [{ name: "JS" }],
        description: "<p>Desc</p>",
      })
    );
    Job.countDocuments.mockResolvedValueOnce(2);
    const jd = await aiTools.executeTool("get_job_details", { slug: "swe" });
    expect(jd.company.name).toBe("Acme");

    // get_company_details: empty, not found, found by companyName
    expect((await aiTools.executeTool("get_company_details", {})).found).toBe(false);
    Employer.findOne.mockReturnValueOnce(makeChain(null));
    expect((await aiTools.executeTool("get_company_details", { slug: "nope" })).found).toBe(false);
    Employer.findOne
      .mockReturnValueOnce(makeChain({ _id: "e1", slug: "acme", companyName: "Acme" }))
      .mockReturnValueOnce(makeChain({ _id: "e1", slug: "acme", companyName: "Acme", city: "ha-noi" }));
    Job.find.mockReturnValueOnce(makeChain([{ _id: "j1", title: "Dev", slug: "dev" }]));
    const cd = await aiTools.executeTool("get_company_details", { companyName: "Acme" });
    expect(cd.found).toBe(true);
    expect(cd.openJobsCount).toBe(1);

    // calculate_salary & list_companies & unknown tool
    Job.find.mockReturnValueOnce(makeChain([{ salaryMin: 1000, salaryMax: 2000 }]));
    const sal = await aiTools.executeTool("calculate_salary", { position: "senior", skill: "nodejs", city: "ha-noi" });
    expect(sal.query.position).toBe("senior");

    jobService.clearStatsCache();
    Job.aggregate.mockResolvedValueOnce([{ _id: "e1", count: 2 }]);
    Employer.find
      .mockReturnValueOnce(makeChain([{ _id: "e1", companyName: "Acme", slug: "acme", city: "ha-noi" }]))
      .mockReturnValueOnce(makeChain([]));
    const lc = await aiTools.executeTool("list_companies", { limit: 3 });
    expect(lc.total).toBe(1);

    await expect(aiTools.executeTool("nonexistent_tool")).rejects.toThrow("Tool không tồn tại");
  });

  test("chatWithSupportAssistant covers empty msg, LLM reply, LLM error, company context, and all DB fallback intents", async () => {
    // Empty message
    expect(await chatWithSupportAssistant({ message: "   " })).toContain("giúp gì");

    // LLM returns reply directly (with history & candidate role & query filters)
    callGeminiWithTools.mockResolvedValueOnce("Câu trả lời từ Gemini");
    const rLlm = await chatWithSupportAssistant({
      message: "Tư vấn nghề nghiệp",
      userRole: "candidate",
      userName: "Minh",
      history: [{ role: "user", text: "Hi" }, { role: "model", text: "Hello" }],
      pageContext: { pathname: "/search", query: { city: "ha-noi", empty: "" } },
    });
    expect(rLlm).toBe("Câu trả lời từ Gemini");

    // LLM throws -> falls back to DB-backed response with company pageContext
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    callGeminiWithTools.mockRejectedValueOnce(new Error("Gemini timeout"));
    Employer.findOne.mockReturnValueOnce(makeChain({ _id: "e1", companyName: "VNG", slug: "vng", city: "ho-chi-minh" }));
    Job.find.mockReturnValueOnce(makeChain([{ _id: "j1", title: "Go Dev", slug: "go-dev", salaryMin: 1500, salaryMax: 2500, position: "senior" }]));
    const rComp = await chatWithSupportAssistant({
      message: "Công ty này đang tuyển gì?",
      userRole: "employer",
      pageContext: { pathname: "/companies/vng", activeCompanySlug: "vng" },
    });
    expect(rComp).toContain("VNG");
    warnSpy.mockRestore();

    // Fallback intents when callGeminiWithTools returns null
    callGeminiWithTools.mockResolvedValue(null);
    expect(await chatWithSupportAssistant({ message: "Trang bị lỗi không bấm được" })).toContain("Báo lỗi");
    expect(await chatWithSupportAssistant({ message: "Mình muốn đánh giá sao góp ý" })).toContain("Đánh giá");
    expect(await chatWithSupportAssistant({ message: "Cách nộp đơn CV ứng tuyển" })).toContain("CV đã gửi");
    expect(await chatWithSupportAssistant({ message: "Doanh nghiệp muốn đăng tin mới" })).toContain("AI Tạo JD");
    expect(await chatWithSupportAssistant({ message: "Xin chào" })).toContain("Trợ lý AI");
    expect(await chatWithSupportAssistant({ message: "Hôm nay trời đẹp quá" })).toContain("Cảm ơn câu hỏi");

    // Tech keyword search fallback: 0 results vs >0 results
    Job.countDocuments.mockResolvedValueOnce(0);
    Job.find.mockReturnValueOnce(makeChain([]));
    Employer.find.mockReturnValue(makeChain([]));
    Employer.findOne.mockReturnValue(makeChain(null));
    Skill.find.mockReturnValue(makeChain([]));
    expect(await chatWithSupportAssistant({ message: "Có job flutter nào không?" })).toContain("chưa có việc làm");

    Job.countDocuments.mockResolvedValueOnce(1);
    Job.find.mockReturnValueOnce(
      makeChain([{ _id: "j1", title: "Python Dev", slug: "py", employerId: { companyName: "FPT" }, salaryMin: 1000, salaryMax: 2000 }])
    );
    expect(await chatWithSupportAssistant({ message: "Tìm việc python" })).toContain("Python Dev");
  });
});
