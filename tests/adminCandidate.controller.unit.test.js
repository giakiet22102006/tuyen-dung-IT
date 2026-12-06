const mockCandidate = {
  countDocuments: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn(),
  findByIdAndDelete: jest.fn(),
  updateMany: jest.fn(),
};
const mockEmployer = {
  updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
};
const mockApplication = {
  aggregate: jest.fn(),
  find: jest.fn(),
  deleteMany: jest.fn(),
};
const mockAuditLog = { find: jest.fn() };
const mockSavedJob = { deleteMany: jest.fn() };
const mockCompanyFollow = { deleteMany: jest.fn() };
const mockReview = { deleteMany: jest.fn() };
const mockJobAlert = { deleteMany: jest.fn() };
const mockNotification = { deleteMany: jest.fn() };
const mockOtp = { deleteMany: jest.fn() };

const mockLogAdminAction = jest.fn();
const mockStorageService = {
  deleteFile: jest.fn(),
  deleteCV: jest.fn(),
};

jest.mock("../src/models", () => ({
  Candidate: mockCandidate,
  Employer: mockEmployer,
  Application: mockApplication,
  AuditLog: mockAuditLog,
  SavedJob: mockSavedJob,
  CompanyFollow: mockCompanyFollow,
  Review: mockReview,
  JobAlert: mockJobAlert,
  Notification: mockNotification,
  Otp: mockOtp,
}));
jest.mock("../src/services/audit.service", () => ({
  logAdminAction: mockLogAdminAction,
}));
jest.mock("../src/services/storage.service", () => mockStorageService);
jest.mock("bcryptjs", () => ({
  hash: jest.fn().mockResolvedValue("hashed-temp-pw"),
}));

const controller = require("../src/controllers/admin/adminCandidate.controller");
const { CANDIDATE_STATUS, ADMIN_ROLES } = require("../src/config/constants");

function makeReq(overrides = {}) {
  return {
    query: {},
    params: {},
    body: {},
    ip: "127.0.0.1",
    headers: {},
    admin: { _id: "admin-1", role: ADMIN_ROLES.SUPERADMIN },
    flash: jest.fn(),
    ...overrides,
  };
}

function makeRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.render = jest.fn().mockReturnValue(res);
  res.redirect = jest.fn().mockReturnValue(res);
  return res;
}

const VALID_ID = "507f1f77bcf86cd799439011";

