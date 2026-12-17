import path from "node:path";
import { pathToFileURL } from "node:url";
import { count } from "drizzle-orm";
import { closeDb, db } from "@/db";
import {
  accounts,
  candidateProfiles,
  companyTrustMetrics,
  jobCollaborators,
  jobPipelineStages,
  jobs,
  jobScreeningQuestions,
  jobSkills,
  members,
  organizations,
  skills,
  twoFactors,
  users,
} from "@/db/schema";
import { seedJobs } from "./jobs.seed";
import { seedSkills } from "./skills.seed";
import { seedUsersAndOrgs } from "./users-orgs.seed";

export interface SeedOptions {
  allowProduction?: boolean;
}

export interface SeedSummary {
  skills: number;
  users: number;
  accounts: number;
  twoFactors: number;
  organizations: number;
  members: number;
  companyTrustMetrics: number;
  candidateProfiles: number;
  jobs: number;
  jobSkills: number;
  jobScreeningQuestions: number;
  jobPipelineStages: number;
  jobCollaborators: number;
}

async function getSeedSummary(): Promise<SeedSummary> {
  const [
    [skillsRow],
    [usersRow],
    [accountsRow],
    [twoFactorsRow],
    [orgsRow],
    [membersRow],
    [metricsRow],
    [profilesRow],
    [jobsRow],
    [jobSkillsRow],
    [questionsRow],
    [stagesRow],
    [collaboratorsRow],
  ] = await Promise.all([
    db.select({ value: count() }).from(skills),
    db.select({ value: count() }).from(users),
    db.select({ value: count() }).from(accounts),
    db.select({ value: count() }).from(twoFactors),
    db.select({ value: count() }).from(organizations),
    db.select({ value: count() }).from(members),
    db.select({ value: count() }).from(companyTrustMetrics),
    db.select({ value: count() }).from(candidateProfiles),
    db.select({ value: count() }).from(jobs),
    db.select({ value: count() }).from(jobSkills),
    db.select({ value: count() }).from(jobScreeningQuestions),
    db.select({ value: count() }).from(jobPipelineStages),
    db.select({ value: count() }).from(jobCollaborators),
  ]);

  return {
    skills: skillsRow?.value ?? 0,
    users: usersRow?.value ?? 0,
    accounts: accountsRow?.value ?? 0,
    twoFactors: twoFactorsRow?.value ?? 0,
    organizations: orgsRow?.value ?? 0,
    members: membersRow?.value ?? 0,
    companyTrustMetrics: metricsRow?.value ?? 0,
    candidateProfiles: profilesRow?.value ?? 0,
    jobs: jobsRow?.value ?? 0,
    jobSkills: jobSkillsRow?.value ?? 0,
    jobScreeningQuestions: questionsRow?.value ?? 0,
    jobPipelineStages: stagesRow?.value ?? 0,
    jobCollaborators: collaboratorsRow?.value ?? 0,
  };
}

export async function runSeed(options: SeedOptions = {}): Promise<SeedSummary> {
  if (process.env.NODE_ENV === "production" && options.allowProduction !== true) {
    throw new Error(
      "Refusing to run seed when NODE_ENV=production. Pass { allowProduction: true } or --allow-prod-seed to override."
    );
  }

  await seedSkills(db);
  await seedUsersAndOrgs(db);
  await seedJobs(db);

  return getSeedSummary();
}

function isDirectCliInvocation(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return pathToFileURL(path.resolve(entry)).href === import.meta.url;
}

if (isDirectCliInvocation()) {
  const allowProduction = process.argv.includes("--allow-prod-seed");

  runSeed({ allowProduction })
    .then((summary) => {
      console.log("[db:seed] Idempotent Vietnamese IT seed completed:", JSON.stringify(summary));
    })
    .catch((error: unknown) => {
      console.error("[db:seed] Seed failed:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}
