// tests/validators.unit.test.js
const { z } = require("zod");
const { parseWithSchema, validateJsonBody } = require("../src/validators/validate.middleware");
const {
  candidateSignupSchema,
  employerSignupSchema,
  loginSchema,
  changePasswordSchema,
} = require("../src/validators/auth.validator");
const { jobInputSchema, parseSalaryInput, MAX_SALARY } = require("../src/validators/job.validator");
const {
  applyJobSchema,
  updateApplicationStatusSchema,
} = require("../src/validators/application.validator");
const {
  aiChatSchema,
  aiMatchCvSchema,
  aiInterviewPrepSchema,
  aiGenerateJdSchema,
  aiScreenCvSchema,
  aiModerateJobSchema,
  aiDraftEmailSchema,
} = require("../src/validators/ai.validator");
const {
  createAdminSchema,
  articleInputSchema,
  moderationActionSchema,
} = require("../src/validators/admin.validator");

const VALID_OBJECT_ID = "507f1f77bcf86cd799439011";

function makeRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe("validate.middleware (parseWithSchema & validateJsonBody)", () => {
  test("parseWithSchema returns normalized success object for valid input", () => {
    const schema = z.object({ name: z.string().trim().min(2) });
    const parsed = parseWithSchema(schema, { name: "  An  " });
    expect(parsed).toEqual({
      success: true,
      data: { name: "An" },
      firstError: null,
      errors: {},
    });
  });

  test("parseWithSchema maps Zod v4 issues to errors map and firstError", () => {
    const schema = z.object({
      email: z.string().email("Email không hợp lệ"),
      age: z.number({ error: () => "Tuổi phải là số" }),
    });
    const parsed = parseWithSchema(schema, { email: "bad", age: "abc" });
    expect(parsed.success).toBe(false);
    expect(parsed.data).toBeNull();
    expect(parsed.firstError).toBe("Email không hợp lệ");
    expect(parsed.errors).toEqual({
      email: "Email không hợp lệ",
      age: "Tuổi phải là số",
    });
  });

  test("parseWithSchema falls back to 'general' key for root-level issues", () => {
    const schema = z.string({ error: () => "Phải là chuỗi" });
    const parsed = parseWithSchema(schema, { nested: true });
    expect(parsed.success).toBe(false);
    expect(parsed.firstError).toBe("Phải là chuỗi");
    expect(parsed.errors.general).toBe("Phải là chuỗi");
  });

  test("validateJsonBody attaches req.validatedBody and calls next() on valid JSON body", () => {
    const mw = validateJsonBody(aiInterviewPrepSchema);
    const req = { body: { jobId: VALID_OBJECT_ID } };
    const res = makeRes();
    const next = jest.fn();

    mw(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.validatedBody).toEqual({ jobId: VALID_OBJECT_ID });
    expect(res.status).not.toHaveBeenCalled();
  });

  test("validateJsonBody responds 400 with { success: false, message, errors } on invalid body", () => {
    const mw = validateJsonBody(aiInterviewPrepSchema);
    const req = { body: { jobId: "not-an-id" } };
    const res = makeRes();
    const next = jest.fn();

    mw(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Mã việc làm (jobId) không hợp lệ.",
      errors: { jobId: "Mã việc làm (jobId) không hợp lệ." },
    });
  });
});

describe("auth.validator schemas", () => {
  test("candidateSignupSchema & employerSignupSchema accept valid inputs and reject type confusion", () => {
    const candOk = parseWithSchema(candidateSignupSchema, {
      fullName: "Nguyễn Văn A",
      email: "  USER@Example.COM ",
      password: "Password123",
      confirmPassword: "Password123",
    });
    expect(candOk.success).toBe(true);
    expect(candOk.data.email).toBe("user@example.com");

    const candTypeConfusion = parseWithSchema(candidateSignupSchema, {
      fullName: ["ArrayName"],
      email: { $gt: "" },
      password: ["Password123"],
    });
    expect(candTypeConfusion.success).toBe(false);
    expect(candTypeConfusion.errors.fullName).toBeDefined();
    expect(candTypeConfusion.errors.email).toBeDefined();
    expect(candTypeConfusion.errors.password).toBeDefined();

    const empMismatch = parseWithSchema(employerSignupSchema, {
      companyName: "Tech VN",
      email: "hr@tech.vn",
      password: "Password123",
      confirmPassword: "Password456",
    });
    expect(empMismatch.success).toBe(false);
    expect(empMismatch.errors.confirmPassword).toBe("Mật khẩu nhập lại không khớp");
  });

  test("loginSchema & changePasswordSchema validate boundaries and reject objects/arrays", () => {
    const loginBad = parseWithSchema(loginSchema, {
      email: { $ne: null },
      password: ["secret"],
    });
    expect(loginBad.success).toBe(false);

    const samePw = parseWithSchema(changePasswordSchema, {
      currentPassword: "Password123",
      newPassword: "Password123",
      confirmPassword: "Password123",
    });
    expect(samePw.success).toBe(false);
    expect(samePw.errors.newPassword).toBe("Mật khẩu mới không được trùng với mật khẩu hiện tại");
  });
});

