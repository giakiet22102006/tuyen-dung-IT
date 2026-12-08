// src/controllers/client/clientStatic.controller.js
const {
  getTotalPublicJobsCount,
  getLatestPublicJobs,
  getTopEmployers,
  getRecommendedJobsForCandidate,
  buildPublicActiveJobFilter,
} = require("../../services/job.service");
const {
  getSafeBackRedirect,
  wantsJson: checkWantsJson,
  wantsMarkdown,
} = require("../../utils/securityHelpers");
const { CITIES, EMPLOYER_STATUS } = require("../../config/constants");
const { Feedback, Setting, Candidate, Employer, Job } = require("../../models");
const { defaultAbout } = require("../../models/setting.model");
const { chatWithSupportAssistant } = require("../../services/ai.service");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { parseWithSchema } = require("../../validators/validate.middleware");
const { aiChatSchema } = require("../../validators/ai.validator");

const FEEDBACK_TYPES = ["bug", "rating", "suggestion", "contact"];
const ALLOWED_CHAT_QUERY_KEYS = ["keyword", "city", "position", "workingForm", "benefit", "skill"];
const ABOUT_STATS_TTL_MS = 60_000;
let cachedAboutStats = null;
let cachedAboutStatsAt = 0;

async function getLiveAboutStats() {
  if (
    process.env.NODE_ENV !== "test" &&
    cachedAboutStats &&
    Date.now() - cachedAboutStatsAt < ABOUT_STATS_TTL_MS
  ) {
    return cachedAboutStats;
  }

  const [totalActiveJobs, totalActiveEmployers, totalCandidates] = await Promise.all([
    Job.countDocuments(buildPublicActiveJobFilter()),
    Employer.countDocuments({ status: EMPLOYER_STATUS.ACTIVE, deletedAt: null }),
    Candidate.countDocuments({ deletedAt: null }),
  ]);

  const stats = { totalActiveJobs, totalActiveEmployers, totalCandidates };
  if (process.env.NODE_ENV !== "test") {
    cachedAboutStats = stats;
    cachedAboutStatsAt = Date.now();
  }
  return stats;
}

function resolveAboutStatValue(configured, fallbackDefault, liveCount) {
  const trimmed = typeof configured === "string" ? configured.trim() : "";
  if (trimmed && trimmed !== fallbackDefault) return trimmed;
  if (liveCount > 0) return liveCount.toLocaleString("vi-VN");
  return trimmed || fallbackDefault;
}

function buildResolvedAboutStats(about, liveStats) {
  return {
    jobs: resolveAboutStatValue(about.statsJobs, defaultAbout.statsJobs, liveStats.totalActiveJobs),
    jobsLabel: about.statsJobsLabel || defaultAbout.statsJobsLabel,
    companies: resolveAboutStatValue(
      about.statsCompanies,
      defaultAbout.statsCompanies,
      liveStats.totalActiveEmployers
    ),
    companiesLabel: about.statsCompaniesLabel || defaultAbout.statsCompaniesLabel,
    candidates: resolveAboutStatValue(
      about.statsCandidates,
      defaultAbout.statsCandidates,
      liveStats.totalCandidates
    ),
    candidatesLabel: about.statsCandidatesLabel || defaultAbout.statsCandidatesLabel,
  };
}

