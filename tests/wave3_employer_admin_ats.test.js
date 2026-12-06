// tests/wave3_employer_admin_ats.test.js
jest.mock("../src/services/mail.service", () => ({
  sendInterviewInvitationEmail: jest.fn().mockResolvedValue({ success: true }),
  sendInterviewCancelledEmail: jest.fn().mockResolvedValue({ success: true }),
  sendOfferLetterEmail: jest.fn().mockResolvedValue({ success: true }),
  sendRejectionEmail: jest.fn().mockResolvedValue({ success: true }),
  sendEmployerStatusEmail: jest.fn().mockResolvedValue({ success: true }),
  sendAdminWelcomeEmail: jest.fn().mockResolvedValue({ success: true }),
  sendEmployerTeamInviteEmail: jest.fn().mockResolvedValue({ success: true }),
  sendOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendJobAlertEmail: jest.fn().mockResolvedValue({ success: true }),
  sendRegistrationOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendSecurityAlertEmail: jest.fn().mockResolvedValue({ success: true }),
  sendAdmin2faOtpEmail: jest.fn().mockResolvedValue({ success: true }),
}));

const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../src/app");
const mailService = require("../src/services/mail.service");
const emailTemplates = require("../src/services/mail/emailTemplates");
const { generateInterviewCancelIcs } = require("../src/utils/calendar");
const {
  Admin,
  Employer,
  Candidate,
  Job,
  Application,
  Feedback,
  Notification,
  AuditLog,
} = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
  APPLICATION_STATUS,
  ADMIN_STATUS,
} = require("../src/config/constants");
const { hashPassword, signAdminToken, signUserToken } = require("../src/services/auth.service");
const env = require("../src/config/env");

let mongoServer;
const adminPath = env.ADMIN_PATH || "admin";

jest.setTimeout(30000);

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
  const merged = mergeCookies(existingCookies, res.headers["set-cookie"] || []);
  const csrfMatch = res.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const csrfToken = csrfMatch ? csrfMatch[1] : "";
  return { cookies: merged, csrfToken, res };
}

let seq = 0;
function uniq(prefix) {
  seq += 1;
  return `${prefix}-${Date.now()}-${seq}`;
}

async function createAdminAndCookies(role = "superadmin") {
  const tag = uniq("adm");
  const admin = await Admin.create({
    fullName: `Admin ${tag}`,
    email: `${tag}@vnitjobs.vn`,
    password: await hashPassword("AdminPass123"),
    role,
    status: ADMIN_STATUS.ACTIVE,
    lastLoginAt: new Date(),
  });
  const token = signAdminToken(admin);
  return { admin, cookies: [`itj_admin_token=${token}`] };
}

async function createEmployerAndCookies(overrides = {}) {
  const tag = uniq("emp");
  const employer = await Employer.create({
    companyName: overrides.companyName || `Corp ${tag}`,
    slug: overrides.slug || tag,
    email: overrides.email || `${tag}@corp.vn`,
    password: await hashPassword("EmployerPass123"),
    city: "ha-noi",
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    approvedAt: new Date(),
    ...overrides,
  });
  const token = signUserToken(employer, "employer");
  return { employer, cookies: [`itj_token=${token}`] };
}

async function createCandidate(overrides = {}) {
  const tag = uniq("cand");
  return Candidate.create({
    fullName: overrides.fullName || `Candidate ${tag}`,
    email: overrides.email || `${tag}@dev.vn`,
    password: await hashPassword("CandPass123"),
    phone: "0901234567",
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    ...overrides,
  });
}

