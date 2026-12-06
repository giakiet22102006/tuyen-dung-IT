// tests/wave3_candidate_ai.test.js
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const pdfParse = require("pdf-parse");

const app = require("../src/app");
const {
  Candidate,
  Employer,
  Job,
  Application,
  JobAlert,
  SavedJob,
  CompanyFollow,
  Notification,
} = require("../src/models");
const {
  CANDIDATE_STATUS,
  EMPLOYER_STATUS,
  JOB_MODERATION,
  APPLICATION_STATUS,
} = require("../src/config/constants");
const { hashPassword } = require("../src/services/auth.service");
const aiService = require("../src/services/ai.service");
const storageService = require("../src/services/storage.service");
const { generateItProfilePdf } = require("../src/services/pdfGenerator.service");
const { computeItProfileCompleteness } = require("../src/controllers/candidate/candidateProfile.controller");

let mongoServer;
jest.setTimeout(40000);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await Promise.all([
    Candidate.deleteMany({}),
    Employer.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
    JobAlert.deleteMany({}),
    SavedJob.deleteMany({}),
    CompanyFollow.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

function mergeCookies(oldCookies = [], newCookies = []) {
  const map = new Map();
  [...oldCookies, ...newCookies].forEach((c) => {
    const name = c.split("=")[0].trim();
    map.set(name, c);
  });
  return Array.from(map.values());
}

async function getCsrfAndCookies(url, existingCookies = []) {
  const req = request(app).get(url);
  if (existingCookies.length) req.set("Cookie", existingCookies);
  const res = await req;
  const merged = mergeCookies(existingCookies, res.headers["set-cookie"] || []);
  const csrfMatch =
    res.text.match(/name="_csrf"\s+value="([^"]+)"/) ||
    res.text.match(/<meta[^>]+name="csrf-token"[^>]+content="([^"]+)"/);
  return { cookies: merged, csrfToken: csrfMatch ? csrfMatch[1] : "", res };
}

async function createAndLoginCandidate(overrides = {}) {
  const rawPassword = overrides.rawPassword || "Password123";
  const passwordHash = await hashPassword(rawPassword);
  const cand = await Candidate.create({
    fullName: overrides.fullName || "Nguyễn Minh Tuấn",
    email: overrides.email || `wave3.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@test.com`,
    password: passwordHash,
    phone: overrides.phone || "0912345678",
    authProvider: overrides.authProvider || "local",
    googleId: overrides.googleId || null,
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    avatar: overrides.avatar || { url: "", key: "" },
    defaultCv: overrides.defaultCv || { key: "", originalName: "", size: 0, uploadedAt: null },
    itProfile: overrides.itProfile || {},
  });

  const init = await getCsrfAndCookies("/candidate/login");
  const loginRes = await request(app)
    .post("/candidate/login")
    .set("Cookie", init.cookies)
    .type("form")
    .send({ email: cand.email, password: rawPassword, _csrf: init.csrfToken });
  const cookies = mergeCookies(init.cookies, loginRes.headers["set-cookie"] || []);
  return { candidate: cand, cookies };
}

async function createEmployerAndJob(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  const suffix = Math.random().toString(36).slice(2, 7);
  const employer = await Employer.create({
    companyName: overrides.companyName || "Wave3 Tech JSC",
    slug: `wave3-tech-${suffix}`,
    email: `hr.${suffix}@wave3.test`,
    password: passwordHash,
    city: "ho-chi-minh",
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    savedCandidateIds: overrides.savedCandidateIds || [],
  });

  const job = await Job.create({
    employerId: employer._id,
    title: overrides.jobTitle || "Senior NodeJS Backend Engineer",
    slug: `senior-nodejs-${suffix}`,
    salaryMin: 2000,
    salaryMax: 3500,
    position: "senior",
    workingForm: "flexible",
    city: "ho-chi-minh",
    address: "District 1, HCMC",
    description: "<p>Build scalable microservices with NodeJS, TypeScript, MongoDB, Docker.</p>",
    skills: [{ name: "NodeJS", slug: "nodejs" }, { name: "MongoDB", slug: "mongodb" }],
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    isDraft: false,
  });

  return { employer, job };
}

