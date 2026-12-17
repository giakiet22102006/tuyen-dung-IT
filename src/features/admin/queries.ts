import { and, count, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activeJobWhere } from "@/db/queries/active-job-where";
import {
  aiAnalysisCache,
  auditLogs,
  jobs,
  members,
  organizations,
  reportsFeedbacks,
  users,
  type CompanyModel,
  type CompanySize,
  type JobLevel,
  type JobStatus,
  type OrgVerificationStatus,
  type SalaryCurrency,
  type SalaryType,
  type WorkingForm,
} from "@/db/schema";

export interface AdminModerationSummary {
  pendingOrgsCount: number;
  verifiedOrgsCount: number;
  suspendedOrgsCount: number;
  totalOrgsCount: number;
  pendingJobsCount: number;
  activeJobsCount: number;
  pausedJobsCount: number;
  totalJobsCount: number;
  totalUsersCount: number;
  openReportsCount: number;
}

export interface AdminOrganizationListItem {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  citySlug: string | null;
  taxCode: string | null;
  companyModel: CompanyModel | null;
  companySize: CompanySize | null;
  verificationStatus: OrgVerificationStatus;
  verifiedEmailDomains: string[];
  verifiedAt: Date | null;
  bannedAt: Date | null;
  banReason: string | null;
  freeActiveJobLimit: number;
  freeMonthlyPublishCap: number;
  dailyTalentInviteCap: number;
  jobsCount: number;
  membersCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminJobScamSummary {
  riskLevel: "low" | "medium" | "high" | null;
  decision: string | null;
  deterministicOverride: boolean;
  matchedRules: string[];
  reasons: string[];
  modelName: string;
  createdAt: Date;
}

export interface AdminJobListItem {
  id: string;
  title: string;
  slug: string;
  status: JobStatus;
  level: JobLevel;
  workingForm: WorkingForm;
  citySlug: string;
  salaryCurrency: SalaryCurrency;
  salaryType: SalaryType;
  salaryMin: number | null;
  salaryMax: number | null;
  isNegotiable: boolean;
  headcount: number;
  hiredCount: number;
  pausedByEmployer: boolean;
  moderationReason: string | null;
  publishedAt: Date | null;
  firstPublishedAt: Date | null;
  deadlineAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  organization: {
    id: string;
    name: string;
    slug: string;
    verificationStatus: OrgVerificationStatus;
    verifiedEmailDomains: string[];
    bannedAt: Date | null;
  };
  scamAssessment: AdminJobScamSummary | null;
}

export interface AdminAuditLogItem {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  organizationSlug: string | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  metadataJson: Record<string, unknown> | null;
  createdAt: Date;
}

function parseScamAssessment(
  resultJson: Record<string, unknown>,
  modelName: string,
  createdAt: Date
): AdminJobScamSummary {
  const rawRisk = resultJson.riskLevel;
  const riskLevel =
    rawRisk === "low" || rawRisk === "medium" || rawRisk === "high" ? rawRisk : null;
  const decision = typeof resultJson.decision === "string" ? resultJson.decision : null;
  const deterministicOverride = resultJson.deterministicOverride === true;
  const matchedRules = Array.isArray(resultJson.matchedRules)
    ? resultJson.matchedRules.filter((item): item is string => typeof item === "string")
    : [];
  const reasons = Array.isArray(resultJson.reasons)
    ? resultJson.reasons.filter((item): item is string => typeof item === "string")
    : [];

  return {
    riskLevel,
    decision,
    deterministicOverride,
    matchedRules,
    reasons,
    modelName,
    createdAt,
  };
}

export async function getAdminModerationSummary(
  now: Date = new Date()
): Promise<AdminModerationSummary> {
  const [
    [pendingOrgs],
    [verifiedOrgs],
    [suspendedOrgs],
    [totalOrgs],
    [pendingJobs],
    [activeJobs],
    [pausedJobs],
    [totalJobs],
    [totalUsers],
    [openReports],
  ] = await Promise.all([
    db
      .select({ total: count() })
      .from(organizations)
      .where(and(eq(organizations.verificationStatus, "pending"), isNull(organizations.deletedAt))),
    db
      .select({ total: count() })
      .from(organizations)
      .where(
        and(
          eq(organizations.verificationStatus, "verified"),
          isNull(organizations.bannedAt),
          isNull(organizations.deletedAt)
        )
      ),
    db
      .select({ total: count() })
      .from(organizations)
      .where(
        and(
          isNull(organizations.deletedAt),
          or(eq(organizations.verificationStatus, "suspended"), isNotNull(organizations.bannedAt))
        )
      ),
    db.select({ total: count() }).from(organizations).where(isNull(organizations.deletedAt)),
    db
      .select({ total: count() })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(
        and(
          eq(jobs.status, "pending_moderation"),
          isNull(jobs.deletedAt),
          isNull(organizations.deletedAt)
        )
      ),
    db
      .select({ total: count() })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(activeJobWhere(now)),
    db
      .select({ total: count() })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(
        and(eq(jobs.status, "paused"), isNull(jobs.deletedAt), isNull(organizations.deletedAt))
      ),
    db.select({ total: count() }).from(jobs).where(isNull(jobs.deletedAt)),
    db.select({ total: count() }).from(users).where(isNull(users.deletedAt)),
    db
      .select({ total: count() })
      .from(reportsFeedbacks)
      .where(eq(reportsFeedbacks.status, "open")),
  ]);

  return {
    pendingOrgsCount: pendingOrgs?.total ?? 0,
    verifiedOrgsCount: verifiedOrgs?.total ?? 0,
    suspendedOrgsCount: suspendedOrgs?.total ?? 0,
    totalOrgsCount: totalOrgs?.total ?? 0,
    pendingJobsCount: pendingJobs?.total ?? 0,
    activeJobsCount: activeJobs?.total ?? 0,
    pausedJobsCount: pausedJobs?.total ?? 0,
    totalJobsCount: totalJobs?.total ?? 0,
    totalUsersCount: totalUsers?.total ?? 0,
    openReportsCount: openReports?.total ?? 0,
  };
}

export async function listOrganizationsForAdmin(
  status?: OrgVerificationStatus | "all",
  limit = 100
): Promise<AdminOrganizationListItem[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
  const filters = [isNull(organizations.deletedAt)];

  if (status && status !== "all") {
    filters.push(eq(organizations.verificationStatus, status));
  }

  const rows = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      websiteUrl: organizations.websiteUrl,
      citySlug: organizations.citySlug,
      taxCode: organizations.taxCode,
      companyModel: organizations.companyModel,
      companySize: organizations.companySize,
      verificationStatus: organizations.verificationStatus,
      verifiedEmailDomains: organizations.verifiedEmailDomains,
      verifiedAt: organizations.verifiedAt,
      bannedAt: organizations.bannedAt,
      banReason: organizations.banReason,
      freeActiveJobLimit: organizations.freeActiveJobLimit,
      freeMonthlyPublishCap: organizations.freeMonthlyPublishCap,
      dailyTalentInviteCap: organizations.dailyTalentInviteCap,
      createdAt: organizations.createdAt,
      updatedAt: organizations.updatedAt,
    })
    .from(organizations)
    .where(and(...filters))
    .orderBy(
      sql`CASE WHEN ${organizations.verificationStatus} = 'pending' THEN 0 ELSE 1 END`,
      desc(organizations.updatedAt),
      desc(organizations.createdAt)
    )
    .limit(safeLimit);

  if (rows.length === 0) {
    return [];
  }

  const orgIds = rows.map((row) => row.id);
  const [jobCounts, memberCounts] = await Promise.all([
    db
      .select({
        organizationId: jobs.organizationId,
        total: count(),
      })
      .from(jobs)
      .where(and(inArray(jobs.organizationId, orgIds), isNull(jobs.deletedAt)))
      .groupBy(jobs.organizationId),
    db
      .select({
        organizationId: members.organizationId,
        total: count(),
      })
      .from(members)
      .where(inArray(members.organizationId, orgIds))
      .groupBy(members.organizationId),
  ]);

  const jobCountByOrg = new Map(jobCounts.map((row) => [row.organizationId, row.total]));
  const memberCountByOrg = new Map(memberCounts.map((row) => [row.organizationId, row.total]));

  return rows.map((row) => ({
    ...row,
    jobsCount: jobCountByOrg.get(row.id) ?? 0,
    membersCount: memberCountByOrg.get(row.id) ?? 0,
  }));
}

