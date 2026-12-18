export const POST_LOGIN_DEFAULT_PATH = "/auth/post-login";

export interface PostLoginRoutingInput {
  platformRole?: string | null;
  twoFactorEnabled?: boolean | null;
  firstOrgSlug?: string | null;
}

/**
 * Resolves the role-appropriate default landing path when a user signs in
 * without an explicit `?next=` query parameter:
 * - Platform Admin/Superadmin with 2FA enabled -> `/admin`
 * - Employer / HR / Hiring Manager belonging to an organization -> `/workspace/[firstOrgSlug]`
 * - Candidate / default user -> `/candidate`
 */
export function resolveDefaultPostLoginPath(input: PostLoginRoutingInput): string {
  const isPlatformAdmin =
    input.platformRole === "admin" || input.platformRole === "superadmin";
  if (isPlatformAdmin && input.twoFactorEnabled === true) {
    return "/admin";
  }

  const slug = input.firstOrgSlug?.trim();
  if (slug) {
    return `/workspace/${encodeURIComponent(slug)}`;
  }

  return "/candidate";
}
