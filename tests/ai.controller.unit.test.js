const mockJob = {
  findOne: jest.fn(),
  findById: jest.fn(),
  countDocuments: jest.fn(),
  find: jest.fn(),
};
const mockApplication = {
  findOne: jest.fn(),
  countDocuments: jest.fn(),
};
const mockEmployer = {
  countDocuments: jest.fn(),
};
const mockCandidate = {
  countDocuments: jest.fn(),
};

const mockAiService = {
  extractTextFromPdf: jest.fn(),
  matchCvWithJob: jest.fn(),
  generateInterviewPrep: jest.fn(),
  generateJobDescription: jest.fn(),
  screenAndSummarizeCv: jest.fn(),
  moderateJobContent: jest.fn(),
  generateMarketInsights: jest.fn(),
};

const mockStorageService = {
  checkPdf: jest.fn(),
  ensureCVBuffer: jest.fn(),
};

jest.mock("../src/models", () => ({
  Job: mockJob,
  Application: mockApplication,
  Employer: mockEmployer,
  Candidate: mockCandidate,
}));
jest.mock("../src/services/ai.service", () => mockAiService);
jest.mock("../src/services/storage.service", () => mockStorageService);

const aiController = require("../src/controllers/ai/ai.controller");

function makeRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

const VALID_ID = "507f1f77bcf86cd799439011";

