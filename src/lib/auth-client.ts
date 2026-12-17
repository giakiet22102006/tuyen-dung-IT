"use client";

import { createAuthClient } from "better-auth/react";
import {
  emailOTPClient,
  jwtClient,
  organizationClient,
  twoFactorClient,
} from "better-auth/client/plugins";
import { ac, orgRoles } from "@/features/auth/permissions";

export const authClient = createAuthClient({
  plugins: [
    organizationClient({
      ac,
      roles: orgRoles,
    }),
    twoFactorClient(),
    emailOTPClient(),
    jwtClient(),
  ],
});
