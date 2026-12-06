/**
 * Idempotent, non-destructive DB sync script to clean up legacy seeded records:
 * 1. Clears shared demo logo URLs (/assets/images/demo/demo4.png, demo123.png, or mismatched image1.png) on Employers.
 * 2. Replaces leaked personal dev contact info on seeded CGV employer with demo corporate contact.
 * 3. Soft-deletes exact duplicate seeded jobs (same employerId + normalized title) ONLY when Application count === 0.
 * 4. Normalizes Job positions (including explicit title seniority like Senior Backend), realistic salary ranges,
 *    skill tags matching job title, clean JD text, and demo images.
 *
 * Safe to run on production: NEVER hard-deletes users, candidates, applications, reviews, or jobs with applications.
 * Usage:
 *   node src/scripts/sync-seed-data.js --dry-run
 *   node src/scripts/sync-seed-data.js
 */
require("dotenv").config();
const { connectDB, closeDB } = require("../config/db");
const { Employer, Job, Skill, Application } = require("../models");
const normalizeVi = require("../utils/normalizeVi");
const slugify = require("../utils/slugify");
const {
  DEMO_CGV_REPLACEMENT_CONTACT,
  findJobTemplateByTitle,
  inferSkillsForJobTitle,
  inferPositionFromTitle,
  sanitizeSeededJobDescription,
  getNormalizedSalary,
  isDemoLogoMismatch,
} = require("../constants/seed-templates");

const isDryRun = process.argv.includes("--dry-run");

function normalizePhoneDigits(phone) {
  return String(phone || "").replace(/[^\d]/g, "");
}

function isPersonalDevContact(emp) {
  const emailLower = String(emp.email || "").trim().toLowerCase();
  const phoneDigits = normalizePhoneDigits(emp.phone);
  const hasDevEmail = DEMO_CGV_REPLACEMENT_CONTACT.devEmails.includes(emailLower);
  const hasDevPhone = DEMO_CGV_REPLACEMENT_CONTACT.devPhones.includes(phoneDigits);
  return { hasDevEmail, hasDevPhone };
}

function resolveReplacementEmail(emp, existingEmailSet) {
  const candidateEmail = DEMO_CGV_REPLACEMENT_CONTACT.demoEmail;
  const currentLower = String(emp.email || "").toLowerCase();
  if (!existingEmailSet.has(candidateEmail) || candidateEmail === currentLower) {
    existingEmailSet.add(candidateEmail);
    return candidateEmail;
  }
  return null;
}

function buildEmployerUpdates(emp, existingEmailSet) {
  const updates = {};
  let logoChanged = false;
  let contactChanged = false;

  const logoUrl = emp.logo && emp.logo.url ? emp.logo.url : "";
  if (isDemoLogoMismatch(logoUrl, emp.companyName)) {
    logoChanged = true;
    updates["logo.url"] = "";
    console.log(`  - Employer [${emp.companyName}]: clear mismatched logo "${logoUrl}"`);
  }

  const { hasDevEmail, hasDevPhone } = isPersonalDevContact(emp);
  if (hasDevEmail || hasDevPhone) {
    contactChanged = true;
    const replacementEmail = hasDevEmail ? resolveReplacementEmail(emp, existingEmailSet) : null;
    if (replacementEmail) updates.email = replacementEmail;
    if (hasDevPhone) updates.phone = DEMO_CGV_REPLACEMENT_CONTACT.demoPhone;
    const nextEmail = replacementEmail || emp.email || "";
    updates.searchText = normalizeVi(`${emp.companyName || ""} ${nextEmail} ${emp.address || ""}`);
    console.log(
      `  - Employer [${emp.companyName}] (${emp.slug}): replace personal dev contact -> email="${updates.email || emp.email}", phone="${updates.phone || emp.phone}"`
    );
  }

  return { updates, logoChanged, contactChanged };
}

async function syncEmployers() {
  const employers = await Employer.find({})
    .select("_id companyName slug email phone address logo")
    .lean();
  const existingEmailSet = new Set(
    employers.map((e) => String(e.email || "").trim().toLowerCase()).filter(Boolean)
  );
  let logoUpdatedCount = 0;
  let contactUpdatedCount = 0;
  const employerNameById = new Map();

  for (const emp of employers) {
    employerNameById.set(String(emp._id), emp.companyName || "");
    const { updates, logoChanged, contactChanged } = buildEmployerUpdates(emp, existingEmailSet);
    if (logoChanged) logoUpdatedCount++;
    if (contactChanged) contactUpdatedCount++;

    if (Object.keys(updates).length > 0 && !isDryRun) {
      await Employer.updateOne({ _id: emp._id }, { $set: updates });
    }
  }

  return {
    employerNameById,
    updatedCount: logoUpdatedCount + contactUpdatedCount,
    logoUpdatedCount,
    contactUpdatedCount,
    total: employers.length,
  };
}

