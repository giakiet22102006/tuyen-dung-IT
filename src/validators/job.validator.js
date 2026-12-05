// src/validators/job.validator.js
const { z } = require("zod");
const { CITIES, POSITIONS, WORKING_FORMS, BENEFITS } = require("../config/constants");

const MAX_SALARY = 1000000000;
const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const ALLOWED_POSITION_VALUES = new Set(POSITIONS.map((p) => p.value));
const ALLOWED_WORKING_FORM_VALUES = new Set(WORKING_FORMS.map((w) => w.value));
const ALLOWED_BENEFIT_VALUES = new Set(BENEFITS.map((b) => b.value));

/**
 * Parse mức lương: "" / undefined / null → null (thỏa thuận), "0" → 0,
 * số âm / vượt giới hạn / không phải số → { error }.
 */
function parseSalaryInput(raw) {
  if (raw === undefined || raw === null) return { value: null };
  if (typeof raw === "boolean" || (typeof raw === "object" && !Array.isArray(raw))) {
    return { error: "Mức lương phải là số hợp lệ" };
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0) return { value: null };
    raw = raw[0];
    if (typeof raw === "object" || typeof raw === "boolean") {
      return { error: "Mức lương phải là số hợp lệ" };
    }
  }
  const str = String(raw).trim();
  if (str === "") return { value: null };
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    return { error: "Mức lương phải là số hợp lệ" };
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { error: "Mức lương phải là số hợp lệ" };
  }
  if (num < 0) {
    return { error: "Mức lương không được là số âm" };
  }
  if (num > MAX_SALARY) {
    return { error: "Mức lương vượt quá giới hạn cho phép" };
  }
  return { value: num };
}

const salaryFieldSchema = z.any().optional().transform((raw, ctx) => {
  const parsed = parseSalaryInput(raw);
  if (parsed.error) {
    ctx.addIssue({
      code: "custom",
      message: parsed.error,
    });
    return z.NEVER;
  }
  return parsed.value;
});

const optionalCitySchema = z.any().optional().transform((raw, ctx) => {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string" || !ALLOWED_CITY_VALUES.has(raw.trim())) {
    ctx.addIssue({
      code: "custom",
      message: "Tỉnh/thành phố không hợp lệ",
    });
    return z.NEVER;
  }
  return raw.trim();
});

const skillsFieldSchema = z.any().optional().transform((raw, ctx) => {
  if (raw === undefined || raw === null || raw === "") return "";
  if (typeof raw === "string") {
    if (raw.length > 1000) {
      ctx.addIssue({
        code: "custom",
        message: "Danh sách kỹ năng tối đa 1.000 ký tự",
      });
      return z.NEVER;
    }
    return raw;
  }
  if (Array.isArray(raw) && raw.every((item) => typeof item === "string")) {
    const joined = raw.map((s) => s.trim()).filter(Boolean).join(", ");
    if (joined.length > 1000) {
      ctx.addIssue({
        code: "custom",
        message: "Danh sách kỹ năng tối đa 1.000 ký tự",
      });
      return z.NEVER;
    }
    return joined;
  }
  ctx.addIssue({
    code: "custom",
    message: "Danh sách kỹ năng không hợp lệ",
  });
  return z.NEVER;
});

const benefitsFieldSchema = z.any().optional().transform((raw, ctx) => {
  if (raw === undefined || raw === null || raw === "") return [];
  let items;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    items = trimmed ? [trimmed] : [];
  } else if (Array.isArray(raw)) {
    if (!raw.every((item) => typeof item === "string")) {
      ctx.addIssue({
        code: "custom",
        message: "Danh sách đãi ngộ không hợp lệ",
      });
      return z.NEVER;
    }
    items = raw.map((item) => item.trim()).filter(Boolean);
  } else {
    ctx.addIssue({
      code: "custom",
      message: "Danh sách đãi ngộ không hợp lệ",
    });
    return z.NEVER;
  }

  if (items.length > 20) {
    ctx.addIssue({
      code: "custom",
      message: "Tối đa 20 đãi ngộ",
    });
    return z.NEVER;
  }

  if (items.some((item) => !ALLOWED_BENEFIT_VALUES.has(item))) {
    ctx.addIssue({
      code: "custom",
      message: "Danh sách đãi ngộ không hợp lệ",
    });
    return z.NEVER;
  }

  return Array.from(new Set(items));
});

const deadlineFieldSchema = z.any().optional().transform((raw, ctx) => {
  if (raw === undefined || raw === null || raw === "") return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      ctx.addIssue({
        code: "custom",
        message: "Hạn nộp hồ sơ không hợp lệ",
      });
      return z.NEVER;
    }
    return raw;
  }
  if (typeof raw !== "string") {
    ctx.addIssue({
      code: "custom",
      message: "Hạn nộp hồ sơ không hợp lệ",
    });
    return z.NEVER;
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    ctx.addIssue({
      code: "custom",
      message: "Hạn nộp hồ sơ không hợp lệ",
    });
    return z.NEVER;
  }
  return parsed;
});

const descriptionFieldSchema = z.any().optional().transform((raw, ctx) => {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") {
    ctx.addIssue({
      code: "custom",
      message: "Mô tả công việc không hợp lệ",
    });
    return z.NEVER;
  }
  if (raw.length > 50000) {
    ctx.addIssue({
      code: "custom",
      message: "Mô tả công việc tối đa 50.000 ký tự",
    });
    return z.NEVER;
  }
  return raw;
});

const isDraftFieldSchema = z.any().optional().transform((raw) => {
  if (raw === true || raw === 1) return true;
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    return normalized === "true" || normalized === "on" || normalized === "1";
  }
  return false;
});

const saveModeFieldSchema = z.any().optional().transform((raw) => {
  if (typeof raw === "string" && raw.trim().toLowerCase() === "draft") {
    return "draft";
  }
  return "publish";
});

const jobInputSchema = z
  .object({
    title: z
      .string({
        error: () => "Tên công việc không được để trống",
      })
      .trim()
      .min(1, "Tên công việc không được để trống")
      .max(200, "Tên công việc tối đa 200 ký tự"),
    description: descriptionFieldSchema,
    city: optionalCitySchema,
    position: z
      .string({
        error: () => "Cấp bậc không hợp lệ",
      })
      .refine((val) => ALLOWED_POSITION_VALUES.has(val), {
        message: "Cấp bậc không hợp lệ",
      }),
    workingForm: z
      .string({
        error: () => "Hình thức làm việc không hợp lệ",
      })
      .refine((val) => ALLOWED_WORKING_FORM_VALUES.has(val), {
        message: "Hình thức làm việc không hợp lệ",
      }),
    salaryMin: salaryFieldSchema,
    salaryMax: salaryFieldSchema,
    skills: skillsFieldSchema,
    benefits: benefitsFieldSchema,
    deadline: deadlineFieldSchema,
    isDraft: isDraftFieldSchema,
    saveMode: saveModeFieldSchema,
  })
  .superRefine((data, ctx) => {
    if (
      data.salaryMin !== null &&
      data.salaryMax !== null &&
      data.salaryMin > data.salaryMax
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["salaryMax"],
        message:
          "Mức lương tối đa phải lớn hơn hoặc bằng mức lương tối thiểu",
      });
    }
  });

module.exports = {
  MAX_SALARY,
  parseSalaryInput,
  jobInputSchema,
};