function buildIndexMarkdown(baseUrl, totalPublicJobs, topEmployers) {
  const cleanBaseUrl = String(baseUrl || "https://tuyen-dung-it.vercel.app").replace(/\/+$/, "");
  const employersList = topEmployers
    .map((e) => `- [${e.companyName}](${cleanBaseUrl}/companies/${e.slug}) (${e.jobCount || 0} việc làm mở)`)
    .join("\n");

  return `---
title: VN.ITJobs - Nền tảng tuyển dụng IT & Việc làm Developer hàng đầu Việt Nam
url: ${cleanBaseUrl}/
agent:
  endpoint: ${cleanBaseUrl}/.well-known/search
  method: GET
  instructions: Query active IT jobs in Vietnam with GET /.well-known/search?q={query} and Accept: text/markdown
  documentation: ${cleanBaseUrl}/llms.txt
---

# VN.ITJobs - Nền tảng tuyển dụng IT & Việc làm Developer hàng đầu Việt Nam

> VN.ITJobs (${cleanBaseUrl}) là nền tảng tuyển dụng công nghệ thông tin chuyên biệt tại Việt Nam. Nền tảng kết nối trực tiếp lập trình viên với doanh nghiệp công nghệ, cung cấp công cụ so khớp CV bằng AI, tra cứu lương IT và đánh giá môi trường làm việc minh bạch.

Hiện có **${totalPublicJobs}** việc làm IT đang mở tại Hà Nội, TP. Hồ Chí Minh, Đà Nẵng và Remote.

## Nhà tuyển dụng công nghệ hàng đầu
${employersList || "- FPT Software, Techcombank, MoMo, VNG, Viettel"}

## Danh mục việc làm IT & Chuyên môn nổi bật
- **Frontend & Web Development**: ReactJS, Next.js, VueJS, Angular, TypeScript.
- **Backend & Cloud Architecture**: Node.js, Java Spring Boot, Golang, Python, Microservices, AWS, Docker, Kubernetes.
- **Mobile Development**: Flutter, React Native, iOS Swift, Android Kotlin.
- **Trí tuệ nhân tạo & Dữ liệu (AI / ML)**: Machine Learning, Deep Learning, LLM, Computer Vision, Data Engineering.
- **DevOps, SRE & Cloud**: CI/CD, Terraform, AWS, Azure, GCP, An toàn thông tin.
- **Quản lý dự án & QA/QC**: Automation Test, Manual Test, Scrum Master, Product Owner.

## Dành cho AI Agents & Nhà phát triển
- **Search for Agents**: [${cleanBaseUrl}/.well-known/search](${cleanBaseUrl}/.well-known/search)
- **Model Context Protocol (MCP) Server**: [${cleanBaseUrl}/mcp](${cleanBaseUrl}/mcp)
- **MCP Server Card (SEP-1649)**: [${cleanBaseUrl}/.well-known/mcp/server-card.json](${cleanBaseUrl}/.well-known/mcp/server-card.json)
- **API Catalog (RFC 9727)**: [${cleanBaseUrl}/.well-known/api-catalog](${cleanBaseUrl}/.well-known/api-catalog)
- **AI Resource Catalog (ARD)**: [${cleanBaseUrl}/.well-known/ai-catalog.json](${cleanBaseUrl}/.well-known/ai-catalog.json)
- **Agent Skills Index**: [${cleanBaseUrl}/.well-known/agent-skills/index.json](${cleanBaseUrl}/.well-known/agent-skills/index.json)
- **Developer Documentation & Portal**: [${cleanBaseUrl}/docs](${cleanBaseUrl}/docs)
- **OpenAPI 3.1 Spec**: [${cleanBaseUrl}/openapi.json](${cleanBaseUrl}/openapi.json)
- **Agent Instructions (when to use)**: [${cleanBaseUrl}/.well-known/agent-instructions.md](${cleanBaseUrl}/.well-known/agent-instructions.md)
- **LLM Context File**: [${cleanBaseUrl}/llms.txt](${cleanBaseUrl}/llms.txt)
- **Sitemap**: [${cleanBaseUrl}/sitemap.xml](${cleanBaseUrl}/sitemap.xml)

## Điều hướng chính
- [Tìm kiếm việc làm IT](/search)
- [Danh sách công ty IT](/companies)
- [Tra cứu mức lương IT](/salary)
- [Cẩm nang nghề nghiệp](/blog)
- [Về chúng tôi](/about)
- [Liên hệ ban quản trị](/contact)
- [Chính sách bảo mật](/privacy)
`;
}

function buildAboutMarkdown(about, aboutStats = null) {
  const a = { ...defaultAbout, ...(about || {}) };
  const stats = aboutStats || {
    jobs: a.statsJobs,
    jobsLabel: a.statsJobsLabel,
    companies: a.statsCompanies,
    companiesLabel: a.statsCompaniesLabel,
    candidates: a.statsCandidates,
    candidatesLabel: a.statsCandidatesLabel,
  };
  return `# ${a.title}

${a.subtitle}

## 1. Giới thiệu tổng quan
${a.overviewParagraph1}

${a.overviewParagraph2}

## 2. Sứ mệnh & Tầm nhìn
- Sứ mệnh: ${a.mission}
- Tầm nhìn: ${a.vision}

## 3. Các con số ấn tượng
- ${stats.jobsLabel}: ${stats.jobs}
- ${stats.companiesLabel}: ${stats.companies}
- ${stats.candidatesLabel}: ${stats.candidates}

## 4. Thông tin pháp lý & Trụ sở
- Pháp nhân: ${a.companyName}
- Giấy phép ĐKDN: ${a.businessCode}
- Trụ sở chính: ${a.headOffice}
- Văn phòng đại diện: ${a.branchOffice}
- Email: ${a.email} | Hotline: ${a.hotline}
`;
}

