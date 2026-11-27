import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import {
  canAssignTargetRole,
  canManageTargetUser,
  formatRoleLabel,
  isAdminOrAbove,
  isHrRole,
  normalizeUserRole,
} from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { getSuperAdminContext } from "@/lib/supabase/roles-server";
import { createClient } from "@/lib/supabase/server";

const PatchMemberSchema = z.object({
  user_id: z.string().uuid(),
  full_name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100).optional(),
  role: z.enum(["super_admin", "admin", "recruiter"]).optional(),
  is_active: z.boolean().optional(),
});

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json({ ok: false, error: "Akses ditolak." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: profiles } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });

  return NextResponse.json({
    ok: true,
    profiles: profiles || [],
  });
}

export async function PATCH(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat mengubah hak akses tim." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Data anggota tim tidak valid." },
      { status: 400 }
    );
  }

  const { user_id, full_name, role, is_active } = parsed.data;
  if (user_id === profile.id && (role !== undefined || is_active !== undefined)) {
    return NextResponse.json(
      { ok: false, error: "Tidak dapat mengubah role atau menonaktifkan akun sendiri." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const adminClient = createAdminClient();
  const writer = adminClient || supabase;

  const patch: Record<string, unknown> = {};
  if (full_name !== undefined) patch.full_name = full_name;
  if (role !== undefined) patch.role = role;
  if (is_active !== undefined) patch.is_active = is_active;

  if (Object.keys(patch).length === 0) {
    return NextResponse.json(
      { ok: false, error: "Tidak ada perubahan yang dikirim." },
      { status: 400 }
    );
  }

  const [{ data: targetProfile }, { hasActiveSuperAdmin, primarySuperAdminId }] =
    await Promise.all([
      writer
        .from("profiles")
        .select("id, role, is_active")
        .eq("id", user_id)
        .maybeSingle(),
      getSuperAdminContext(writer),
    ]);

  if (!targetProfile) {
    return NextResponse.json(
      { ok: false, error: "Akun anggota tim tidak ditemukan." },
      { status: 404 }
    );
  }

  const currentTargetRole = normalizeUserRole(targetProfile.role);
  const actorIsPrimarySuperAdmin = profile.id === primarySuperAdminId;
  const targetIsPrimarySuperAdmin = targetProfile.id === primarySuperAdminId;

  if (
    !canManageTargetUser(profile.role, currentTargetRole, hasActiveSuperAdmin, {
      actorIsPrimarySuperAdmin,
      targetIsPrimarySuperAdmin,
    })
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: targetIsPrimarySuperAdmin
          ? "Akun Super Admin Utama tidak dapat diubah atau dinonaktifkan oleh akun lain."
          : "Anda tidak memiliki izin mengelola akun HR Admin atau Super Admin ini.",
      },
      { status: 403 }
    );
  }

  if (
    role !== undefined &&
    !canAssignTargetRole(profile.role, role, hasActiveSuperAdmin, {
      actorIsPrimarySuperAdmin,
    })
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya Super Admin Utama yang dapat menetapkan role Super Admin (IT).",
      },
      { status: 403 }
    );
  }

  const { data: updatedRow, error: upErr } = await writer
    .from("profiles")
    .update(patch)
    .eq("id", user_id)
    .select("id, full_name, email, role, is_active")
    .maybeSingle();

  if (upErr) {
    const needsMigration =
      upErr.message.includes("profiles_role_check") || upErr.code === "23514";
    return NextResponse.json(
      {
        ok: false,
        error: needsMigration
          ? "Role Super Admin memerlukan migrasi SQL terbaru di Supabase SQL Editor terlebih dahulu."
          : upErr.message,
      },
      { status: 500 }
    );
  }

  if (!updatedRow) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Gagal memperbarui anggota tim. Pastikan akun target ditemukan dan hak akses aktif.",
      },
      { status: 404 }
    );
  }

  if (full_name !== undefined && adminClient) {
    await adminClient.auth.admin
      .updateUserById(user_id, { user_metadata: { full_name } })
      .catch(() => null);
  }

  const targetName = updatedRow.full_name || updatedRow.email || user_id;
  const changes: string[] = [];
  if (full_name !== undefined) {
    changes.push(`nama menjadi ${full_name}`);
  }
  if (role !== undefined) {
    changes.push(`role menjadi ${formatRoleLabel(role)}`);
  }
  if (is_active !== undefined) {
    changes.push(`status menjadi ${is_active ? "Aktif" : "Nonaktif"}`);
  }

  await recordActivity(supabase, profile, {
    action: "update_team",
    entity_type: "profile",
    entity_id: user_id,
    summary: `Mengubah ${changes.join(" dan ")} untuk ${targetName}`,
  });

  revalidatePath("/settings");
  revalidatePath("/", "layout");

  return NextResponse.json({ ok: true, profile: updatedRow });
}

