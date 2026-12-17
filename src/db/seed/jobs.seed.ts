import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";
import {
  jobCollaborators,
  jobPipelineStages,
  jobs,
  jobScreeningQuestions,
  jobSkills,
  type JobSkillRequirementType,
  type PipelineStageType,
} from "@/db/schema";
import { SKILL_ID_BY_SLUG } from "./skills.seed";
import { SEED_ORG_IDS, SEED_USER_IDS } from "./users-orgs.seed";

type SeedDb = PostgresJsDatabase<typeof schema>;

export const SEED_JOB_IDS = {
  tvSeniorFullstack: "00000000-0000-4000-8000-000000400001",
  tvMiddleGoBackend: "00000000-0000-4000-8000-000000400002",
  tvLeadPlatform: "00000000-0000-4000-8000-000000400003",
  tvInternFrontend: "00000000-0000-4000-8000-000000400004",
  tvJuniorQaPlaywright: "00000000-0000-4000-8000-000000400005",
  scSeniorJavaSpring: "00000000-0000-4000-8000-000000400006",
  scMiddleDevopsCloud: "00000000-0000-4000-8000-000000400007",
  scFresherMobileFlutter: "00000000-0000-4000-8000-000000400008",
  hanoiPendingAiLlm: "00000000-0000-4000-8000-000000400009",
  tvDraftRustSystems: "00000000-0000-4000-8000-000000400010",
} as const;

export const SEED_ACTIVE_VERIFIED_JOB_IDS: readonly string[] = [
  SEED_JOB_IDS.tvSeniorFullstack,
  SEED_JOB_IDS.tvMiddleGoBackend,
  SEED_JOB_IDS.tvLeadPlatform,
  SEED_JOB_IDS.tvInternFrontend,
  SEED_JOB_IDS.tvJuniorQaPlaywright,
  SEED_JOB_IDS.scSeniorJavaSpring,
  SEED_JOB_IDS.scMiddleDevopsCloud,
  SEED_JOB_IDS.scFresherMobileFlutter,
];

const PUBLISHED_AT = new Date("2026-02-10T03:00:00Z");
const DEADLINE_FUTURE = new Date("2027-12-31T16:59:59Z");

const DEFAULT_PIPELINE_STAGES: ReadonlyArray<{
  name: string;
  stageType: PipelineStageType;
  sortOrder: number;
  isSystemLocked: boolean;
}> = [
  { name: "Ứng tuyển", stageType: "applied", sortOrder: 0, isSystemLocked: true },
  { name: "Sàng lọc CV", stageType: "screening", sortOrder: 1, isSystemLocked: false },
  { name: "Phỏng vấn kỹ thuật", stageType: "interview", sortOrder: 2, isSystemLocked: false },
  { name: "Đề nghị (Offer)", stageType: "offer", sortOrder: 3, isSystemLocked: false },
  { name: "Đã tuyển", stageType: "hired", sortOrder: 4, isSystemLocked: true },
  { name: "Từ chối", stageType: "rejected", sortOrder: 5, isSystemLocked: true },
  { name: "Ứng viên rút đơn", stageType: "withdrawn", sortOrder: 6, isSystemLocked: true },
];

