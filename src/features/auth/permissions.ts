import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, ownerAc } from "better-auth/plugins/organization/access";
import { ORG_ROLES, type OrgRole } from "@/db/schema/workspace";

export { ORG_ROLES, type OrgRole };

/**
 * Workspace RBAC permission statements aligned with docs/v2/SPEC.md Section 3.
 * Merges Better Auth's default organization statements with VN.ITJobs ATS resources.
 */
export const statement = {
  ...defaultStatements,
  company: ["read", "update", "verify_domain"],
  job: ["create", "read", "update", "pause", "close", "use_ai_jd"],
  application: ["read", "move_stage", "reject", "export_csv"],
  interview: ["manage_availability", "invite_slot", "scorecard"],
  message: ["send", "read"],
  offer: ["create", "withdraw", "read"],
  talentPool: ["browse", "invite"],
} as const;

export const ac = createAccessControl(statement);

const fullDomainPermissions = {
  company: ["read", "update", "verify_domain"],
  job: ["create", "read", "update", "pause", "close", "use_ai_jd"],
  application: ["read", "move_stage", "reject", "export_csv"],
  interview: ["manage_availability", "invite_slot", "scorecard"],
  message: ["send", "read"],
  offer: ["create", "withdraw", "read"],
  talentPool: ["browse", "invite"],
} as const;

export const ownerRole = ac.newRole({
  ...ownerAc.statements,
  ...fullDomainPermissions,
});

export const companyAdminRole = ac.newRole({
  ...adminAc.statements,
  ...fullDomainPermissions,
});

export const recruiterRole = ac.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: ["read"],
  company: ["read"],
  job: ["create", "read", "update", "pause", "close", "use_ai_jd"],
  application: ["read", "move_stage", "reject"],
  interview: ["manage_availability", "invite_slot", "scorecard"],
  message: ["send", "read"],
  offer: ["create", "withdraw", "read"],
  talentPool: ["browse", "invite"],
});

export const hiringManagerRole = ac.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: ["read"],
  company: ["read"],
  job: ["read"],
  application: ["read"],
  interview: ["manage_availability", "scorecard"],
  message: [],
  offer: [],
  talentPool: [],
});

export const orgRoles = {
  owner: ownerRole,
  company_admin: companyAdminRole,
  recruiter: recruiterRole,
  hiring_manager: hiringManagerRole,
} as const;