describe("Wave 3 — 1. Full Job Alert Management UI", () => {
  test("creates a new job alert from /candidate/job-alerts and switches frequency with ownership check", async () => {
    const { candidate, cookies } = await createAndLoginCandidate();
    const { cookies: otherCookies } = await createAndLoginCandidate();

    const page = await getCsrfAndCookies("/candidate/job-alerts", cookies);
    expect(page.res.status).toBe(200);
    expect(page.res.text).toContain("Tạo thông báo việc làm mới");

    const createRes = await request(app)
      .post("/candidate/job-alerts")
      .set("Cookie", page.cookies)
      .type("form")
      .send({
        _csrf: page.csrfToken,
        keyword: "NodeJS",
        city: "ho-chi-minh",
        position: "senior",
        frequency: "daily",
      });
    expect(createRes.status).toBe(302);
    expect(createRes.headers.location).toBe("/candidate/job-alerts");

    const alert = await JobAlert.findOne({ candidateId: candidate._id, keyword: "NodeJS" }).lean();
    expect(alert).toBeTruthy();
    expect(alert.city).toBe("ho-chi-minh");
    expect(alert.position).toBe("senior");
    expect(alert.frequency).toBe("daily");

    // Switch frequency to weekly
    const freqPage = await getCsrfAndCookies("/candidate/job-alerts", cookies);
    const freqRes = await request(app)
      .post(`/candidate/job-alerts/${alert._id}/frequency`)
      .set("Cookie", freqPage.cookies)
      .set("Accept", "application/json")
      .send({ _csrf: freqPage.csrfToken, frequency: "weekly" });
    expect(freqRes.status).toBe(200);
    expect(freqRes.body.success).toBe(true);
    expect(freqRes.body.frequency).toBe("weekly");

    const updated = await JobAlert.findById(alert._id).lean();
    expect(updated.frequency).toBe("weekly");

    // Invalid frequency rejected
    const invalidRes = await request(app)
      .post(`/candidate/job-alerts/${alert._id}/frequency`)
      .set("Cookie", freqPage.cookies)
      .set("Accept", "application/json")
      .send({ _csrf: freqPage.csrfToken, frequency: "hourly" });
    expect(invalidRes.status).toBe(400);

    // Non-owner cannot change frequency
    const otherPage = await getCsrfAndCookies("/candidate/job-alerts", otherCookies);
    const hijackRes = await request(app)
      .post(`/candidate/job-alerts/${alert._id}/frequency`)
      .set("Cookie", otherPage.cookies)
      .set("Accept", "application/json")
      .send({ _csrf: otherPage.csrfToken, frequency: "instant" });
    expect(hijackRes.status).toBe(404);
  });
});

