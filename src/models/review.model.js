// src/models/review.model.js
const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
  {
    employerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
      index: true,
    },
    authorRole: {
      type: String,
      enum: ["candidate", "employer"],
      default: "candidate",
    },
    authorCandidateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Candidate",
      default: null,
    },
    authorEmployerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      default: null,
    },
    authorName: {
      type: String,
      required: [true, "Tên người đánh giá không được để trống"],
      trim: true,
    },
    rating: {
      type: Number,
      required: [true, "Điểm đánh giá (1-5 sao) là bắt buộc"],
      min: 1,
      max: 5,
    },
    title: {
      type: String,
      required: [true, "Tiêu đề đánh giá không được để trống"],
      trim: true,
      maxlength: 120,
    },
    pros: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },
    cons: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },
    subRatings: {
      salary: { type: Number, min: 1, max: 5, default: null },
      training: { type: Number, min: 1, max: 5, default: null },
      management: { type: Number, min: 1, max: 5, default: null },
      culture: { type: Number, min: 1, max: 5, default: null },
      workspace: { type: Number, min: 1, max: 5, default: null },
    },
    recommendToFriends: {
      type: Boolean,
      default: null,
    },
    isVerifiedApplicant: {
      type: Boolean,
      default: false,
    },
    helpfulBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Candidate",
      },
    ],
    helpfulCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    employerReply: {
      content: { type: String, trim: true, maxlength: 2000, default: "" },
      repliedBy: { type: String, trim: true, maxlength: 120, default: "" },
      repliedAt: { type: Date, default: null },
    },
    isApproved: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

reviewSchema.index({ employerId: 1, isApproved: 1, createdAt: -1 });
reviewSchema.index(
  { employerId: 1, authorCandidateId: 1 },
  { unique: true, partialFilterExpression: { authorCandidateId: { $type: "objectId" } } }
);
reviewSchema.index(
  { employerId: 1, authorEmployerId: 1 },
  { unique: true, partialFilterExpression: { authorEmployerId: { $type: "objectId" } } }
);

const Review = mongoose.model("Review", reviewSchema);

module.exports = Review;
