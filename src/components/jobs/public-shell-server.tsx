import * as React from "react";
import { headers } from "next/headers";
import { PublicShell, type PublicShellUser } from "@/components/layouts/public-shell";
import { auth } from "@/lib/auth";

export async function getOptionalSessionUser(): Promise<PublicShellUser | null> {
  try {
    const reqHeaders = await headers();
    const result = await auth.api.getSession({ headers: reqHeaders });
    if (!result?.user) {
      return null;
    }

    const rawRole = (result.user as { platformRole?: unknown }).platformRole;
    const platformRole: PublicShellUser["platformRole"] =
      rawRole === "admin" || rawRole === "superadmin" || rawRole === "user"
        ? rawRole
        : undefined;

    return {
      name: result.user.name,
      email: result.user.email,
      platformRole,
    };
  } catch {
    return null;
  }
}

export interface PublicShellServerProps {
  children: React.ReactNode;
  heroTone?: "dark" | "light";
  fullBleed?: boolean;
}

export async function PublicShellServer({
  children,
  heroTone,
  fullBleed,
}: PublicShellServerProps) {
  const user = await getOptionalSessionUser();
  return (
    <PublicShell user={user} heroTone={heroTone} fullBleed={fullBleed}>
      {children}
    </PublicShell>
  );
}
