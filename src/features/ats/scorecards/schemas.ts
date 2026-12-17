import { z } from "zod";
import {
  SCORECARD_RECOMMENDATIONS,
  type OrgRole,
  type ScorecardRecommendation,
} from "@/db/schema";

export const SCORECARD_NOTE_MAX_LENGTH = 2_000;

export class ScorecardServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ScorecardServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const scoreAxisSchema = z.coerce
  .number()
  .int("Điểm đánh giá phải là số nguyên từ 1 đến 5.")
  .min(1, "Điểm đánh giá tối thiểu là 1.")
  .max(5, "Điểm đánh giá tối đa là 5.");

const optionalNoteSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z
    .string()
    .trim()
    .max(SCORECARD_NOTE_MAX_LENGTH, "Nội dung đánh giá tối đa 2.000 ký tự.")
    .nullable()
    .optional()
);

export const submitInterviewScorecardSchema = z.object({
  roundId: z.string().uuid("Mã vòng phỏng vấn không hợp lệ."),
  technicalScore: scoreAxisSchema,
  problemSolvingScore: scoreAxisSchema,
  communicationScore: scoreAxisSchema,
  cultureFitScore: scoreAxisSchema,
  recommendation: z.enum(SCORECARD_RECOMMENDATIONS, {
    message: "Khuyến nghị tuyển dụng không hợp lệ.",
  }),
  strengthsPlain: optionalNoteSchema,
  concernsPlain: optionalNoteSchema,
});

export type SubmitInterviewScorecardInput = z.input<typeof submitInterviewScorecardSchema>;
export type SubmitInterviewScorecardParsed = z.output<typeof submitInterviewScorecardSchema>;

export interface ScorecardEntryDto {
  id: string;
  interviewRoundId: string;
  applicationId: string;
  evaluatorUserId: string;
  evaluatorName: string;
  evaluatorRole: OrgRole | null;
  technicalScore: number;
  problemSolvingScore: number;
  communicationScore: number;
  cultureFitScore: number;
  recommendation: ScorecardRecommendation;
  strengthsPlain: string | null;
  concernsPlain: string | null;
  submittedAt: Date;
}

export interface ScorecardRecommendationBreakdown {
  strong_hire: number;
  hire: number;
  lean_no_hire: number;
  no_hire: number;
}

export interface ScorecardAveragesDto {
  technical: number;
  problemSolving: number;
  communication: number;
  cultureFit: number;
  overall: number;
  totalSubmitted: number;
  recommendationBreakdown: ScorecardRecommendationBreakdown;
}

export interface RoundScorecardsView {
  roundId: string;
  applicationId: string;
  roundNumber: number;
  roundTitle: string;
  myScorecard: ScorecardEntryDto | null;
  peersLocked: boolean;
  submittedCount: number;
  totalInterviewersCount: number;
  peerScorecards: ScorecardEntryDto[];
  averages: ScorecardAveragesDto | null;
}

export interface ApplicationScorecardsSummary {
  applicationId: string;
  rounds: RoundScorecardsView[];
}

export interface SubmitInterviewScorecardResult {
  scorecard: ScorecardEntryDto;
  submittedCount: number;
}