export async function listJobsForAdmin(
  status?: JobStatus | "all",
  limit = 100
): Promise<AdminJobListItem[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
  const filters = [isNull(jobs.deletedAt), isNull(organizations.deletedAt)];

  if (status && status !== "all") {
    filters.push(eq(jobs.status, status));
  }

  const rows = await db
    .select({
      id: jobs.id,
      title: jobs.title,
      slug: jobs.slug,
      status: jobs.status,
      level: jobs.level,
      workingForm: jobs.workingForm,
      citySlug: jobs.citySlug,
      salaryCurrency: jobs.salaryCurrency,
      salaryType: jobs.salaryType,
      salaryMin: jobs.salaryMin,
      salaryMax: jobs.salaryMax,
      isNegotiable: jobs.isNegotiable,
      headcount: jobs.headcount,
      hiredCount: jobs.hiredCount,
      pausedByEmployer: jobs.pausedByEmployer,
      moderationReason: jobs.moderationReason,
      publishedAt: jobs.publishedAt,
      firstPublishedAt: jobs.firstPublishedAt,
      deadlineAt: jobs.deadlineAt,
      createdAt: jobs.createdAt,
      updatedAt: jobs.updatedAt,
      organizationId: organizations.id,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
      organizationVerificationStatus: organizations.verificationStatus,
      organizationVerifiedEmailDomains: organizations.verifiedEmailDomains,
      organizationBannedAt: organizations.bannedAt,
    })
    .from(jobs)
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .where(and(...filters))
    .orderBy(
      sql`CASE WHEN ${jobs.status} = 'pending_moderation' THEN 0 ELSE 1 END`,
      desc(jobs.updatedAt),
      desc(jobs.createdAt)
    )
    .limit(safeLimit);

  if (rows.length === 0) {
    return [];
  }

  const jobIds = rows.map((row) => row.id);
  const scamRows = await db
    .select({
      jobId: aiAnalysisCache.jobId,
      modelName: aiAnalysisCache.modelName,
      resultJson: aiAnalysisCache.resultJson,
      createdAt: aiAnalysisCache.createdAt,
    })
    .from(aiAnalysisCache)
    .where(
      and(
        eq(aiAnalysisCache.analysisType, "scam_moderation"),
        inArray(aiAnalysisCache.jobId, jobIds)
      )
    )
    .orderBy(desc(aiAnalysisCache.createdAt));

  const latestScamByJobId = new Map<string, AdminJobScamSummary>();
  for (const scamRow of scamRows) {
    if (scamRow.jobId && !latestScamByJobId.has(scamRow.jobId)) {
      latestScamByJobId.set(
        scamRow.jobId,
        parseScamAssessment(scamRow.resultJson, scamRow.modelName, scamRow.createdAt)
      );
    }
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: row.status,
    level: row.level,
    workingForm: row.workingForm,
    citySlug: row.citySlug,
    salaryCurrency: row.salaryCurrency,
    salaryType: row.salaryType,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    isNegotiable: row.isNegotiable,
    headcount: row.headcount,
    hiredCount: row.hiredCount,
    pausedByEmployer: row.pausedByEmployer,
    moderationReason: row.moderationReason,
    publishedAt: row.publishedAt,
    firstPublishedAt: row.firstPublishedAt,
    deadlineAt: row.deadlineAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    organization: {
      id: row.organizationId,
      name: row.organizationName,
      slug: row.organizationSlug,
      verificationStatus: row.organizationVerificationStatus,
      verifiedEmailDomains: row.organizationVerifiedEmailDomains,
      bannedAt: row.organizationBannedAt,
    },
    scamAssessment: latestScamByJobId.get(row.id) ?? null,
  }));
}

export async function listRecentAuditLogs(limit = 30): Promise<AdminAuditLogItem[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      organizationId: auditLogs.organizationId,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
      actorUserId: auditLogs.actorUserId,
      actorName: users.name,
      actorEmail: users.email,
      metadataJson: auditLogs.metadataJson,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .leftJoin(organizations, eq(organizations.id, auditLogs.organizationId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(safeLimit);

  return rows;
}
