import type { SupabaseClient } from "@supabase/supabase-js";
import { resolvePrimarySuperAdminId } from "@/lib/roles";

export interface SuperAdminContext {
  hasActiveSuperAdmin: boolean;
  primarySuperAdminId: string | null;
}

export async function getSuperAdminContext(
  client: SupabaseClient
): Promise<SuperAdminContext> {
  const { data } = await client
    .from("profiles")
    .select("id, email, role, is_active, created_at")
    .eq("role", "super_admin")
    .eq("is_active", true);

  const list = (data || []).map((row) => ({
    id: String(row.id || ""),
    email: typeof row.email === "string" ? row.email : null,
    role: String(row.role || ""),
    is_active: Boolean(row.is_active),
    created_at: typeof row.created_at === "string" ? row.created_at : null,
  }));

  const primarySuperAdminId = resolvePrimarySuperAdminId(
    list,
    process.env.PRIMARY_SUPER_ADMIN_EMAIL
  );

  return {
    hasActiveSuperAdmin: list.length > 0,
    primarySuperAdminId,
  };
}
