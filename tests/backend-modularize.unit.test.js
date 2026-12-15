// tests/backend-modularize.unit.test.js
const fs = require("fs");
const path = require("path");
const { UPLOAD_LIMITS } = require("../src/config/constants");

function makeRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.render = jest.fn().mockReturnValue(res);
  res.redirect = jest.fn().mockReturnValue(res);
  res.cookie = jest.fn().mockReturnValue(res);
  res.clearCookie = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  return res;
}

describe("Backend modularization facades & invariants", () => {
  test("employerCvAction.service facade exposes exact backward-compatible exports", () => {
    const facade = require("../src/services/employerCvAction.service");
    const expectedKeys = [
      "ALLOWED_TRANSITIONS",
      "SCHEDULE_RESEND_COOLDOWN_MS",
      "MAX_BULK_STATUS_IDS",
      "isValidApplicationStatus",
      "parseBulkApplicationIds",
      "transitionApplicationStatus",
      "scheduleInterview",
      "cancelInterview",
      "bulkUpdateApplicationStatus",
    ];
    expect(Object.keys(facade).sort()).toEqual(expectedKeys.sort());
    expect(typeof facade.transitionApplicationStatus).toBe("function");
    expect(typeof facade.scheduleInterview).toBe("function");
    expect(typeof facade.cancelInterview).toBe("function");
    expect(typeof facade.bulkUpdateApplicationStatus).toBe("function");
    expect(facade.isValidApplicationStatus("interviewing")).toBe(true);
    expect(facade.isValidApplicationStatus("invalid_status")).toBe(false);
  });

  test("adminEmployer.service facade exposes exact backward-compatible exports", () => {
    const facade = require("../src/services/adminEmployer.service");
    const expectedKeys = [
      "listEmployers",
      "getEmployerDetail",
      "getEmployerLeanById",
      "createEmployer",
      "updateEmployer",
      "approveEmployer",
      "rejectEmployer",
      "banEmployer",
      "unbanEmployer",
      "resetEmployerPassword",
      "softDeleteEmployer",
      "restoreEmployer",
      "hardDeleteEmployer",
      "bulkApproveEmployers",
      "bulkBanEmployers",
      "toggleEmployerJobModeration",
      "buildReactivatableEmployerJobsFilter",
      "invalidatePublicCaches",
    ];
    expect(Object.keys(facade).sort()).toEqual(expectedKeys.sort());
    const filter = facade.buildReactivatableEmployerJobsFilter("emp123", new Date("2026-01-01T00:00:00Z"));
    expect(filter).toMatchObject({
      employerId: "emp123",
      deletedAt: null,
      isDraft: { $ne: true },
      pausedByEmployer: { $ne: true },
    });
  });

  test("candidateProfile.controller facade exposes exact backward-compatible exports", () => {
    const facade = require("../src/controllers/candidate/candidateProfile.controller");
    const expectedKeys = [
      "renderProfile",
      "postProfile",
      "renderItProfile",
      "postItProfile",
      "streamItProfilePdf",
      "postUploadDefaultCv",
      "postDeleteDefaultCv",
      "streamDefaultCvPdf",
      "exportCandidateData",
      "postDeleteAccount",
      "computeItProfileCompleteness",
    ];
    expect(Object.keys(facade).sort()).toEqual(expectedKeys.sort());
    const score = facade.computeItProfileCompleteness({ itProfile: { title: "Backend Dev", skills: ["Node.js"] } });
    expect(score.score).toBe(30);
  });

  test("clientStatic.controller facade exposes exact backward-compatible exports", () => {
    const facade = require("../src/controllers/client/clientStatic.controller");
    const expectedKeys = [
      "renderIndex",
      "renderAbout",
      "renderContact",
      "renderPrivacy",
      "renderDocs",
      "postSubmitFeedback",
      "postChatAssistant",
      "wantsMarkdown",
    ];
    expect(Object.keys(facade).sort()).toEqual(expectedKeys.sort());
  });

  test("clientCompany.controller facade exposes exact backward-compatible exports", () => {
    const facade = require("../src/controllers/client/clientCompany.controller");
    const expectedKeys = [
      "renderCompanyList",
      "renderCompanyDetails",
      "postCompanyReview",
      "postToggleReviewHelpful",
      "postEmployerReviewReply",
    ];
    expect(Object.keys(facade).sort()).toEqual(expectedKeys.sort());
  });

  test("employerAuth postVerifyRegistration forwards safe `next` on OTP validation error", async () => {
    const employerAuth = require("../src/controllers/employer/employerAuth.controller");
    const req = {
      body: { email: "hr@acme.com", otp: "12", next: "/employer/jobs" },
      query: {},
      flash: jest.fn(),
    };
    const res = makeRes();

    await employerAuth.postVerifyRegistration(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.render).toHaveBeenCalledWith(
      "pages/verify-registration",
      expect.objectContaining({
        userRole: "employer",
        email: "hr@acme.com",
        next: "/employer/jobs",
        errors: { otp: expect.any(String) },
      })
    );
  });

  test("candidateProfile postUploadDefaultCv uses UPLOAD_LIMITS.CV_MAX_MB SSOT when file is missing", async () => {
    const { Candidate } = require("../src/models");
    const findByIdSpy = jest.spyOn(Candidate, "findById").mockResolvedValueOnce({ _id: "cand1" });
    const { postUploadDefaultCv } = require("../src/controllers/candidate/candidateProfile.controller");

    const req = { user: { _id: "cand1" }, file: null, flash: jest.fn() };
    const res = makeRes();
    await postUploadDefaultCv(req, res);

    expect(req.flash).toHaveBeenCalledWith(
      "error",
      `Vui lòng chọn file CV định dạng PDF (tối đa ${UPLOAD_LIMITS.CV_MAX_MB}MB).`
    );
    expect(res.redirect).toHaveBeenCalledWith("/candidate/profile");
    findByIdSpy.mockRestore();
  });

  test("companyReview.helper uses securityHelpers.escapeRegex and matches Unicode word boundaries", () => {
    const helperPath = path.join(__dirname, "../src/controllers/client/company/companyReview.helper.js");
    const helperSrc = fs.readFileSync(helperPath, "utf8");
    expect(helperSrc).toContain("escapeRegex");
    expect(helperSrc).not.toContain("escapeForRegex");

    const { containsToxicWord } = require("../src/controllers/client/company/companyReview.helper");
    expect(containsToxicWord("công ty này lừa đảo quá")).toBe(true);
    expect(containsToxicWord("admin roadmap nhanh chóng")).toBe(false);
  });

  test("labels.js keeps all public label helpers intact", () => {
    const labels = require("../src/utils/labels");
    expect(labels.getCityLabel("ha-noi")).toBe("Hà Nội");
    expect(labels.getPositionLabel("senior")).toBe("Senior");
    expect(labels.getWorkingFormLabel("remote")).toBe("Từ xa");
    expect(typeof labels.getApplicationStatusLabel).toBe("function");
  });
});
