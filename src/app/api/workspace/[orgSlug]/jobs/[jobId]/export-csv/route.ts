import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  applications,
  auditLogs,
  candidateProfiles,
  jobPipelineStages,
  jobs,
  users,
} from "@/db/schema";
import { AuthGuardError, requireOrgMember } from "@/features/auth/guards";
import { extractRequestConsentMeta } from "@/lib/consent-context";
import { REJECTION_REASON_LABELS, type RejectionReasonCode } from "@/lib/constants";
import { serializeCsv, type CsvCellValue } from "@/lib/csv";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

const CSV_EXPORT_HEADERS = [
  "Application ID",
  "Candidate Name",
  "Candidate Email",
  "Candidate Phone",
  "Headline",
  "Level",
  "Years of Experience",
  "Current Stage",
  "Stage Type",
  "Lifecycle State",
  "Source",
  "Knockout Failed",
  "CV Version",
  "CV Filename",
  "Cover Letter",
  "Rejection Reason",
  "Rejection Note",
  "Applied At (UTC)",
  "First Viewed At (UTC)",
  "First Responded At (UTC)",
  "Closed At (UTC)",
] as const;

function sanitizeCsvDownloadSlug(slug: string): string {
  const cleaned = slug.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 64) || "job";
}

function resolveRejectionReasonLabel(code: string | null): string {
  if (!code) {
    return "";
  }
  return REJECTION_REASON_LABELS[code as RejectionReasonCode] ?? code;
}

/**
 * Exports applicants for a job as a UTF-8 BOM CSV protected against OWASP Excel
 * Formula Injection via `serializeCsv`.
 * - Strictly restricted to `owner` and `company_admin` (`recruiter` & `hiring_manager` receive 403).
 * - Enforces sliding-window rate limit (`ats_export`) and appends an `audit_logs` record.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ orgSlug: string; jobId: string }> }
): Promise<NextResponse> {
  try {
    const { orgSlug, jobId } = await context.params;
    const orgCtx = await requireOrgMember(orgSlug, ["owner", "company_admin"], {
      headers: request.headers,
    });

    if (!uuidSchema.safeParse(jobId).success) {
      return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });
    }

    const rateLimit = await checkRateLimit("ats_export", orgCtx.session.user.id);
    if (!rateLimit.allowed) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((rateLimit.resetAt - Date.now()) / 1000)
      );
      return NextResponse.json(
        { error: "Too many CSV export requests. Please try again later." },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfterSeconds),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        }
      );
    }

    const [job] = await db
      .select({
        id: jobs.id,
        title: jobs.title,
        slug: jobs.slug,
      })
      .from(jobs)
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.organizationId, orgCtx.organization.id),
          isNull(jobs.deletedAt)
        )
      )
      .limit(1);

    if (!job) {
      return NextResponse.json(
        { error: "Job not found in this organization workspace" },
        { status: 404 }
      );
    }

    const applicantRows = await db
      .select({
        applicationId: applications.id,
        candidateName: users.name,
        candidateEmail: users.email,
        candidatePhone: users.phone,
        headline: candidateProfiles.headline,
        level: candidateProfiles.level,
        yearsOfExperience: candidateProfiles.yearsOfExperience,
        stageName: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        lifecycleState: applications.lifecycleState,
        source: applications.source,
        knockoutFailed: applications.knockoutFailed,
        cvVersionNo: applications.cvVersionNo,
        cvSnapshotFilename: applications.cvSnapshotFilename,
        coverLetter: applications.coverLetter,
        rejectionReasonCode: applications.rejectionReasonCode,
        rejectionNotePlain: applications.rejectionNotePlain,
        createdAt: applications.createdAt,
        firstViewedAt: applications.firstViewedAt,
        firstRespondedAt: applications.firstRespondedAt,
        closedAt: applications.closedAt,
      })
      .from(applications)
      .innerJoin(users, eq(applications.candidateUserId, users.id))
      .leftJoin(candidateProfiles, eq(applications.candidateUserId, candidateProfiles.userId))
      .leftJoin(jobPipelineStages, eq(applications.currentStageId, jobPipelineStages.id))
      .where(
        and(
          eq(applications.jobId, job.id),
          eq(applications.organizationId, orgCtx.organization.id)
        )
      )
      .orderBy(desc(applications.createdAt));

    const csvRows: CsvCellValue[][] = applicantRows.map((row) => [
      row.applicationId,
      row.candidateName,
      row.candidateEmail,
      row.candidatePhone ?? "",
      row.headline ?? "",
      row.level ?? "",
      row.yearsOfExperience ?? "",
      row.stageName ?? "",
      row.stageType ?? "",
      row.lifecycleState,
      row.source,
      row.knockoutFailed ? "Yes" : "No",
      row.cvVersionNo,
      row.cvSnapshotFilename ?? "",
      row.coverLetter ?? "",
      resolveRejectionReasonLabel(row.rejectionReasonCode),
      row.rejectionNotePlain ?? "",
      row.createdAt,
      row.firstViewedAt ?? "",
      row.firstRespondedAt ?? "",
      row.closedAt ?? "",
    ]);

    const csvContent = serializeCsv(CSV_EXPORT_HEADERS, csvRows);

    // Always await audit_logs write before returning on Vercel Serverless
    const requestMeta = extractRequestConsentMeta(request.headers);
    await db.insert(auditLogs).values({
      actorUserId: orgCtx.session.user.id,
      organizationId: orgCtx.organization.id,
      action: "ats_applicants_csv_exported",
      targetType: "job",
      targetId: job.id,
      ipHash: requestMeta.ipHash,
      userAgent: requestMeta.userAgent,
      metadataJson: {
        jobSlug: job.slug,
        jobTitle: job.title,
        exportedRowsCount: applicantRows.length,
      },
    });

    const safeSlug = sanitizeCsvDownloadSlug(job.slug);
    const filename = `applicants-${safeSlug}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    logger.error({ err: error }, "Failed to export ATS job applicants CSV");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
