"use server";

import { revalidatePath } from "next/cache";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import {
  blockCompany,
  blockDomain,
  CandidatePrivacyServiceError,
  searchOrganizationsForBlock,
  unblockCompany,
  unblockDomain,
  type BlockCompanyResult,
  type BlockDomainResult,
  type SearchBlockableOrganizationItem,
} from "@/features/candidate/privacy/service";
import { logger } from "@/lib/logger";

export type CandidatePrivacyActionError = {
  ok: false;
  error: string;
  code: string;
  statusCode: number;
};

export type BlockCompanyActionResult =
  | { ok: true; result: BlockCompanyResult }
  | CandidatePrivacyActionError;

export type UnblockCompanyActionResult =
  | { ok: true; organizationId: string }
  | CandidatePrivacyActionError;

export type BlockDomainActionResult =
  | { ok: true; result: BlockDomainResult }
  | CandidatePrivacyActionError;

export type UnblockDomainActionResult =
  | { ok: true; emailDomain: string }
  | CandidatePrivacyActionError;

export type SearchOrganizationsForBlockActionResult =
  | { ok: true; items: SearchBlockableOrganizationItem[] }
  | CandidatePrivacyActionError;

function handlePrivacyActionError(
  error: unknown,
  actionName: string
): CandidatePrivacyActionError {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof CandidatePrivacyServiceError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  logger.error({ err: error }, `${actionName} failed`);
  return {
    ok: false,
    error: "Không thể cập nhật cài đặt quyền riêng tư lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

function revalidatePrivacyPaths(): void {
  revalidatePath("/candidate");
  revalidatePath("/candidate/settings/privacy");
  revalidatePath("/candidate/invites");
}

export async function blockCompanyAction(
  organizationId: string
): Promise<BlockCompanyActionResult> {
  try {
    const session = await requireSession();
    const result = await blockCompany(session.user.id, organizationId);
    revalidatePrivacyPaths();
    return { ok: true, result };
  } catch (error) {
    return handlePrivacyActionError(error, "blockCompanyAction");
  }
}

export async function unblockCompanyAction(
  organizationId: string
): Promise<UnblockCompanyActionResult> {
  try {
    const session = await requireSession();
    const result = await unblockCompany(session.user.id, organizationId);
    revalidatePrivacyPaths();
    return { ok: true, organizationId: result.organizationId };
  } catch (error) {
    return handlePrivacyActionError(error, "unblockCompanyAction");
  }
}

export async function blockDomainAction(domain: string): Promise<BlockDomainActionResult> {
  try {
    const session = await requireSession();
    const result = await blockDomain(session.user.id, domain);
    revalidatePrivacyPaths();
    return { ok: true, result };
  } catch (error) {
    return handlePrivacyActionError(error, "blockDomainAction");
  }
}

export async function unblockDomainAction(domain: string): Promise<UnblockDomainActionResult> {
  try {
    const session = await requireSession();
    const result = await unblockDomain(session.user.id, domain);
    revalidatePrivacyPaths();
    return { ok: true, emailDomain: result.emailDomain };
  } catch (error) {
    return handlePrivacyActionError(error, "unblockDomainAction");
  }
}

export async function searchOrganizationsForBlockAction(
  query: string
): Promise<SearchOrganizationsForBlockActionResult> {
  try {
    await requireSession();
    const items = await searchOrganizationsForBlock(query, 12);
    return { ok: true, items };
  } catch (error) {
    return handlePrivacyActionError(error, "searchOrganizationsForBlockAction");
  }
}
