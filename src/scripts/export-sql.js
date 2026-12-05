// src/scripts/export-sql.js
const fs = require("fs");
const path = require("path");
const { connectDB, closeDB } = require("../config/db");
const {
  Admin,
  Candidate,
  Employer,
  Skill,
  Job,
  Application,
  AuditLog,
  SavedJob,
} = require("../models");

function escapeSql(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "boolean") return val ? "TRUE" : "FALSE";
  if (typeof val === "number") return val;
  if (val instanceof Date) {
    return `'${val.toISOString().slice(0, 19).replace("T", " ")}'`;
  }
  // eslint-disable-next-line no-control-regex
  const str = String(val).replace(/[\0\x08\x09\x1a\n\r"'\\%]/g, (char) => {
    switch (char) {
      case "\0":
        return "\\0";
      case "\x08":
        return "\\b";
      case "\x09":
        return "\\t";
      case "\x1a":
        return "\\z";
      case "\n":
        return "\\n";
      case "\r":
        return "\\r";
      case '"':
      case "'":
      case "\\":
      case "%":
        return "\\" + char;
      default:
        return char;
    }
  });
  return `'${str}'`;
}

function buildInsertBlock(tableName, columns, rows) {
  if (rows.length === 0) return "";
  const colList = columns.map((c) => `\`${c}\``).join(", ");
  return `INSERT INTO \`${tableName}\` (${colList}) VALUES\n${rows.join(",\n")};\n\n`;
}

function sqlRow(values) {
  return `(${values.map(escapeSql).join(", ")})`;
}

