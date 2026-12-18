import type { BadgeProps } from "@/components/ui/badge";
import type { OrgRole } from "@/db/schema/workspace";
import type { MessageKey } from "@/lib/i18n";

export const WORKSPACE_ROLE_LABEL_KEYS: Record<OrgRole, MessageKey> = {
  owner: "workspace.roles.owner",
  company_admin: "workspace.roles.company_admin",
  recruiter: "workspace.roles.recruiter",
  hiring_manager: "workspace.roles.hiring_manager",
};

/**
 * Unified Tri-Tone semantic badge mapping for Workspace roles across
 * WorkspaceShell, TeamMembersTable, Workspace index cards, and Overview.
 */
export const WORKSPACE_ROLE_BADGE_VARIANTS: Record<OrgRole, NonNullable<BadgeProps["variant"]>> = {
  owner: "default",
  company_admin: "sky",
  recruiter: "coral",
  hiring_manager: "outline",
};
