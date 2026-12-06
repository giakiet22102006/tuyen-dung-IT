// src/models/application.model.js
const mongoose = require("mongoose");
const { APPLICATION_STATUS } = require("../config/constants");

const applicationSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      required: true,
    },
    employerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
    },
    candidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Candidate",
      required: true,
    },
    fullName: {
      type: String,
      required: [true, "Họ tên không được để trống"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email không được để trống"],
      trim: true,
      lowercase: true,
    },
    phone: {
      type: String,
      required: [true, "Số điện thoại không được để trống"],
      trim: true,
    },
    cv: {
      key: { type: String, required: true },
      originalName: { type: String, default: "CV.pdf" },
      size: { type: Number, default: 0 },
    },
    coverLetter: {
      type: String,
      default: "",
      trim: true,
      maxlength: 5000,
    },
    viewed: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: Object.values(APPLICATION_STATUS),
      default: APPLICATION_STATUS.PENDING,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: "",
      trim: true,
    },
    rejectionNote: {
      type: String,
      default: "",
      trim: true,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    hiddenByEmployer: {
      type: Boolean,
      default: false,
    },
    hiddenByCandidate: {
      type: Boolean,
      default: false,
    },
    interviewInvitation: {
      sentAt: { type: Date, default: null },
      subject: { type: String, default: "" },
      content: { type: String, default: "" },
      employerEmail: { type: String, default: "" },
      employerPhone: { type: String, default: "" },
      interviewDate: { type: String, default: "" },
      location: { type: String, default: "" },
    },
    // Đánh giá ứng viên (Scorecard 1 - 5 sao)
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    // Ghi chú nội bộ của nhà tuyển dụng (Private Internal Notes)
    internalNotes: [
      {
        author: { type: String, default: "HR Recruiter" },
        content: { type: String, required: true, trim: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    // Lập lịch phỏng vấn thông minh & Đồng bộ Calendar
    interviewSchedule: {
      scheduledAt: { type: Date, default: null },
      sentAt: { type: Date, default: null },
      durationMinutes: { type: Number, default: 60 },
      locationType: {
        type: String,
        enum: ["online", "offline"],
        default: "online",
      },
      meetingLink: { type: String, default: "", trim: true },
      locationAddress: { type: String, default: "", trim: true },
      interviewers: { type: String, default: "", trim: true },
      notes: { type: String, default: "", trim: true },
      emailSubject: { type: String, default: "", trim: true },
      emailContent: { type: String, default: "", trim: true },
      status: {
        type: String,
        enum: ["pending", "scheduled", "confirmed", "rescheduled", "cancelled", "completed"],
        default: "pending",
      },
      cancelledAt: { type: Date, default: null },
      cancelReason: { type: String, default: "", trim: true },
      sequence: { type: Number, default: 0 },
      candidateResponse: {
        status: { type: String, default: "" },
        note: { type: String, default: "" },
        respondedAt: { type: Date, default: null },
      },
    },
    // Lịch sử chuyển trạng thái hồ sơ (ATS Timeline)
    statusHistory: [
      {
        fromStatus: { type: String, default: "" },
        toStatus: { type: String, required: true },
        actorRole: {
          type: String,
          enum: ["employer", "candidate", "system"],
          default: "employer",
        },
        actorName: { type: String, default: "" },
        note: { type: String, default: "", trim: true },
        at: { type: Date, default: Date.now },
      },
    ],
    // Thông tin đề nghị tuyển dụng (Offer Details) & Phản hồi ứng viên
    offerDetails: {
      salary: { type: String, default: "", trim: true },
      onboardingDate: { type: String, default: "", trim: true },
      note: { type: String, default: "", trim: true },
      sentAt: { type: Date, default: null },
      candidateResponse: {
        type: String,
        enum: ["", "accepted", "declined"],
        default: "",
      },
      candidateNote: { type: String, default: "", trim: true },
      respondedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

// Indexes bắt buộc
applicationSchema.index({ jobId: 1, candidateId: 1 }, { unique: true });
applicationSchema.index({ employerId: 1, hiddenByEmployer: 1, createdAt: -1 });
applicationSchema.index({ employerId: 1, hiddenByEmployer: 1, "interviewSchedule.scheduledAt": 1 });
applicationSchema.index({ candidateId: 1, hiddenByCandidate: 1, createdAt: -1 });

const Application = mongoose.model("Application", applicationSchema);

module.exports = Application;