describe("Wave 3 — 2. AI CV Match (3 sources: upload, default_cv, it_profile)", () => {
  test("rejects guest for default_cv and it_profile with 401", async () => {
    const { job } = await createEmployerAndJob();
    const guestPage = await getCsrfAndCookies(`/jobs/${job.slug}`);

    const resDefault = await request(app)
      .post("/api/ai/match-cv")
      .set("Cookie", guestPage.cookies)
      .set("x-csrf-token", guestPage.csrfToken)
      .send({ jobId: String(job._id), cvSource: "default_cv" });
    expect(resDefault.status).toBe(401);
    expect(resDefault.body.success).toBe(false);

    const resProfile = await request(app)
      .post("/api/ai/match-cv")
      .set("Cookie", guestPage.cookies)
      .set("x-csrf-token", guestPage.csrfToken)
      .send({ jobId: String(job._id), cvSource: "it_profile" });
    expect(resProfile.status).toBe(401);
    expect(resProfile.body.success).toBe(false);
  });

  test("matches CV from saved default_cv and rejects when candidate has no default CV", async () => {
    const { job } = await createEmployerAndJob();
    const { candidate, cookies } = await createAndLoginCandidate({
      defaultCv: { key: "saved-cv-key.pdf", originalName: "Tuan_CV.pdf", size: 2048, uploadedAt: new Date() },
    });

    const page = await getCsrfAndCookies(`/jobs/${job.slug}`, cookies);
    expect(page.res.text).toContain("aiSourceDefaultCv");
    expect(page.res.text).toContain("aiSourceItProfile");

    jest.spyOn(storageService, "ensureCVBuffer").mockResolvedValue(Buffer.from("%PDF-1.4 fake"));
    jest
      .spyOn(aiService, "extractTextFromPdf")
      .mockResolvedValue("Senior NodeJS Developer with 5 years experience in MongoDB, Docker, Express.");
    const matchSpy = jest.spyOn(aiService, "matchCvWithJob").mockResolvedValue({
      matchScore: 88,
      summary: "Phù hợp rất tốt",
      matchedSkills: ["NodeJS", "MongoDB"],
      missingSkills: ["Kubernetes"],
      advice: ["Bổ sung kinh nghiệm K8s"],
    });

    const res = await request(app)
      .post("/api/ai/match-cv")
      .set("Cookie", page.cookies)
      .set("x-csrf-token", page.csrfToken)
      .send({ jobId: String(job._id), cvSource: "default_cv" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.matchScore).toBe(88);
    expect(matchSpy).toHaveBeenCalledTimes(1);

    // Clear defaultCv -> 400
    await Candidate.updateOne({ _id: candidate._id }, { $set: { "defaultCv.key": "" } });
    const missingRes = await request(app)
      .post("/api/ai/match-cv")
      .set("Cookie", page.cookies)
      .set("x-csrf-token", page.csrfToken)
      .send({ jobId: String(job._id), cvSource: "default_cv" });
    expect(missingRes.status).toBe(400);
  });

  test("matches CV from structured it_profile and rejects empty IT profile", async () => {
    const { job } = await createEmployerAndJob();
    const { cookies: emptyCookies } = await createAndLoginCandidate({ itProfile: {} });
    const emptyPage = await getCsrfAndCookies(`/jobs/${job.slug}`, emptyCookies);

    const emptyRes = await request(app)
      .post("/api/ai/match-cv")
      .set("Cookie", emptyPage.cookies)
      .set("x-csrf-token", emptyPage.csrfToken)
      .send({ jobId: String(job._id), cvSource: "it_profile" });
    expect(emptyRes.status).toBe(400);

    const { cookies } = await createAndLoginCandidate({
      itProfile: {
        title: "Senior NodeJS Developer",
        level: "senior",
        yearsOfExperience: 5,
        bio: "Backend engineer passionate about distributed systems and cloud infrastructure.",
        skills: ["NodeJS", "MongoDB", "Docker"],
        languages: [{ name: "Tiếng Anh", level: "IELTS 7.5" }],
        preferredWorkingForm: "remote",
        noticePeriod: "2_weeks",
        workExperience: [{ company: "TechCorp", position: "Backend Lead", startDate: "01/2022", isCurrent: true }],
      },
    });
    const page = await getCsrfAndCookies(`/jobs/${job.slug}`, cookies);

    const matchSpy = jest.spyOn(aiService, "matchCvWithJob").mockResolvedValue({
      matchScore: 92,
      summary: "Hồ sơ IT Profile rất khớp",
      matchedSkills: ["NodeJS", "MongoDB"],
      missingSkills: [],
      advice: [],
    });

    const res = await request(app)
      .post("/api/ai/match-cv")
      .set("Cookie", page.cookies)
      .set("x-csrf-token", page.csrfToken)
      .send({ jobId: String(job._id), cvSource: "it_profile" });

    expect(res.status).toBe(200);
    expect(res.body.data.matchScore).toBe(92);
    const serializedArg = matchSpy.mock.calls[0][0];
    expect(serializedArg).toContain("Senior NodeJS Developer");
    expect(serializedArg).toContain("IELTS 7.5");
    expect(serializedArg).toContain("NodeJS, MongoDB, Docker");
  });
});

describe("Wave 3 — 3. Applied Jobs Status Filters & Offer Response", () => {
  test("computes status counts in ONE aggregate query and filters by status tab", async () => {
    const { candidate, cookies } = await createAndLoginCandidate();
    const { employer, job } = await createEmployerAndJob();
    const { job: job2 } = await createEmployerAndJob({ jobTitle: "Frontend React Dev" });
    const { job: job3 } = await createEmployerAndJob({ jobTitle: "DevOps Engineer" });

    await Application.create([
      {
        jobId: job._id,
        employerId: employer._id,
        candidateId: candidate._id,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: "0912345678",
        cv: { key: "cv1.pdf", originalName: "cv1.pdf" },
        status: APPLICATION_STATUS.PENDING,
      },
      {
        jobId: job2._id,
        employerId: employer._id,
        candidateId: candidate._id,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: "0912345678",
        cv: { key: "cv2.pdf", originalName: "cv2.pdf" },
        status: APPLICATION_STATUS.APPROVED,
      },
      {
        jobId: job3._id,
        employerId: employer._id,
        candidateId: candidate._id,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: "0912345678",
        cv: { key: "cv3.pdf", originalName: "cv3.pdf" },
        status: APPLICATION_STATUS.OFFERED,
      },
    ]);

    const aggSpy = jest.spyOn(Application, "aggregate");
    const res = await request(app).get("/candidate/applied-jobs?status=reviewing").set("Cookie", cookies);

    expect(res.status).toBe(200);
    expect(aggSpy).toHaveBeenCalledTimes(1);
    expect(res.text).toContain("Frontend React Dev");
    expect(res.text).not.toContain("Senior NodeJS Backend Engineer");
    expect(res.text).toContain("Đề nghị (Offer)");
  });

  test("postRespondOffer accept & decline execute atomic findOneAndUpdate and notify employer", async () => {
    const { candidate, cookies } = await createAndLoginCandidate();
    const { employer } = await createEmployerAndJob();
    const fakeAppId = new mongoose.Types.ObjectId();

    const page = await getCsrfAndCookies("/candidate/applied-jobs", cookies);

    // 1. Accept offer
    const acceptSpy = jest.spyOn(Application, "findOneAndUpdate").mockResolvedValue({
      _id: fakeAppId,
      employerId: employer._id,
      candidateId: candidate._id,
      fullName: candidate.fullName,
      status: APPLICATION_STATUS.HIRED,
    });

    const acceptRes = await request(app)
      .post(`/candidate/applied-jobs/${fakeAppId}/respond-offer`)
      .set("Cookie", page.cookies)
      .type("form")
      .send({ _csrf: page.csrfToken, decision: "accept", candidateNote: "Em đồng ý nhận việc!" });

    expect(acceptRes.status).toBe(302);
    expect(acceptSpy).toHaveBeenCalledTimes(1);
    const [acceptFilter, acceptUpdate] = acceptSpy.mock.calls[0];
    expect(acceptFilter).toMatchObject({
      _id: String(fakeAppId),
      status: APPLICATION_STATUS.OFFERED,
      "offerDetails.candidateResponse": { $in: ["", null] },
    });
    expect(acceptUpdate.$set).toMatchObject({
      status: APPLICATION_STATUS.HIRED,
      "offerDetails.candidateResponse": "accepted",
      "offerDetails.candidateNote": "Em đồng ý nhận việc!",
    });
    expect(acceptUpdate.$push.statusHistory).toMatchObject({
      fromStatus: APPLICATION_STATUS.OFFERED,
      toStatus: APPLICATION_STATUS.HIRED,
      actorRole: "candidate",
    });

    const notifsAfterAccept = await Notification.find({ recipientId: employer._id, recipientType: "employer" }).lean();
    expect(notifsAfterAccept.length).toBe(1);
    expect(notifsAfterAccept[0].title).toContain("CHẤP NHẬN");

    // 2. Decline offer
    acceptSpy.mockResolvedValueOnce({
      _id: fakeAppId,
      employerId: employer._id,
      candidateId: candidate._id,
      fullName: candidate.fullName,
      status: APPLICATION_STATUS.REJECTED,
    });

    const declineRes = await request(app)
      .post(`/candidate/applied-jobs/${fakeAppId}/respond-offer`)
      .set("Cookie", page.cookies)
      .type("form")
      .send({ _csrf: page.csrfToken, decision: "decline", candidateNote: "Em chọn hướng khác." });

    expect(declineRes.status).toBe(302);
    const [, declineUpdate] = acceptSpy.mock.calls[1];
    expect(declineUpdate.$set).toMatchObject({
      status: APPLICATION_STATUS.REJECTED,
      "offerDetails.candidateResponse": "declined",
    });
    expect(declineUpdate.$push.statusHistory.toStatus).toBe(APPLICATION_STATUS.REJECTED);

    const notifsAfterDecline = await Notification.find({ recipientId: employer._id, recipientType: "employer" })
      .sort({ createdAt: 1 })
      .lean();
    expect(notifsAfterDecline.length).toBe(2);
    expect(notifsAfterDecline.some((n) => n.title.includes("TỪ CHỐI"))).toBe(true);
  });

  test("renders distinct 'HR đã hủy lịch' badge and cancelReason when employer cancels interview", async () => {
    const { candidate, cookies } = await createAndLoginCandidate();
    const { employer, job } = await createEmployerAndJob({ jobTitle: "Cancelled Interview Role" });

    await Application.create({
      jobId: job._id,
      employerId: employer._id,
      candidateId: candidate._id,
      fullName: candidate.fullName,
      email: candidate.email,
      phone: "0912345678",
      cv: { key: "cv-cancel.pdf", originalName: "cv-cancel.pdf" },
      status: APPLICATION_STATUS.INTERVIEWING,
      interviewSchedule: {
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        durationMinutes: 60,
        locationType: "online",
        meetingLink: "https://meet.google.com/cancelled-room",
        status: "cancelled",
        cancelReason: "Thay đổi lịch nội bộ của Tech Lead",
      },
    });

    const res = await request(app).get("/candidate/applied-jobs").set("Cookie", cookies);
    expect(res.status).toBe(200);
    expect(res.text).toContain("✕ HR đã hủy lịch");
    expect(res.text).toContain("Thay đổi lịch nội bộ của Tech Lead");
    expect(res.text).not.toContain("✕ Đã từ chối");
    expect(res.text).not.toContain("https://meet.google.com/cancelled-room");
  });
});

describe("Wave 3 — 4. ND 13/2023 Data Export & Self-Service Account Deletion", () => {
  test("exports candidate personal data JSON and strictly strips secrets", async () => {
    const { candidate, cookies } = await createAndLoginCandidate({
      googleId: "google-secret-sub-123",
      itProfile: { title: "Fullstack Dev", skills: ["React", "NodeJS"] },
    });
    const { employer, job } = await createEmployerAndJob();

    await Promise.all([
      SavedJob.create({ candidateId: candidate._id, jobId: job._id }),
      CompanyFollow.create({ candidateId: candidate._id, employerId: employer._id }),
      JobAlert.create({ email: candidate.email, candidateId: candidate._id, keyword: "React" }),
    ]);

    const res = await request(app).get("/candidate/profile/export-data").set("Cookie", cookies);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain('attachment; filename="vn-itjobs-my-data.json"');
    expect(res.body.profile.email).toBe(candidate.email);
    expect(res.body.profile.password).toBeUndefined();
    expect(res.body.profile.tokenVersion).toBeUndefined();
    expect(res.body.profile.googleId).toBeUndefined();
    expect(res.body.savedJobs).toHaveLength(1);
    expect(res.body.followedCompanies).toHaveLength(1);
    expect(res.body.jobAlerts).toHaveLength(1);
    expect(res.body.jobAlerts[0].unsubscribeToken).toBeUndefined();
  });

  test("deletes local candidate account with valid password, cleans up files/records, and anonymizes", async () => {
    const { candidate, cookies } = await createAndLoginCandidate({
      avatar: { url: "/uploads/avatars/a.png", key: "a.png" },
      defaultCv: { key: "default-cv-1.pdf", originalName: "cv.pdf", size: 1000, uploadedAt: new Date() },
    });
    const { employer, job } = await createEmployerAndJob({ savedCandidateIds: [candidate._id] });

    await Promise.all([
      SavedJob.create({ candidateId: candidate._id, jobId: job._id }),
      CompanyFollow.create({ candidateId: candidate._id, employerId: employer._id }),
      JobAlert.create({ email: candidate.email, candidateId: candidate._id, keyword: "Go" }),
      Notification.create({
        recipientId: candidate._id,
        recipientType: "candidate",
        title: "Welcome",
        message: "Hello",
      }),
    ]);

    const deleteFileSpy = jest.spyOn(storageService, "deleteFile").mockResolvedValue(true);
    const deleteCvSpy = jest.spyOn(storageService, "deleteCV").mockResolvedValue(true);

    const page = await getCsrfAndCookies("/candidate/profile", cookies);
    expect(page.res.text).toContain("NĐ 13/2023");

    // Wrong password rejected
    const wrongRes = await request(app)
      .post("/candidate/profile/delete-account")
      .set("Cookie", page.cookies)
      .type("form")
      .send({ _csrf: page.csrfToken, password: "WrongPassword" });
    expect(wrongRes.status).toBe(302);
    expect(wrongRes.headers.location).toBe("/candidate/profile");

    // Valid password deletes & anonymizes
    const okRes = await request(app)
      .post("/candidate/profile/delete-account")
      .set("Cookie", page.cookies)
      .type("form")
      .send({ _csrf: page.csrfToken, password: "Password123" });
    expect(okRes.status).toBe(302);
    expect(okRes.headers.location).toBe("/");

    expect(deleteFileSpy).toHaveBeenCalledWith("a.png", "avatars");
    expect(deleteCvSpy).toHaveBeenCalledWith("default-cv-1.pdf");

    const anon = await Candidate.findById(candidate._id).lean();
    expect(anon.deletedAt).toBeTruthy();
    expect(anon.email).toBe(`deleted_${candidate._id}@anonymized.local`);
    expect(anon.fullName).toBe("Tài khoản đã xóa");
    expect(anon.phone).toBe("");
    // Login incremented tokenVersion 0 -> 1; delete-account increments 1 -> 2
    expect(anon.tokenVersion).toBe(2);

    const [savedCount, followCount, alertCount, notifCount, empAfter] = await Promise.all([
      SavedJob.countDocuments({ candidateId: candidate._id }),
      CompanyFollow.countDocuments({ candidateId: candidate._id }),
      JobAlert.countDocuments({ candidateId: candidate._id }),
      Notification.countDocuments({ recipientId: candidate._id, recipientType: "candidate" }),
      Employer.findById(employer._id).lean(),
    ]);
    expect(savedCount).toBe(0);
    expect(followCount).toBe(0);
    expect(alertCount).toBe(0);
    expect(notifCount).toBe(0);
    expect(empAfter.savedCandidateIds.map(String)).not.toContain(String(candidate._id));
  });

  test("deletes Google OAuth candidate account only with exact XOA TAI KHOAN confirmation", async () => {
    const { candidate, cookies } = await createAndLoginCandidate({
      authProvider: "google",
      googleId: "google-sub-999",
    });

    const page = await getCsrfAndCookies("/candidate/profile", cookies);
    expect(page.res.text).toContain("XOA TAI KHOAN");

    const badRes = await request(app)
      .post("/candidate/profile/delete-account")
      .set("Cookie", page.cookies)
      .type("form")
      .send({ _csrf: page.csrfToken, confirmText: "wrong text" });
    expect(badRes.status).toBe(302);
    expect(badRes.headers.location).toBe("/candidate/profile");

    const okRes = await request(app)
      .post("/candidate/profile/delete-account")
      .set("Cookie", page.cookies)
      .type("form")
      .send({ _csrf: page.csrfToken, confirmText: "XOA TAI KHOAN" });
    expect(okRes.status).toBe(302);
    expect(okRes.headers.location).toBe("/");

    const anon = await Candidate.findById(candidate._id).lean();
    expect(anon.deletedAt).toBeTruthy();
    expect(anon.email).toBe(`deleted_${candidate._id}@anonymized.local`);
  });
});

describe("Wave 3 — 5. Enhanced IT Profile, Completeness % & PDFKit Export", () => {
  test("computeItProfileCompleteness calculates 0% to 100% accurately", () => {
    const empty = computeItProfileCompleteness({ itProfile: {} });
    expect(empty.score).toBe(0);
    expect(empty.missingItems.length).toBe(10);

    const full = computeItProfileCompleteness({
      itProfile: {
        title: "Senior Backend Engineer",
        skills: ["NodeJS", "PostgreSQL"],
        bio: "Kỹ sư phần mềm có 6 năm kinh nghiệm xây dựng hệ thống phân tán hiệu năng cao.",
        workExperience: [{ company: "VNG", position: "Senior Dev" }],
        projects: [{ name: "Payment Gateway" }],
        education: [{ school: "ĐH Bách Khoa" }],
        languages: [{ name: "Tiếng Anh", level: "IELTS 7.0" }],
        githubUrl: "https://github.com/dev",
        preferredWorkingForm: "remote",
        noticePeriod: "2_weeks",
      },
    });
    expect(full.score).toBe(100);
    expect(full.missingItems).toEqual([]);
  });

  test("saves languages, preferredWorkingForm, noticePeriod & preserves workExperience dates, and renders in PDF", async () => {
    const { candidate, cookies } = await createAndLoginCandidate();
    const page = await getCsrfAndCookies("/candidate/it-profile", cookies);
    expect(page.res.status).toBe(200);
    expect(page.res.text).toContain("Mức độ hoàn thiện hồ sơ IT Profile");

    const saveRes = await request(app)
      .post("/candidate/it-profile")
      .set("Cookie", page.cookies)
      .type("form")
      .send({
        _csrf: page.csrfToken,
        title: "Backend Architect",
        level: "senior",
        yearsOfExperience: "6",
        skills: "NodeJS, TypeScript, Docker",
        bio: "Chuyên sâu về hệ thống phân tán, tối ưu hiệu năng cơ sở dữ liệu và bảo mật ứng dụng.",
        preferredCity: "ho-chi-minh",
        preferredWorkingForm: "remote",
        noticePeriod: "2_weeks",
        openToWork: "true",
        workExperience: JSON.stringify([
          {
            company: "FPT Software",
            position: "Tech Lead",
            startDate: "01/2021",
            endDate: "",
            isCurrent: true,
            description: "Lead backend squad.",
          },
        ]),
        languages: JSON.stringify([
          { name: "Tiếng Anh", level: "IELTS 7.0" },
          { name: "Tiếng Nhật", level: "JLPT N2" },
        ]),
      });

    expect(saveRes.status).toBe(302);
    expect(saveRes.headers.location).toBe("/candidate/it-profile");

    const updated = await Candidate.findById(candidate._id).lean();
    expect(updated.itProfile.preferredWorkingForm).toBe("remote");
    expect(updated.itProfile.noticePeriod).toBe("2_weeks");
    expect(updated.itProfile.languages).toHaveLength(2);
    expect(updated.itProfile.languages[0]).toMatchObject({ name: "Tiếng Anh", level: "IELTS 7.0" });
    expect(updated.itProfile.workExperience[0]).toMatchObject({
      company: "FPT Software",
      startDate: "01/2021",
      endDate: "",
      isCurrent: true,
    });

    // Generate PDF and verify new sections appear cleanly
    const pdfBuf = await generateItProfilePdf(updated);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    const parsedPdf = await pdfParse(pdfBuf);
    expect(parsedPdf.text).toContain("IELTS 7.0");
    expect(parsedPdf.text).toContain("JLPT N2");
    expect(parsedPdf.text).toMatch(/Sau 2 tuần|Sau 2 tuan/i);
    expect(parsedPdf.text).toMatch(/Từ xa|Tu xa/i);
  });
});
