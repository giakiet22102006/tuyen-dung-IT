const mockEmployer = {
  exists: jest.fn(),
  findOne: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  updateOne: jest.fn(),
};
const mockOtp = {
  deleteOne: jest.fn(),
};
const mockAuthService = {
  AUTH_COOKIE_OPTIONS: { httpOnly: true, path: "/" },
  hashPassword: jest.fn().mockResolvedValue("hashed-pw"),
  comparePassword: jest.fn(),
  signUserToken: jest.fn().mockReturnValue("signed-jwt"),
};
const mockMailService = {
  sendRegistrationOtpEmail: jest.fn(),
  sendSecurityAlertEmail: jest.fn().mockResolvedValue({ success: true }),
};
const mockOtpService = {
  issueOtp: jest.fn(),
  verifyOtp: jest.fn(),
};
const mockGoogleAuthService = {
  isGoogleConfigured: jest.fn(),
  getGoogleAuthUrl: jest.fn(),
  verifyOAuthState: jest.fn(),
  getCallbackUrl: jest.fn(),
  exchangeCodeForTokens: jest.fn(),
  fetchGoogleUserInfo: jest.fn(),
};

jest.mock("../src/models", () => ({
  Employer: mockEmployer,
  Otp: mockOtp,
}));
jest.mock("../src/services/auth.service", () => mockAuthService);
jest.mock("../src/services/mail.service", () => mockMailService);
jest.mock("../src/services/otp.service", () => mockOtpService);
jest.mock("../src/services/googleAuth.service", () => mockGoogleAuthService);

const controller = require("../src/controllers/employer/employerAuth.controller");
const { EMPLOYER_STATUS } = require("../src/config/constants");

function makeReq(overrides = {}) {
  return {
    query: {},
    body: {},
    cookies: {},
    headers: {},
    ip: "127.0.0.1",
    flash: jest.fn(),
    ...overrides,
  };
}

function makeRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.render = jest.fn().mockReturnValue(res);
  res.redirect = jest.fn().mockReturnValue(res);
  res.cookie = jest.fn().mockReturnValue(res);
  res.clearCookie = jest.fn().mockReturnValue(res);
  return res;
}