function buildContactMarkdown(siteSetting) {
  return `# Liên hệ Ban Quản Trị - VN.ITJobs

## Thông tin văn phòng
- Trụ sở Hà Nội: ${siteSetting.headOffice || "Tầng 12, Tòa nhà Keangnam Landmark 72, Đường Phạm Hùng, Phường Mễ Trì, Quận Nam Từ Liêm, TP. Hà Nội."}
- Hotline Miền Bắc: ${siteSetting.hotline || "+84-24-3768-9999"}
- Chi nhánh TP.HCM: ${siteSetting.branchOffice || "Tầng 6, Bitexco Financial Tower, Số 2 Hải Triều, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh."}
- Hotline Miền Nam: +84-28-3829-8888

## Kênh hỗ trợ chuyên biệt
- Email chung: ${siteSetting.email || "contact@vn-itjobs.com"}
- Hỗ trợ Ứng viên: candidate-care@vn-itjobs.com
- Hỗ trợ Doanh nghiệp tuyển dụng: employer@vn-itjobs.com
- Hợp tác & Truyền thông: partnership@vn-itjobs.com
- Giờ làm việc: Thứ Hai - Thứ Sáu: 08:30 - 18:00 (GMT+7)
`;
}

const PRIVACY_MARKDOWN = `# Chính Sách Bảo Mật Thông Tin (Privacy Policy) - VN.ITJobs

VN.ITJobs cam kết bảo vệ dữ liệu cá nhân của người dùng theo Nghị định 13/2023/NĐ-CP và Luật An toàn thông tin mạng Việt Nam.

## 1. Dữ liệu thu thập
- Ứng viên: Họ tên, email, số điện thoại, vị trí chuyên môn, kỹ năng, mức lương mong muốn, tệp CV đính kèm.
- Nhà tuyển dụng: Tên doanh nghiệp, mã số thuế, địa chỉ, thông tin đại diện tuyển dụng, tin tuyển dụng.
- Kỹ thuật: Địa chỉ IP, cookie phiên bảo mật, thiết bị truy cập.

## 2. Mục đích sử dụng
- Kết nối hồ sơ ứng viên với nhà tuyển dụng khi ứng viên chủ động nộp đơn.
- Tự động phân tích và so khớp kỹ năng bằng AI (AI Matching Engine).
- Gửi thông báo việc làm mới và mã bảo mật OTP.
- Tổng hợp báo cáo thống kê lương IT ẩn danh.

## 3. Quyền của người dùng
- Người dùng có toàn quyền truy cập, chỉnh sửa, yêu cầu trích xuất hoặc xóa bỏ tài khoản và dữ liệu cá nhân bất cứ lúc nào qua email privacy@vn-itjobs.com.
- Tuyệt đối không chia sẻ dữ liệu cho bên thứ ba vì mục đích quảng cáo khi chưa có sự đồng ý.

## 4. Liên hệ bảo vệ dữ liệu
- Công ty Cổ phần Công nghệ VN.ITJobs Việt Nam
- Địa chỉ: Tầng 12, Tòa nhà Keangnam Landmark 72, Đường Phạm Hùng, Nam Từ Liêm, Hà Nội.
- Hotline: +84-24-3768-9999 | Email: privacy@vn-itjobs.com
`;

function buildDocsMarkdown(baseUrl) {
  return `# VN.ITJobs Developer Portal & AI Integration

Tài liệu lập trình viên, OpenAPI Specification và Model Context Protocol (MCP) Server cho AI Agents.

## 1. Model Context Protocol (MCP) Server
- Streamable HTTP Transport Endpoint: \`POST ${baseUrl}/mcp\`
- Protocol Version: 2024-11-05
- Discovery Manifest: \`${baseUrl}/.well-known/mcp\`
- Available Tools (6): \`search_jobs\`, \`get_job_details\`, \`get_company_details\`, \`calculate_salary\`, \`list_companies\`, \`get_platform_info\`.

## 2. OpenAPI 3.1 Spec
- URL: [${baseUrl}/openapi.json](${baseUrl}/openapi.json)

## 3. Markdown Content Negotiation (acceptmarkdown.com)
- Supply header \`Accept: text/markdown\` to any public page (\`/\`, \`/about\`, \`/contact\`, \`/privacy\`, \`/docs\`).

## 4. REST Endpoints
- Autocomplete: \`GET /api/search/suggestions?q={query}\`
- Salary: \`GET /api/salary/calculate?position={pos}&skill={skill}&city={city}\`
- Feedback: \`POST /api/feedback\`
`;
}

