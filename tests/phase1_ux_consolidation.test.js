// tests/phase1_ux_consolidation.test.js
jest.mock("../src/services/mail.service", () => ({
  sendInterviewInvitationEmail: jest.fn().mockResolvedValue({ success: true }),
  sendRejectionEmail: jest.fn().mockResolvedValue({ success: true }),
  sendOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendJobAlertEmail: jest.fn().mockResolvedValue({ success: true }),
}));

const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const app = require("../src/app");
const mailService = require("../src/services/mail.service");
const { Candidate, Employer, Job, Application } = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
  APPLICATION_STATUS,
} = require("../src/config/constants");
const { hashPassword } = require("../src/services/auth.service");

let mongoServer;

jest.setTimeout(30000);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await Promise.all([
    Candidate.deleteMany({}),
    Employer.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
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
  if (existingCookies.length) {
    req.set("Cookie", existingCookies);
  }
  const res = await req;
  const newCookies = res.headers["set-cookie"] || [];
  const merged = mergeCookies(existingCookies, newCookies);
  const csrfMatch = res.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const csrfToken = csrfMatch ? csrfMatch[1] : "";
  return { cookies: merged, csrfToken, res };
}

async function createAndLoginEmployer(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  const emp = await Employer.create({
    companyName: overrides.companyName || "Acme Tech VN",
    email: overrides.email || "hr@acme.vn",
    slug: overrides.slug || "acme-tech-vn",
    password: passwordHash,
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    city: "ha-noi",
    ...overrides,
  });

  const { cookies, csrfToken } = await getCsrfAndCookies("/employer/login");
  const loginRes = await request(app).post("/employer/login").set("Cookie", cookies).send({
    _csrf: csrfToken,
    email: emp.email,
    password: "Password123",
  });
  return { employer: emp, authCookies: mergeCookies(cookies, loginRes.headers["set-cookie"] || []) };
}

async function createAndLoginCandidate(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  const cand = await Candidate.create({
    fullName: overrides.fullName || "Nguyễn Minh Dev",
    email: overrides.email || "minh.dev@gmail.com",
    phone: overrides.phone || "0912345678",
    password: passwordHash,
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    ...overrides,
  });

  const { cookies, csrfToken } = await getCsrfAndCookies("/candidate/login");
  const loginRes = await request(app).post("/candidate/login").set("Cookie", cookies).send({
    _csrf: csrfToken,
    email: cand.email,
    password: "Password123",
  });
  return { candidate: cand, authCookies: mergeCookies(cookies, loginRes.headers["set-cookie"] || []) };
}

describe("Phase 1: Dọn dẹp & Hợp nhất UX (Consolidation)", () => {
  test("1A. CV-details hợp nhất 1 modal Lập lịch & Thư mời (kèm AI Draft + custom email + .ics)", async () => {
    const { employer, authCookies: empCookies } = await createAndLoginEmployer();
    const { candidate, authCookies: candCookies } = await createAndLoginCandidate();
    const job = await Job.create({
      employerId: employer._id,
      title: "Senior Node.js Engineer",
      slug: "senior-nodejs-engineer",
      position: "senior",
      workingForm: "remote",
      city: "ha-noi",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
    });
    const appDoc = await Application.create({
      jobId: job._id,
      employerId: employer._id,
      candidateId: candidate._id,
      fullName: candidate.fullName,
      email: candidate.email,
      phone: candidate.phone,
      cv: { key: "sample.pdf", originalName: "CV.pdf" },
      status: APPLICATION_STATUS.PENDING,
      // Giả lập dữ liệu cũ từng có interviewInvitation
      interviewInvitation: {
        sentAt: new Date(Date.now() - 3600 * 1000),
        subject: "Thư cũ",
        content: "Nội dung cũ",
      },
    });

    // 1. UI CV-details không còn nút & modal invite trùng lặp, nhưng có AI draft trong modal lịch
    const page = await getCsrfAndCookies(`/employer/cvs/${appDoc._id}`, empCookies);
    expect(page.res.status).toBe(200);
    expect(page.res.text).not.toContain('id="btnOpenInviteModal"');
    expect(page.res.text).not.toContain('id="modalInterviewInvite"');
    expect(page.res.text).toContain('id="btnOpenScheduleModal"');
    expect(page.res.text).toContain('id="btnAiDraftInvite"');
    expect(page.res.text).toContain('name="emailSubject"');
    expect(page.res.text).toContain('name="emailContent"');

    // 2. Submit lịch phỏng vấn kèm tiêu đề & nội dung thư mời tùy chỉnh
    const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const schedRes = await request(app)
      .post(`/employer/cvs/${appDoc._id}/schedule`)
      .set("Cookie", page.cookies)
      .send({
        _csrf: page.csrfToken,
        scheduledDate: futureDate,
        scheduledTime: "10:00",
        durationMinutes: "60",
        locationType: "online",
        meetingLink: "https://meet.google.com/abc-defg-hij",
        interviewers: "Anh Nam (Tech Lead)",
        notes: "Chuẩn bị demo project",
        emailSubject: "Mời phỏng vấn vòng kỹ thuật - Acme Tech",
        emailContent: "Chào Minh, mời bạn tham gia buổi phỏng vấn kỹ thuật cùng team!<script>alert(1)</script>",
      });

    expect(schedRes.status).toBe(302);
    expect(schedRes.headers.location).toBe(`/employer/cvs/${appDoc._id}`);

    const updated = await Application.findById(appDoc._id).lean();
    expect(updated.status).toBe(APPLICATION_STATUS.INTERVIEWING);
    expect(updated.interviewSchedule.emailSubject).toBe("Mời phỏng vấn vòng kỹ thuật - Acme Tech");
    expect(updated.interviewSchedule.emailContent).toContain("Chào Minh, mời bạn tham gia");
    expect(updated.interviewSchedule.emailContent).not.toContain("<script>");

    expect(mailService.sendInterviewInvitationEmail).toHaveBeenCalledTimes(1);
    const mailArgs = mailService.sendInterviewInvitationEmail.mock.calls[0][0];
    expect(mailArgs.subject).toBe("Mời phỏng vấn vòng kỹ thuật - Acme Tech");
    expect(mailArgs.content).toContain("Chào Minh, mời bạn tham gia");
    expect(mailArgs.icsContent).toContain("BEGIN:VCALENDAR");

    // 3. Ứng viên xem applied-jobs chỉ thấy 1 card lịch phỏng vấn hợp nhất kèm nút Xem thư mời (không còn modal legacy modalInvite_)
    const appliedRes = await request(app).get("/candidate/applied-jobs").set("Cookie", candCookies);
    expect(appliedRes.status).toBe(200);
    expect(appliedRes.text).toContain(`modalSchedInvite_${appDoc._id}`);
    expect(appliedRes.text).not.toContain(`modalInvite_${appDoc._id}`);
    expect(appliedRes.text).toContain("Mời phỏng vấn vòng kỹ thuật - Acme Tech");
    expect(appliedRes.text).not.toContain("Đã nhận thư mời phỏng vấn!");
  });

  test("1B. /employer/cvs hỗ trợ lọc keyword và đồng bộ query params khi chuyển sang /employer/pipeline", async () => {
    const { employer, authCookies } = await createAndLoginEmployer();
    const { candidate: cand1 } = await createAndLoginCandidate({
      fullName: "Phạm Lan Frontend",
      email: "lan.fe@gmail.com",
    });
    const { candidate: cand2 } = await createAndLoginCandidate({
      fullName: "Trần Hùng Backend",
      email: "hung.be@gmail.com",
    });
    const job = await Job.create({
      employerId: employer._id,
      title: "Fullstack TypeScript",
      slug: "fullstack-typescript",
      position: "middle",
      workingForm: "office",
      city: "ha-noi",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
    });
    await Application.create([
      {
        jobId: job._id,
        employerId: employer._id,
        candidateId: cand1._id,
        fullName: cand1.fullName,
        email: cand1.email,
        phone: "0901112222",
        cv: { key: "lan.pdf", originalName: "lan.pdf" },
      },
      {
        jobId: job._id,
        employerId: employer._id,
        candidateId: cand2._id,
        fullName: cand2.fullName,
        email: cand2.email,
        phone: "0903334444",
        cv: { key: "hung.pdf", originalName: "hung.pdf" },
      },
    ]);

    const listRes = await request(app)
      .get(`/employer/cvs?jobId=${job._id}&keyword=Lan`)
      .set("Cookie", authCookies);
    expect(listRes.status).toBe(200);
    expect(listRes.text).toContain("Phạm Lan Frontend");
    expect(listRes.text).not.toContain("Trần Hùng Backend");
    expect(listRes.text).toContain(`/employer/pipeline?jobId=${job._id}&amp;keyword=Lan`);

    const pipeRes = await request(app)
      .get(`/employer/pipeline?jobId=${job._id}&keyword=Lan`)
      .set("Cookie", authCookies);
    expect(pipeRes.status).toBe(200);
    expect(pipeRes.text).toContain(`/employer/cvs?jobId=${job._id}&amp;keyword=Lan`);
  });

  test("1C & 1D. Hồ sơ ứng viên có 2 tab hợp nhất và Header được tinh gọn theo từng vai trò", async () => {
    const publicRes = await request(app).get("/");
    expect(publicRes.status).toBe(200);
    const headerHtml = publicRes.text.match(/<header[\s\S]*?<\/header>/)?.[0] || "";
    expect(headerHtml).toContain("Cẩm Nang IT");
    expect(headerHtml).not.toContain("Cẩm Nang &amp; API");
    expect(headerHtml).not.toContain('href="/docs"');
    // Footer vẫn giữ đầy đủ /docs cho Developer & AI
    expect(publicRes.text).toContain('href="/docs"');

    const { authCookies: candCookies } = await createAndLoginCandidate();
    const profRes = await request(app).get("/candidate/profile").set("Cookie", candCookies);
    expect(profRes.status).toBe(200);
    expect(profRes.text).toContain("Hồ sơ IT &amp; Xuất CV PDF");
    expect(profRes.text).toContain("Thông tin tài khoản");
    const candHeader = profRes.text.match(/<header[\s\S]*?<\/header>/)?.[0] || "";
    expect(candHeader).toContain("Hồ sơ của tôi");
    expect(candHeader).not.toContain("Thông tin cá nhân");

    const itProfRes = await request(app).get("/candidate/it-profile").set("Cookie", candCookies);
    expect(itProfRes.status).toBe(200);
    expect(itProfRes.text).toContain("Hồ sơ IT &amp; Xuất CV PDF");
    expect(itProfRes.text).toContain("Thông tin tài khoản");

    const { authCookies: empCookies } = await createAndLoginEmployer();
    const empRes = await request(app).get("/employer/cvs").set("Cookie", empCookies);
    expect(empRes.status).toBe(200);
    const empHeader = empRes.text.match(/<header[\s\S]*?<\/header>/)?.[0] || "";
    expect(empHeader).toContain("Quản lý Ứng viên (ATS)");
    expect(empHeader).not.toContain("Hiring Pipeline (Kanban)");
  });
});
