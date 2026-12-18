import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  candidateBlockedCompanies,
  candidateBlockedDomains,
  organizations,
  talentInvites,
} from "@/db/schema";
import { escapeLikePattern } from "@/features/jobs/queries";
import {
  findOrganizationIdsMatchingDomain,
  normalizeEmailDomain,
} from "@/features/candidate/privacy/matcher";
import { blockCompanySchema, blockDomainSchema } from "@/features/candidate/privacy/schemas";
import { FREE_WEBMAIL_DOMAINS } from "@/lib/constants";

export class CandidatePrivacyServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "CandidatePrivacyServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface BlockedCompanyItem {
  organizationId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  verifiedEmailDomains: string[];
  createdAt: Date;
}

export interface BlockedDomainItem {
  emailDomain: string;
  createdAt: Date;
}

export interface CandidatePrivacyBlocks {
  companies: BlockedCompanyItem[];
  domains: BlockedDomainItem[];
}

export interface BlockCompanyResult {
  organizationId: string;
  organizationName: string;
  cancelledInvitesCount: number;
}

export interface BlockDomainResult {
  emailDomain: string;
  matchedOrganizationCount: number;
  cancelledInvitesCount: number;
}

export interface SearchBlockableOrganizationItem {
  id: string;
  name: string;
  slug: string;
  verifiedEmailDomains: string[];
}

const MAX_BLOCKABLE_ORG_SEARCH_LIMIT = 20;

/**
 * Searches verified, non-banned, non-deleted organizations on the server using bounded ILIKE
 * so candidates can discover and block companies beyond the initial 50 preloaded items.
 */
export async function searchOrganizationsForBlock(
  rawQuery: string,
  limit = 12
): Promise<SearchBlockableOrganizationItem[]> {
  const safeLimit = Math.min(MAX_BLOCKABLE_ORG_SEARCH_LIMIT, Math.max(1, Math.floor(limit)));
  const q = rawQuery.replace(/\s+/g, " ").trim().slice(0, 120);
  const conditions = [
    eq(organizations.verificationStatus, "verified"),
    isNull(organizations.bannedAt),
    isNull(organizations.deletedAt),
  ];

  if (q.length > 0) {
    const pattern = `%${escapeLikePattern(q)}%`;
    const matchExpr = or(
      ilike(organizations.name, pattern),
      ilike(organizations.slug, pattern),
      sql`array_to_string(${organizations.verifiedEmailDomains}, ' ') ILIKE ${pattern} ESCAPE '\\'`
    );
    if (matchExpr) {
      conditions.push(matchExpr);
    }
  }

  return await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      verifiedEmailDomains: organizations.verifiedEmailDomains,
    })
    .from(organizations)
    .where(and(...conditions))
    .orderBy(asc(organizations.name))
    .limit(safeLimit);
}

export async function listCandidatePrivacyBlocks(userId: string): Promise<CandidatePrivacyBlocks> {
  const companyRows = await db
    .select({
      organizationId: candidateBlockedCompanies.organizationId,
      name: organizations.name,
      slug: organizations.slug,
      logoUrl: organizations.logoUrl,
      verifiedEmailDomains: organizations.verifiedEmailDomains,
      createdAt: candidateBlockedCompanies.createdAt,
    })
    .from(candidateBlockedCompanies)
    .innerJoin(organizations, eq(candidateBlockedCompanies.organizationId, organizations.id))
    .where(
      and(
        eq(candidateBlockedCompanies.candidateUserId, userId),
        isNull(organizations.deletedAt)
      )
    )
    .orderBy(desc(candidateBlockedCompanies.createdAt));

  const domainRows = await db
    .select({
      emailDomain: candidateBlockedDomains.emailDomain,
      createdAt: candidateBlockedDomains.createdAt,
    })
    .from(candidateBlockedDomains)
    .where(eq(candidateBlockedDomains.candidateUserId, userId))
    .orderBy(desc(candidateBlockedDomains.createdAt));

  return {
    companies: companyRows,
    domains: domainRows,
  };
}

/**
 * Blocks an organization by ID and atomically cancels any pending `talent_invites`
 * from that organization (`status = 'cancelled_by_block'`) inside ONE ACID transaction.
 */
