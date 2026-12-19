import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { candidateCvs, candidateProfiles, type CvSource } from "@/db/schema";
import { cvIdSchema, renameCvSchema, uploadCvMetaSchema } from "@/features/candidate/cvs/schemas";
import { computeProfileCompleteness } from "@/features/candidate/profile/schemas";
import { MAX_CV_COUNT_PER_CANDIDATE, MAX_CV_SIZE_BYTES } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { extractPdfText, type PdfVisionOcrClient } from "@/lib/pdf-extract";
import { scanPdfBuffer, type PdfScanErrorCode } from "@/lib/pdf-scanner";
import { deletePrivateObject, putPrivateObject } from "@/lib/storage";

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class CandidateCvServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly scanCode?: PdfScanErrorCode;

  constructor(message: string, statusCode: number, code: string, scanCode?: PdfScanErrorCode) {
    super(message);
    this.name = "CandidateCvServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.scanCode = scanCode;
  }
}

export interface CandidateCvItem {
  id: string;
  candidateUserId: string;
  label: string;
  source: CvSource;
  storageKey: string;
  originalFilename: string;
  fileSizeBytes: number;
  sha256Hash: string;
  extractedTextPreview: string;
  hasExtractedText: boolean;
  isDefault: boolean;
  createdAt: Date;
  downloadUrl: string;
}

export interface CandidateCvFileRecord {
  id: string;
  candidateUserId: string;
  label: string;
  source: CvSource;
  storageKey: string;
  originalFilename: string;
  fileSizeBytes: number;
  sha256Hash: string;
  isDefault: boolean;
  createdAt: Date;
}

export interface UploadCandidateCvInput {
  buffer: Buffer;
  originalFilename: string;
  label?: string;
  setAsDefault?: boolean;
  source?: CvSource;
}

export interface UploadCandidateCvOptions {
  ocrClient?: PdfVisionOcrClient;
  allowOcrFallback?: boolean;
  onStorageWritten?: (storageKey: string) => void | Promise<void>;
}

export interface UploadCandidateCvResult extends CandidateCvItem {
  usedOcr: boolean;
  ocrSkippedRequiresConsent: boolean;
}

export interface DeleteCvResult {
  deletedId: string;
  promotedDefaultCvId: string | null;
  remainingCount: number;
}

