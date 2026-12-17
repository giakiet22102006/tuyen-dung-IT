import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { activeJobWhere } from "@/db/queries/active-job-where";
import {
  companyFollows,
  companyTrustMetrics,
  jobAlerts,
  jobs,
  jobSkills,
  organizations,
  savedJobs,
  skills,
  type CompanyModel,
  type CompanySize,
  type JobAlertFrequency,
  type JobLevel,
  type JobSkillRequirementType,
  type JobStatus,
  type OrgVerificationStatus,
  type SalaryCurrency,
  type SalaryType,
  type SkillCategory,
  type WorkingForm,
} from "@/db/schema";
import {
  mapTrustMetricsSummary,
  type PublicCompanyTrustSummary,
  type PublicJobSkill,
} from "@/features/jobs/queries";
import {
  normalizeJobSearchFilters,
  type JobSearchFilters,
} from "@/features/jobs/schemas";

export interface SavedJobListItem {
  savedAt: Date;
  isAcceptingApplications: boolean;
  job: {
    id: string;
    slug: string;
    title: string;
    level: JobLevel;
    workingForm: WorkingForm;
    citySlug: string;
    address: string | null;
    salaryCurrency: SalaryCurrency;
    salaryType: SalaryType;
    salaryMin: number | null;
    salaryMax: number | null;
    isNegotiable: boolean;
    salaryMinVndGrossEquiv: number | null;
    salaryMaxVndGrossEquiv: number | null;
    benefits: string[];
    headcount: number;
    hiredCount: number;
    status: JobStatus;
    publishedAt: Date | null;
    deadlineAt: Date | null;
    organization: {
      id: string;
      name: string;
      slug: string;
      logoUrl: string | null;
      citySlug: string | null;
      companyModel: CompanyModel | null;
      companySize: CompanySize | null;
      verificationStatus: OrgVerificationStatus;
      hasVerifiedDomain: boolean;
      verifiedEmailDomains: string[];
      trustMetrics: PublicCompanyTrustSummary | null;
    };
    skills: PublicJobSkill[];
  };
}

export interface FollowedCompanyListItem {
  followedAt: Date;
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    citySlug: string | null;
    companyModel: CompanyModel | null;
    companySize: CompanySize | null;
    hasVerifiedDomain: boolean;
    activeJobsCount: number;
    trustMetrics: PublicCompanyTrustSummary | null;
  };
}

export interface UserJobAlertItem {
  id: string;
  email: string;
  frequency: JobAlertFrequency;
  filters: JobSearchFilters;
  isActive: boolean;
  lastSentAt: Date | null;
  createdAt: Date;
}

/**
 * Lists jobs saved by the candidate along with live `isAcceptingApplications` status
 * matching `activeJobWhere(now)` criteria.
 */