async function exportAdminsSql() {
  console.log("👉 Đang xuất bảng 'admins'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: admins (Quản trị viên hệ thống)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`admins\`;\n`;
  sql += `CREATE TABLE \`admins\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`full_name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`email\` VARCHAR(255) NOT NULL UNIQUE,\n`;
  sql += `  \`password\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`role\` ENUM('admin', 'superadmin') DEFAULT 'admin',\n`;
  sql += `  \`status\` ENUM('active', 'inactive') DEFAULT 'active',\n`;
  sql += `  \`token_version\` INT DEFAULT 0,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const admins = await Admin.find({}).lean();
  const rows = admins.map((a) =>
    sqlRow([a._id.toString(), a.fullName, a.email, a.password, a.role, a.status, a.tokenVersion || 0, a.createdAt, a.updatedAt])
  );
  return sql + buildInsertBlock("admins", ["id", "full_name", "email", "password", "role", "status", "token_version", "created_at", "updated_at"], rows);
}

async function exportSkillsSql() {
  console.log("👉 Đang xuất bảng 'skills'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: skills (Danh mục Kỹ năng IT)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`skills\`;\n`;
  sql += `CREATE TABLE \`skills\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`name\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`slug\` VARCHAR(100) NOT NULL UNIQUE,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const skills = await Skill.find({}).lean();
  const rows = skills.map((s) => sqlRow([s._id.toString(), s.name, s.slug, s.createdAt, s.updatedAt]));
  return sql + buildInsertBlock("skills", ["id", "name", "slug", "created_at", "updated_at"], rows);
}

async function exportCandidatesSql() {
  console.log("👉 Đang xuất bảng 'candidates'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: candidates (Ứng viên)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`candidates\`;\n`;
  sql += `CREATE TABLE \`candidates\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`full_name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`email\` VARCHAR(255) NOT NULL UNIQUE,\n`;
  sql += `  \`password\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`phone\` VARCHAR(30) DEFAULT NULL,\n`;
  sql += `  \`status\` ENUM('active', 'inactive') DEFAULT 'active',\n`;
  sql += `  \`is_email_verified\` BOOLEAN DEFAULT FALSE,\n`;
  sql += `  \`token_version\` INT DEFAULT 0,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const candidates = await Candidate.find({}).lean();
  const rows = candidates.map((c) =>
    sqlRow([c._id.toString(), c.fullName, c.email, c.password, c.phone, c.status, c.isEmailVerified, c.tokenVersion || 0, c.createdAt, c.updatedAt])
  );
  return sql + buildInsertBlock("candidates", ["id", "full_name", "email", "password", "phone", "status", "is_email_verified", "token_version", "created_at", "updated_at"], rows);
}

function extractLogoUrl(logo) {
  if (!logo) return null;
  return typeof logo === "string" ? logo : logo.url;
}

async function exportEmployersSql() {
  console.log("👉 Đang xuất bảng 'employers'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: employers (Nhà tuyển dụng / Doanh nghiệp)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`employers\`;\n`;
  sql += `CREATE TABLE \`employers\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`company_name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`slug\` VARCHAR(255) NOT NULL UNIQUE,\n`;
  sql += `  \`email\` VARCHAR(255) NOT NULL UNIQUE,\n`;
  sql += `  \`password\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`city\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`address\` VARCHAR(500) DEFAULT NULL,\n`;
  sql += `  \`logo_url\` VARCHAR(500) DEFAULT NULL,\n`;
  sql += `  \`description\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`status\` ENUM('active', 'pending', 'inactive') DEFAULT 'pending',\n`;
  sql += `  \`is_email_verified\` BOOLEAN DEFAULT FALSE,\n`;
  sql += `  \`token_version\` INT DEFAULT 0,\n`;
  sql += `  \`approved_at\` TIMESTAMP NULL DEFAULT NULL,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const employers = await Employer.find({}).lean();
  const rows = employers.map((e) =>
    sqlRow([
      e._id.toString(), e.companyName, e.slug, e.email, e.password, e.city, e.address,
      extractLogoUrl(e.logo), e.description, e.status, e.isEmailVerified, e.tokenVersion || 0,
      e.approvedAt, e.createdAt, e.updatedAt,
    ])
  );
  return sql + buildInsertBlock(
    "employers",
    ["id", "company_name", "slug", "email", "password", "city", "address", "logo_url", "description", "status", "is_email_verified", "token_version", "approved_at", "created_at", "updated_at"],
    rows
  );
}

async function exportJobsSql() {
  console.log("👉 Đang xuất bảng 'jobs'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: jobs (Tin tuyển dụng việc làm IT)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`jobs\`;\n`;
  sql += `CREATE TABLE \`jobs\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`employer_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`title\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`slug\` VARCHAR(255) NOT NULL UNIQUE,\n`;
  sql += `  \`salary_min\` INT DEFAULT NULL,\n`;
  sql += `  \`salary_max\` INT DEFAULT NULL,\n`;
  sql += `  \`position\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`working_form\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`city\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`address\` VARCHAR(500) DEFAULT NULL,\n`;
  sql += `  \`description\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`employer_active\` BOOLEAN DEFAULT TRUE,\n`;
  sql += `  \`moderation\` ENUM('visible', 'hidden') DEFAULT 'visible',\n`;
  sql += `  \`deleted_at\` TIMESTAMP NULL DEFAULT NULL,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n`;
  sql += `  FOREIGN KEY (\`employer_id\`) REFERENCES \`employers\` (\`id\`) ON DELETE CASCADE\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  sql += `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: job_skills (Bảng trung gian N-N giữa Jobs và Skills)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`job_skills\`;\n`;
  sql += `CREATE TABLE \`job_skills\` (\n`;
  sql += `  \`job_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`skill_name\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`skill_slug\` VARCHAR(100) NOT NULL,\n`;
  sql += `  PRIMARY KEY (\`job_id\`, \`skill_slug\`),\n`;
  sql += `  FOREIGN KEY (\`job_id\`) REFERENCES \`jobs\` (\`id\`) ON DELETE CASCADE\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const jobs = await Job.find({}).lean();
  const jobSkillRows = [];
  const jobRows = jobs.map((j) => {
    if (Array.isArray(j.skills)) {
      j.skills.forEach((sk) => jobSkillRows.push(sqlRow([j._id.toString(), sk.name, sk.slug])));
    }
    return sqlRow([
      j._id.toString(), j.employerId.toString(), j.title, j.slug, j.salaryMin, j.salaryMax,
      j.position, j.workingForm, j.city, j.address, j.description, j.employerActive,
      j.moderation, j.deletedAt, j.createdAt, j.updatedAt,
    ]);
  });

  sql += buildInsertBlock(
    "jobs",
    ["id", "employer_id", "title", "slug", "salary_min", "salary_max", "position", "working_form", "city", "address", "description", "employer_active", "moderation", "deleted_at", "created_at", "updated_at"],
    jobRows
  );
  sql += buildInsertBlock("job_skills", ["job_id", "skill_name", "skill_slug"], jobSkillRows);
  return sql;
}

async function exportApplicationsSql() {
  console.log("👉 Đang xuất bảng 'applications'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: applications (Hồ sơ đơn nộp CV ứng tuyển)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`applications\`;\n`;
  sql += `CREATE TABLE \`applications\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`job_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`employer_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`candidate_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`full_name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`email\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`phone\` VARCHAR(30) NOT NULL,\n`;
  sql += `  \`cv_file_key\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`cv_original_name\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`status\` ENUM('pending', 'reviewed', 'interviewed', 'accepted', 'rejected') DEFAULT 'pending',\n`;
  sql += `  \`rejection_reason\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`rejection_note\` TEXT DEFAULT NULL,\n`;
  sql += `  \`viewed\` BOOLEAN DEFAULT FALSE,\n`;
  sql += `  \`hidden_by_candidate\` BOOLEAN DEFAULT FALSE,\n`;
  sql += `  \`hidden_by_employer\` BOOLEAN DEFAULT FALSE,\n`;
  sql += `  \`reviewed_at\` TIMESTAMP NULL DEFAULT NULL,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n`;
  sql += `  UNIQUE KEY \`uniq_job_candidate\` (\`job_id\`, \`candidate_id\`),\n`;
  sql += `  FOREIGN KEY (\`job_id\`) REFERENCES \`jobs\` (\`id\`) ON DELETE CASCADE,\n`;
  sql += `  FOREIGN KEY (\`employer_id\`) REFERENCES \`employers\` (\`id\`) ON DELETE CASCADE,\n`;
  sql += `  FOREIGN KEY (\`candidate_id\`) REFERENCES \`candidates\` (\`id\`) ON DELETE CASCADE\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const applications = await Application.find({}).lean();
  const rows = applications.map((a) =>
    sqlRow([
      a._id.toString(), a.jobId.toString(), a.employerId.toString(), a.candidateId.toString(),
      a.fullName, a.email, a.phone, a.cv ? a.cv.key : null, a.cv ? a.cv.originalName : null,
      a.status, a.rejectionReason || null, a.rejectionNote || null, a.viewed,
      a.hiddenByCandidate, a.hiddenByEmployer, a.reviewedAt, a.createdAt, a.updatedAt,
    ])
  );
  return sql + buildInsertBlock(
    "applications",
    ["id", "job_id", "employer_id", "candidate_id", "full_name", "email", "phone", "cv_file_key", "cv_original_name", "status", "rejection_reason", "rejection_note", "viewed", "hidden_by_candidate", "hidden_by_employer", "reviewed_at", "created_at", "updated_at"],
    rows
  );
}

async function exportSavedJobsSql() {
  console.log("👉 Đang xuất bảng 'saved_jobs'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: saved_jobs (Việc làm đã lưu của ứng viên)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`saved_jobs\`;\n`;
  sql += `CREATE TABLE \`saved_jobs\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`candidate_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`job_id\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n`;
  sql += `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n`;
  sql += `  UNIQUE KEY \`uniq_saved_candidate_job\` (\`candidate_id\`, \`job_id\`),\n`;
  sql += `  FOREIGN KEY (\`candidate_id\`) REFERENCES \`candidates\` (\`id\`) ON DELETE CASCADE,\n`;
  sql += `  FOREIGN KEY (\`job_id\`) REFERENCES \`jobs\` (\`id\`) ON DELETE CASCADE\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const savedJobs = await SavedJob.find({}).lean();
  const rows = savedJobs.map((s) =>
    sqlRow([s._id.toString(), s.candidateId.toString(), s.jobId.toString(), s.createdAt, s.updatedAt])
  );
  return sql + buildInsertBlock("saved_jobs", ["id", "candidate_id", "job_id", "created_at", "updated_at"], rows);
}

async function exportAuditLogsSql() {
  console.log("👉 Đang xuất bảng 'audit_logs'...");
  let sql = `-- ------------------------------------------------------------------\n`;
  sql += `-- Table: audit_logs (Nhật ký kiểm toán hệ thống)\n`;
  sql += `-- ------------------------------------------------------------------\n`;
  sql += `DROP TABLE IF EXISTS \`audit_logs\`;\n`;
  sql += `CREATE TABLE \`audit_logs\` (\n`;
  sql += `  \`id\` VARCHAR(50) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`admin_id\` VARCHAR(50) DEFAULT NULL,\n`;
  sql += `  \`action\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`target_type\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`target_id\` VARCHAR(50) DEFAULT NULL,\n`;
  sql += `  \`ip\` VARCHAR(50) DEFAULT NULL,\n`;
  sql += `  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const logs = await AuditLog.find({}).lean();
  const rows = logs.map((l) =>
    sqlRow([
      l._id.toString(),
      l.adminId ? l.adminId.toString() : null,
      l.action,
      l.targetType,
      l.targetId ? l.targetId.toString() : null,
      l.ip,
      l.createdAt,
    ])
  );
  return sql + buildInsertBlock("audit_logs", ["id", "admin_id", "action", "target_type", "target_id", "ip", "created_at"], rows);
}

async function exportToSql() {
  await connectDB();
  console.log("🚀 Bắt đầu đọc dữ liệu từ MongoDB và chuyển đổi sang định dạng SQL...\n");

  const header = [
    `-- ==================================================================`,
    `-- HỆ THỐNG TUYỂN DỤNG IT - VN.ITJOBS`,
    `-- Script Cơ Sở Dữ Liệu SQL (Exported from MongoDB Atlas)`,
    `-- Ngày tạo: ${new Date().toLocaleString("vi-VN")}`,
    `-- Tương thích: MySQL 8.x / MariaDB / PostgreSQL / SQLite`,
    `-- ==================================================================\n`,
    `CREATE DATABASE IF NOT EXISTS \`vn_itjobs\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
    `USE \`vn_itjobs\`;\n`,
    `SET FOREIGN_KEY_CHECKS = 0;\n`,
  ].join("\n");

  const sections = [
    await exportAdminsSql(),
    await exportSkillsSql(),
    await exportCandidatesSql(),
    await exportEmployersSql(),
    await exportJobsSql(),
    await exportApplicationsSql(),
    await exportSavedJobsSql(),
    await exportAuditLogsSql(),
  ];

  const footer = [
    `SET FOREIGN_KEY_CHECKS = 1;`,
    `-- ==================================================================`,
    `-- KẾT THÚC FILE SQL`,
    `-- ==================================================================\n`,
  ].join("\n");

  const sql = header + "\n" + sections.join("") + footer;
  const outPath = path.join(__dirname, "../../tuyen_dung_it.sql");
  fs.writeFileSync(outPath, sql, "utf8");

  console.log("\n==================================================");
  console.log(`✅ ĐÃ XUẤT THÀNH CÔNG FILE SQL HOÀN CHỈNH:`);
  console.log(`   📂 File: ${outPath}`);
  console.log(`   📊 Kích thước: ${(fs.statSync(outPath).size / 1024).toFixed(2)} KB`);
  console.log(`   📋 Số bảng: 7 bảng (admins, skills, candidates, employers, jobs, job_skills, applications, audit_logs)`);
  console.log("==================================================\n");

  await closeDB();
  process.exit(0);
}

exportToSql().catch(async (err) => {
  console.error("❌ Lỗi khi xuất SQL:", err);
  await closeDB();
  process.exit(1);
});
