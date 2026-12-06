// tests/wave1_employer_admin.test.js
jest.mock("../src/services/mail.service", () => ({
  sendInterviewInvitationEmail: jest.fn().mockResolvedValue({ success: true }),
  sendRejectionEmail: jest.fn().mockResolvedValue({ success: true }),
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
const {
  Admin,
  Employer,
  Candidate,
  Job,
  Application,
  Skill,
  Review,
  AuditLog,
  Article,
  Notification,
} = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
  APPLICATION_STATUS,
  ADMIN_STATUS,
} = require("../src/config/constants");
const { hashPassword, signAdminToken, signUserToken } = require("../src/services/auth.service");
const employerJobService = require("../src/services/employerJob.service");
const adminEmployerService = require("../src/services/adminEmployer.service");
const adminCandidateService = require("../src/services/adminCandidate.service");
const StoredFile = require("../src/models/storedFile.model");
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
    lastLoginAt: new Date("2026-05-01T08:00:00Z"),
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
    fullName: `Candidate ${tag}`,
    email: `${tag}@dev.vn`,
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

describe("Wave 1 + Wave 2 — Employer ATS & Admin CMS Remediation", () => {
  test("P0 #3: Admin skill rename rebuilds Job.searchText and admin skills page links to /search?skill=", async () => {
    const { cookies } = await createAdminAndCookies();
    const { employer } = await createEmployerAndCookies();

    const skill = await Skill.create({ name: "ReactJS", slug: "reactjs" });
    const job = await createJob(employer, {
      title: "Frontend Developer",
      skills: [
        { name: "ReactJS", slug: "reactjs" },
        { name: "TypeScript", slug: "typescript" },
      ],
    });

    // 1. /admin/skills renders /search?skill= instead of dead /jobs?skill=
    const listPage = await getCsrfAndCookies(`/${adminPath}/skills`, cookies);
    expect(listPage.res.status).toBe(200);
    expect(listPage.res.text).toContain('/search?skill=reactjs');
    expect(listPage.res.text).not.toContain('/jobs?skill=');

    // 2. Rename ReactJS -> React Native
    const editRes = await request(app)
      .post(`/${adminPath}/skills/${skill._id}/edit`)
      .set("Cookie", listPage.cookies)
      .type("form")
      .send({ _csrf: listPage.csrfToken, name: "React Native" });
    expect(editRes.status).toBe(302);

    const updatedJob = await Job.findById(job._id).lean();
    expect(updatedJob.skills.map(({ name, slug }) => ({ name, slug }))).toEqual([
      { name: "React Native", slug: "react-native" },
      { name: "TypeScript", slug: "typescript" },
    ]);
    expect(updatedJob.searchText).toContain("react native");
    expect(updatedJob.searchText).not.toContain("reactjs");

    // 3. Public keyword search finds the job by the renamed skill
    const searchRes = await request(app).get("/search?keyword=React%20Native");
    expect(searchRes.status).toBe(200);
    expect(searchRes.text).toContain("Frontend Developer");
  });

  test("P0 #4: Rejection note and interview emailContent store clean plain text without double-escaping (&amp;amp; / &lt;p&gt;)", async () => {
    const { employer, cookies } = await createEmployerAndCookies();
    const cand = await createCandidate();
    const job = await createJob(employer, { title: "C++ & Systems Engineer" });
    const appDoc = await Application.create({
      jobId: job._id,
      employerId: employer._id,
      candidateId: cand._id,
      fullName: cand.fullName,
      email: cand.email,
      phone: "0901234567",
      cv: { key: "cv.pdf", originalName: "cv.pdf" },
      status: APPLICATION_STATUS.PENDING,
    });

    const page = await getCsrfAndCookies(`/employer/cvs/${appDoc._id}`, cookies);

    // 1. Schedule interview with &, <p>, and <script> in emailContent
    const futureDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const schedRes = await request(app)
      .post(`/employer/cvs/${appDoc._id}/schedule`)
      .set("Cookie", page.cookies)
      .type("form")
      .send({
        _csrf: page.csrfToken,
        scheduledDate: futureDate,
        scheduledTime: "10:00",
        durationMinutes: "60",
        locationType: "online",
        meetingLink: "https://meet.google.com/abc-xyz",
        emailSubject: "Mời phỏng vấn R&D",
        emailContent: "<p>Xin chào &amp; mời bạn tham dự vòng C++ & NodeJS</p><script>alert(1)</script>",
      });
    expect(schedRes.status).toBe(302);

    const afterSched = await Application.findById(appDoc._id).lean();
    expect(afterSched.interviewSchedule.emailContent).toBe("Xin chào & mời bạn tham dự vòng C++ & NodeJS");
    expect(afterSched.interviewSchedule.emailContent).not.toContain("&amp;");
    expect(afterSched.interviewSchedule.emailContent).not.toContain("<script>");

    const inviteEmailArgs = mailService.sendInterviewInvitationEmail.mock.calls[0][0];
    const inviteHtml = emailTemplates.buildInterviewInvitationEmailHtml({
      ...inviteEmailArgs,
      safeReplyTo: inviteEmailArgs.replyTo,
    });
    expect(inviteHtml).toContain("C++ &amp; NodeJS");
    expect(inviteHtml).not.toContain("&amp;amp;");
    expect(inviteHtml).not.toContain("&lt;p&gt;");

    // 2. Reject application with & and HTML in rejectionNote
    const rejectRes = await request(app)
      .post(`/employer/cvs/${appDoc._id}/status`)
      .set("Cookie", page.cookies)
      .type("form")
      .send({
        _csrf: page.csrfToken,
        status: APPLICATION_STATUS.REJECTED,
        rejectionReason: "Kinh nghiệm R&D chưa phù hợp",
        rejectionNote: "<p>Cảm ơn bạn &amp; hẹn gặp lại ở các dự án R&D sau.</p><script>evil()</script>",
        sendEmail: "true",
      });
    expect(rejectRes.status).toBe(302);

    const afterReject = await Application.findById(appDoc._id).lean();
    expect(afterReject.rejectionNote).toBe("Cảm ơn bạn & hẹn gặp lại ở các dự án R&D sau.");
    expect(afterReject.rejectionNote).not.toContain("&amp;");
    expect(afterReject.rejectionNote).not.toContain("<p>");

    const rejEmailArgs = mailService.sendRejectionEmail.mock.calls[0][0];
    const rejHtml = emailTemplates.buildRejectionEmailHtml(rejEmailArgs);
    expect(rejHtml).toContain("R&amp;D");
    expect(rejHtml).not.toContain("&amp;amp;");
    expect(rejHtml).not.toContain("&lt;p&gt;");

    // 3. Legacy double-encoded DB record renders cleanly in CV detail & list views
    await Application.updateOne(
      { _id: appDoc._id },
      { $set: { rejectionNote: "&lt;p&gt;Legacy R&amp;D note&lt;/p&gt;", rejectionReason: "Lý do R&amp;D" } }
    );
    const detailRes = await request(app).get(`/employer/cvs/${appDoc._id}`).set("Cookie", cookies);
    expect(detailRes.status).toBe(200);
    expect(detailRes.text).not.toContain("&amp;amp;");

    const listRes = await request(app).get("/employer/cvs").set("Cookie", cookies);
    expect(listRes.status).toBe(200);
    expect(listRes.text).not.toContain("&amp;amp;");
  });

  test("P0 #6: Employer pause/ban/unban/softDelete/restore/approve never reactivate paused, draft, or expired jobs", async () => {
    const { admin } = await createAdminAndCookies();
    const { employer } = await createEmployerAndCookies();
    const actor = { adminId: admin._id, ip: "127.0.0.1" };

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const activeJob = await createJob(employer, { title: "Active Job", deadline: nextWeek });
    const pausedJob = await createJob(employer, { title: "Paused By Employer", deadline: nextWeek });
    const legacyPausedJob = await createJob(employer, {
      title: "Legacy Paused Job",
      employerActive: false,
      pausedByEmployer: false,
      deadline: nextWeek,
    });
    const expiredJob = await createJob(employer, { title: "Expired Job", deadline: yesterday });
    const draftJob = await createJob(employer, { title: "Draft Job", isDraft: true, employerActive: false });

    // Employer manually pauses pausedJob via service
    await employerJobService.toggleEmployerJobActive(employer, pausedJob);
    expect(pausedJob.employerActive).toBe(false);
    expect(pausedJob.pausedByEmployer).toBe(true);

    // 1. Admin bans employer -> all jobs deactivated, legacyPausedJob backfilled with pausedByEmployer=true
    await adminEmployerService.banEmployer(employer._id, "Violation", actor);
    expect((await Job.findById(activeJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(activeJob._id).lean()).pausedByEmployer).toBe(false);
    expect((await Job.findById(legacyPausedJob._id).lean()).pausedByEmployer).toBe(true);

    // 2. Admin soft-deletes ALREADY-BANNED employer -> activeJob must NOT be falsely marked pausedByEmployer=true
    await adminEmployerService.softDeleteEmployer(employer._id, actor);
    expect((await Job.findById(activeJob._id).lean()).pausedByEmployer).toBe(false);

    // 3. Admin restores employer -> ONLY activeJob becomes active; paused, legacyPaused, expired, draft stay inactive
    await adminEmployerService.restoreEmployer(employer._id, actor);
    expect((await Job.findById(activeJob._id).lean()).employerActive).toBe(true);
    expect((await Job.findById(pausedJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(legacyPausedJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(expiredJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(draftJob._id).lean()).employerActive).toBe(false);

    // 4. Ban & unban cycle also preserves invariants
    await adminEmployerService.banEmployer(employer._id, "Second ban", actor);
    await adminEmployerService.unbanEmployer(employer._id, actor);
    expect((await Job.findById(activeJob._id).lean()).employerActive).toBe(true);
    expect((await Job.findById(pausedJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(legacyPausedJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(expiredJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(draftJob._id).lean()).employerActive).toBe(false);

    // 5. Pending employer approve / bulkApprove does not reactivate paused or expired jobs
    const { employer: pendingEmp } = await createEmployerAndCookies({
      status: EMPLOYER_STATUS.PENDING,
      approvedAt: null,
    });
    const pendingValidJob = await createJob(pendingEmp, { employerActive: false, deadline: nextWeek });
    const pendingExpiredJob = await createJob(pendingEmp, { employerActive: false, deadline: yesterday });
    const pendingPausedJob = await createJob(pendingEmp, {
      employerActive: false,
      pausedByEmployer: true,
      deadline: nextWeek,
    });

    await adminEmployerService.approveEmployer(pendingEmp._id, actor);
    expect((await Job.findById(pendingValidJob._id).lean()).employerActive).toBe(true);
    expect((await Job.findById(pendingExpiredJob._id).lean()).employerActive).toBe(false);
    expect((await Job.findById(pendingPausedJob._id).lean()).employerActive).toBe(false);
  });

  test("P1 #14: Admin employer rename tracks previousCompanyNames, hardDeleteCandidate pulls savedCandidateIds, Talent Pool blocks expired/draft jobs", async () => {
    const { admin } = await createAdminAndCookies();
    const actor = { adminId: admin._id, ip: "127.0.0.1" };
    const { employer, cookies: empCookies } = await createEmployerAndCookies({
      companyName: "FPT Software",
      slug: "fpt-soft-privacy",
    });

    const hiddenCand = await createCandidate({
      itProfile: {
        openToWork: true,
        title: "Senior Backend Engineer",
        hideFromCurrentCompany: "FPT Software",
      },
    });
    const openCand = await createCandidate({
      itProfile: {
        openToWork: true,
        title: "Fullstack Engineer",
      },
    });

    // 1. Admin renames company -> previousCompanyNames updated -> hiddenCand stays hidden in Talent Pool
    await adminEmployerService.updateEmployer(
      employer._id,
      { companyName: "Stealth Tech LLC", city: "ha-noi" },
      actor
    );
    const renamedEmp = await Employer.findById(employer._id).lean();
    expect(renamedEmp.companyName).toBe("Stealth Tech LLC");
    expect(renamedEmp.previousCompanyNames).toContain("FPT Software");

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const activeJob = await createJob(employer, { title: "Valid Open Job", deadline: nextWeek });
    const expiredJob = await createJob(employer, { title: "Expired Talent Job", deadline: yesterday });
    const draftJob = await createJob(employer, { title: "Draft Talent Job", isDraft: true, employerActive: false });

    const poolPage = await getCsrfAndCookies("/employer/candidates", empCookies);
    expect(poolPage.res.status).toBe(200);
    expect(poolPage.res.text).not.toContain(hiddenCand.fullName);
    expect(poolPage.res.text).toContain(openCand.fullName);
    expect(poolPage.res.text).toContain("Valid Open Job");
    expect(poolPage.res.text).not.toContain("Expired Talent Job");
    expect(poolPage.res.text).not.toContain("Draft Talent Job");

    // 2. Trying to invite candidate to expired job or draft job is rejected
    for (const badJob of [expiredJob, draftJob]) {
      const res = await request(app)
        .post(`/employer/candidates/${openCand._id}/invite`)
        .set("Cookie", poolPage.cookies)
        .type("form")
        .send({ _csrf: poolPage.csrfToken, jobId: String(badJob._id), message: "Join us!" });
      expect(res.status).toBe(302);
    }
    expect(await Notification.countDocuments({ recipientId: openCand._id, type: "talent_invite" })).toBe(0);

    // Valid job invite works
    const okInviteRes = await request(app)
      .post(`/employer/candidates/${openCand._id}/invite`)
      .set("Cookie", poolPage.cookies)
      .type("form")
      .send({ _csrf: poolPage.csrfToken, jobId: String(activeJob._id), message: "Join us!" });
    expect(okInviteRes.status).toBe(302);
    expect(await Notification.countDocuments({ recipientId: openCand._id, type: "talent_invite" })).toBe(1);

    // 3. hardDeleteCandidate pulls candidate from Employer.savedCandidateIds
    await Employer.updateOne({ _id: employer._id }, { $set: { savedCandidateIds: [openCand._id, hiddenCand._id] } });
    await adminCandidateService.hardDeleteCandidate(openCand._id, actor);
    const afterDelEmp = await Employer.findById(employer._id).lean();
    expect(afterDelEmp.savedCandidateIds.map(String)).toEqual([String(hiddenCand._id)]);
  });

  test("P1 #15 & Serverless I/O: Analytics excludes draft/expired jobs and replaceJobImages awaits deleteFile", async () => {
    const { employer, cookies } = await createEmployerAndCookies();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await createJob(employer, { title: "Active Analytics Job", deadline: nextWeek });
    await createJob(employer, { title: "Expired Analytics Job", deadline: yesterday });
    await createJob(employer, { title: "Draft Analytics Job", isDraft: true, employerActive: true });

    const res = await request(app).get("/employer/analytics").set("Cookie", cookies);
    expect(res.status).toBe(200);
    // Total jobs = 3, activeJobsCount = 1 (draft & expired excluded)
    expect(res.text).toContain("1 việc làm đang tuyển");

    // deleteOldJobImages returns a Promise and awaits deletion of StoredFile records before resolving
    await StoredFile.create([
      { key: "old-job-a.png", folder: "jobs", contentType: "image/png", size: 4, data: Buffer.from("test") },
      { key: "old-job-b.png", folder: "jobs", contentType: "image/png", size: 4, data: Buffer.from("test") },
    ]);
    const delPromise = employerJobService.deleteOldJobImages([
      { url: "/uploads/jobs/old-job-a.png", key: "old-job-a.png" },
      { url: "/uploads/jobs/old-job-b.png", key: "old-job-b.png" },
    ]);
    expect(delPromise).toBeInstanceOf(Promise);
    await delPromise;
    expect(await StoredFile.countDocuments({ key: { $in: ["old-job-a.png", "old-job-b.png"] } })).toBe(0);
  });

  test("P1 #17 & P2 UI/Model checks: signup errors.general, admin UI fixes, edit-jobs plain text, hired locks, Review schema", async () => {
    // 1. Review model has no toxicityScore path
    expect(Review.schema.path("toxicityScore")).toBeUndefined();

    // 2. Admin /admins has no duplicate inline .js-confirm-form script
    const { admin, cookies: adminCookies } = await createAdminAndCookies();
    const adminsRes = await request(app).get(`/${adminPath}/admins`).set("Cookie", adminCookies);
    expect(adminsRes.status).toBe(200);
    expect(adminsRes.text).not.toContain("js-confirm-form");

    // 3. Admin /articles appends ?preview=1 for unpublished draft articles
    await Article.create({
      title: "Draft Guide",
      slug: "draft-guide-preview",
      summary: "Summary",
      content: "<p>Draft body</p>",
      isPublished: false,
    });
    const articlesRes = await request(app).get(`/${adminPath}/articles`).set("Cookie", adminCookies);
    expect(articlesRes.status).toBe(200);
    expect(articlesRes.text).toContain("/blog/draft-guide-preview?preview=1");

    // 4. Admin /logs renders expandable <details> JSON meta
    await AuditLog.create({
      adminId: admin._id,
      action: "employer.update",
      targetType: "Employer",
      targetId: "507f1f77bcf86cd799439011",
      meta: { companyName: "Acme Corp", note: "Expanded JSON test" },
      ip: "127.0.0.1",
    });
    const logsRes = await request(app).get(`/${adminPath}/logs`).set("Cookie", adminCookies);
    expect(logsRes.status).toBe(200);
    expect(logsRes.text).toContain("<details");
    expect(logsRes.text).toContain("Expanded JSON test");

    // 5. Admin employer & candidate detail views: data-modal-flex and hide Approve/Ban/Unban when deletedAt is set
    const { employer: activeEmp } = await createEmployerAndCookies();
    const empDetailRes = await request(app).get(`/${adminPath}/employers/${activeEmp._id}`).set("Cookie", adminCookies);
    expect(empDetailRes.status).toBe(200);
    expect(empDetailRes.text).toContain('id="banModal"');
    expect(empDetailRes.text).toContain('data-modal-flex="true"');

    const { employer: deletedEmp } = await createEmployerAndCookies({ deletedAt: new Date() });
    const delEmpDetailRes = await request(app)
      .get(`/${adminPath}/employers/${deletedEmp._id}`)
      .set("Cookie", adminCookies);
    expect(delEmpDetailRes.status).toBe(200);
    expect(delEmpDetailRes.text).not.toContain('data-modal-open="banModal"');

    const deletedCand = await createCandidate({ deletedAt: new Date() });
    const delCandDetailRes = await request(app)
      .get(`/${adminPath}/candidates/${deletedCand._id}`)
      .set("Cookie", adminCookies);
    expect(delCandDetailRes.status).toBe(200);
    expect(delCandDetailRes.text).not.toContain('data-modal-open="banCandModal"');

    // 6. Edit job renders plain text inside textarea instead of raw <p>/<ul> tags
    const { employer: jobEmp, cookies: empCookies } = await createEmployerAndCookies();
    const htmlJob = await createJob(jobEmp, {
      title: "Plaintext Edit Job",
      description: "<p>Build distributed systems</p><ul><li>NodeJS &amp; Redis</li></ul>",
    });
    const editJobRes = await request(app).get(`/employer/jobs/${htmlJob._id}/edit`).set("Cookie", empCookies);
    expect(editJobRes.status).toBe(200);
    const textareaMatch = editJobRes.text.match(/<textarea[^>]*id="description"[^>]*>([\s\S]*?)<\/textarea>/);
    expect(textareaMatch).toBeTruthy();
    expect(textareaMatch[1]).toContain("Build distributed systems");
    expect(textareaMatch[1]).not.toContain("<p>");
    expect(textareaMatch[1]).not.toContain("<ul>");

    // 7. Hired application locks UI controls on CV-details, manage-CV, and pipeline; no FA Pro icon
    const cand = await createCandidate();
    const hiredApp = await Application.create({
      jobId: htmlJob._id,
      employerId: jobEmp._id,
      candidateId: cand._id,
      fullName: cand.fullName,
      email: cand.email,
      phone: "0901234567",
      cv: { key: "hired.pdf", originalName: "hired.pdf" },
      status: APPLICATION_STATUS.HIRED,
      interviewSchedule: {
        scheduledAt: new Date(Date.now() + 86400000),
        durationMinutes: 60,
        locationType: "online",
      },
    });
    const cvDetailRes = await request(app).get(`/employer/cvs/${hiredApp._id}`).set("Cookie", empCookies);
    expect(cvDetailRes.status).toBe(200);
    expect(cvDetailRes.text).not.toContain("fa-calendar-arrow-down");
    expect(cvDetailRes.text).toContain("fa-calendar-plus");
    expect(cvDetailRes.text).not.toContain('id="btnOpenRejectModal"');
    expect(cvDetailRes.text).not.toContain('id="formStageSelect"');

    const manageCvRes = await request(app).get("/employer/cvs").set("Cookie", empCookies);
    expect(manageCvRes.status).toBe(200);
    expect(manageCvRes.text).not.toContain('class="btn-open-reject');

    const pipeRes = await request(app).get("/employer/pipeline").set("Cookie", empCookies);
    expect(pipeRes.status).toBe(200);
    expect(pipeRes.text).toContain(`draggable="false"`);
    expect(pipeRes.text).toContain(`data-locked="true"`);

    // 8. employer-signup template renders errors.general when provided
    const pug = require("pug");
    const path = require("path");
    const signupHtml = pug.renderFile(path.join(__dirname, "../views/pages/employer-signup.pug"), {
      title: "Đăng ký",
      errors: { general: "SMTP đang bận, vui lòng thử lại sau." },
      old: {},
      csrfToken: "tok",
      currentUser: null,
      role: null,
      flash: {},
      menuData: { skills: [], cities: [], topEmployers: [] },
      siteSetting: null,
      labels: { getCityLabel: (c) => c, getPositionLabel: (p) => p, getWorkingFormLabel: (w) => w },
      safeUrl: (u) => u,
      safeJson: (d) => JSON.stringify(d),
      formatDate: () => "",
      formatDateTime: () => "",
      formatSalary: () => "",
      currentPath: "/employer/signup",
      appUrl: "http://localhost:3000",
      unreadNotificationCount: 0,
      savedJobIds: new Set(),
      next: "",
    });
    expect(signupHtml).toContain("SMTP đang bận, vui lòng thử lại sau.");
  });
});