export async function listSavedJobs(
  userId: string,
  now: Date = new Date()
): Promise<SavedJobListItem[]> {
  const rows = await db
    .select({
      savedAt: savedJobs.createdAt,
      id: jobs.id,
      slug: jobs.slug,
      title: jobs.title,
      level: jobs.level,
      workingForm: jobs.workingForm,
      citySlug: jobs.citySlug,
      address: jobs.address,
      salaryCurrency: jobs.salaryCurrency,
      salaryType: jobs.salaryType,
      salaryMin: jobs.salaryMin,
      salaryMax: jobs.salaryMax,
      isNegotiable: jobs.isNegotiable,
      salaryMinVndGrossEquiv: jobs.salaryMinVndGrossEquiv,
      salaryMaxVndGrossEquiv: jobs.salaryMaxVndGrossEquiv,
      benefits: jobs.benefits,
      headcount: jobs.headcount,
      hiredCount: jobs.hiredCount,
      status: jobs.status,
      publishedAt: jobs.publishedAt,
      deadlineAt: jobs.deadlineAt,
      orgId: organizations.id,
      orgName: organizations.name,
      orgSlug: organizations.slug,
      orgLogoUrl: organizations.logoUrl,
      orgCitySlug: organizations.citySlug,
      orgCompanyModel: organizations.companyModel,
      orgCompanySize: organizations.companySize,
      orgVerificationStatus: organizations.verificationStatus,
      orgVerifiedEmailDomains: organizations.verifiedEmailDomains,
      orgBannedAt: organizations.bannedAt,
      trustTotalApps90d: companyTrustMetrics.totalApps90d,
      trustRespondedApps14d90d: companyTrustMetrics.respondedApps14d90d,
      trustResponseRate90d: companyTrustMetrics.responseRate90d,
      trustMedianResponseHours90d: companyTrustMetrics.medianResponseHours90d,
      trustSampleQualified: companyTrustMetrics.sampleQualified,
      trustComputedAt: companyTrustMetrics.computedAt,
    })
    .from(savedJobs)
    .innerJoin(jobs, eq(savedJobs.jobId, jobs.id))
    .innerJoin(organizations, eq(jobs.organizationId, organizations.id))
    .leftJoin(
      companyTrustMetrics,
      eq(companyTrustMetrics.organizationId, organizations.id)
    )
    .where(
      and(
        eq(savedJobs.candidateUserId, userId),
        isNull(jobs.deletedAt),
        isNull(organizations.deletedAt)
      )
    )
    .orderBy(desc(savedJobs.createdAt));

  if (rows.length === 0) {
    return [];
  }

  const jobIds = rows.map((r) => r.id);
  const skillRows = await db
    .select({
      jobId: jobSkills.jobId,
      requirementType: jobSkills.requirementType,
      skillId: skills.id,
      name: skills.name,
      canonicalSlug: skills.canonicalSlug,
      category: skills.category,
    })
    .from(jobSkills)
    .innerJoin(skills, eq(jobSkills.skillId, skills.id))
    .where(inArray(jobSkills.jobId, jobIds))
    .orderBy(
      sql`CASE WHEN ${jobSkills.requirementType} = 'must_have' THEN 0 ELSE 1 END ASC`,
      asc(skills.name)
    );

  const skillsByJobId = new Map<string, PublicJobSkill[]>();
  for (const sr of skillRows) {
    const list = skillsByJobId.get(sr.jobId) ?? [];
    list.push({
      id: sr.skillId,
      name: sr.name,
      canonicalSlug: sr.canonicalSlug,
      category: sr.category as SkillCategory,
      requirementType: sr.requirementType as JobSkillRequirementType,
    });
    skillsByJobId.set(sr.jobId, list);
  }

  return rows.map((row) => {
    const isAcceptingApplications =
      row.status === "published" &&
      row.hiredCount < row.headcount &&
      (row.deadlineAt === null || row.deadlineAt > now) &&
      row.orgVerificationStatus === "verified" &&
      row.orgBannedAt === null;

    return {
      savedAt: row.savedAt,
      isAcceptingApplications,
      job: {
        id: row.id,
        slug: row.slug,
        title: row.title,
        level: row.level,
        workingForm: row.workingForm,
        citySlug: row.citySlug,
        address: row.address,
        salaryCurrency: row.salaryCurrency,
        salaryType: row.salaryType,
        salaryMin: row.salaryMin,
        salaryMax: row.salaryMax,
        isNegotiable: row.isNegotiable,
        salaryMinVndGrossEquiv: row.salaryMinVndGrossEquiv,
        salaryMaxVndGrossEquiv: row.salaryMaxVndGrossEquiv,
        benefits: row.benefits ?? [],
        headcount: row.headcount,
        hiredCount: row.hiredCount,
        status: row.status,
        publishedAt: row.publishedAt,
        deadlineAt: row.deadlineAt,
        organization: {
          id: row.orgId,
          name: row.orgName,
          slug: row.orgSlug,
          logoUrl: row.orgLogoUrl,
          citySlug: row.orgCitySlug,
          companyModel: row.orgCompanyModel,
          companySize: row.orgCompanySize,
          verificationStatus: row.orgVerificationStatus,
          hasVerifiedDomain: (row.orgVerifiedEmailDomains?.length ?? 0) > 0,
          verifiedEmailDomains: row.orgVerifiedEmailDomains ?? [],
          trustMetrics: mapTrustMetricsSummary(row),
        },
        skills: skillsByJobId.get(row.id) ?? [],
      },
    };
  });
}

/**
 * Returns the subset of `jobIds` (or all saved job IDs if `jobIds` is omitted)
 * currently saved by `userId`. Returns a plain serializable `string[]` for RSC props.
 */
export async function getSavedJobIds(
  userId: string,
  jobIds?: readonly string[]
): Promise<string[]> {
  if (jobIds && jobIds.length === 0) {
    return [];
  }

  const predicate = jobIds
    ? and(
        eq(savedJobs.candidateUserId, userId),
        inArray(savedJobs.jobId, [...jobIds])
      )
    : eq(savedJobs.candidateUserId, userId);

  const rows = await db
    .select({ jobId: savedJobs.jobId })
    .from(savedJobs)
    .where(predicate);

  return rows.map((r) => r.jobId);
}