describe("job.validator (jobInputSchema & parseSalaryInput)", () => {
  const validJob = {
    title: "Senior NodeJS Developer",
    description: "<p>Build scalable APIs</p>",
    city: "ha-noi",
    position: "senior",
    workingForm: "remote",
    salaryMin: "1500",
    salaryMax: "3000",
    skills: "NodeJS, Docker, Redis",
    benefits: ["macbook", "salary13"],
    deadline: "2026-12-31",
  };

  test("accepts valid job payload and coerces salaries, benefits, and deadline", () => {
    const parsed = parseWithSchema(jobInputSchema, validJob);
    expect(parsed.success).toBe(true);
    expect(parsed.data.salaryMin).toBe(1500);
    expect(parsed.data.salaryMax).toBe(3000);
    expect(parsed.data.benefits).toEqual(["macbook", "salary13"]);
    expect(parsed.data.deadline).toBeInstanceOf(Date);
  });

  test("handles negotiable (empty) salary and zero salary correctly", () => {
    const parsed = parseWithSchema(jobInputSchema, {
      title: "Intern Backend",
      position: "intern",
      workingForm: "office",
      salaryMin: "0",
      salaryMax: "",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data.salaryMin).toBe(0);
    expect(parsed.data.salaryMax).toBeNull();
    expect(parsed.data.deadline).toBeNull();
  });

  test("rejects salaryMin > salaryMax, negative salary, and salary above MAX_SALARY", () => {
    const rangeErr = parseWithSchema(jobInputSchema, {
      ...validJob,
      salaryMin: "4000",
      salaryMax: "2000",
    });
    expect(rangeErr.success).toBe(false);
    expect(rangeErr.errors.salaryMax).toBe(
      "Mức lương tối đa phải lớn hơn hoặc bằng mức lương tối thiểu"
    );

    const negErr = parseWithSchema(jobInputSchema, { ...validJob, salaryMin: "-100" });
    expect(negErr.success).toBe(false);
    expect(negErr.errors.salaryMin).toBe("Mức lương không được là số âm");

    const maxErr = parseWithSchema(jobInputSchema, {
      ...validJob,
      salaryMax: String(MAX_SALARY + 1),
    });
    expect(maxErr.success).toBe(false);
    expect(maxErr.errors.salaryMax).toBe("Mức lương vượt quá giới hạn cho phép");

    expect(parseSalaryInput({ $gt: 0 }).error).toBe("Mức lương phải là số hợp lệ");
    expect(parseSalaryInput(true).error).toBe("Mức lương phải là số hợp lệ");
  });

  test("rejects missing title, invalid enums, invalid deadline, and type confusion", () => {
    const parsed = parseWithSchema(jobInputSchema, {
      title: ["Array Title"],
      position: "ceo",
      workingForm: { $ne: "" },
      city: "invalid-city",
      skills: { bad: true },
      description: 12345,
      deadline: "not-a-date",
    });
    expect(parsed.success).toBe(false);
    expect(parsed.errors.title).toBe("Tên công việc không được để trống");
    expect(parsed.errors.position).toBe("Cấp bậc không hợp lệ");
    expect(parsed.errors.workingForm).toBe("Hình thức làm việc không hợp lệ");
    expect(parsed.errors.city).toBe("Tỉnh/thành phố không hợp lệ");
    expect(parsed.errors.skills).toBeDefined();
    expect(parsed.errors.description).toBeDefined();
    expect(parsed.errors.deadline).toBe("Hạn nộp hồ sơ không hợp lệ");
  });
});

describe("application.validator schemas", () => {
  test("applyJobSchema accepts valid payload and rejects invalid/missing/type-confused inputs", () => {
    const ok = parseWithSchema(applyJobSchema, {
      fullName: "Trần Thị B",
      email: "TRANTB@GMAIL.COM",
      phone: "+84 912 345 678",
      applyType: "it_profile",
      coverLetter: "Rất mong được hợp tác.",
    });
    expect(ok.success).toBe(true);
    expect(ok.data.email).toBe("trantb@gmail.com");

    const bad = parseWithSchema(applyJobSchema, {
      fullName: ["Hack"],
      email: "invalid-email",
      phone: "123",
      applyType: "unknown",
      coverLetter: "a".repeat(5001),
    });
    expect(bad.success).toBe(false);
    expect(bad.errors.fullName).toBeDefined();
    expect(bad.errors.email).toBe("Email không đúng định dạng");
    expect(bad.errors.phone).toBe("Số điện thoại không hợp lệ");
    expect(bad.errors.applyType).toBe("Phương thức ứng tuyển không hợp lệ");
    expect(bad.errors.coverLetter).toBeDefined();
  });

  test("updateApplicationStatusSchema validates status enum and prevents oversized notes", () => {
    const ok = parseWithSchema(updateApplicationStatusSchema, {
      status: "interviewing",
      note: "Hẹn phỏng vấn vòng kỹ thuật",
    });
    expect(ok.success).toBe(true);

    const bad = parseWithSchema(updateApplicationStatusSchema, {
      status: "ghosted",
      note: "x".repeat(2001),
    });
    expect(bad.success).toBe(false);
    expect(bad.errors.status).toBe("Trạng thái hồ sơ không hợp lệ");
    expect(bad.errors.note).toBeDefined();
  });
});

describe("ai.validator schemas", () => {
  test("aiChatSchema validates message, history bounds, and rejects type confusion", () => {
    const ok = parseWithSchema(aiChatSchema, {
      message: "Tìm job NodeJS ở Hà Nội",
      history: [
        { role: "user", text: "Xin chào" },
        { role: "assistant", text: "x".repeat(2500) },
      ],
      pageContext: { pathname: "/jobs", query: { city: "ha-noi", salaryRange: "1000_2000" } },
    });
    expect(ok.success).toBe(true);
    expect(ok.data.history[1].text.length).toBe(1000);
    expect(ok.data.pageContext.query.salaryRange).toBe("1000_2000");

    const oversized = parseWithSchema(aiChatSchema, {
      message: "a".repeat(1001),
      history: Array.from({ length: 21 }, () => ({ role: "user", text: "hi" })),
    });
    expect(oversized.success).toBe(false);
    expect(oversized.errors.message).toBeDefined();
    expect(oversized.errors.history).toBeDefined();

    const typeConf = parseWithSchema(aiChatSchema, {
      message: { $regex: ".*" },
    });
    expect(typeConf.success).toBe(false);
  });

  test("aiMatchCvSchema, aiInterviewPrepSchema, aiScreenCvSchema validate ObjectId & payload limits", () => {
    expect(
      parseWithSchema(aiMatchCvSchema, { jobId: VALID_OBJECT_ID, cvText: "NodeJS developer CV" })
        .success
    ).toBe(true);
    expect(
      parseWithSchema(aiMatchCvSchema, { jobId: "bad-id", cvText: 123 }).success
    ).toBe(false);
    expect(
      parseWithSchema(aiMatchCvSchema, { jobId: VALID_OBJECT_ID, cvText: "x".repeat(20001) })
        .success
    ).toBe(false);

    expect(parseWithSchema(aiInterviewPrepSchema, { jobId: VALID_OBJECT_ID }).success).toBe(true);
    expect(parseWithSchema(aiInterviewPrepSchema, { jobId: ["123"] }).success).toBe(false);

    expect(parseWithSchema(aiScreenCvSchema, { applicationId: VALID_OBJECT_ID }).success).toBe(true);
    expect(parseWithSchema(aiScreenCvSchema, { applicationId: "short" }).success).toBe(false);
  });

  test("aiGenerateJdSchema normalizes skills string/array and rejects type confusion", () => {
    const fromStr = parseWithSchema(aiGenerateJdSchema, {
      title: "Senior Go",
      skills: "Go, Docker, ",
      position: "senior",
    });
    expect(fromStr.success).toBe(true);
    expect(fromStr.data).toEqual({
      title: "Senior Go",
      position: "senior",
      skills: [{ name: "Go" }, { name: "Docker" }],
      workingForm: "office",
      city: "hanoi",
    });

    const fromArr = parseWithSchema(aiGenerateJdSchema, {
      title: "Backend Dev",
      skills: ["NodeJS", "Redis"],
    });
    expect(fromArr.success).toBe(true);
    expect(fromArr.data.skills).toEqual([{ name: "NodeJS" }, { name: "Redis" }]);

    const bad = parseWithSchema(aiGenerateJdSchema, {
      title: "ab",
      skills: { $gt: "" },
      position: ["senior"],
    });
    expect(bad.success).toBe(false);
    expect(bad.errors.title).toBe("Tiêu đề công việc phải từ 3 đến 200 ký tự.");
    expect(bad.errors.skills).toBeDefined();
    expect(bad.errors.position).toBeDefined();
  });

  test("aiModerateJobSchema & aiDraftEmailSchema validate payloads and reject invalid types", () => {
    expect(
      parseWithSchema(aiModerateJobSchema, {
        jobId: "custom",
        title: "Java Dev",
        description: "Spring Boot",
      }).success
    ).toBe(true);

    expect(
      parseWithSchema(aiModerateJobSchema, {
        jobId: "invalid-id",
        title: ["bad"],
      }).success
    ).toBe(false);

    expect(
      parseWithSchema(aiDraftEmailSchema, {
        type: "interview",
        applicationId: VALID_OBJECT_ID,
        candidateName: "Lê Văn C",
        jobTitle: "Frontend Engineer",
      }).success
    ).toBe(true);

    expect(
      parseWithSchema(aiDraftEmailSchema, {
        type: "spam",
        notes: "n".repeat(2001),
      }).success
    ).toBe(false);
  });
});

describe("admin.validator schemas", () => {
  test("createAdminSchema validates length bounds and email format", () => {
    const ok = parseWithSchema(createAdminSchema, {
      fullName: "Admin Mới",
      email: "ADMIN@VNITJOBS.VN",
      password: "Password123",
    });
    expect(ok.success).toBe(true);
    expect(ok.data.email).toBe("admin@vnitjobs.vn");

    const bad = parseWithSchema(createAdminSchema, {
      fullName: "A",
      email: "bad-email",
      password: "123",
    });
    expect(bad.success).toBe(false);
    expect(bad.errors.fullName).toBeDefined();
    expect(bad.errors.email).toBeDefined();
    expect(bad.errors.password).toBeDefined();

    const tooLongPw = parseWithSchema(createAdminSchema, {
      fullName: "Valid Admin",
      email: "ok@vnitjobs.vn",
      password: "a".repeat(73),
    });
    expect(tooLongPw.success).toBe(false);
  });

  test("articleInputSchema validates article fields, enums, readingTime, and booleans", () => {
    const ok = parseWithSchema(articleInputSchema, {
      title: "Roadmap DevOps 2026",
      category: "career_roadmap",
      targetAudience: "candidate",
      summary: "Lộ trình chi tiết cho kỹ sư DevOps",
      content: "<p>Nội dung bài viết đầy đủ</p>",
      readingTime: "8",
      isPublished: "on",
      isGated: "false",
    });
    expect(ok.success).toBe(true);
    expect(ok.data.readingTime).toBe(8);
    expect(ok.data.isPublished).toBe(true);
    expect(ok.data.isGated).toBe(false);

    const bad = parseWithSchema(articleInputSchema, {
      title: "Hi",
      category: "invalid_cat",
      targetAudience: "alien",
      summary: "",
      content: ["not-a-string"],
      readingTime: 999,
      isPublished: "maybe",
    });
    expect(bad.success).toBe(false);
    expect(bad.errors.title).toBeDefined();
    expect(bad.errors.category).toBeDefined();
    expect(bad.errors.targetAudience).toBeDefined();
    expect(bad.errors.summary).toBeDefined();
    expect(bad.errors.content).toBeDefined();
    expect(bad.errors.readingTime).toBeDefined();
    expect(bad.errors.isPublished).toBeDefined();
  });

  test("moderationActionSchema validates actions, moderation enum, and reason bounds", () => {
    const ok = parseWithSchema(moderationActionSchema, {
      action: "hide",
      moderation: "hidden",
      reason: "Nội dung có dấu hiệu lừa đảo",
    });
    expect(ok.success).toBe(true);

    const bad = parseWithSchema(moderationActionSchema, {
      action: "destroy_all",
      moderation: "unknown",
      reason: "r".repeat(501),
    });
    expect(bad.success).toBe(false);
    expect(bad.errors.action).toBeDefined();
    expect(bad.errors.moderation).toBeDefined();
    expect(bad.errors.reason).toBeDefined();
  });
});