const SEED_JOBS: (typeof jobs.$inferInsert)[] = [
  // 8 published jobs on the 2 verified orgs
  {
    id: SEED_JOB_IDS.tvSeniorFullstack,
    organizationId: SEED_ORG_IDS.techvietLabs,
    createdByUserId: SEED_USER_IDS.hrLead,
    title: "Senior Fullstack Engineer (Next.js / TypeScript)",
    slug: "techviet-senior-fullstack-nextjs-typescript",
    level: "senior",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 45_000_000,
    salaryMax: 65_000_000,
    salaryMinVndGrossEquiv: 45_000_000,
    salaryMaxVndGrossEquiv: 65_000_000,
    benefits: ["Lương tháng 13", "Bảo hiểm sức khỏe PVI", "MacBook Pro M4"],
    descriptionHtml:
      "<p>Phát triển nền tảng SaaS cốt lõi trên Next.js 16, React 19 và PostgreSQL. Tham gia review kiến trúc và tối ưu trải nghiệm người dùng.</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.tvMiddleGoBackend,
    organizationId: SEED_ORG_IDS.techvietLabs,
    createdByUserId: SEED_USER_IDS.recruiter,
    title: "Middle Backend Engineer (Go / PostgreSQL)",
    slug: "techviet-middle-backend-go-postgresql",
    level: "middle",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 32_000_000,
    salaryMax: 48_000_000,
    salaryMinVndGrossEquiv: 32_000_000,
    salaryMaxVndGrossEquiv: 48_000_000,
    benefits: ["Lương tháng 13", "Thưởng hiệu suất quý", "Làm việc Hybrid 2 ngày/tuần"],
    descriptionHtml:
      "<p>Thiết kế và vận hành các dịch vụ thanh toán thời gian thực viết bằng Go, PostgreSQL và Redis với độ tin cậy 99.95%.</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.tvLeadPlatform,
    organizationId: SEED_ORG_IDS.techvietLabs,
    createdByUserId: SEED_USER_IDS.hrLead,
    title: "Tech Lead Platform (Microservices / Kubernetes)",
    slug: "techviet-tech-lead-platform-kubernetes",
    level: "lead",
    workingForm: "onsite",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    salaryCurrency: "USD",
    salaryType: "gross",
    salaryMin: 3_500,
    salaryMax: 5_000,
    salaryMinVndGrossEquiv: 87_500_000,
    salaryMaxVndGrossEquiv: 125_000_000,
    benefits: ["ESOP", "Bảo hiểm gia đình", "Ngân sách đào tạo 2.000 USD/năm"],
    descriptionHtml:
      "<p>Dẫn dắt đội ngũ Platform 8 kỹ sư xây dựng hạ tầng multi-tenant trên Kubernetes, Kafka và PostgreSQL.</p>",
    headcount: 1,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.tvInternFrontend,
    organizationId: SEED_ORG_IDS.techvietLabs,
    createdByUserId: SEED_USER_IDS.recruiter,
    title: "Frontend Intern (React / TypeScript)",
    slug: "techviet-frontend-intern-react-typescript",
    level: "intern",
    workingForm: "onsite",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    salaryCurrency: "VND",
    salaryType: "net",
    salaryMin: 6_000_000,
    salaryMax: 9_000_000,
    salaryMinVndGrossEquiv: 6_700_000,
    salaryMaxVndGrossEquiv: 10_100_000,
    benefits: ["Mentor 1-1 từ Senior Engineer", "Cơ hội lên chính thức sau 3 tháng"],
    descriptionHtml:
      "<p>Tham gia phát triển Design System và các tính năng giao diện hiện đại bằng React 19 và Tailwind CSS v4.</p>",
    headcount: 3,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.tvJuniorQaPlaywright,
    organizationId: SEED_ORG_IDS.techvietLabs,
    createdByUserId: SEED_USER_IDS.recruiter,
    title: "Junior QA Automation Engineer (Playwright / CI-CD)",
    slug: "techviet-junior-qa-automation-playwright",
    level: "junior",
    workingForm: "hybrid",
    citySlug: "da-nang",
    address: "Hải Châu, Đà Nẵng",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 18_000_000,
    salaryMax: 28_000_000,
    salaryMinVndGrossEquiv: 18_000_000,
    salaryMaxVndGrossEquiv: 28_000_000,
    benefits: ["Lương tháng 13", "Phụ cấp ăn trưa & gửi xe", "Khám sức khỏe định kỳ"],
    descriptionHtml:
      "<p>Xây dựng bộ kiểm thử tự động E2E bằng Playwright và tích hợp vào pipeline GitHub Actions CI.</p>",
    headcount: 1,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.scSeniorJavaSpring,
    organizationId: SEED_ORG_IDS.saigonCloud,
    createdByUserId: SEED_USER_IDS.techLead,
    title: "Senior Java Spring Boot Engineer",
    slug: "saigoncloud-senior-java-spring-boot",
    level: "senior",
    workingForm: "remote",
    citySlug: "ho-chi-minh",
    address: "Quận 4, TP. Hồ Chí Minh (Remote toàn quốc)",
    salaryCurrency: "USD",
    salaryType: "net",
    salaryMin: 2_200,
    salaryMax: 3_200,
    salaryMinVndGrossEquiv: 64_000_000,
    salaryMaxVndGrossEquiv: 96_000_000,
    benefits: ["100% Remote", "Phụ cấp thiết lập góc làm việc", "Thưởng dự án"],
    descriptionHtml:
      "<p>Phát triển hệ thống core banking cho đối tác ngân hàng số Singapore sử dụng Java 21, Spring Boot và Kafka.</p>",
    headcount: 3,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.scMiddleDevopsCloud,
    organizationId: SEED_ORG_IDS.saigonCloud,
    createdByUserId: SEED_USER_IDS.techLead,
    title: "Middle DevOps / Cloud Engineer (AWS / Terraform / K8s)",
    slug: "saigoncloud-middle-devops-aws-terraform",
    level: "middle",
    workingForm: "remote",
    citySlug: "da-nang",
    address: "Đà Nẵng (Remote toàn quốc)",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 35_000_000,
    salaryMax: 52_000_000,
    salaryMinVndGrossEquiv: 35_000_000,
    salaryMaxVndGrossEquiv: 52_000_000,
    benefits: ["100% Remote", "Tài trợ thi chứng chỉ AWS / CKA", "Bảo hiểm sức khỏe"],
    descriptionHtml:
      "<p>Tự động hóa hạ tầng cloud bằng Terraform, vận hành cụm EKS và tối ưu chi phí vận hành cho khách hàng EU.</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },
  {
    id: SEED_JOB_IDS.scFresherMobileFlutter,
    organizationId: SEED_ORG_IDS.saigonCloud,
    createdByUserId: SEED_USER_IDS.techLead,
    title: "Fresher Mobile Engineer (Flutter / React Native)",
    slug: "saigoncloud-fresher-mobile-flutter",
    level: "fresher",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    address: "Quận 4, TP. Hồ Chí Minh",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 14_000_000,
    salaryMax: 20_000_000,
    salaryMinVndGrossEquiv: 14_000_000,
    salaryMaxVndGrossEquiv: 20_000_000,
    benefits: ["Đào tạo bài bản", "Lương tháng 13", "Review lương 2 lần/năm"],
    descriptionHtml:
      "<p>Phát triển ứng dụng di động đa nền tảng bằng Flutter cho khách hàng bán lẻ và logistics tại Nhật Bản.</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },

  // 1 published job on pending org (must be excluded by activeJobWhere)
  {
    id: SEED_JOB_IDS.hanoiPendingAiLlm,
    organizationId: SEED_ORG_IDS.hanoiAiLabs,
    createdByUserId: SEED_USER_IDS.admin,
    title: "AI / LLM Engineer (Python / PyTorch / RAG)",
    slug: "hanoi-ai-labs-middle-ai-llm-python",
    level: "middle",
    workingForm: "hybrid",
    citySlug: "ha-noi",
    address: "Nam Từ Liêm, Hà Nội",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 40_000_000,
    salaryMax: 60_000_000,
    salaryMinVndGrossEquiv: 40_000_000,
    salaryMaxVndGrossEquiv: 60_000_000,
    benefits: ["ESOP giai đoạn đầu", "GPU cluster riêng cho nghiên cứu"],
    descriptionHtml:
      "<p>Xây dựng pipeline RAG tiếng Việt và tinh chỉnh mô hình LLM cho bài toán phân tích tài liệu tài chính.</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: PUBLISHED_AT,
    firstPublishedAt: PUBLISHED_AT,
    deadlineAt: DEADLINE_FUTURE,
  },

  // 1 draft job on verified org (must be excluded by activeJobWhere)
  {
    id: SEED_JOB_IDS.tvDraftRustSystems,
    organizationId: SEED_ORG_IDS.techvietLabs,
    createdByUserId: SEED_USER_IDS.hrLead,
    title: "Staff Systems Engineer (Rust / Distributed DB)",
    slug: "techviet-draft-staff-systems-rust",
    level: "lead",
    workingForm: "remote",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    salaryCurrency: "USD",
    salaryType: "gross",
    salaryMin: 4_000,
    salaryMax: 5_500,
    salaryMinVndGrossEquiv: 100_000_000,
    salaryMaxVndGrossEquiv: 137_500_000,
    benefits: ["ESOP", "Làm việc từ xa linh hoạt"],
    descriptionHtml:
      "<p>Bản nháp tin tuyển dụng kỹ sư hệ thống Rust cho dự án lưu trữ hiệu năng cao.</p>",
    headcount: 1,
    hiredCount: 0,
    status: "draft",
    deadlineAt: DEADLINE_FUTURE,
  },
];

const JOB_SKILL_MAPPINGS: ReadonlyArray<{
  jobId: string;
  skills: ReadonlyArray<[string, JobSkillRequirementType]>;
}> = [
  {
    jobId: SEED_JOB_IDS.tvSeniorFullstack,
    skills: [
      ["typescript", "must_have"],
      ["nextjs", "must_have"],
      ["react", "must_have"],
      ["postgresql", "must_have"],
      ["redis", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.tvMiddleGoBackend,
    skills: [
      ["go", "must_have"],
      ["postgresql", "must_have"],
      ["redis", "must_have"],
      ["docker", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.tvLeadPlatform,
    skills: [
      ["kubernetes", "must_have"],
      ["microservices", "must_have"],
      ["kafka", "must_have"],
      ["postgresql", "must_have"],
      ["aws", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.tvInternFrontend,
    skills: [
      ["typescript", "must_have"],
      ["react", "must_have"],
      ["javascript", "must_have"],
      ["nextjs", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.tvJuniorQaPlaywright,
    skills: [
      ["playwright", "must_have"],
      ["typescript", "must_have"],
      ["ci-cd", "must_have"],
      ["automation-testing", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.scSeniorJavaSpring,
    skills: [
      ["java", "must_have"],
      ["spring-boot", "must_have"],
      ["postgresql", "must_have"],
      ["kafka", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.scMiddleDevopsCloud,
    skills: [
      ["aws", "must_have"],
      ["terraform", "must_have"],
      ["kubernetes", "must_have"],
      ["docker", "must_have"],
      ["linux", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.scFresherMobileFlutter,
    skills: [
      ["flutter", "must_have"],
      ["react-native", "nice_to_have"],
      ["typescript", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.hanoiPendingAiLlm,
    skills: [
      ["python", "must_have"],
      ["ai-llm", "must_have"],
      ["pytorch", "must_have"],
      ["fastapi", "nice_to_have"],
    ],
  },
  {
    jobId: SEED_JOB_IDS.tvDraftRustSystems,
    skills: [
      ["rust", "must_have"],
      ["microservices", "must_have"],
      ["linux", "nice_to_have"],
    ],
  },
];

const SEED_SCREENING_QUESTIONS: (typeof jobScreeningQuestions.$inferInsert)[] = [
  {
    id: "00000000-0000-4000-8000-000000500001",
    jobId: SEED_JOB_IDS.tvSeniorFullstack,
    sortOrder: 0,
    questionText:
      "Bạn có ít nhất 3 năm kinh nghiệm sản phẩm thực tế với TypeScript & React/Next.js không?",
    answerType: "yes_no",
    isRequired: true,
    isKnockout: true,
    knockoutExpectedAnswer: "yes",
  },
  {
    id: "00000000-0000-4000-8000-000000500002",
    jobId: SEED_JOB_IDS.tvSeniorFullstack,
    sortOrder: 1,
    questionText: "Bạn có thể nhận việc sau bao lâu kể từ ngày nhận Offer?",
    answerType: "single_choice",
    optionsJson: ["Ngay lập tức", "15 ngày", "30 ngày", "Trên 30 ngày"],
    isRequired: true,
    isKnockout: false,
  },
  {
    id: "00000000-0000-4000-8000-000000500003",
    jobId: SEED_JOB_IDS.tvMiddleGoBackend,
    sortOrder: 0,
    questionText: "Bạn đã từng vận hành dịch vụ Golang trên môi trường Production chưa?",
    answerType: "yes_no",
    isRequired: true,
    isKnockout: true,
    knockoutExpectedAnswer: "yes",
  },
  {
    id: "00000000-0000-4000-8000-000000500004",
    jobId: SEED_JOB_IDS.scSeniorJavaSpring,
    sortOrder: 0,
    questionText: "Số năm kinh nghiệm làm việc với Java & Spring Boot của bạn là bao nhiêu?",
    answerType: "number",
    isRequired: true,
    isKnockout: false,
  },
  {
    id: "00000000-0000-4000-8000-000000500005",
    jobId: SEED_JOB_IDS.scMiddleDevopsCloud,
    sortOrder: 0,
    questionText: "Bạn có sẵn sàng tham gia trực on-call luân phiên (có phụ cấp riêng) không?",
    answerType: "yes_no",
    isRequired: true,
    isKnockout: true,
    knockoutExpectedAnswer: "yes",
  },
];

// Assign techlead@techviet.vn to specific jobs only (to test collaborator-scoped RBAC)
const SEED_JOB_COLLABORATORS: (typeof jobCollaborators.$inferInsert)[] = [
  {
    jobId: SEED_JOB_IDS.tvSeniorFullstack,
    userId: SEED_USER_IDS.techLead,
    role: "hiring_manager",
  },
  {
    jobId: SEED_JOB_IDS.tvMiddleGoBackend,
    userId: SEED_USER_IDS.techLead,
    role: "hiring_manager",
  },
  {
    jobId: SEED_JOB_IDS.scSeniorJavaSpring,
    userId: SEED_USER_IDS.techLead,
    role: "hiring_manager",
  },
  {
    jobId: SEED_JOB_IDS.tvSeniorFullstack,
    userId: SEED_USER_IDS.recruiter,
    role: "lead_recruiter",
  },
  {
    jobId: SEED_JOB_IDS.tvMiddleGoBackend,
    userId: SEED_USER_IDS.recruiter,
    role: "lead_recruiter",
  },
];

function buildJobSkillRows(): (typeof jobSkills.$inferInsert)[] {
  const rows: (typeof jobSkills.$inferInsert)[] = [];
  for (const mapping of JOB_SKILL_MAPPINGS) {
    for (const [slug, requirementType] of mapping.skills) {
      const skillId = SKILL_ID_BY_SLUG[slug];
      if (!skillId) {
        throw new Error(`Unknown seed skill slug: ${slug}`);
      }
      rows.push({ jobId: mapping.jobId, skillId, requirementType });
    }
  }
  return rows;
}

function buildPipelineStageRows(): (typeof jobPipelineStages.$inferInsert)[] {
  const rows: (typeof jobPipelineStages.$inferInsert)[] = [];
  SEED_JOBS.forEach((job, jobIndex) => {
    if (!job.id) {
      throw new Error("Seed job must define deterministic id");
    }
    const jobId = job.id;
    DEFAULT_PIPELINE_STAGES.forEach((stage, stageIndex) => {
      const suffix = String(600000 + jobIndex * 10 + stageIndex + 1).padStart(12, "0");
      rows.push({
        id: `00000000-0000-4000-8000-${suffix}`,
        jobId,
        name: stage.name,
        stageType: stage.stageType,
        sortOrder: stage.sortOrder,
        isSystemLocked: stage.isSystemLocked,
      });
    });
  });
  return rows;
}

export async function seedJobs(db: SeedDb): Promise<void> {
  await db.insert(jobs).values(SEED_JOBS).onConflictDoNothing();

  await db.insert(jobSkills).values(buildJobSkillRows()).onConflictDoNothing();

  await db.insert(jobScreeningQuestions).values(SEED_SCREENING_QUESTIONS).onConflictDoNothing();

  await db.insert(jobPipelineStages).values(buildPipelineStageRows()).onConflictDoNothing();

  await db.insert(jobCollaborators).values(SEED_JOB_COLLABORATORS).onConflictDoNothing();
}