export async function DELETE(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat menghapus akun tim." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("user_id") || "";
  if (!z.string().uuid().safeParse(userId).success) {
    return NextResponse.json(
      { ok: false, error: "ID anggota tim tidak valid." },
      { status: 400 }
    );
  }

  if (userId === profile.id) {
    return NextResponse.json(
      { ok: false, error: "Tidak dapat menghapus akun Anda sendiri." },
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

  const [{ data: targetProfile }, { hasActiveSuperAdmin, primarySuperAdminId }] =
    await Promise.all([
      admin
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("id", userId)
        .maybeSingle(),
      getSuperAdminContext(admin),
    ]);

  if (!targetProfile) {
    return NextResponse.json(
      { ok: false, error: "Akun anggota tim tidak ditemukan." },
      { status: 404 }
    );
  }

  const targetRole = normalizeUserRole(targetProfile.role);
  const actorIsPrimarySuperAdmin = profile.id === primarySuperAdminId;
  const targetIsPrimarySuperAdmin = targetProfile.id === primarySuperAdminId;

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
          ? "Akun Super Admin Utama tidak dapat dihapus."
          : "Anda tidak memiliki izin menghapus akun HR Admin atau Super Admin ini.",
      },
      { status: 403 }
    );
  }

  await admin
    .from("candidate_notes")
    .update({ author_id: profile.id })
    .eq("author_id", userId);

  try {
    const [{ data: adminScores }, { data: targetScores }] = await Promise.all([
      admin
        .from("interview_scorecards")
        .select("candidate_id")
        .eq("reviewer_id", profile.id),
      admin
        .from("interview_scorecards")
        .select("id, candidate_id")
        .eq("reviewer_id", userId),
    ]);

    const adminScoredCands = new Set(
      (adminScores || []).map((r) => String(r.candidate_id))
    );
    const reassignIds = (targetScores || [])
      .filter((r) => !adminScoredCands.has(String(r.candidate_id)))
      .map((r) => String(r.id));

    if (reassignIds.length > 0) {
      await admin
        .from("interview_scorecards")
        .update({ reviewer_id: profile.id })
        .in("id", reassignIds);
    }
  } catch {}

  const { error: delErr } = await admin.auth.admin.deleteUser(userId);
  if (delErr) {
    return NextResponse.json(
      { ok: false, error: delErr.message || "Gagal menghapus akun pengguna." },
      { status: 500 }
    );
  }

  await admin.from("profiles").delete().eq("id", userId);

  const supabase = await createClient();
  const targetName = targetProfile.full_name || targetProfile.email || userId;
  await recordActivity(supabase, profile, {
    action: "delete_user",
    entity_type: "profile",
    entity_id: userId,
    summary: `Menghapus permanen akun ${targetName} (${targetProfile.email})`,
  });

  revalidatePath("/settings");
  revalidatePath("/", "layout");

  return NextResponse.json({ ok: true });
}