function scoreJobRichness(job, appCount) {
  const descLen = typeof job.description === "string" ? job.description.length : 0;
  const skillsLen = Array.isArray(job.skills) ? job.skills.length : 0;
  const views = Number(job.viewsCount) || 0;
  return (appCount > 0 ? 1_000_000 : 0) + descLen + skillsLen * 50 + views;
}

async function deduplicateSeededJobs(employerNameById) {
  const jobs = await Job.find({ deletedAt: null })
    .select("_id employerId title slug description skills viewsCount createdAt")
    .sort({ createdAt: 1 })
    .lean();

  const groups = new Map();
  for (const job of jobs) {
    const key = `${String(job.employerId)}::${normalizeVi(job.title || "").trim()}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(job);
  }

  const dupGroups = [...groups.values()].filter((list) => list.length > 1);
  if (dupGroups.length === 0) {
    return { softDeletedCount: 0, skippedWithAppsCount: 0, duplicateGroupCount: 0 };
  }

  const allDupIds = dupGroups.flat().map((j) => j._id);
  const appCounts = await Application.aggregate([
    { $match: { jobId: { $in: allDupIds } } },
    { $group: { _id: "$jobId", count: { $sum: 1 } } },
  ]);
  const appCountMap = new Map(appCounts.map((row) => [String(row._id), row.count]));

  let softDeletedCount = 0;
  let skippedWithAppsCount = 0;
  const now = new Date();

  for (const group of dupGroups) {
    const sorted = [...group].sort((a, b) => {
      const scoreDiff =
        scoreJobRichness(b, appCountMap.get(String(b._id)) || 0) -
        scoreJobRichness(a, appCountMap.get(String(a._id)) || 0);
      if (scoreDiff !== 0) return scoreDiff;
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });

    const keeper = sorted[0];
    const empName = employerNameById.get(String(keeper.employerId)) || String(keeper.employerId);
    for (const dup of sorted.slice(1)) {
      const apps = appCountMap.get(String(dup._id)) || 0;
      if (apps > 0) {
        skippedWithAppsCount++;
        console.log(
          `  - [SKIP DUPLICATE] Job "${dup.title}" @ ${empName} (${dup.slug}) has ${apps} application(s) -> keeping`
        );
        continue;
      }

      softDeletedCount++;
      console.log(
        `  - [SOFT-DELETE DUPLICATE] Job "${dup.title}" @ ${empName} (${dup.slug}, 0 apps) -> keeping "${keeper.slug}"`
      );
      if (!isDryRun) {
        await Job.updateOne(
          { _id: dup._id },
          { $set: { deletedAt: now, employerActive: false } }
        );
      }
    }
  }

  return { softDeletedCount, skippedWithAppsCount, duplicateGroupCount: dupGroups.length };
}

async function createSkillResolver() {
  const existingSkills = await Skill.find({}).select("_id name slug").lean();
  const skillMap = new Map();
  for (const sk of existingSkills) {
    if (sk.name) {
      skillMap.set(sk.name.toLowerCase(), {
        _id: sk._id,
        name: sk.name,
        slug: sk.slug || slugify(sk.name),
      });
    }
  }

  return async function resolveSkills(skillNames) {
    const resolved = [];
    for (const rawName of skillNames) {
      const key = rawName.toLowerCase();
      let found = skillMap.get(key);
      if (!found && !isDryRun) {
        const created = await Skill.create({ name: rawName, slug: slugify(rawName) });
        found = { _id: created._id, name: created.name, slug: created.slug };
        skillMap.set(key, found);
      }
      resolved.push(found || { name: rawName, slug: slugify(rawName) });
    }
    return resolved;
  };
}

async function computeSkillUpdates(job, resolveSkills) {
  const expectedSkillNames = inferSkillsForJobTitle(job.title);
  if (!expectedSkillNames || expectedSkillNames.length === 0) return null;

  const currentSkillNames = (job.skills || [])
    .map((s) => (s && s.name ? s.name.toLowerCase() : ""))
    .filter(Boolean);
  const expectedLower = expectedSkillNames.map((n) => n.toLowerCase());
  const hasSameSkills =
    currentSkillNames.length === expectedLower.length &&
    expectedLower.every((name) => currentSkillNames.includes(name));
  if (hasSameSkills) return null;

  const resolvedSkills = await resolveSkills(expectedSkillNames);
  if (resolvedSkills.length === 0) return null;

  const skills = resolvedSkills.map((s) => ({ name: s.name, slug: s.slug || slugify(s.name) }));
  const skillText = resolvedSkills.map((s) => s.name).join(" ");
  return { skills, searchText: normalizeVi(`${job.title} ${skillText}`) };
}

function shouldClearDemoImages(job, empName) {
  if (empName.toLowerCase().includes("lg") || !Array.isArray(job.images) || job.images.length === 0) {
    return false;
  }
  return job.images.every(
    (img) => img && img.url && /\/assets\/images\/demo\/demo[1-3]\.png/i.test(img.url)
  );
}

function resolveTargetPosition(job, tpl) {
  const explicitFromTitle = inferPositionFromTitle(job.title);
  if (tpl && tpl.positions && tpl.positions.length > 0) {
    if (tpl.positions.includes(job.position)) return job.position;
    if (explicitFromTitle && tpl.positions.includes(explicitFromTitle)) return explicitFromTitle;
    return tpl.positions[0];
  }
  if (explicitFromTitle && explicitFromTitle !== job.position) {
    return explicitFromTitle;
  }
  return job.position;
}

async function computeJobUpdates(job, index, employerNameById, resolveSkills) {
  const updates = {};
  const tpl = findJobTemplateByTitle(job.title);

  const targetPosition = resolveTargetPosition(job, tpl);
  if (targetPosition !== job.position) {
    updates.position = targetPosition;
  }

  const salResult = getNormalizedSalary(targetPosition, job.salaryMin, job.salaryMax, index);
  if (salResult.changed) {
    updates.salaryMin = salResult.salaryMin;
    updates.salaryMax = salResult.salaryMax;
  }

  const skillUpdates = await computeSkillUpdates(job, resolveSkills);
  if (skillUpdates) {
    Object.assign(updates, skillUpdates);
  }

  const effectiveSkills = updates.skills || job.skills || [];
  const cleanedDescription = sanitizeSeededJobDescription(job.description, job.title, effectiveSkills);
  if (cleanedDescription && cleanedDescription !== job.description) {
    updates.description = cleanedDescription;
  }

  const empName = employerNameById.get(String(job.employerId)) || "";
  if (shouldClearDemoImages(job, empName)) {
    updates.images = [];
  }

  return { updates, targetPosition };
}

async function syncJobs(employerNameById, resolveSkills) {
  const jobs = await Job.find({ deletedAt: null })
    .select("_id employerId title position salaryMin salaryMax skills images description searchText")
    .lean();

  let updatedCount = 0;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const { updates, targetPosition } = await computeJobUpdates(job, i, employerNameById, resolveSkills);
    if (Object.keys(updates).length === 0) continue;

    updatedCount++;
    console.log(
      `  - Job [${job.title}] (${job.position} -> ${targetPosition}):`,
      JSON.stringify({
        position: updates.position,
        salaryMin: updates.salaryMin,
        salaryMax: updates.salaryMax,
        skillsUpdated: Boolean(updates.skills),
        descriptionCleaned: Boolean(updates.description),
        imagesCleared: Boolean(updates.images),
      })
    );
    if (!isDryRun) {
      await Job.updateOne({ _id: job._id }, { $set: updates });
    }
  }

  return { updatedCount, total: jobs.length };
}

async function syncDatabase() {
  await connectDB();
  console.log(
    isDryRun
      ? "🔍 [DRY-RUN] Kiểm tra dữ liệu DB (CHỈ ĐỌC — không ghi đè)..."
      : "🔧 Đang đồng bộ & chuẩn hóa dữ liệu DB (idempotent, an toàn)..."
  );

  const empStats = await syncEmployers();
  const dedupStats = await deduplicateSeededJobs(empStats.employerNameById);
  const resolveSkills = await createSkillResolver();
  const jobStats = await syncJobs(empStats.employerNameById, resolveSkills);

  console.log("\n==========================================");
  console.log(
    isDryRun
      ? `✅ [DRY-RUN] Phát hiện ${empStats.logoUpdatedCount} logo + ${empStats.contactUpdatedCount} liên hệ dev trên công ty, ${dedupStats.softDeletedCount} tin trùng lặp (0 ứng tuyển, bỏ qua ${dedupStats.skippedWithAppsCount} tin có đơn), và ${jobStats.updatedCount}/${jobStats.total} việc làm cần chuẩn hóa.`
      : `✅ Đã cập nhật ${empStats.logoUpdatedCount} logo + ${empStats.contactUpdatedCount} liên hệ công ty, soft-delete ${dedupStats.softDeletedCount} tin trùng lặp, và chuẩn hóa ${jobStats.updatedCount}/${jobStats.total} việc làm.`
  );
  console.log("==========================================\n");

  await closeDB();
  process.exit(0);
}

if (require.main === module) {
  syncDatabase().catch(async (err) => {
    console.error("❌ Lỗi khi đồng bộ dữ liệu DB:", err);
    await closeDB();
    process.exit(1);
  });
}

module.exports = {
  isPersonalDevContact,
  scoreJobRichness,
  resolveTargetPosition,
  syncDatabase,
};
