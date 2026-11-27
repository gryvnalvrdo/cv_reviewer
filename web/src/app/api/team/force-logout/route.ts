import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { canManageTargetUser, isAdminOrAbove, normalizeUserRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { getSuperAdminContext } from "@/lib/supabase/roles-server";
import { createClient } from "@/lib/supabase/server";

const ForceLogoutSchema = z.object({
  user_id: z.string().uuid("ID akun tidak valid."),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat mengeluarkan sesi akun." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = ForceLogoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Payload tidak valid.",
      },
      { status: 400 }
    );
  }

  if (parsed.data.user_id === profile.id) {
    return NextResponse.json(
      {
        ok: false,
        error: "Gunakan tombol Keluar di bilah samping untuk mengakhiri sesi Anda sendiri.",
      },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi." },
      { status: 503 }
    );
  }

  const [{ data: target, error: targetErr }, { hasActiveSuperAdmin, primarySuperAdminId }] =
    await Promise.all([
      admin
        .from("profiles")
        .select("id, email, full_name, role")
        .eq("id", parsed.data.user_id)
        .maybeSingle(),
      getSuperAdminContext(admin),
    ]);

  if (targetErr || !target) {
    return NextResponse.json(
      { ok: false, error: "Akun tim tidak ditemukan." },
      { status: 404 }
    );
  }

  const targetRole = normalizeUserRole(target.role);
  const actorIsPrimarySuperAdmin = profile.id === primarySuperAdminId;
  const targetIsPrimarySuperAdmin = target.id === primarySuperAdminId;

  if (
    !canManageTargetUser(profile.role, targetRole, hasActiveSuperAdmin, {
      actorIsPrimarySuperAdmin,
      targetIsPrimarySuperAdmin,
    })
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: targetIsPrimarySuperAdmin
          ? "Sesi Super Admin Utama tidak dapat dipaksa keluar oleh akun lain."
          : "Anda tidak memiliki izin mengeluarkan sesi akun ini.",
      },
      { status: 403 }
    );
  }

  const nowIso = new Date().toISOString();
  const { data: revokedTokens } = await admin
    .from("api_tokens")
    .update({ revoked_at: nowIso })
    .eq("user_id", target.id)
    .is("revoked_at", null)
    .select("id");

  let revokedSessions: number | null = null;
  let sessionNote: string | null = null;

  try {
    const { data: sessionCount, error: rpcErr } = await admin.rpc(
      "revoke_user_sessions",
      { p_user_id: target.id }
    );
    if (rpcErr) {
      sessionNote =
        "Token ekstensi dicabut. Sesi browser menunggu migrasi fungsi revoke_user_sessions di SQL Editor.";
    } else {
      revokedSessions = Number(sessionCount ?? 0);
    }
  } catch {
    sessionNote =
      "Token ekstensi dicabut. Sesi browser menunggu migrasi fungsi revoke_user_sessions di SQL Editor.";
  }

  const supabase = await createClient();
  await recordActivity(supabase, profile, {
    action: "team.force_logout",
    entity_type: "profile",
    entity_id: target.id,
    summary: `Memaksa keluar seluruh sesi ${target.full_name} (${target.email})`,
  });

  return NextResponse.json({
    ok: true,
    revokedTokens: revokedTokens?.length ?? 0,
    revokedSessions,
    note: sessionNote,
  });
}