/**
 * Lists verified companies followed by the candidate with live active job counts
 * computed strictly via `activeJobWhere(now)`.
 */
export async function listFollowedCompanies(
  userId: string,
  now: Date = new Date()
): Promise<FollowedCompanyListItem[]> {
  const activeJobCounts = db
    .select({
      organizationId: jobs.organizationId,
      cnt: sql<number>`count(*)::int`.as("cnt"),
    })
    .from(jobs)
    .innerJoin(organizations, eq(jobs.organizationId, organizations.id))
    .where(activeJobWhere(now))
    .groupBy(jobs.organizationId)
    .as("followed_active_job_counts");

  const rows = await db
    .select({
      followedAt: companyFollows.createdAt,
      orgId: organizations.id,
      orgName: organizations.name,
      orgSlug: organizations.slug,
      orgLogoUrl: organizations.logoUrl,
      orgCitySlug: organizations.citySlug,
      orgCompanyModel: organizations.companyModel,
      orgCompanySize: organizations.companySize,
      orgVerifiedEmailDomains: organizations.verifiedEmailDomains,
      activeJobsCount: sql<number>`COALESCE(${activeJobCounts.cnt}, 0)::int`,
      trustTotalApps90d: companyTrustMetrics.totalApps90d,
      trustRespondedApps14d90d: companyTrustMetrics.respondedApps14d90d,
      trustResponseRate90d: companyTrustMetrics.responseRate90d,
      trustMedianResponseHours90d: companyTrustMetrics.medianResponseHours90d,
      trustSampleQualified: companyTrustMetrics.sampleQualified,
      trustComputedAt: companyTrustMetrics.computedAt,
    })
    .from(companyFollows)
    .innerJoin(organizations, eq(companyFollows.organizationId, organizations.id))
    .leftJoin(activeJobCounts, eq(activeJobCounts.organizationId, organizations.id))
    .leftJoin(
      companyTrustMetrics,
      eq(companyTrustMetrics.organizationId, organizations.id)
    )
    .where(
      and(
        eq(companyFollows.candidateUserId, userId),
        eq(organizations.verificationStatus, "verified"),
        isNull(organizations.bannedAt),
        isNull(organizations.deletedAt)
      )
    )
    .orderBy(desc(companyFollows.createdAt));

  return rows.map((row) => ({
    followedAt: row.followedAt,
    organization: {
      id: row.orgId,
      name: row.orgName,
      slug: row.orgSlug,
      logoUrl: row.orgLogoUrl,
      citySlug: row.orgCitySlug,
      companyModel: row.orgCompanyModel,
      companySize: row.orgCompanySize,
      hasVerifiedDomain: (row.orgVerifiedEmailDomains?.length ?? 0) > 0,
      activeJobsCount: row.activeJobsCount ?? 0,
      trustMetrics: mapTrustMetricsSummary(row),
    },
  }));
}

/**
 * Checks whether `userId` is currently following `organizationId`.
 */
export async function isFollowingCompany(
  userId: string,
  organizationId: string
): Promise<boolean> {
  const [row] = await db
    .select({ organizationId: companyFollows.organizationId })
    .from(companyFollows)
    .where(
      and(
        eq(companyFollows.candidateUserId, userId),
        eq(companyFollows.organizationId, organizationId)
      )
    )
    .limit(1);

  return Boolean(row);
}

/**
 * Lists all Job Alerts owned by a signed-in user (never exposes `unsubscribeTokenHash`).
 */
export async function listUserJobAlerts(userId: string): Promise<UserJobAlertItem[]> {
  const rows = await db
    .select({
      id: jobAlerts.id,
      email: jobAlerts.email,
      frequency: jobAlerts.frequency,
      filtersJson: jobAlerts.filtersJson,
      isActive: jobAlerts.isActive,
      lastSentAt: jobAlerts.lastSentAt,
      createdAt: jobAlerts.createdAt,
    })
    .from(jobAlerts)
    .where(eq(jobAlerts.userId, userId))
    .orderBy(desc(jobAlerts.createdAt));

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    frequency: row.frequency,
    filters: normalizeJobSearchFilters(row.filtersJson as Partial<JobSearchFilters>),
    isActive: row.isActive,
    lastSentAt: row.lastSentAt,
    createdAt: row.createdAt,
  }));
}
