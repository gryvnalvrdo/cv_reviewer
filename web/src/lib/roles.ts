import type { UserRole } from "@/lib/types";

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super Admin (IT)",
  admin: "HR Admin",
  recruiter: "HR Staff",
};

export interface RoleHierarchyOptions {
  actorIsPrimarySuperAdmin?: boolean;
  targetIsPrimarySuperAdmin?: boolean;
}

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

export function resolvePrimarySuperAdminId(
  profiles: Array<{
    id: string;
    email?: string | null;
    role: string;
    is_active?: boolean;
    created_at?: string | null;
  }>,
  configuredEmail?: string | null
): string | null {
  const activeSuperAdmins = profiles.filter(
    (p) => p.role === "super_admin" && p.is_active !== false
  );
  if (activeSuperAdmins.length === 0) return null;

  const targetEmail = (configuredEmail || "").trim().toLowerCase();
  if (targetEmail) {
    const matched = activeSuperAdmins.find(
      (p) => (p.email || "").trim().toLowerCase() === targetEmail
    );
    if (matched) return matched.id;
  }

  const sorted = [...activeSuperAdmins].sort((a, b) => {
    const tA = a.created_at ? Date.parse(a.created_at) : 0;
    const tB = b.created_at ? Date.parse(b.created_at) : 0;
    const validDiff = (Number.isFinite(tA) ? tA : 0) - (Number.isFinite(tB) ? tB : 0);
    if (validDiff !== 0) return validDiff;
    return a.id.localeCompare(b.id);
  });

  return sorted[0]?.id || null;
}

export function canManageTargetUser(
  actorRole: UserRole,
  targetRole: UserRole,
  hasActiveSuperAdmin: boolean,
  options?: RoleHierarchyOptions
): boolean {
  if (options?.targetIsPrimarySuperAdmin) {
    return false;
  }
  if (actorRole === "super_admin") {
    if (targetRole === "super_admin") {
      return options?.actorIsPrimarySuperAdmin !== false;
    }
    return true;
  }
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
  options?: RoleHierarchyOptions
): boolean {
  if (actorRole === "super_admin") {
    if (desiredRole === "super_admin") {
      return options?.actorIsPrimarySuperAdmin !== false;
    }
    return true;
  }
  if (actorRole !== "admin") return false;
  if (desiredRole === "super_admin") return false;
  if (!hasActiveSuperAdmin) return true;
  return desiredRole === "recruiter";
}
