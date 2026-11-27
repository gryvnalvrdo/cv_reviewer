import type { UserRole } from "@/lib/types";

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super Admin (IT)",
  admin: "HR Admin",
  recruiter: "HR Staff",
};

export function normalizeUserRole(raw: unknown): UserRole {
  if (raw === "super_admin") return "super_admin";
  if (raw === "admin") return "admin";
  return "recruiter";
}

export function isSuperAdmin(role: UserRole | string | null | undefined): boolean {
  return role === "super_admin";
}

export function isAdminOrAbove(role: UserRole | string | null | undefined): boolean {
  return role === "super_admin" || role === "admin";
}

export function isHrRole(role: UserRole | string | null | undefined): boolean {
  return role === "super_admin" || role === "admin" || role === "recruiter";
}

export function formatRoleLabel(role: UserRole | string | null | undefined): string {
  if (role === "super_admin") return ROLE_LABELS.super_admin;
  if (role === "admin") return ROLE_LABELS.admin;
  return ROLE_LABELS.recruiter;
}

export function canManageTargetUser(
  actorRole: UserRole,
  targetRole: UserRole,
  hasActiveSuperAdmin: boolean,
): boolean {
  if (actorRole === "super_admin") return true;
  if (actorRole !== "admin") return false;
  if (!hasActiveSuperAdmin) {
    return targetRole !== "super_admin";
  }
  return targetRole === "recruiter";
}

export function canAssignTargetRole(
  actorRole: UserRole,
  desiredRole: UserRole,
  hasActiveSuperAdmin: boolean,
): boolean {
  if (actorRole === "super_admin") return true;
  if (actorRole !== "admin") return false;
  if (desiredRole === "super_admin") return false;
  if (!hasActiveSuperAdmin) return true;
  return desiredRole === "recruiter";
}