function sanitizeFilename(raw: string): string {
  const base = raw
    .replace(/[\r\n\0/\\]+/g, " ")
    .trim()
    .slice(0, 200);
  if (!base) {
    return "cv.pdf";
  }
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

function deriveCvLabel(rawLabel: string | undefined, filename: string): string {
  const trimmed = rawLabel?.trim();
  if (trimmed) {
    return trimmed.slice(0, 120);
  }
  const withoutExt = filename.replace(/\.pdf$/i, "").trim();
  return (withoutExt || "CV của tôi").slice(0, 120);
}

function toCandidateCvItem(row: typeof candidateCvs.$inferSelect): CandidateCvItem {
  const text = row.extractedText?.trim() ?? "";
  const preview = text.length > 240 ? `${text.slice(0, 240)}...` : text;
  return {
    id: row.id,
    candidateUserId: row.candidateUserId,
    label: row.label,
    source: row.source,
    storageKey: row.storageKey,
    originalFilename: row.originalFilename,
    fileSizeBytes: row.fileSizeBytes,
    sha256Hash: row.sha256Hash,
    extractedTextPreview: preview,
    hasExtractedText: text.length > 0,
    isDefault: row.isDefault,
    createdAt: row.createdAt,
    downloadUrl: `/api/candidate/cvs/${row.id}/file`,
  };
}

async function lockCandidateProfileRow(tx: DbTx, userId: string): Promise<void> {
  // Ensure a parent row exists before FOR UPDATE so even first-time uploads serialize cleanly.
  await tx
    .insert(candidateProfiles)
    .values({ userId })
    .onConflictDoNothing({ target: candidateProfiles.userId });

  await tx.execute(
    sql`SELECT user_id FROM candidate_profiles WHERE user_id = ${userId} FOR UPDATE`
  );
}

async function recomputeProfileCompletenessInTx(
  tx: DbTx,
  userId: string,
  cvCount: number
): Promise<void> {
  const [profile] = await tx
    .select({
      headline: candidateProfiles.headline,
      level: candidateProfiles.level,
      yearsOfExperience: candidateProfiles.yearsOfExperience,
      bio: candidateProfiles.bio,
      expectedSalaryVndGross: candidateProfiles.expectedSalaryVndGross,
      preferredCitySlug: candidateProfiles.preferredCitySlug,
      preferredWorkingForm: candidateProfiles.preferredWorkingForm,
      skillsJson: candidateProfiles.skillsJson,
      workExperienceJson: candidateProfiles.workExperienceJson,
      projectsJson: candidateProfiles.projectsJson,
      educationJson: candidateProfiles.educationJson,
    })
    .from(candidateProfiles)
    .where(eq(candidateProfiles.userId, userId))
    .limit(1);

  const completeness = computeProfileCompleteness(profile ?? null, cvCount);
  await tx
    .update(candidateProfiles)
    .set({
      profileCompletenessScore: completeness.score,
      updatedAt: new Date(),
    })
    .where(eq(candidateProfiles.userId, userId));
}

export async function listCandidateCvs(userId: string): Promise<CandidateCvItem[]> {
  const rows = await db
    .select()
    .from(candidateCvs)
    .where(eq(candidateCvs.candidateUserId, userId))
    .orderBy(desc(candidateCvs.isDefault), desc(candidateCvs.createdAt));

  return rows.map(toCandidateCvItem);
}

export async function getCandidateCvForOwner(
  userId: string,
  cvId: string
): Promise<CandidateCvFileRecord | null> {
  const parsedId = cvIdSchema.safeParse(cvId);
  if (!parsedId.success) {
    return null;
  }

  const [row] = await db
    .select({
      id: candidateCvs.id,
      candidateUserId: candidateCvs.candidateUserId,
      label: candidateCvs.label,
      source: candidateCvs.source,
      storageKey: candidateCvs.storageKey,
      originalFilename: candidateCvs.originalFilename,
      fileSizeBytes: candidateCvs.fileSizeBytes,
      sha256Hash: candidateCvs.sha256Hash,
      isDefault: candidateCvs.isDefault,
      createdAt: candidateCvs.createdAt,
    })
    .from(candidateCvs)
    .where(and(eq(candidateCvs.id, parsedId.data), eq(candidateCvs.candidateUserId, userId)))
    .limit(1);

  return row ?? null;
}

/**
 * Uploads and registers a candidate CV under the strict 5-CV concurrency cap.
 *
 * Concurrency & I/O design:
 * 1. Fast unlocked pre-check (< 5) to reject obvious overflows early.
 * 2. Fail-closed O(N) PDF security scan + isolated Uint8Array text extraction.
 * 3. Private storage write BEFORE opening the Postgres row lock (never holds DB locks across I/O).
 * 4. Short ACID TX locking `candidate_profiles FOR UPDATE`, re-counting CVs, updating default flag,
 *    inserting `candidate_cvs`, and recomputing `profile_completeness_score`.
 * 5. Guaranteed `await deletePrivateObject(storageKey)` in `catch` so rejected/failed writes leave
 *    zero orphaned blobs in storage.
 */
export async function uploadCandidateCv(
  userId: string,
  input: UploadCandidateCvInput,
  options?: UploadCandidateCvOptions
): Promise<UploadCandidateCvResult> {
  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new CandidateCvServiceError("Tệp PDF CV không được để trống.", 400, "EMPTY_FILE");
  }

  if (input.buffer.length > MAX_CV_SIZE_BYTES) {
    throw new CandidateCvServiceError(
      "Tệp PDF vượt quá giới hạn dung lượng 4 MB.",
      400,
      "PDF_TOO_LARGE",
      "PDF_TOO_LARGE"
    );
  }

  const safeFilename = sanitizeFilename(input.originalFilename);
  const parsedMeta = uploadCvMetaSchema.safeParse({
    originalFilename: safeFilename,
    label: input.label,
    setAsDefault: input.setAsDefault,
  });

  if (!parsedMeta.success) {
    const firstIssue = parsedMeta.error.issues[0]?.message ?? "Thông tin CV không hợp lệ.";
    throw new CandidateCvServiceError(firstIssue, 400, "VALIDATION_ERROR");
  }

  const resolvedLabel = deriveCvLabel(parsedMeta.data.label, safeFilename);
  const source: CvSource = input.source ?? "uploaded_pdf";

  // Fast pre-check before CPU/storage I/O (not authoritative under races; TX re-checks under FOR UPDATE)
  const [preCount] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(candidateCvs)
    .where(eq(candidateCvs.candidateUserId, userId));

  if ((preCount?.total ?? 0) >= MAX_CV_COUNT_PER_CANDIDATE) {
    throw new CandidateCvServiceError(
      `Bạn đã đạt giới hạn tối đa ${MAX_CV_COUNT_PER_CANDIDATE} CV trong Kho CV.`,
      409,
      "CV_LIMIT_REACHED"
    );
  }

  // Fail-closed security scan before any extraction or storage write
  const scanResult = scanPdfBuffer(input.buffer);
  if (!scanResult.safe) {
    throw new CandidateCvServiceError(scanResult.reason, 400, scanResult.code, scanResult.code);
  }

  const extracted = await extractPdfText(input.buffer, {
    ocrClient: options?.ocrClient,
    allowOcrFallback: options?.allowOcrFallback ?? false,
  });

  const cvId = crypto.randomUUID();
  const storageKey = `candidates/${userId}/cvs/${cvId}.pdf`;

  await putPrivateObject(storageKey, input.buffer, "application/pdf");
  if (options?.onStorageWritten) {
    await options.onStorageWritten(storageKey);
  }

  try {
    const inserted = await db.transaction(async (tx) => {
      await lockCandidateProfileRow(tx, userId);

      const [countRow] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(candidateCvs)
        .where(eq(candidateCvs.candidateUserId, userId));

      const existingCount = countRow?.total ?? 0;
      if (existingCount >= MAX_CV_COUNT_PER_CANDIDATE) {
        throw new CandidateCvServiceError(
          `Bạn đã đạt giới hạn tối đa ${MAX_CV_COUNT_PER_CANDIDATE} CV trong Kho CV.`,
          409,
          "CV_LIMIT_REACHED"
        );
      }

      const shouldBeDefault = existingCount === 0 || parsedMeta.data.setAsDefault;
      if (shouldBeDefault && existingCount > 0) {
        await tx
          .update(candidateCvs)
          .set({ isDefault: false })
          .where(and(eq(candidateCvs.candidateUserId, userId), eq(candidateCvs.isDefault, true)));
      }

      const [row] = await tx
        .insert(candidateCvs)
        .values({
          id: cvId,
          candidateUserId: userId,
          label: resolvedLabel,
          source,
          storageKey,
          originalFilename: safeFilename,
          fileSizeBytes: input.buffer.length,
          sha256Hash: extracted.sha256Hash,
          extractedText: extracted.text,
          isDefault: shouldBeDefault,
        })
        .returning();

      if (!row) {
        throw new CandidateCvServiceError("Không thể lưu thông tin CV.", 500, "CV_INSERT_FAILED");
      }

      await recomputeProfileCompletenessInTx(tx, userId, existingCount + 1);
      return row;
    });

    return {
      ...toCandidateCvItem(inserted),
      usedOcr: extracted.usedOcr,
      ocrSkippedRequiresConsent: extracted.ocrSkippedRequiresConsent,
    };
  } catch (error) {
    try {
      await deletePrivateObject(storageKey);
    } catch (cleanupError) {
      logger.error({ err: cleanupError, storageKey }, "Failed to clean up orphaned CV object");
    }
    throw error;
  }
}