describe("adminCandidate.controller unit tests", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("renderList filters by deleted/active status, keyword, sort, and aggregates appCounts", async () => {
    const lean = jest.fn().mockResolvedValue([{ _id: VALID_ID, fullName: "Nguyen A" }]);
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    mockCandidate.find.mockReturnValue({ sort });
    mockCandidate.countDocuments.mockResolvedValue(1);
    mockApplication.aggregate.mockResolvedValue([{ _id: VALID_ID, count: 3 }]);

    const req = makeReq({
      query: { page: "1", status: "deleted", keyword: "Nguyen", sort: "name-asc" },
    });
    const res = makeRes();
    await controller.renderList(req, res);
    expect(mockCandidate.find).toHaveBeenCalledWith(
      expect.objectContaining({ deletedAt: { $ne: null }, $or: expect.any(Array) })
    );
    expect(sort).toHaveBeenCalledWith({ fullName: 1 });
    expect(res.render).toHaveBeenCalledWith(
      "admin/candidates/index",
      expect.objectContaining({
        candidates: [expect.objectContaining({ applicationCount: 3 })],
      })
    );

    const req2 = makeReq({ query: { status: CANDIDATE_STATUS.ACTIVE, sort: "oldest" } });
    const res2 = makeRes();
    await controller.renderList(req2, res2);
    expect(sort).toHaveBeenCalledWith({ createdAt: 1 });

    const req3 = makeReq({ query: { sort: "name-desc" } });
    await controller.renderList(req3, makeRes());
    expect(sort).toHaveBeenCalledWith({ fullName: -1 });
  });

  test("renderDetail handles missing and found candidate", async () => {
    mockCandidate.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    const res1 = makeRes();
    const req1 = makeReq({ params: { id: VALID_ID } });
    await controller.renderDetail(req1, res1);
    expect(req1.flash).toHaveBeenCalledWith("error", expect.any(String));
    expect(res1.redirect).toHaveBeenCalled();

    mockCandidate.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: VALID_ID, fullName: "Tran B" }),
    });
    mockApplication.find.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
          }),
        }),
      }),
    });
    mockAuditLog.find.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
        }),
      }),
    });
    const res2 = makeRes();
    await controller.renderDetail(makeReq({ params: { id: VALID_ID } }), res2);
    expect(res2.render).toHaveBeenCalledWith("admin/candidates/detail", expect.any(Object));
  });

  test("renderCreate & postCreate cover validation, duplicate email, and success", async () => {
    const resForm = makeRes();
    controller.renderCreate(makeReq(), resForm);
    expect(resForm.render).toHaveBeenCalledWith("admin/candidates/create", expect.any(Object));

    const resInvalid = makeRes();
    await controller.postCreate(makeReq({ body: { fullName: "", email: "" } }), resInvalid);
    expect(resInvalid.status).toHaveBeenCalledWith(400);

    mockCandidate.findOne.mockResolvedValue({ _id: "existing" });
    const resDup = makeRes();
    await controller.postCreate(
      makeReq({ body: { fullName: "Test", email: "dup@test.com" } }),
      resDup
    );
    expect(resDup.status).toHaveBeenCalledWith(400);

    mockCandidate.findOne.mockResolvedValue(null);
    mockCandidate.create.mockResolvedValue({
      _id: VALID_ID,
      fullName: "New User",
      email: "new@test.com",
      status: CANDIDATE_STATUS.ACTIVE,
    });
    const reqOk = makeReq({ body: { fullName: "New User", email: "new@test.com", phone: "0901234567" } });
    const resOk = makeRes();
    await controller.postCreate(reqOk, resOk);
    expect(mockLogAdminAction).toHaveBeenCalled();
    expect(reqOk.flash).toHaveBeenCalledWith("success", expect.any(String));
    expect(resOk.redirect).toHaveBeenCalled();
  });

  test("renderEdit & postEdit handle missing, invalid fullName, and update", async () => {
    mockCandidate.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    const resMissing = makeRes();
    await controller.renderEdit(makeReq({ params: { id: VALID_ID } }), resMissing);
    expect(resMissing.redirect).toHaveBeenCalled();

    mockCandidate.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: VALID_ID, fullName: "Cand" }),
    });
    const resFound = makeRes();
    await controller.renderEdit(makeReq({ params: { id: VALID_ID } }), resFound);
    expect(resFound.render).toHaveBeenCalledWith("admin/candidates/edit", expect.any(Object));

    mockCandidate.findById.mockResolvedValue(null);
    const resPostMissing = makeRes();
    await controller.postEdit(makeReq({ params: { id: VALID_ID } }), resPostMissing);
    expect(resPostMissing.redirect).toHaveBeenCalled();

    const candDoc = {
      _id: VALID_ID,
      fullName: "Old",
      save: jest.fn().mockResolvedValue(true),
      toObject: () => ({ _id: VALID_ID, fullName: "Old" }),
    };
    mockCandidate.findById.mockResolvedValue(candDoc);
    const resBadName = makeRes();
    await controller.postEdit(makeReq({ params: { id: VALID_ID }, body: { fullName: "  " } }), resBadName);
    expect(resBadName.status).toHaveBeenCalledWith(400);

    const resOk = makeRes();
    await controller.postEdit(
      makeReq({ params: { id: VALID_ID }, body: { fullName: "Updated", phone: "099" } }),
      resOk
    );
    expect(candDoc.save).toHaveBeenCalled();
    expect(resOk.redirect).toHaveBeenCalled();
  });

  test("postBan, postUnban, postResetPassword, postSoftDelete, postRestore", async () => {
    // postBan missing reason
    const reqNoReason = makeReq({ params: { id: VALID_ID }, body: { reason: "" } });
    const resNoReason = makeRes();
    await controller.postBan(reqNoReason, resNoReason);
    expect(reqNoReason.flash).toHaveBeenCalledWith("error", expect.any(String));

    // postBan not found
    mockCandidate.findById.mockResolvedValue(null);
    await controller.postBan(makeReq({ params: { id: VALID_ID }, body: { reason: "Spam" } }), makeRes());

    const cand = {
      _id: VALID_ID,
      fullName: "User",
      email: "u@test.com",
      status: CANDIDATE_STATUS.ACTIVE,
      tokenVersion: 0,
      save: jest.fn().mockResolvedValue(true),
    };
    mockCandidate.findById.mockResolvedValue(cand);
    mockCandidate.findOne.mockResolvedValue(cand);

    await controller.postBan(makeReq({ params: { id: VALID_ID }, body: { reason: "Spam" } }), makeRes());
    expect(cand.status).toBe(CANDIDATE_STATUS.BANNED);
    expect(cand.tokenVersion).toBe(1);

    await controller.postUnban(makeReq({ params: { id: VALID_ID } }), makeRes());
    expect(mockCandidate.findOne).toHaveBeenCalledWith({ _id: VALID_ID, deletedAt: null });
    expect(cand.status).toBe(CANDIDATE_STATUS.ACTIVE);

    await controller.postResetPassword(makeReq({ params: { id: VALID_ID } }), makeRes());
    expect(cand.tokenVersion).toBe(2);

    await controller.postSoftDelete(makeReq({ params: { id: VALID_ID } }), makeRes());
    expect(cand.deletedAt).toBeInstanceOf(Date);

    cand.status = CANDIDATE_STATUS.BANNED;
    await controller.postRestore(makeReq({ params: { id: VALID_ID } }), makeRes());
    expect(cand.deletedAt).toBeNull();
    expect(cand.status).toBe(CANDIDATE_STATUS.ACTIVE);
  });

  test("postHardDelete enforces superadmin and cascades deletions", async () => {
    const reqNonSuper = makeReq({
      params: { id: VALID_ID },
      admin: { _id: "a2", role: "moderator" },
    });
    await controller.postHardDelete(reqNonSuper, makeRes());
    expect(reqNonSuper.flash).toHaveBeenCalledWith("error", expect.stringContaining("Superadmin"));

    mockCandidate.findById.mockResolvedValue(null);
    const reqNotFound = makeReq({ params: { id: VALID_ID } });
    await controller.postHardDelete(reqNotFound, makeRes());
    expect(reqNotFound.flash).toHaveBeenCalledWith("error", expect.any(String));

    mockCandidate.findById.mockResolvedValue({
      _id: VALID_ID,
      fullName: "Del User",
      email: "del@test.com",
      avatar: { key: "av.png" },
    });
    mockApplication.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ cv: { key: "cv1.pdf" } }]),
      }),
    });
    mockApplication.deleteMany.mockResolvedValue({});
    mockSavedJob.deleteMany.mockResolvedValue({});
    mockCompanyFollow.deleteMany.mockResolvedValue({});
    mockReview.deleteMany.mockResolvedValue({});
    mockJobAlert.deleteMany.mockResolvedValue({});
    mockNotification.deleteMany.mockResolvedValue({});
    mockEmployer.updateMany.mockResolvedValue({ modifiedCount: 0 });
    mockOtp.deleteMany.mockResolvedValue({});
    mockCandidate.findByIdAndDelete.mockResolvedValue({});

    const reqOk = makeReq({ params: { id: VALID_ID } });
    const resOk = makeRes();
    await controller.postHardDelete(reqOk, resOk);
    expect(mockStorageService.deleteFile).toHaveBeenCalledWith("av.png", "avatars");
    expect(mockStorageService.deleteCV).toHaveBeenCalledWith("cv1.pdf");
    expect(mockEmployer.updateMany).toHaveBeenCalledWith(
      { savedCandidateIds: VALID_ID },
      { $pull: { savedCandidateIds: VALID_ID } }
    );
    expect(mockCandidate.findByIdAndDelete).toHaveBeenCalledWith(VALID_ID);
    expect(resOk.redirect).toHaveBeenCalled();
  });

  test("postBulkAction validates ids and bans multiple candidates", async () => {
    const reqEmpty = makeReq({ body: { action: "ban", ids: ["bad-id"] } });
    await controller.postBulkAction(reqEmpty, makeRes());
    expect(reqEmpty.flash).toHaveBeenCalledWith("error", expect.any(String));

    mockCandidate.updateMany.mockResolvedValue({ modifiedCount: 1 });
    const reqOk = makeReq({ body: { action: "ban", ids: [VALID_ID], reason: "Bot" } });
    const resOk = makeRes();
    await controller.postBulkAction(reqOk, resOk);
    expect(mockCandidate.updateMany).toHaveBeenCalled();
    expect(mockLogAdminAction).toHaveBeenCalled();
    expect(resOk.redirect).toHaveBeenCalled();
  });
});