describe("employerAuth.controller unit tests", () => {
  let errSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errSpy.mockRestore();
  });

  test("renderSignup & renderLogin (including session conflict cookie)", () => {
    const res1 = makeRes();
    controller.renderSignup(makeReq({ query: { next: "/employer/jobs" } }), res1);
    expect(res1.render).toHaveBeenCalledWith("pages/employer-signup", expect.objectContaining({ next: "/employer/jobs" }));

    const req2 = makeReq({ cookies: { itj_session_conflict: "1" } });
    const res2 = makeRes();
    controller.renderLogin(req2, res2);
    expect(res2.clearCookie).toHaveBeenCalledWith("itj_session_conflict", expect.any(Object));
    expect(req2.flash).toHaveBeenCalledWith("error", expect.any(String));
    expect(res2.render).toHaveBeenCalledWith("pages/employer-login", expect.any(Object));
  });

  test("postSignup handles validation error, team conflict, deleted/verified conflicts, and mail failure", async () => {
    const resInvalid = makeRes();
    await controller.postSignup(makeReq({ body: { email: "bad" } }), resInvalid);
    expect(resInvalid.status).toHaveBeenCalledWith(400);

    mockEmployer.exists.mockResolvedValue(true);
    const resTeam = makeRes();
    await controller.postSignup(
      makeReq({ body: { companyName: "Acme Corp", email: "hr@acme.com", password: "Password123@" } }),
      resTeam
    );
    expect(resTeam.status).toHaveBeenCalledWith(400);

    mockEmployer.exists.mockResolvedValue(false);
    mockEmployer.findOne.mockResolvedValue({ deletedAt: new Date() });
    const resDel = makeRes();
    await controller.postSignup(
      makeReq({ body: { companyName: "Acme Corp", email: "hr@acme.com", password: "Password123@" } }),
      resDel
    );
    expect(resDel.status).toHaveBeenCalledWith(400);

    mockEmployer.findOne.mockResolvedValue({ isEmailVerified: false });
    mockOtpService.issueOtp.mockResolvedValue({ otpCode: "123456", record: { _id: "o1" } });
    mockMailService.sendRegistrationOtpEmail.mockRejectedValue(new Error("SMTP down"));
    mockOtp.deleteOne.mockResolvedValue({});
    const resMailFail = makeRes();
    await controller.postSignup(
      makeReq({ body: { companyName: "Acme Corp", email: "hr@acme.com", password: "Password123@" } }),
      resMailFail
    );
    expect(resMailFail.status).toHaveBeenCalledWith(503);
  });

  test("renderVerifyRegistration, postVerifyRegistration, and postResendRegistrationOtp", async () => {
    const resNoEmail = makeRes();
    controller.renderVerifyRegistration(makeReq(), resNoEmail);
    expect(resNoEmail.redirect).toHaveBeenCalledWith("/employer/signup");

    const resBadOtp = makeRes();
    await controller.postVerifyRegistration(makeReq({ body: { email: "a@b.com", otp: "12" } }), resBadOtp);
    expect(resBadOtp.status).toHaveBeenCalledWith(400);

    mockOtpService.verifyOtp.mockResolvedValue({ ok: false, reason: "expired_or_exhausted" });
    const resExpired = makeRes();
    await controller.postVerifyRegistration(makeReq({ body: { email: "a@b.com", otp: "123456" } }), resExpired);
    expect(resExpired.status).toHaveBeenCalledWith(400);

    mockOtpService.verifyOtp.mockResolvedValue({ ok: true });
    mockEmployer.findOne.mockResolvedValue(null);
    const resMissingEmp = makeRes();
    await controller.postVerifyRegistration(makeReq({ body: { email: "a@b.com", otp: "123456" } }), resMissingEmp);
    expect(resMissingEmp.redirect).toHaveBeenCalledWith("/employer/signup");

    const empDoc = { _id: "e1", isEmailVerified: false, tokenVersion: 0, save: jest.fn().mockResolvedValue(true) };
    mockEmployer.findOne.mockResolvedValue(empDoc);
    const resVerified = makeRes();
    await controller.postVerifyRegistration(makeReq({ body: { email: "a@b.com", otp: "123456" } }), resVerified);
    expect(empDoc.isEmailVerified).toBe(true);
    expect(resVerified.cookie).toHaveBeenCalledWith("itj_token", "signed-jwt", expect.any(Object));
    expect(resVerified.redirect).toHaveBeenCalledWith("/employer/company-profile");

    // Resend OTP when already verified (uniform anti-enumeration redirect, no OTP issued)
    mockEmployer.findOne.mockResolvedValue({ isEmailVerified: true });
    const resAlready = makeRes();
    await controller.postResendRegistrationOtp(makeReq({ body: { email: "a@b.com" } }), resAlready);
    expect(resAlready.redirect).toHaveBeenCalledWith("/employer/verify-registration?email=a%40b.com");
  });

  test("postLogin handles banned, unverified, teamMember login, and postLogout", async () => {
    mockEmployer.findOne.mockReturnValue({
      select: jest.fn().mockResolvedValue({ status: EMPLOYER_STATUS.BANNED, banReason: "Violate", password: "hash" }),
    });
    mockAuthService.comparePassword.mockResolvedValueOnce(true);
    const resBanned = makeRes();
    await controller.postLogin(makeReq({ body: { email: "a@b.com", password: "Password123@" } }), resBanned);
    expect(resBanned.status).toHaveBeenCalledWith(403);

    mockEmployer.findOne.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: false,
        email: "a@b.com",
        password: "hash",
      }),
    });
    mockAuthService.comparePassword.mockResolvedValueOnce(true);
    const resUnverified = makeRes();
    await controller.postLogin(makeReq({ body: { email: "a@b.com", password: "Password123@" } }), resUnverified);
    expect(resUnverified.status).toHaveBeenCalledWith(403);

    // Team member login
    const memberObj = {
      _id: "m1",
      email: "member@b.com",
      fullName: "Recruiter",
      role: "recruiter",
      password: "hash",
      tokenVersion: 1,
    };
    const companyObj = {
      _id: "e1",
      status: EMPLOYER_STATUS.ACTIVE,
      isEmailVerified: true,
      teamMembers: [memberObj],
      save: jest.fn().mockResolvedValue(true),
    };
    mockEmployer.findOne
      .mockReturnValueOnce({ select: jest.fn().mockResolvedValue(null) })
      .mockReturnValueOnce({ select: jest.fn().mockResolvedValue(companyObj) });
    mockAuthService.comparePassword.mockResolvedValue(true);

    const resMember = makeRes();
    await controller.postLogin(makeReq({ body: { email: "member@b.com", password: "Password123@" } }), resMember);
    expect(resMember.cookie).toHaveBeenCalled();
    expect(resMember.redirect).toHaveBeenCalledWith("/employer/company-profile");

    // Logout for team member
    mockEmployer.updateOne.mockResolvedValue({});
    const resLogout = makeRes();
    await controller.postLogout(
      makeReq({ role: "employer", user: { _id: "e1", currentMember: { _id: "m1" } } }),
      resLogout
    );
    expect(resLogout.clearCookie).toHaveBeenCalledWith("itj_token", expect.any(Object));
    expect(resLogout.redirect).toHaveBeenCalledWith("/");
  });

  test("renderChangePassword & postChangePassword for Google no-password user and teamMember", async () => {
    const resForm = makeRes();
    controller.renderChangePassword(makeReq({ user: { authProvider: "google" } }), resForm);
    expect(resForm.render).toHaveBeenCalledWith(
      "pages/change-password",
      expect.objectContaining({ isGoogleNoPassword: true })
    );

    const googleEmp = {
      _id: "e1",
      authProvider: "google",
      tokenVersion: 0,
      save: jest.fn().mockResolvedValue(true),
    };
    mockEmployer.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(googleEmp) });
    const resGooglePw = makeRes();
    await controller.postChangePassword(
      makeReq({
        user: { _id: "e1", authProvider: "google" },
        body: { newPassword: "NewPassword123@", confirmPassword: "NewPassword123@" },
      }),
      resGooglePw
    );
    expect(googleEmp.authProvider).toBe("local");
    expect(resGooglePw.redirect).toHaveBeenCalledWith("/employer/company-profile");
  });

  test("redirectToGoogle & handleGoogleCallback cover unconfigured, invalid state, unverified email, and new user", async () => {
    mockGoogleAuthService.isGoogleConfigured.mockReturnValue(false);
    const resNoGoogle = makeRes();
    controller.redirectToGoogle(makeReq(), resNoGoogle);
    expect(resNoGoogle.redirect).toHaveBeenCalledWith("/employer/login");

    mockGoogleAuthService.isGoogleConfigured.mockReturnValue(true);
    mockGoogleAuthService.getGoogleAuthUrl.mockReturnValue("https://accounts.google.com/o/oauth2/auth");
    const resGo = makeRes();
    controller.redirectToGoogle(makeReq({ query: { next: "/employer/jobs" } }), resGo);
    expect(resGo.redirect).toHaveBeenCalledWith("https://accounts.google.com/o/oauth2/auth");

    mockGoogleAuthService.verifyOAuthState.mockReturnValue({ valid: false });
    const resBadState = makeRes();
    await controller.handleGoogleCallback(makeReq({ query: { code: "c", state: "s" } }), resBadState);
    expect(resBadState.redirect).toHaveBeenCalledWith("/employer/login");

    mockGoogleAuthService.verifyOAuthState.mockReturnValue({ valid: true, next: "/employer/company-profile" });
    mockGoogleAuthService.getCallbackUrl.mockReturnValue("http://localhost/cb");
    mockGoogleAuthService.exchangeCodeForTokens.mockResolvedValue({ access_token: "tok" });
    mockGoogleAuthService.fetchGoogleUserInfo.mockResolvedValue({
      sub: "g1",
      email: "newco@gmail.com",
      email_verified: true,
      name: "NewCo",
      picture: "https://img",
    });
    const existingEmp = {
      _id: "e-existing",
      email: "existing@gmail.com",
      companyName: "ExistingCo",
      status: EMPLOYER_STATUS.ACTIVE,
      tokenVersion: 1,
      save: jest.fn().mockResolvedValue(true),
    };
    mockEmployer.findOne.mockResolvedValue(existingEmp);

    const resExistingGoogle = makeRes();
    await controller.handleGoogleCallback(makeReq({ query: { code: "c", state: "s" } }), resExistingGoogle);
    expect(existingEmp.save).toHaveBeenCalled();
    expect(resExistingGoogle.cookie).toHaveBeenCalled();
    expect(resExistingGoogle.redirect).toHaveBeenCalledWith("/employer/company-profile");

    // Regression test: first-time Google OAuth employer signup must generate a random password via Node crypto
    mockEmployer.findOne.mockResolvedValue(null);
    mockEmployer.create.mockResolvedValueOnce({
      _id: "e-new-google",
      email: "newco@gmail.com",
      companyName: "Công ty NewCo",
      authProvider: "google",
      lastLoginAt: new Date(),
    });
    const resNewGoogle = makeRes();
    await controller.handleGoogleCallback(makeReq({ query: { code: "c", state: "s" } }), resNewGoogle);
    expect(mockAuthService.hashPassword).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f]{64}$/));
    expect(mockEmployer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "newco@gmail.com",
        googleId: "g1",
        authProvider: "google",
        isEmailVerified: true,
      })
    );
    expect(resNewGoogle.cookie).toHaveBeenCalledWith("itj_token", "signed-jwt", expect.any(Object));
    expect(resNewGoogle.redirect).toHaveBeenCalledWith("/employer/company-profile");
  });
});
