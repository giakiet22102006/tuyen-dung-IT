// src/controllers/client/static/staticMarkdown.helper.js
const { defaultAbout } = require("../../../models/setting.model");

function buildIndexMarkdown(baseUrl, totalPublicJobs, topEmployers) {
  const cleanBaseUrl = String(baseUrl || "https://vnitjobs.me").replace(/\/+$/, "");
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

module.exports = {
  buildIndexMarkdown,
  buildAboutMarkdown,
  buildContactMarkdown,
  PRIVACY_MARKDOWN,
  buildDocsMarkdown,
};