describe("ai.controller unit tests (mocked AI & DB)", () => {
  let errSpy;
  let warnSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    errSpy.mockRestore();
    warnSpy.mockRestore();
  });

  describe("postMatchCv", () => {
    test("rejects invalid jobId, non-string cvText, and oversized cvText", async () => {
      let res = makeRes();
      await aiController.postMatchCv({ body: { jobId: "bad" } }, res);
      expect(res.status).toHaveBeenCalledWith(400);

      res = makeRes();
      await aiController.postMatchCv({ body: { jobId: VALID_ID, cvText: 123 } }, res);
      expect(res.status).toHaveBeenCalledWith(400);

      res = makeRes();
      await aiController.postMatchCv({ body: { jobId: VALID_ID, cvText: "a".repeat(20001) } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    test("returns 404 when job is not found", async () => {
      mockJob.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
      const res = makeRes();
      await aiController.postMatchCv({ body: { jobId: VALID_ID, cvText: "Valid CV text over 20 chars." } }, res);
      expect(res.status).toHaveBeenCalledWith(404);
    });

    test("validates uploaded PDF buffer and rejects invalid PDF or short CV", async () => {
      mockJob.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: VALID_ID, title: "Dev" }) });
      mockStorageService.checkPdf.mockResolvedValue(false);

      let res = makeRes();
      await aiController.postMatchCv(
        { body: { jobId: VALID_ID }, file: { buffer: Buffer.from("bad") } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);

      res = makeRes();
      await aiController.postMatchCv({ body: { jobId: VALID_ID, cvText: "short" } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    test("extracts PDF text and returns matchCvWithJob result", async () => {
      const job = { _id: VALID_ID, title: "NodeJS Dev" };
      mockJob.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(job) });
      mockStorageService.checkPdf.mockResolvedValue(true);
      mockAiService.extractTextFromPdf.mockResolvedValue("NodeJS Express MongoDB developer with 5 years experience.");
      mockAiService.matchCvWithJob.mockResolvedValue({ matchScore: 88, matchedSkills: ["NodeJS"] });

      const res = makeRes();
      await aiController.postMatchCv(
        { body: { jobId: VALID_ID }, file: { buffer: Buffer.from("%PDF-1.4") } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { matchScore: 88, matchedSkills: ["NodeJS"] },
      });
    });

    test("returns 500 when an unexpected error is thrown", async () => {
      mockJob.findOne.mockImplementation(() => {
        throw new Error("boom");
      });
      const res = makeRes();
      await aiController.postMatchCv({ body: { jobId: VALID_ID, cvText: "Some text" } }, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });
  });

  describe("postInterviewPrep", () => {
    test("handles invalid id, missing job, success, and error", async () => {
      let res = makeRes();
      await aiController.postInterviewPrep({ body: { jobId: "invalid" } }, res);
      expect(res.status).toHaveBeenCalledWith(400);

      mockJob.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
      res = makeRes();
      await aiController.postInterviewPrep({ body: { jobId: VALID_ID } }, res);
      expect(res.status).toHaveBeenCalledWith(404);

      mockJob.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: VALID_ID }) });
      mockAiService.generateInterviewPrep.mockResolvedValue([{ question: "Q1" }]);
      res = makeRes();
      await aiController.postInterviewPrep({ body: { jobId: VALID_ID } }, res);
      expect(res.status).toHaveBeenCalledWith(200);

      mockAiService.generateInterviewPrep.mockRejectedValue(new Error("AI down"));
      res = makeRes();
      await aiController.postInterviewPrep({ body: { jobId: VALID_ID } }, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe("postGenerateJobDescription", () => {
    test("validates title, normalizes skills array/string, and handles errors", async () => {
      let res = makeRes();
      await aiController.postGenerateJobDescription({ body: { title: "ab" } }, res);
      expect(res.status).toHaveBeenCalledWith(400);

      mockAiService.generateJobDescription.mockResolvedValue({ title: "Senior Go", descriptionHtml: "<p>JD</p>" });
      res = makeRes();
      await aiController.postGenerateJobDescription(
        { body: { title: "Senior Go", skills: "Go, Docker, ", position: "senior" } },
        res
      );
      expect(mockAiService.generateJobDescription).toHaveBeenCalledWith({
        title: "Senior Go",
        position: "senior",
        skills: [{ name: "Go" }, { name: "Docker" }],
        workingForm: "office",
        city: "hanoi",
      });
      expect(res.status).toHaveBeenCalledWith(200);

      mockAiService.generateJobDescription.mockRejectedValue(new Error("fail"));
      res = makeRes();
      await aiController.postGenerateJobDescription(
        { body: { title: "Backend Dev", skills: ["NodeJS"] } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe("postScreenCv", () => {
    test("validates applicationId, handles missing app, missing CV, unreadable PDF, and success", async () => {
      let res = makeRes();
      await aiController.postScreenCv({ params: { applicationId: "bad" }, body: {}, user: { _id: "e1" } }, res);
      expect(res.status).toHaveBeenCalledWith(400);

      mockApplication.findOne.mockReturnValue({ populate: jest.fn().mockResolvedValue(null) });
      res = makeRes();
      await aiController.postScreenCv({ params: { applicationId: VALID_ID }, body: {}, user: { _id: "e1" } }, res);
      expect(res.status).toHaveBeenCalledWith(404);

      const appDoc = { _id: VALID_ID, cv: { key: "cv.pdf" }, jobId: { title: "Dev" } };
      mockApplication.findOne.mockReturnValue({ populate: jest.fn().mockResolvedValue(appDoc) });
      mockStorageService.ensureCVBuffer.mockResolvedValue(null);
      res = makeRes();
      await aiController.postScreenCv({ params: {}, body: { applicationId: VALID_ID }, user: { _id: "e1" } }, res);
      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "CV_FILE_MISSING" }));

      mockStorageService.ensureCVBuffer.mockResolvedValue(Buffer.from("pdf"));
      mockAiService.extractTextFromPdf.mockRejectedValue(new Error("scan"));
      res = makeRes();
      await aiController.postScreenCv({ params: { applicationId: VALID_ID }, body: {}, user: { _id: "e1" } }, res);
      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "CV_TEXT_UNREADABLE" }));

      mockAiService.extractTextFromPdf.mockResolvedValue("Experienced NodeJS and PostgreSQL engineer.");
      mockAiService.screenAndSummarizeCv.mockResolvedValue({ matchScore: 90, recommendation: "hire_interview" });
      res = makeRes();
      await aiController.postScreenCv({ params: { applicationId: VALID_ID }, body: {}, user: { _id: "e1" } }, res);
      expect(res.status).toHaveBeenCalledWith(200);

      mockAiService.screenAndSummarizeCv.mockRejectedValue(new Error("AI err"));
      res = makeRes();
      await aiController.postScreenCv({ params: { applicationId: VALID_ID }, body: {}, user: { _id: "e1" } }, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe("postModerateJob", () => {
    test("moderates DB job, custom payload, missing job, and error", async () => {
      const lean = jest.fn().mockResolvedValue({ _id: VALID_ID, title: "Java Dev" });
      mockJob.findById.mockReturnValue({ populate: jest.fn().mockReturnValue({ lean }) });
      mockAiService.moderateJobContent.mockResolvedValue({ isSafe: true });

      let res = makeRes();
      await aiController.postModerateJob({ params: { jobId: VALID_ID }, body: {} }, res);
      expect(res.status).toHaveBeenCalledWith(200);

      res = makeRes();
      await aiController.postModerateJob(
        { params: { jobId: "custom" }, body: { title: "Custom Job", description: "Desc" } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(200);

      res = makeRes();
      await aiController.postModerateJob({ params: { jobId: "custom" }, body: {} }, res);
      expect(res.status).toHaveBeenCalledWith(404);

      mockAiService.moderateJobContent.mockRejectedValue(new Error("err"));
      res = makeRes();
      await aiController.postModerateJob(
        { params: { jobId: "custom" }, body: { title: "Custom Job" } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe("getMarketInsights", () => {
    test("aggregates top skills and handles errors", async () => {
      mockJob.countDocuments.mockResolvedValue(10);
      mockEmployer.countDocuments.mockResolvedValue(5);
      mockCandidate.countDocuments.mockResolvedValue(20);
      mockApplication.countDocuments.mockResolvedValue(30);
      mockJob.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([
              { skills: [{ name: "NodeJS" }, { name: "Docker" }] },
              { skills: [{ name: "NodeJS" }] },
            ]),
          }),
        }),
      });
      mockAiService.generateMarketInsights.mockResolvedValue({ hotSkills: ["NodeJS"] });

      let res = makeRes();
      await aiController.getMarketInsights({}, res);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            stats: expect.objectContaining({ topSkills: "NodeJS, Docker" }),
          }),
        })
      );

      mockJob.countDocuments.mockRejectedValue(new Error("DB fail"));
      res = makeRes();
      await aiController.getMarketInsights({}, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
