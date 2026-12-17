import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  applicationEvents,
  applications,
  jobCollaborators,
  jobs,
  offers,
  users,
} from "@/db/schema";
import { ForbiddenError, type OrgAccessContext } from "@/features/auth/guards";
import {
  formatOfferSalarySummary,
  OfferServiceError,
  type ExpireOverdueOffersResult,
  type ListOffersResult,
  type OfferDto,
} from "@/features/ats/offers/schemas";

const uuidSchema = z.string().uuid();

/**
 * Committed lazy-expiry helper:
 * Marks any overdue `pending` offers (`expires_at <= now`) on the application as `'expired'`
 * and appends `offer_expired` (`candidate_visible`) inside its own committed transaction.
 * Always call BEFORE reads or mutations so expiry state persists even if a subsequent
 * mutation rolls back with 409.
 */
export async function expireOverdueOffersForApplication(
  applicationId: string,
  now: Date = new Date()
): Promise<ExpireOverdueOffersResult> {
  if (!uuidSchema.safeParse(applicationId).success) {
    return { expiredCount: 0, expiredOfferIds: [] };
  }

  return await db.transaction(async (tx) => {
    const expiredRows = await tx
      .update(offers)
      .set({ status: "expired" })
      .where(
        and(
          eq(offers.applicationId, applicationId),
          eq(offers.status, "pending"),
          lte(offers.expiresAt, now)
        )
      )
      .returning({
        id: offers.id,
        expiresAt: offers.expiresAt,
      });

    if (expiredRows.length > 0) {
      await tx.insert(applicationEvents).values(
        expiredRows.map((row) => ({
          applicationId,
          eventType: "offer_expired",
          visibility: "candidate_visible" as const,
          actorUserId: null,
          payloadJson: {
            offerId: row.id,
            expiresAt: row.expiresAt.toISOString(),
          },
          createdAt: now,
        }))
      );
    }

    return {
      expiredCount: expiredRows.length,
      expiredOfferIds: expiredRows.map((row) => row.id),
    };
  });
}

async function fetchOffersForApplication(applicationId: string): Promise<OfferDto[]> {
  const rows = await db
    .select({
      id: offers.id,
      applicationId: offers.applicationId,
      createdByUserId: offers.createdByUserId,
      createdByName: users.name,
      salaryAmount: offers.salaryAmount,
      salaryCurrency: offers.salaryCurrency,
      salaryType: offers.salaryType,
      startDate: offers.startDate,
      benefitsSummaryPlain: offers.benefitsSummaryPlain,
      notesPlain: offers.notesPlain,
      status: offers.status,
      expiresAt: offers.expiresAt,
      respondedAt: offers.respondedAt,
      candidateResponseNote: offers.candidateResponseNote,
      createdAt: offers.createdAt,
    })
    .from(offers)
    .leftJoin(users, eq(offers.createdByUserId, users.id))
    .where(eq(offers.applicationId, applicationId))
    .orderBy(desc(offers.createdAt), desc(offers.id));

  return rows.map((row) => ({
    id: row.id,
    applicationId: row.applicationId,
    createdByUserId: row.createdByUserId,
    createdByName: row.createdByName ?? null,
    salaryAmount: row.salaryAmount,
    salaryCurrency: row.salaryCurrency,
    salaryType: row.salaryType,
    salarySummary: formatOfferSalarySummary({
      salaryAmount: row.salaryAmount,
      salaryCurrency: row.salaryCurrency,
      salaryType: row.salaryType,
    }),
    startDate: row.startDate,
    benefitsSummaryPlain: row.benefitsSummaryPlain,
    notesPlain: row.notesPlain,
    status: row.status,
    expiresAt: row.expiresAt,
    respondedAt: row.respondedAt,
    candidateResponseNote: row.candidateResponseNote,
    createdAt: row.createdAt,
  }));
}

async function assertOfferJobAccess(ctx: OrgAccessContext, jobId: string): Promise<void> {
  if (ctx.member.role !== "hiring_manager") {
    return;
  }

  const [collaborator] = await db
    .select({ role: jobCollaborators.role })
    .from(jobCollaborators)
    .where(
      and(
        eq(jobCollaborators.jobId, jobId),
        eq(jobCollaborators.userId, ctx.session.user.id)
      )
    )
    .limit(1);

  if (!collaborator) {
    throw new ForbiddenError("Hiring managers can only access jobs assigned to them");
  }
}

/**
 * Lists offers for an application in the employer workspace after committing lazy expiry.
 */
export async function listWorkspaceOffers(
  ctx: OrgAccessContext,
  applicationId: string,
  now: Date = new Date()
): Promise<ListOffersResult> {
  if (!uuidSchema.safeParse(applicationId).success) {
    throw new OfferServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [app] = await db
    .select({
      id: applications.id,
      jobId: applications.jobId,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.organizationId, ctx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!app) {
    throw new OfferServiceError(
      "Không tìm thấy đơn ứng tuyển.",
      404,
      "APPLICATION_NOT_FOUND"
    );
  }

  await assertOfferJobAccess(ctx, app.jobId);

  const lazy = await expireOverdueOffersForApplication(app.id, now);
  const items = await fetchOffersForApplication(app.id);

  return {
    applicationId: app.id,
    offers: items,
    expiredCount: lazy.expiredCount,
  };
}

/**
 * Lists offers for a candidate's own application after committing lazy expiry.
 */
export async function listCandidateOffers(
  userId: string,
  applicationId: string,
  now: Date = new Date()
): Promise<ListOffersResult> {
  if (!uuidSchema.safeParse(applicationId).success) {
    throw new OfferServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [app] = await db
    .select({ id: applications.id })
    .from(applications)
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.candidateUserId, userId)
      )
    )
    .limit(1);

  if (!app) {
    throw new OfferServiceError(
      "Không tìm thấy đơn ứng tuyển.",
      404,
      "APPLICATION_NOT_FOUND"
    );
  }

  const lazy = await expireOverdueOffersForApplication(app.id, now);
  const items = await fetchOffersForApplication(app.id);

  return {
    applicationId: app.id,
    offers: items,
    expiredCount: lazy.expiredCount,
  };
}
