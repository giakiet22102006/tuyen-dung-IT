// src/validators/validate.middleware.js

/**
 * Validate payload với Zod v4 schema và chuẩn hóa kết quả trả về.
 * Lưu ý: Zod v4 dùng `result.error.issues` (không phải `.errors`).
 */
function parseWithSchema(schema, payload) {
  const result = schema.safeParse(payload);
  if (result.success) {
    return {
      success: true,
      data: result.data,
      firstError: null,
      errors: {},
    };
  }

  const issues = Array.isArray(result.error && result.error.issues)
    ? result.error.issues
    : [];
  const errors = {};

  for (const issue of issues) {
    const key =
      Array.isArray(issue.path) && issue.path.length > 0
        ? String(issue.path[0])
        : "general";
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }

  const firstError =
    (issues[0] && issues[0].message) || "Dữ liệu không hợp lệ";

  return {
    success: false,
    data: null,
    firstError,
    errors,
  };
}

/**
 * Express middleware validate JSON body cho API endpoints.
 * Trả về 400 `{ success: false, message: firstError, errors }` khi dữ liệu không hợp lệ.
 */
function validateJsonBody(schema) {
  return (req, res, next) => {
    const parsed = parseWithSchema(schema, req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.firstError,
        errors: parsed.errors,
      });
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

module.exports = {
  parseWithSchema,
  validateJsonBody,
};
