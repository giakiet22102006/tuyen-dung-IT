// tests/admin_account.test.js
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const { Admin, AuditLog } = require("../src/models");
const { ADMIN_ROLES, ADMIN_STATUS } = require("../src/config/constants");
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
  await Admin.deleteMany({});
  await AuditLog.deleteMany({});
});

describe("Superadmin Admin Account Management (/admin/admins)", () => {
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
    const m =
      res.text.match(/name="_csrf"\s+value="([^"]+)"/) ||
      res.text.match(/meta name="csrf-token" content="([^"]+)"/);
    return {
      csrfToken: m ? m[1] : "",
      cookies: merged,
      res,
    };
  }

  async function createAndLoginAdmin({
    fullName = "Super Administrator",
    email = "superadmin@vnitjobs.vn",
    password = "SuperSecret123!",
    role = ADMIN_ROLES.SUPERADMIN,
  } = {}) {
    const passwordHash = await hashPassword(password);
    const admin = await Admin.create({
      fullName,
      email,
      password: passwordHash,
      role,
      status: ADMIN_STATUS.ACTIVE,
    });

    const { csrfToken, cookies: c1 } = await getCsrfAndCookies("/admin/login");
    const loginRes = await request(app)
      .post("/admin/login")
      .set("Cookie", c1)
      .send({ _csrf: csrfToken, email, password });

    const sessionCookies = mergeCookies(c1, loginRes.headers["set-cookie"] || []);
    return { admin, sessionCookies };
  }

  test("1. Unauthenticated request to /admin/admins redirects to login", async () => {
    const res = await request(app).get("/admin/admins");
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain("/admin/login");
  });

  test("2. Regular admin is blocked from /admin/admins (GET & POST) and sidebar hides menu", async () => {
    const { sessionCookies } = await createAndLoginAdmin({
      fullName: "Reviewer Admin",
      email: "reviewer@vnitjobs.vn",
      role: ADMIN_ROLES.ADMIN,
    });

    const dashRes = await request(app).get("/admin").set("Cookie", sessionCookies);
    expect(dashRes.status).toBe(200);
    expect(dashRes.text).not.toContain('href="/admin/admins"');

    const getJsonRes = await request(app)
      .get("/admin/admins")
      .set("Accept", "application/json")
      .set("Cookie", sessionCookies);
    expect(getJsonRes.status).toBe(403);

    const { csrfToken, cookies } = await getCsrfAndCookies("/admin", sessionCookies);
    const postRes = await request(app)
      .post("/admin/admins/create")
      .set("Accept", "application/json")
      .set("Cookie", cookies)
      .send({
        _csrf: csrfToken,
        fullName: "Rogue Admin",
        email: "rogue@vnitjobs.vn",
        password: "Password123!",
      });
    expect(postRes.status).toBe(403);

    const rogue = await Admin.findOne({ email: "rogue@vnitjobs.vn" });
    expect(rogue).toBeNull();
  });

  test("3. Superadmin creates admin (role forced to admin, mass-assignment blocked) and logs AuditLog", async () => {
    const { sessionCookies } = await createAndLoginAdmin();

    const { csrfToken, cookies, res: pageRes } = await getCsrfAndCookies(
      "/admin/admins",
      sessionCookies
    );
    expect(pageRes.status).toBe(200);
    expect(pageRes.text).toContain("Quản lý Quản trị viên");
    expect(pageRes.text).toContain('href="/admin/admins"');

    const createRes = await request(app)
      .post("/admin/admins/create")
      .set("Cookie", cookies)
      .send({
        _csrf: csrfToken,
        fullName: "Reviewer Team",
        email: "team.reviewer@vnitjobs.vn",
        password: "TempPassword123!",
        role: "superadmin", // cố tình gửi superadmin để test chống mass assignment
      });

    expect(createRes.status).toBe(302);
    expect(createRes.headers.location).toContain("/admin/admins");

    const created = await Admin.findOne({ email: "team.reviewer@vnitjobs.vn" }).select("+password");
    expect(created).toBeTruthy();
    expect(created.role).toBe(ADMIN_ROLES.ADMIN);
    expect(created.status).toBe(ADMIN_STATUS.ACTIVE);
    expect(await bcrypt.compare("TempPassword123!", created.password)).toBe(true);

    const log = await AuditLog.findOne({
      action: "admin.account.create",
      targetId: String(created._id),
    });
    expect(log).toBeTruthy();
    expect(log.targetType).toBe("Admin");
  });

  test("4. Superadmin ban immediately revokes active admin session; unban restores access", async () => {
    const { sessionCookies: superCookies } = await createAndLoginAdmin();
    const { admin: subAdmin, sessionCookies: subCookies } = await createAndLoginAdmin({
      fullName: "Sub Admin",
      email: "subadmin@vnitjobs.vn",
      role: ADMIN_ROLES.ADMIN,
    });

    // Trước khi ban, subAdmin vào /admin bình thường
    const beforeBan = await request(app).get("/admin").set("Cookie", subCookies);
    expect(beforeBan.status).toBe(200);

    // Superadmin ban subAdmin
    const { csrfToken, cookies } = await getCsrfAndCookies("/admin/admins", superCookies);
    const banRes = await request(app)
      .post(`/admin/admins/${subAdmin._id}/ban`)
      .set("Cookie", cookies)
      .send({ _csrf: csrfToken });
    expect(banRes.status).toBe(302);

    const bannedInDb = await Admin.findById(subAdmin._id);
    expect(bannedInDb.status).toBe(ADMIN_STATUS.BANNED);
    expect(bannedInDb.tokenVersion).toBeGreaterThan(subAdmin.tokenVersion);

    // Session cũ của subAdmin bị đá ngay lập tức
    const afterBan = await request(app).get("/admin").set("Cookie", subCookies);
    expect(afterBan.status).toBe(302);
    expect(afterBan.headers.location).toContain("/admin/login");

    // Superadmin unban subAdmin
    const { csrfToken: csrf2, cookies: c2 } = await getCsrfAndCookies("/admin/admins", cookies);
    const unbanRes = await request(app)
      .post(`/admin/admins/${subAdmin._id}/unban`)
      .set("Cookie", c2)
      .send({ _csrf: csrf2 });
    expect(unbanRes.status).toBe(302);

    const unbannedInDb = await Admin.findById(subAdmin._id);
    expect(unbannedInDb.status).toBe(ADMIN_STATUS.ACTIVE);
  });

  test("5. Superadmin resets admin password, bumps tokenVersion, and does not log plaintext password", async () => {
    const { sessionCookies: superCookies } = await createAndLoginAdmin();
    const { admin: subAdmin } = await createAndLoginAdmin({
      fullName: "Reset Target",
      email: "reset.target@vnitjobs.vn",
      password: "OldPassword123!",
      role: ADMIN_ROLES.ADMIN,
    });

    const { csrfToken, cookies } = await getCsrfAndCookies("/admin/admins", superCookies);
    const resetRes = await request(app)
      .post(`/admin/admins/${subAdmin._id}/reset-password`)
      .set("Cookie", cookies)
      .send({ _csrf: csrfToken, newPassword: "NewResetPassword456!" });
    expect(resetRes.status).toBe(302);

    const updated = await Admin.findById(subAdmin._id).select("+password");
    expect(await bcrypt.compare("NewResetPassword456!", updated.password)).toBe(true);
    expect(await bcrypt.compare("OldPassword123!", updated.password)).toBe(false);
    expect(updated.tokenVersion).toBeGreaterThan(subAdmin.tokenVersion);

    const log = await AuditLog.findOne({ action: "admin.account.reset_password" });
    expect(log).toBeTruthy();
    expect(JSON.stringify(log.meta)).not.toContain("NewResetPassword456!");
  });

  test("6. Superadmin cannot ban or delete self, and can delete regular admin", async () => {
    const { admin: superAdmin, sessionCookies: superCookies } = await createAndLoginAdmin();
    const { admin: subAdmin } = await createAndLoginAdmin({
      fullName: "Deletable Admin",
      email: "delete.me@vnitjobs.vn",
      role: ADMIN_ROLES.ADMIN,
    });

    const { csrfToken, cookies } = await getCsrfAndCookies("/admin/admins", superCookies);

    // Chặn tự khóa chính mình
    await request(app)
      .post(`/admin/admins/${superAdmin._id}/ban`)
      .set("Cookie", cookies)
      .send({ _csrf: csrfToken });
    const selfAfterBan = await Admin.findById(superAdmin._id);
    expect(selfAfterBan.status).toBe(ADMIN_STATUS.ACTIVE);

    // Chặn tự xóa chính mình
    const { csrfToken: csrf2, cookies: c2 } = await getCsrfAndCookies("/admin/admins", cookies);
    await request(app)
      .post(`/admin/admins/${superAdmin._id}/delete`)
      .set("Cookie", c2)
      .send({ _csrf: csrf2 });
    expect(await Admin.findById(superAdmin._id)).toBeTruthy();

    // Xóa admin thường thành công
    const { csrfToken: csrf3, cookies: c3 } = await getCsrfAndCookies("/admin/admins", c2);
    const delRes = await request(app)
      .post(`/admin/admins/${subAdmin._id}/delete`)
      .set("Cookie", c3)
      .send({ _csrf: csrf3 });
    expect(delRes.status).toBe(302);
    expect(await Admin.findById(subAdmin._id)).toBeNull();

    const delLog = await AuditLog.findOne({ action: "admin.account.delete" });
    expect(delLog).toBeTruthy();
    expect(delLog.meta.email).toBe("delete.me@vnitjobs.vn");
  });
});
