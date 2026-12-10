// src/models/job.model.js
const mongoose = require("mongoose");
const { POSITIONS, WORKING_FORMS, CITIES, JOB_MODERATION } = require("../config/constants");
const normalizeVi = require("../utils/normalizeVi");

const jobSchema = new mongoose.Schema(
  {
    employerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
    },
    title: {
      type: String,
      required: [true, "Tiêu đề công việc không được để trống"],
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    salaryMin: {
      type: Number,
      default: null,
    },
    salaryMax: {
      type: Number,
      default: null,
    },
    position: {
      type: String,
      enum: POSITIONS.map((p) => p.value),
      required: [true, "Cấp bậc không được để trống"],
    },
    workingForm: {
      type: String,
      enum: WORKING_FORMS.map((w) => w.value),
      required: [true, "Hình thức làm việc không được để trống"],
    },
    skills: [
      {
        name: { type: String, required: true },
        slug: { type: String, required: true, lowercase: true },
      },
    ],
    benefits: [
      {
        type: String,
        trim: true,
      },
    ],
    images: [
      {
        url: { type: String, required: true },
        key: { type: String, default: "" },
      },
    ],
    description: {
      type: String,
      default: "", // HTML đã sanitize
    },
    city: {
      type: String,
      enum: CITIES.map((c) => c.value),
      required: true,
    },
    address: {
      type: String,
      trim: true,
      default: "",
    },
    employerActive: {
      type: Boolean,
      default: true,
    },
    pausedByEmployer: {
      type: Boolean,
      default: false,
    },
    moderation: {
      type: String,
      enum: Object.values(JOB_MODERATION),
      default: JOB_MODERATION.VISIBLE,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    searchText: {
      type: String,
      default: "",
    },
    viewsCount: {
      type: Number,
      default: 0,
    },
    deadline: {
      type: Date,
      default: null,
    },
    isDraft: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Tự động cập nhật searchText trước khi lưu (Mongoose 9 bỏ callback next)
jobSchema.pre("save", function () {
  const skillNames = (this.skills || []).map((s) => s.name).join(" ");
  this.searchText = normalizeVi(`${this.title} ${skillNames}`);
});

// Indexes bắt buộc
jobSchema.index({
  employerActive: 1,
  moderation: 1,
  deletedAt: 1,
  city: 1,
  position: 1,
  workingForm: 1,
  createdAt: -1,
});
jobSchema.index({ employerId: 1, deletedAt: 1, createdAt: -1 });
jobSchema.index({ "skills.slug": 1, employerActive: 1, moderation: 1, deletedAt: 1, createdAt: -1 });
jobSchema.index({ employerActive: 1, moderation: 1, deletedAt: 1, employerId: 1 });
jobSchema.index({ employerActive: 1, moderation: 1, isDraft: 1, deletedAt: 1, createdAt: -1 });
// ESR compound indexes cho sort/filter & admin listing
jobSchema.index({ employerActive: 1, moderation: 1, deletedAt: 1, salaryMax: -1, createdAt: -1 });
jobSchema.index({ employerActive: 1, moderation: 1, deletedAt: 1, viewsCount: -1, createdAt: -1 });
jobSchema.index({ employerActive: 1, moderation: 1, deletedAt: 1, deadline: 1, createdAt: -1 });
jobSchema.index({ deletedAt: 1, createdAt: -1 });

const Job = mongoose.model("Job", jobSchema);

module.exports = Job;