function sanitizePageContext(pageContext) {
  if (!pageContext || typeof pageContext !== "object") {
    return null;
  }
  const rawQuery = pageContext.query && typeof pageContext.query === "object" ? pageContext.query : {};
  const safeQuery = {};
  for (const k of ALLOWED_CHAT_QUERY_KEYS) {
    if (rawQuery[k] !== undefined && rawQuery[k] !== null && String(rawQuery[k]).trim() !== "") {
      safeQuery[k] = String(rawQuery[k]).trim().slice(0, 100);
    }
  }
  return {
    pathname: typeof pageContext.pathname === "string" ? pageContext.pathname.slice(0, 200) : "",
    activeJobSlug: typeof pageContext.activeJobSlug === "string" ? pageContext.activeJobSlug.trim().slice(0, 160) : "",
    activeCompanySlug: typeof pageContext.activeCompanySlug === "string" ? pageContext.activeCompanySlug.trim().slice(0, 160) : "",
    query: safeQuery,
  };
}

const renderIndex = async (req, res) => {
  res.vary("Accept");

  const [totalPublicJobs, marqueeEmployers, latestJobs] = await Promise.all([
    getTotalPublicJobsCount(),
    getTopEmployers(16),
    getLatestPublicJobs(6),
  ]);
  const topEmployers = (marqueeEmployers || []).slice(0, 9);

  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildIndexMarkdown(env.APP_URL, totalPublicJobs, topEmployers));
  }

  const topSkills = (res.locals.menuData && res.locals.menuData.skills) || [];
  let recommendedJobs = [];
  if (req.role === "candidate" && req.user) {
    const cand = await Candidate.findById(req.user._id).select("itProfile").lean();
    if (cand) {
      recommendedJobs = await getRecommendedJobsForCandidate(cand, 6);
    }
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/index", {
    title: "VN.ITJobs - Tuyển dụng IT & Việc làm Developer Việt Nam",
    totalPublicJobs,
    topEmployers,
    marqueeEmployers,
    latestJobs,
    recommendedJobs,
    topSkills,
    cities: CITIES,
    selectedCity: "",
    keyword: "",
  });
};

const renderAbout = async (req, res) => {
  res.vary("Accept");
  let settingDoc;
  let liveStats = { totalActiveJobs: 0, totalActiveEmployers: 0, totalCandidates: 0 };
  try {
    [settingDoc, liveStats] = await Promise.all([Setting.getSettings(), getLiveAboutStats()]);
  } catch (err) {
    logger.error({ err }, "Lỗi lấy cấu hình Setting hoặc thống kê live /about");
  }
  const about = settingDoc && settingDoc.about ? settingDoc.about : {};
  const aboutStats = buildResolvedAboutStats(about, liveStats);

  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildAboutMarkdown(about, aboutStats));
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/about", {
    title: `${about.title || "Về chúng tôi"} - VN.ITJobs | Nền tảng tuyển dụng IT hàng đầu Việt Nam`,
    about,
    aboutStats,
    liveStats,
  });
};

const renderContact = async (req, res) => {
  res.vary("Accept");
  let siteSetting = {};
  try {
    const settingDoc = await Setting.getSettings();
    siteSetting = settingDoc && settingDoc.about ? settingDoc.about : {};
  } catch (err) {
    logger.error({ err }, "Lỗi lấy cấu hình Setting (contact)");
  }
  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildContactMarkdown(siteSetting));
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/contact", {
    title: "Liên hệ - VN.ITJobs | Hỗ trợ Ứng viên & Nhà tuyển dụng công nghệ",
    siteSetting,
  });
};

const renderPrivacy = (req, res) => {
  res.vary("Accept");
  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(PRIVACY_MARKDOWN);
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/privacy", {
    title: "Chính sách bảo mật thông tin - VN.ITJobs",
  });
};

const renderDocs = (req, res) => {
  res.vary("Accept");
  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildDocsMarkdown(env.APP_URL));
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/docs", {
    title: "Tài liệu Lập trình viên & Tích hợp AI Agent - VN.ITJobs Developer Portal",
  });
};

