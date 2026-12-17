import { and, eq, gt, isNull, lt, or, type SQL } from "drizzle-orm";
import { jobs, organizations } from "@/db/schema";

/**
 * Single Source of Truth filter for publicly visible active jobs (Spec Section 5.1).
 * Queries using this helper MUST join `jobs` with `organizations`.
 */
export function activeJobWhere(now: Date = new Date()): SQL {
  const predicate = and(
    eq(jobs.status, "published"),
    isNull(jobs.deletedAt),
    or(isNull(jobs.deadlineAt), gt(jobs.deadlineAt, now)),
    lt(jobs.hiredCount, jobs.headcount),
    eq(organizations.verificationStatus, "verified"),
    isNull(organizations.bannedAt),
    isNull(organizations.deletedAt)
  );

  if (!predicate) {
    throw new Error("activeJobWhere failed to construct SQL predicate");
  }

  return predicate;
}