export async function setDefaultCv(userId: string, cvId: string): Promise<CandidateCvItem> {
  const parsedId = cvIdSchema.safeParse(cvId);
  if (!parsedId.success) {
    throw new CandidateCvServiceError(
      parsedId.error.issues[0]?.message ?? "Mã CV không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const updated = await db.transaction(async (tx) => {
    await lockCandidateProfileRow(tx, userId);

    const [target] = await tx
      .select()
      .from(candidateCvs)
      .where(and(eq(candidateCvs.id, parsedId.data), eq(candidateCvs.candidateUserId, userId)))
      .limit(1);

    if (!target) {
      throw new CandidateCvServiceError("Không tìm thấy CV trong Kho CV của bạn.", 404, "CV_NOT_FOUND");
    }

    if (target.isDefault) {
      return target;
    }

    await tx
      .update(candidateCvs)
      .set({ isDefault: false })
      .where(and(eq(candidateCvs.candidateUserId, userId), eq(candidateCvs.isDefault, true)));

    const [nextDefault] = await tx
      .update(candidateCvs)
      .set({ isDefault: true })
      .where(and(eq(candidateCvs.id, target.id), eq(candidateCvs.candidateUserId, userId)))
      .returning();

    if (!nextDefault) {
      throw new CandidateCvServiceError("Không thể cập nhật CV mặc định.", 500, "CV_UPDATE_FAILED");
    }

    return nextDefault;
  });

  return toCandidateCvItem(updated);
}