function validateFeedbackBody(body) {
  const { content, title, contactEmail, contactName } = body;
  if (typeof content !== "string" || !content.trim()) {
    return "Vui lòng nhập nội dung phản hồi.";
  }
  if (content.trim().length > 3000) {
    return "Nội dung phản hồi tối đa 3000 ký tự.";
  }
  if (typeof title === "string" && title.trim().length > 150) {
    return "Tiêu đề tối đa 150 ký tự.";
  }
  if (typeof contactEmail === "string" && contactEmail.trim().length > 254) {
    return "Email liên hệ tối đa 254 ký tự.";
  }
  if (typeof contactName === "string" && contactName.trim().length > 120) {
    return "Tên liên hệ tối đa 120 ký tự.";
  }
  const trimmedEmail = typeof contactEmail === "string" ? contactEmail.trim() : "";
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
    return "Email liên hệ không hợp lệ.";
  }
  return null;
}

function resolveFeedbackContact(body, user) {
  const trimmedEmail = typeof body.contactEmail === "string" ? body.contactEmail.trim() : "";
  const trimmedName = typeof body.contactName === "string" ? body.contactName.trim() : "";
  const fallbackEmail = user ? String(user.email || "") : "";
  const fallbackName = user ? String(user.fullName || user.companyName || "") : "";
  return {
    contactEmail: (trimmedEmail || fallbackEmail).slice(0, 254),
    contactName: (trimmedName || fallbackName).slice(0, 120),
  };
}

function buildFeedbackPayload(body, req) {
  const { type, rating, title, content, url } = body;
  const numRating = Number(rating);
  const { contactEmail, contactName } = resolveFeedbackContact(body, req.user);
  return {
    type: FEEDBACK_TYPES.includes(type) ? type : "bug",
    rating: Number.isInteger(numRating) && numRating >= 1 && numRating <= 5 ? numRating : null,
    title: typeof title === "string" ? title.trim() : "",
    content: content.trim(),
    url: typeof url === "string" ? url.slice(0, 500) : "",
    contactEmail,
    contactName,
    userRole: req.role || "guest",
    userId: req.user ? req.user._id : null,
    status: "new",
  };
}

const postSubmitFeedback = async (req, res) => {
  // Form HTML truyền thống (vd: /contact) => flash + redirect thay vì in JSON thô (QA-B01)
  // (Body JSON = API client / widget fetch => luôn trả JSON)
  const wantsJson =
    checkWantsJson(req) ||
    Boolean(req.is && req.is("application/json"));
  const respond = (status, success, message) => {
    if (wantsJson) return res.status(status).json({ success, message });
    req.flash(success ? "success" : "error", message);
    return res.redirect(getSafeBackRedirect(req, "/contact"));
  };

  try {
    const body = req.body || {};
    const validationError = validateFeedbackBody(body);
    if (validationError) {
      return respond(400, false, validationError);
    }

    const feedback = new Feedback(buildFeedbackPayload(body, req));
    await feedback.save();
    return respond(
      200,
      true,
      "Cảm ơn bạn đã gửi phản hồi / báo cáo sự cố! Ban Quản trị VN.ITJobs đã tiếp nhận."
    );
  } catch (err) {
    logger.error({ err }, "Lỗi gửi feedback");
    const errMsg =
      env.NODE_ENV === "production"
        ? "Không thể gửi phản hồi lúc này. Vui lòng thử lại sau."
        : "Không thể gửi phản hồi: " + err.message;
    return respond(500, false, errMsg);
  }
};

const postChatAssistant = async (req, res) => {
  try {
    const parsed = parseWithSchema(aiChatSchema, req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.firstError });
    }

    const { message, history, pageContext } = parsed.data;
    const cleanMessage = message.trim().slice(0, 500);
    const safeHistory = Array.isArray(history)
      ? history
          .filter((h) => h && typeof h === "object")
          .slice(-6)
          .map((h) => ({
            role: h.role === "user" ? "user" : "assistant",
            text: String(h.text || "").slice(0, 500),
          }))
      : [];

    const reply = await chatWithSupportAssistant({
      message: cleanMessage,
      history: safeHistory,
      userRole: req.role || "guest",
      userName: req.user ? (req.user.fullName || req.user.companyName) : "",
      pageContext: sanitizePageContext(pageContext),
    });

    return res.json({
      success: true,
      reply,
    });
  } catch (err) {
    logger.error({ err }, "Lỗi xử lý chat trợ lý");
    const errMsg = env.NODE_ENV === "production" ? "Có lỗi khi xử lý tin nhắn của bạn. Vui lòng thử lại sau." : "Có lỗi khi xử lý tin nhắn của bạn: " + err.message;
    return res.status(500).json({
      success: false,
      message: errMsg,
    });
  }
};

module.exports = {
  renderIndex,
  renderAbout,
  renderContact,
  renderPrivacy,
  renderDocs,
  postSubmitFeedback,
  postChatAssistant,
  wantsMarkdown,
};
