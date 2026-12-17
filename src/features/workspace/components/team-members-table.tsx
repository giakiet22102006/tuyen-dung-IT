"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Clock, Loader2, Mail, ShieldCheck, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { OrgRole } from "@/db/schema/workspace";
import { revokeOrgInvitationAction } from "@/features/workspace/actions";
import { t, type MessageKey } from "@/lib/i18n";

export interface TeamMemberRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: OrgRole;
  workEmail: string | null;
  joinedAt: string;
}

export interface PendingInvitationRow {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: string;
  createdAt: string;
}

export interface TeamMembersTableProps {
  orgSlug: string;
  canManageTeam: boolean;
  membersList: readonly TeamMemberRow[];
  pendingInvitations: readonly PendingInvitationRow[];
}

const ROLE_LABEL_KEYS: Record<OrgRole, MessageKey> = {
  owner: "workspace.roles.owner",
  company_admin: "workspace.roles.company_admin",
  recruiter: "workspace.roles.recruiter",
  hiring_manager: "workspace.roles.hiring_manager",
};

const ROLE_BADGE_VARIANTS = {
  owner: "default",
  company_admin: "success",
  recruiter: "secondary",
  hiring_manager: "outline",
} as const;

function formatDateVi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function TeamMembersTable({
  orgSlug,
  canManageTeam,
  membersList,
  pendingInvitations,
}: TeamMembersTableProps) {
  const router = useRouter();
  const [revokingId, setRevokingId] = React.useState<string | null>(null);

  async function handleRevoke(invitationId: string, email: string) {
    setRevokingId(invitationId);
    try {
      const result = await revokeOrgInvitationAction({ orgSlug, invitationId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Đã thu hồi lời mời gửi tới ${email}.`);
      router.refresh();
    } catch {
      toast.error("Không thể thu hồi lời mời lúc này.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Thành viên đang hoạt động</span>
            </CardTitle>
            <CardDescription>
              Quyền truy cập được xác thực trực tiếp theo workspace{" "}
              <span className="font-mono text-xs">/workspace/{orgSlug}</span>.
            </CardDescription>
          </div>
          <Badge variant="secondary" className="font-mono tabular-nums">
            {membersList.length} thành viên
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="px-3 py-2.5">Thành viên</th>
                  <th className="px-3 py-2.5">Vai trò</th>
                  <th className="px-3 py-2.5">Email công việc</th>
                  <th className="px-3 py-2.5 text-right">Ngày tham gia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {membersList.map((member) => (
                  <tr
                    key={member.id}
                    className="transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60"
                  >
                    <td className="px-3 py-3">
                      <div className="font-medium text-[var(--text-primary)]">{member.name}</div>
                      <div className="text-xs text-[var(--text-muted)]">{member.email}</div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={ROLE_BADGE_VARIANTS[member.role]}>
                        {t(ROLE_LABEL_KEYS[member.role])}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">
                      {member.workEmail ? (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <ShieldCheck
                            className="h-3.5 w-3.5 text-[var(--status-success)]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {member.workEmail}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">Chưa gắn</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {formatDateVi(member.joinedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Mail
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Lời mời đang chờ xác nhận</span>
            </CardTitle>
            <CardDescription>
              Lời mời có hiệu lực trong 7 ngày kể từ thời điểm gửi.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono tabular-nums">
            {pendingInvitations.length} đang chờ
          </Badge>
        </CardHeader>
        <CardContent>
          {pendingInvitations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-4 py-8 text-center text-sm text-[var(--text-muted)]">
              Chưa có lời mời nào đang chờ xử lý.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
                    <th className="px-3 py-2.5">Email được mời</th>
                    <th className="px-3 py-2.5">Vai trò</th>
                    <th className="px-3 py-2.5">Hết hạn</th>
                    {canManageTeam ? <th className="px-3 py-2.5 text-right">Thao tác</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {pendingInvitations.map((invite) => {
                    const isRevoking = revokingId === invite.id;
                    return (
                      <tr
                        key={invite.id}
                        className="transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60"
                      >
                        <td className="px-3 py-3 font-medium text-[var(--text-primary)]">
                          {invite.email}
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={ROLE_BADGE_VARIANTS[invite.role]}>
                            {t(ROLE_LABEL_KEYS[invite.role])}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {formatDateVi(invite.expiresAt)}
                          </span>
                        </td>
                        {canManageTeam ? (
                          <td className="px-3 py-3 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isRevoking}
                              onClick={() => handleRevoke(invite.id, invite.email)}
                              className="text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger-text)]"
                            >
                              {isRevoking ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              ) : (
                                <Trash2
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              )}
                              <span>Thu hồi</span>
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