export async function blockCompany(
  userId: string,
  organizationId: string
): Promise<BlockCompanyResult> {
  const parsed = blockCompanySchema.safeParse({ organizationId });
  if (!parsed.success) {
    throw new CandidatePrivacyServiceError(
      parsed.error.issues[0]?.message ?? "Mã công ty không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  return await db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
      })
      .from(organizations)
      .where(and(eq(organizations.id, parsed.data.organizationId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!org) {
      throw new CandidatePrivacyServiceError(
        "Không tìm thấy công ty này trên hệ thống.",
        404,
        "ORGANIZATION_NOT_FOUND"
      );
    }

    await tx
      .insert(candidateBlockedCompanies)
      .values({
        candidateUserId: userId,
        organizationId: org.id,
      })
      .onConflictDoNothing({
        target: [
          candidateBlockedCompanies.candidateUserId,
          candidateBlockedCompanies.organizationId,
        ],
      });

    const now = new Date();
    const cancelled = await tx
      .update(talentInvites)
      .set({
        status: "cancelled_by_block",
        respondedAt: now,
      })
      .where(
        and(
          eq(talentInvites.candidateUserId, userId),
          eq(talentInvites.organizationId, org.id),
          eq(talentInvites.status, "pending")
        )
      )
      .returning({ id: talentInvites.id });

    return {
      organizationId: org.id,
      organizationName: org.name,
      cancelledInvitesCount: cancelled.length,
    };
  });
}

export async function unblockCompany(
  userId: string,
  organizationId: string
): Promise<{ organizationId: string }> {
  const parsed = blockCompanySchema.safeParse({ organizationId });
  if (!parsed.success) {
    throw new CandidatePrivacyServiceError(
      parsed.error.issues[0]?.message ?? "Mã công ty không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  await db
    .delete(candidateBlockedCompanies)
    .where(
      and(
        eq(candidateBlockedCompanies.candidateUserId, userId),
        eq(candidateBlockedCompanies.organizationId, parsed.data.organizationId)
      )
    );

  return { organizationId: parsed.data.organizationId };
}

/**
 * Blocks a corporate email domain (rejecting free webmail domains like gmail.com)
 * and atomically cancels any pending `talent_invites` from organizations matching that domain
 * inside ONE ACID transaction.
 */
export async function blockDomain(
  userId: string,
  rawDomain: string
): Promise<BlockDomainResult> {
  const parsed = blockDomainSchema.safeParse({ domain: rawDomain });
  if (!parsed.success) {
    throw new CandidatePrivacyServiceError(
      parsed.error.issues[0]?.message ?? "Tên miền doanh nghiệp không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const normalized = normalizeEmailDomain(parsed.data.domain);
  if (!normalized) {
    throw new CandidatePrivacyServiceError(
      "Tên miền doanh nghiệp không hợp lệ (VD: techviet.vn).",
      400,
      "INVALID_DOMAIN"
    );
  }

  if (FREE_WEBMAIL_DOMAINS.has(normalized)) {
    throw new CandidatePrivacyServiceError(
      "Không thể chặn tên miền email cá nhân miễn phí (gmail.com, outlook.com, yahoo.com...).",
      400,
      "FREE_WEBMAIL_DOMAIN_FORBIDDEN"
    );
  }

  return await db.transaction(async (tx) => {
    await tx
      .insert(candidateBlockedDomains)
      .values({
        candidateUserId: userId,
        emailDomain: normalized,
      })
      .onConflictDoNothing({
        target: [
          candidateBlockedDomains.candidateUserId,
          candidateBlockedDomains.emailDomain,
        ],
      });

    const matchingOrgIds = await findOrganizationIdsMatchingDomain(normalized, tx);

    let cancelledInvitesCount = 0;
    if (matchingOrgIds.length > 0) {
      const now = new Date();
      const cancelled = await tx
        .update(talentInvites)
        .set({
          status: "cancelled_by_block",
          respondedAt: now,
        })
        .where(
          and(
            eq(talentInvites.candidateUserId, userId),
            inArray(talentInvites.organizationId, matchingOrgIds),
            eq(talentInvites.status, "pending")
          )
        )
        .returning({ id: talentInvites.id });

      cancelledInvitesCount = cancelled.length;
    }

    return {
      emailDomain: normalized,
      matchedOrganizationCount: matchingOrgIds.length,
      cancelledInvitesCount,
    };
  });
}

export async function unblockDomain(
  userId: string,
  rawDomain: string
): Promise<{ emailDomain: string }> {
  const normalized = normalizeEmailDomain(rawDomain);
  if (!normalized) {
    throw new CandidatePrivacyServiceError(
      "Tên miền doanh nghiệp không hợp lệ.",
      400,
      "INVALID_DOMAIN"
    );
  }

  await db
    .delete(candidateBlockedDomains)
    .where(
      and(
        eq(candidateBlockedDomains.candidateUserId, userId),
        eq(candidateBlockedDomains.emailDomain, normalized)
      )
    );

  return { emailDomain: normalized };
}