async function createJob(employer, overrides = {}) {
  const tag = uniq("job");
  return Job.create({
    employerId: employer._id,
    title: overrides.title || `Engineer ${tag}`,
    slug: overrides.slug || tag,
    position: "senior",
    workingForm: "office",
    city: "ha-noi",
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    ...overrides,
  });
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.connection.close();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

describe("Wave 3 — Employer ATS Lifecycle, Job List, Transactional Emails & Admin Moderation", () => {
  describe("1. Employer Jobs Search, Status Filter & Batch Metrics (/employer/jobs)", () => {
    test("filters by keyword and status (all/active/paused/draft/expired) and renders batch viewsCount & applicationsCount", async () => {
      const { employer, cookies } = await createEmployerAndCookies();
      const cand1 = await createCandidate();
      const cand2 = await createCandidate();

      const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const activeJob = await createJob(employer, {
        title: "Senior NodeJS Microservices",
        skills: [{ name: "NodeJS", slug: "nodejs" }],
        viewsCount: 42,
        deadline: nextWeek,
      });
      const pausedJob = await createJob(employer, {
        title: "Paused Java Backend",
        employerActive: false,
        pausedByEmployer: true,
        viewsCount: 15,
        deadline: nextWeek,
      });
      const draftJob = await createJob(employer, {
        title: "Draft Rust Systems",
        isDraft: true,
        employerActive: false,
        viewsCount: 0,
      });
      const expiredJob = await createJob(employer, {
        title: "Expired Python ML",
        deadline: yesterday,
        viewsCount: 99,
      });

      await Application.create([
        {
          jobId: activeJob._id,
          employerId: employer._id,
          candidateId: cand1._id,
          fullName: cand1.fullName,
          email: cand1.email,
          phone: "0901111111",
          cv: { key: "a.pdf", originalName: "a.pdf" },
        },
        {
          jobId: activeJob._id,
          employerId: employer._id,
          candidateId: cand2._id,
          fullName: cand2.fullName,
          email: cand2.email,
          phone: "0902222222",
          cv: { key: "b.pdf", originalName: "b.pdf" },
        },
      ]);

      const aggSpy = jest.spyOn(Application, "aggregate");

      // All jobs + batch counts
      const allRes = await request(app).get("/employer/jobs").set("Cookie", cookies);
      expect(allRes.status).toBe(200);
      expect(allRes.text).toContain("Senior NodeJS Microservices");
      expect(allRes.text).toContain("Paused Java Backend");
      expect(allRes.text).toContain("Draft Rust Systems");
      expect(allRes.text).toContain("Expired Python ML");
      expect(allRes.text).toContain("42 lượt xem");
      expect(allRes.text).toContain("2 hồ sơ");
      expect(aggSpy).toHaveBeenCalledTimes(1);

      // Active filter
      const activeRes = await request(app).get("/employer/jobs?status=active").set("Cookie", cookies);
      expect(activeRes.status).toBe(200);
      expect(activeRes.text).toContain(activeJob.title);
      expect(activeRes.text).not.toContain(pausedJob.title);
      expect(activeRes.text).not.toContain(draftJob.title);
      expect(activeRes.text).not.toContain(expiredJob.title);

      // Paused filter
      const pausedRes = await request(app).get("/employer/jobs?status=paused").set("Cookie", cookies);
      expect(pausedRes.status).toBe(200);
      expect(pausedRes.text).toContain(pausedJob.title);
      expect(pausedRes.text).not.toContain(activeJob.title);

      // Draft filter
      const draftRes = await request(app).get("/employer/jobs?status=draft").set("Cookie", cookies);
      expect(draftRes.status).toBe(200);
      expect(draftRes.text).toContain(draftJob.title);
      expect(draftRes.text).not.toContain(activeJob.title);

      // Expired filter
      const expiredRes = await request(app).get("/employer/jobs?status=expired").set("Cookie", cookies);
      expect(expiredRes.status).toBe(200);
      expect(expiredRes.text).toContain(expiredJob.title);
      expect(expiredRes.text).not.toContain(activeJob.title);

      // Keyword search combined with status
      const kwRes = await request(app)
        .get("/employer/jobs?status=active&keyword=microservices")
        .set("Cookie", cookies);
      expect(kwRes.status).toBe(200);
      expect(kwRes.text).toContain(activeJob.title);
      expect(kwRes.text).not.toContain(pausedJob.title);

      aggSpy.mockRestore();
    });
  });

  describe("2. ATS Interview Cancel, Upcoming Interviews, Status Timeline & Structured Offer Details", () => {
    test("generateInterviewCancelIcs emits valid RFC 5545 METHOD:CANCEL + STATUS:CANCELLED + matching UID", () => {
      const ics = generateInterviewCancelIcs({
        applicationId: "507f1f77bcf86cd799439011",
        sequence: 2,
        title: "Hủy phỏng vấn Backend\r\nINJECTED:LINE",
        reason: "Bận lịch đột xuất;\nSẽ sắp xếp lại",
        location: "Google Meet",
        startDate: new Date("2026-12-20T09:00:00Z"),
        durationMinutes: 60,
        organizerName: "HR Lead",
        organizerEmail: "hr@corp.vn",
        attendeeName: "Dev Candidate",
        attendeeEmail: "dev@test.vn",
      });

      expect(ics).toContain("BEGIN:VCALENDAR");
      expect(ics).toContain("METHOD:CANCEL");
      expect(ics).toContain("STATUS:CANCELLED");
      expect(ics).toContain("UID:interview-507f1f77bcf86cd799439011@vn-itjobs");
      expect(ics).toContain("SEQUENCE:2");
      expect(ics).not.toContain("\r\nINJECTED:LINE");
      expect(ics).toContain("END:VCALENDAR");
    });

    test("POST /employer/cvs/:id/cancel-interview cancels scheduled interview, sends .ics METHOD:CANCEL email, notifies candidate, and appends statusHistory", async () => {
      const { employer, cookies } = await createEmployerAndCookies({ companyName: "Alpha & Tech" });
      const cand = await createCandidate({ fullName: "Nguyễn Văn Dev" });
      const job = await createJob(employer, { title: "Staff Backend Engineer" });

      const scheduledAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
      const appDoc = await Application.create({
        jobId: job._id,
        employerId: employer._id,
        candidateId: cand._id,
        fullName: cand.fullName,
        email: cand.email,
        phone: cand.phone,
        cv: { key: "cv.pdf", originalName: "cv.pdf" },
        status: APPLICATION_STATUS.INTERVIEWING,
        interviewSchedule: {
          scheduledAt,
          sentAt: new Date(Date.now() - 120000),
          durationMinutes: 60,
          locationType: "online",
          meetingLink: "https://meet.google.com/abc-def",
          status: "pending",
          sequence: 0,
        },
      });

      const page = await getCsrfAndCookies(`/employer/cvs/${appDoc._id}`, cookies);
      expect(page.res.status).toBe(200);
      expect(page.res.text).toContain('data-modal-open="cancelInterviewModal"');

      // Empty reason rejected
      const badRes = await request(app)
        .post(`/employer/cvs/${appDoc._id}/cancel-interview`)
        .set("Cookie", page.cookies)
        .set("Accept", "application/json")
        .send({ _csrf: page.csrfToken, cancelReason: "   " });
      expect(badRes.status).toBe(400);
      expect(badRes.body.success).toBe(false);

      // Valid cancel
      const cancelRes = await request(app)
        .post(`/employer/cvs/${appDoc._id}/cancel-interview`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({
          _csrf: page.csrfToken,
          cancelReason: "<p>Hội đồng R&amp;D có lịch đột xuất</p><script>alert(1)</script>",
        });
      expect(cancelRes.status).toBe(302);

      const updated = await Application.findById(appDoc._id).lean();
      expect(updated.interviewSchedule.status).toBe("cancelled");
      expect(updated.interviewSchedule.cancelledAt).toBeTruthy();
      expect(updated.interviewSchedule.cancelReason).toBe("Hội đồng R&D có lịch đột xuất");
      expect(updated.interviewSchedule.sequence).toBe(1);
      expect(updated.statusHistory.length).toBeGreaterThanOrEqual(1);
      expect(updated.statusHistory[updated.statusHistory.length - 1].note).toContain("Hủy lịch phỏng vấn");

      // Email called with METHOD:CANCEL .ics and no double-escape
      expect(mailService.sendInterviewCancelledEmail).toHaveBeenCalledTimes(1);
      const mailArg = mailService.sendInterviewCancelledEmail.mock.calls[0][0];
      expect(mailArg.toEmail).toBe(cand.email);
      expect(mailArg.icsContent).toContain("METHOD:CANCEL");
      expect(mailArg.icsContent).toContain("STATUS:CANCELLED");
      expect(mailArg.icsContent).toContain(`UID:interview-${appDoc._id}@vn-itjobs`);
      const cancelHtml = emailTemplates.buildInterviewCancelledEmailHtml({
        ...mailArg,
        safeReplyTo: mailArg.replyTo,
      });
      expect(cancelHtml).toContain("R&amp;D");
      expect(cancelHtml).not.toContain("&amp;amp;");
      expect(cancelHtml).not.toContain("<script>");

      // In-app notification created
      const notifs = await Notification.find({ recipientId: cand._id, recipientType: "candidate" }).lean();
      expect(notifs.length).toBe(1);
      expect(notifs[0].title).toContain("hủy");
      expect(notifs[0].message).toContain("Hội đồng R&D có lịch đột xuất");

      // Double cancel rejected
      const secondCancel = await request(app)
        .post(`/employer/cvs/${appDoc._id}/cancel-interview`)
        .set("Cookie", page.cookies)
        .set("Accept", "application/json")
        .send({ _csrf: page.csrfToken, cancelReason: "Again" });
      expect(secondCancel.status).toBe(400);

      // Detail page shows cancelled state and hides cancel button
      const afterPage = await request(app).get(`/employer/cvs/${appDoc._id}`).set("Cookie", cookies);
      expect(afterPage.status).toBe(200);
      expect(afterPage.text).toContain("Lịch phỏng vấn đã bị hủy");
      expect(afterPage.text).not.toContain('data-modal-open="cancelInterviewModal"');

      // /employer/cvs without jobId must NOT mark job options as selected (Pug empty-string && guard)
      const listPage = await request(app).get("/employer/cvs").set("Cookie", cookies);
      expect(listPage.status).toBe(200);
      expect(listPage.text).not.toContain(`value="${job._id}" selected`);
    });

    test("Upcoming Interviews tab filters future non-cancelled interviews sorted asc, and structured Offer saves cleanly without double-escape", async () => {
      const { employer, cookies } = await createEmployerAndCookies({ companyName: "Offer & Co" });
      const candLater = await createCandidate({ fullName: "Ứng Viên Sau" });
      const candSooner = await createCandidate({ fullName: "Ứng Viên Sớm" });
      const candCancelled = await createCandidate({ fullName: "Ứng Viên Đã Hủy" });
      const candPast = await createCandidate({ fullName: "Ứng Viên Quá Khứ" });
      const job = await createJob(employer, { title: "Lead DevOps Engineer" });

      const in1Day = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const in3Days = new Date(Date.now() + 72 * 60 * 60 * 1000);
      const past1Day = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const appLater = await Application.create({
        jobId: job._id,
        employerId: employer._id,
        candidateId: candLater._id,
        fullName: candLater.fullName,
        email: candLater.email,
        phone: "0901111111",
        cv: { key: "1.pdf", originalName: "1.pdf" },
        status: APPLICATION_STATUS.INTERVIEWING,
        interviewSchedule: { scheduledAt: in3Days, status: "pending" },
      });
      const appSooner = await Application.create({
        jobId: job._id,
        employerId: employer._id,
        candidateId: candSooner._id,
        fullName: candSooner.fullName,
        email: candSooner.email,
        phone: "0902222222",
        cv: { key: "2.pdf", originalName: "2.pdf" },
        status: APPLICATION_STATUS.INTERVIEWING,
        interviewSchedule: { scheduledAt: in1Day, status: "confirmed" },
      });
      await Application.create({
        jobId: job._id,
        employerId: employer._id,
        candidateId: candCancelled._id,
        fullName: candCancelled.fullName,
        email: candCancelled.email,
        phone: "0903333333",
        cv: { key: "3.pdf", originalName: "3.pdf" },
        status: APPLICATION_STATUS.INTERVIEWING,
        interviewSchedule: { scheduledAt: in1Day, status: "cancelled" },
      });
      await Application.create({
        jobId: job._id,
        employerId: employer._id,
        candidateId: candPast._id,
        fullName: candPast.fullName,
        email: candPast.email,
        phone: "0904444444",
        cv: { key: "4.pdf", originalName: "4.pdf" },
        status: APPLICATION_STATUS.INTERVIEWING,
        interviewSchedule: { scheduledAt: past1Day, status: "pending" },
      });

      // Upcoming interviews view
      const upcomingRes = await request(app)
        .get("/employer/cvs?view=upcoming_interviews")
        .set("Cookie", cookies);
      expect(upcomingRes.status).toBe(200);
      expect(upcomingRes.text).toContain("Ứng Viên Sớm");
      expect(upcomingRes.text).toContain("Ứng Viên Sau");
      expect(upcomingRes.text).not.toContain("Ứng Viên Đã Hủy");
      expect(upcomingRes.text).not.toContain("Ứng Viên Quá Khứ");
      // Sorted ascending: Sooner appears before Later
      expect(upcomingRes.text.indexOf("Ứng Viên Sớm")).toBeLessThan(
        upcomingRes.text.indexOf("Ứng Viên Sau")
      );

      // Send structured Offer on appSooner
      const detailPage = await getCsrfAndCookies(`/employer/cvs/${appSooner._id}`, cookies);
      const offerRes = await request(app)
        .post(`/employer/cvs/${appSooner._id}/status`)
        .set("Cookie", detailPage.cookies)
        .type("form")
        .send({
          _csrf: detailPage.csrfToken,
          status: APPLICATION_STATUS.OFFERED,
          offerSalary: "45.000.000 VNĐ & ESOP",
          offerOnboardingDate: "2027-01-15",
          offerNote: "<p>Thưởng tháng 13 &amp; MacBook Pro M4</p><script>evil()</script>",
          sendEmail: "true",
        });
      expect(offerRes.status).toBe(302);

      const offeredApp = await Application.findById(appSooner._id).lean();
      expect(offeredApp.status).toBe(APPLICATION_STATUS.OFFERED);
      expect(offeredApp.offerDetails.salary).toBe("45.000.000 VNĐ & ESOP");
      expect(offeredApp.offerDetails.onboardingDate).toBe("2027-01-15");
      expect(offeredApp.offerDetails.note).toBe("Thưởng tháng 13 & MacBook Pro M4");
      expect(offeredApp.offerDetails.sentAt).toBeTruthy();
      expect(offeredApp.statusHistory.some((h) => h.toStatus === APPLICATION_STATUS.OFFERED)).toBe(true);

      // Offer email sent cleanly with single escape
      expect(mailService.sendOfferLetterEmail).toHaveBeenCalledTimes(1);
      const offerMailArg = mailService.sendOfferLetterEmail.mock.calls[0][0];
      const offerHtml = emailTemplates.buildOfferLetterEmailHtml({
        ...offerMailArg,
        safeReplyTo: offerMailArg.replyTo,
      });
      expect(offerHtml).toContain("45.000.000 VNĐ &amp; ESOP");
      expect(offerHtml).toContain("Thưởng tháng 13 &amp; MacBook Pro M4");
      expect(offerHtml).not.toContain("&amp;amp;");
      expect(offerHtml).not.toContain("&lt;p&gt;");

      // Candidate accepted response renders cleanly in CV-details
      await Application.updateOne(
        { _id: appSooner._id },
        {
          $set: {
            "offerDetails.candidateResponse": "accepted",
            "offerDetails.candidateNote": "Em rất vui được gia nhập đội ngũ!",
            "offerDetails.respondedAt": new Date(),
          },
        }
      );
      const afterOfferPage = await request(app)
        .get(`/employer/cvs/${appSooner._id}`)
        .set("Cookie", cookies);
      expect(afterOfferPage.status).toBe(200);
      expect(afterOfferPage.text).toContain("Ứng viên đã chấp nhận Offer");
      expect(afterOfferPage.text).toContain("45.000.000 VNĐ &amp; ESOP");
      expect(afterOfferPage.text).not.toContain("&amp;amp;");
      expect(afterOfferPage.text).toContain("Lịch sử trạng thái hồ sơ (Timeline)");
      expect(appLater._id).toBeTruthy();
    });
  });

  describe("3. Automated Transactional Emails (HR Team Invite & Admin Welcome)", () => {
    test("POST /employer/team awaits sendEmployerTeamInviteEmail and POST /admin/admins/create awaits sendAdminWelcomeEmail", async () => {
      // 1. Employer adds HR team member
      const { employer, cookies: empCookies } = await createEmployerAndCookies({ companyName: "TeamCorp" });
      const teamPage = await getCsrfAndCookies("/employer/team", empCookies);
      const addRes = await request(app)
        .post("/employer/team")
        .set("Cookie", teamPage.cookies)
        .type("form")
        .send({
          _csrf: teamPage.csrfToken,
          fullName: "Trần Thu HR",
          email: "thu.hr@teamcorp.vn",
          password: "HrPassword123",
          role: "recruiter",
        });
      expect(addRes.status).toBe(302);
      expect(mailService.sendEmployerTeamInviteEmail).toHaveBeenCalledTimes(1);
      expect(mailService.sendEmployerTeamInviteEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          toEmail: "thu.hr@teamcorp.vn",
          fullName: "Trần Thu HR",
          companyName: employer.companyName,
          role: "recruiter",
        })
      );

      // 2. Superadmin creates new Admin account
      const { cookies: adminCookies } = await createAdminAndCookies("superadmin");
      const adminsPage = await getCsrfAndCookies(`/${adminPath}/admins`, adminCookies);
      const createAdminRes = await request(app)
        .post(`/${adminPath}/admins/create`)
        .set("Cookie", adminsPage.cookies)
        .type("form")
        .send({
          _csrf: adminsPage.csrfToken,
          fullName: "Mod Mới",
          email: "new.mod@vnitjobs.vn",
          password: "AdminNew123",
        });
      expect(createAdminRes.status).toBe(302);
      expect(mailService.sendAdminWelcomeEmail).toHaveBeenCalledTimes(1);
      expect(mailService.sendAdminWelcomeEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          toEmail: "new.mod@vnitjobs.vn",
          fullName: "Mod Mới",
          role: "admin",
        })
      );

      // Verify templates render cleanly without double-escape
      const inviteHtml = emailTemplates.buildEmployerTeamInviteEmailHtml({
        fullName: "Trần & HR",
        safeToEmail: "thu.hr@teamcorp.vn",
        companyName: "Team & Co",
        role: "recruiter",
        invitedByName: "CEO",
      });
      expect(inviteHtml).toContain("Team &amp; Co");
      expect(inviteHtml).not.toContain("&amp;amp;");

      const welcomeHtml = emailTemplates.buildAdminWelcomeEmailHtml({
        fullName: "Mod & Ops",
        safeToEmail: "new.mod@vnitjobs.vn",
        role: "admin",
        adminLoginUrl: "https://app.test/admin/login",
        createdByName: "Super Admin",
      });
      expect(welcomeHtml).toContain("Mod &amp; Ops");
      expect(welcomeHtml).not.toContain("&amp;amp;");
    });
  });

  describe("4. Admin Moderation Upgrades (/admin/employers & /admin/jobs)", () => {
    test("Reject pending employer with reason, send status emails on approve/reject/ban, and render teamMembers table", async () => {
      const { cookies: adminCookies } = await createAdminAndCookies("superadmin");

      const { employer: pendingEmp } = await createEmployerAndCookies({
        companyName: "Pending Startup",
        status: EMPLOYER_STATUS.PENDING,
        approvedAt: null,
        teamMembers: [
          {
            fullName: "Lê HR Recruiter",
            email: "le.hr@pending.vn",
            password: await hashPassword("MemberPass123"),
            role: "recruiter",
            createdAt: new Date(),
          },
        ],
      });

      // Detail page shows Reject Pending modal + teamMembers table
      const detailPage = await getCsrfAndCookies(`/${adminPath}/employers/${pendingEmp._id}`, adminCookies);
      expect(detailPage.res.status).toBe(200);
      expect(detailPage.res.text).toContain("Từ chối đăng ký NTD");
      expect(detailPage.res.text).toContain('id="rejectEmployerModal"');
      expect(detailPage.res.text).toContain("Lê HR Recruiter");
      expect(detailPage.res.text).toContain("le.hr@pending.vn");

      // Reject pending employer
      const rejectRes = await request(app)
        .post(`/${adminPath}/employers/${pendingEmp._id}/reject`)
        .set("Cookie", detailPage.cookies)
        .type("form")
        .send({
          _csrf: detailPage.csrfToken,
          reason: "Thiếu giấy phép kinh doanh & thông tin pháp nhân",
        });
      expect(rejectRes.status).toBe(302);

      const rejectedEmp = await Employer.findById(pendingEmp._id).lean();
      expect(rejectedEmp.status).toBe(EMPLOYER_STATUS.BANNED);
      expect(rejectedEmp.banReason).toBe("Thiếu giấy phép kinh doanh & thông tin pháp nhân");
      expect(mailService.sendEmployerStatusEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          toEmail: pendingEmp.email,
          status: "rejected",
          reason: "Thiếu giấy phép kinh doanh & thông tin pháp nhân",
        })
      );
      const rejectLog = await AuditLog.findOne({ action: "employer.reject", targetId: String(pendingEmp._id) }).lean();
      expect(rejectLog).toBeTruthy();

      // Approve & Ban another employer -> verify status emails
      const { employer: emp2 } = await createEmployerAndCookies({
        companyName: "Approve & Ban Co",
        status: EMPLOYER_STATUS.PENDING,
        approvedAt: null,
      });
      const p2 = await getCsrfAndCookies(`/${adminPath}/employers/${emp2._id}`, adminCookies);
      await request(app)
        .post(`/${adminPath}/employers/${emp2._id}/approve`)
        .set("Cookie", p2.cookies)
        .type("form")
        .send({ _csrf: p2.csrfToken });
      expect(mailService.sendEmployerStatusEmail).toHaveBeenCalledWith(
        expect.objectContaining({ toEmail: emp2.email, status: "approved" })
      );

      await request(app)
        .post(`/${adminPath}/employers/${emp2._id}/ban`)
        .set("Cookie", p2.cookies)
        .type("form")
        .send({ _csrf: p2.csrfToken, reason: "Đăng tin spam" });
      expect(mailService.sendEmployerStatusEmail).toHaveBeenCalledWith(
        expect.objectContaining({ toEmail: emp2.email, status: "banned", reason: "Đăng tin spam" })
      );
    });

    test("Admin Jobs Detail with linked job_report feedbacks, Restore soft-deleted job, and Hide job notification with reason", async () => {
      const { cookies: adminCookies } = await createAdminAndCookies("superadmin");
      const { employer } = await createEmployerAndCookies({ companyName: "JobMod Corp" });

      const job = await createJob(employer, {
        title: "Fullstack TypeScript Engineer",
        description: "<p>Xây dựng hệ thống React &amp; NodeJS quy mô lớn.</p>",
      });
      const deletedJob = await createJob(employer, {
        title: "Soft Deleted Golang Job",
        deletedAt: new Date(),
      });

      await Feedback.create({
        type: "job_report",
        targetJobId: job._id,
        title: "Lương không minh bạch",
        content: "Tin đăng ghi 50 triệu nhưng phỏng vấn báo 10 triệu",
        contactName: "Ứng viên báo cáo",
        contactEmail: "reporter@dev.vn",
        status: "new",
      });

      // 1. /admin/jobs shows reportCount badge & deleted=1 filter shows restore button
      const listRes = await request(app).get(`/${adminPath}/jobs`).set("Cookie", adminCookies);
      expect(listRes.status).toBe(200);
      expect(listRes.text).toContain(`/${adminPath}/jobs/${job._id}#job-reports`);

      const deletedListPage = await getCsrfAndCookies(`/${adminPath}/jobs?deleted=1`, adminCookies);
      expect(deletedListPage.res.status).toBe(200);
      expect(deletedListPage.res.text).toContain("Soft Deleted Golang Job");
      expect(deletedListPage.res.text).toContain(`/${adminPath}/jobs/${deletedJob._id}/restore`);

      // 2. GET /admin/jobs/:id renders full JD preview + linked job_report
      const detailPage = await getCsrfAndCookies(`/${adminPath}/jobs/${job._id}`, adminCookies);
      expect(detailPage.res.status).toBe(200);
      expect(detailPage.res.text).toContain("Fullstack TypeScript Engineer");
      expect(detailPage.res.text).toContain("Xây dựng hệ thống React");
      expect(detailPage.res.text).toContain("Lương không minh bạch");
      expect(detailPage.res.text).toContain("Tin đăng ghi 50 triệu nhưng phỏng vấn báo 10 triệu");

      // 3. POST /admin/jobs/:id/moderation hides job with reason & notifies employer
      const hideRes = await request(app)
        .post(`/${adminPath}/jobs/${job._id}/moderation`)
        .set("Cookie", detailPage.cookies)
        .type("form")
        .send({
          _csrf: detailPage.csrfToken,
          reason: "Thông tin mức lương chưa khớp với thực tế báo cáo",
        });
      expect(hideRes.status).toBe(302);

      const hiddenJob = await Job.findById(job._id).lean();
      expect(hiddenJob.moderation).toBe(JOB_MODERATION.HIDDEN);

      const empNotifs = await Notification.find({
        recipientId: employer._id,
        recipientType: "employer",
      }).lean();
      expect(empNotifs.length).toBe(1);
      expect(empNotifs[0].message).toContain("Fullstack TypeScript Engineer");
      expect(empNotifs[0].message).toContain("Thông tin mức lương chưa khớp với thực tế báo cáo");

      // 4. POST /admin/jobs/:id/restore restores soft-deleted job & logs AuditLog
      const restoreRes = await request(app)
        .post(`/${adminPath}/jobs/${deletedJob._id}/restore`)
        .set("Cookie", deletedListPage.cookies)
        .type("form")
        .send({ _csrf: deletedListPage.csrfToken });
      expect(restoreRes.status).toBe(302);

      const restoredJob = await Job.findById(deletedJob._id).lean();
      expect(restoredJob.deletedAt).toBeNull();
      const restoreLog = await AuditLog.findOne({
        action: "job.restore",
        targetId: String(deletedJob._id),
      }).lean();
      expect(restoreLog).toBeTruthy();
    });
  });
});