export async function renameCv(
  userId: string,
  cvId: string,
  label: string
): Promise<CandidateCvItem> {
  const parsed = renameCvSchema.safeParse({ cvId, label });
  if (!parsed.success) {
    throw new CandidateCvServiceError(
      parsed.error.issues[0]?.message ?? "Thông tin đổi tên CV không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const [updated] = await db
    .update(candidateCvs)
    .set({ label: parsed.data.label })
    .where(and(eq(candidateCvs.id, parsed.data.cvId), eq(candidateCvs.candidateUserId, userId)))
    .returning();

  if (!updated) {
    throw new CandidateCvServiceError("Không tìm thấy CV trong Kho CV của bạn.", 404, "CV_NOT_FOUND");
  }

  return toCandidateCvItem(updated);
}

/**
 * Deletes a CV and atomically promotes the newest remaining CV to `isDefault = true`
 * inside the same ACID transaction whenever the deleted CV was the default.
 */
export async function deleteCv(userId: string, cvId: string): Promise<DeleteCvResult> {
  const parsedId = cvIdSchema.safeParse(cvId);
  if (!parsedId.success) {
    throw new CandidateCvServiceError(
      parsedId.error.issues[0]?.message ?? "Mã CV không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const result = await db.transaction(async (tx) => {
    await lockCandidateProfileRow(tx, userId);

    const [target] = await tx
      .select()
      .from(candidateCvs)
      .where(and(eq(candidateCvs.id, parsedId.data), eq(candidateCvs.candidateUserId, userId)))
      .limit(1);

    if (!target) {
      throw new CandidateCvServiceError("Không tìm thấy CV trong Kho CV của bạn.", 404, "CV_NOT_FOUND");
    }

    await tx
      .delete(candidateCvs)
      .where(and(eq(candidateCvs.id, target.id), eq(candidateCvs.candidateUserId, userId)));

    const remaining = await tx
      .select({ id: candidateCvs.id })
      .from(candidateCvs)
      .where(eq(candidateCvs.candidateUserId, userId))
      .orderBy(desc(candidateCvs.createdAt));

    let promotedDefaultCvId: string | null = null;
    if (target.isDefault && remaining.length > 0) {
      const newest = remaining[0]!;
      await tx
        .update(candidateCvs)
        .set({ isDefault: true })
        .where(and(eq(candidateCvs.id, newest.id), eq(candidateCvs.candidateUserId, userId)));
      promotedDefaultCvId = newest.id;
    }

    await recomputeProfileCompletenessInTx(tx, userId, remaining.length);

    return {
      deletedId: target.id,
      storageKey: target.storageKey,
      promotedDefaultCvId,
      remainingCount: remaining.length,
    };
  });

  // Always await storage deletion before returning (Vercel Serverless safety)
  try {
    await deletePrivateObject(result.storageKey);
  } catch (cleanupError) {
    logger.error(
      { err: cleanupError, storageKey: result.storageKey },
      "Failed to delete private CV blob after DB removal"
    );
  }

  return {
    deletedId: result.deletedId,
    promotedDefaultCvId: result.promotedDefaultCvId,
    remainingCount: result.remainingCount,
  };
}
