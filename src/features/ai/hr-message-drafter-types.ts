/**
 * Pure client-safe constants and types for AI HR Message Drafter.
 * Keep ZERO server-only imports (`@/db`, `next/headers`, etc.) in this module.
 */

export const REJECTION_DRAFT_TONES = ["warm", "concise", "constructive"] as const;
export type RejectionDraftTone = (typeof REJECTION_DRAFT_TONES)[number];

export const TALENT_INVITE_DRAFT_TONES = ["friendly", "direct", "executive"] as const;
export type TalentInviteDraftTone = (typeof TALENT_INVITE_DRAFT_TONES)[number];

export type HrDraftSource = "gemini" | "deterministic_fallback";

export interface HrMessageDraftResult {
  messagePlain: string;
  source: HrDraftSource;
  redactedPiiApplied: true;
}
