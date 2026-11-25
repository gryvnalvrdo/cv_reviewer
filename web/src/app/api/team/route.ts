import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const PatchMemberSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["admin", "recruiter"]).optional(),
  is_active: z.boolean().optional(),
});

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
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
  if (profile.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "Hanya HR Admin yang dapat mengubah hak akses tim." },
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

  const { user_id, role, is_active } = parsed.data;
  if (user_id === profile.id) {
    return NextResponse.json(
      { ok: false, error: "Tidak dapat mengubah role atau menonaktifkan akun sendiri." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const writer = createAdminClient() || supabase;

  const patch: Record<string, unknown> = {};
  if (role !== undefined) patch.role = role;
  if (is_active !== undefined) patch.is_active = is_active;

  if (Object.keys(patch).length === 0) {
    return NextResponse.json(
      { ok: false, error: "Tidak ada perubahan yang dikirim." },
      { status: 400 }
    );
  }

  const { data: updatedRow, error: upErr } = await writer
    .from("profiles")
    .update(patch)
    .eq("id", user_id)
    .select("id, full_name, email, role, is_active")
    .maybeSingle();

  if (upErr) {
    return NextResponse.json(
      { ok: false, error: upErr.message },
      { status: 500 }
    );
  }

  if (!updatedRow) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Gagal memperbarui anggota tim. Pastikan akun target ditemukan dan izin HR Admin aktif.",
      },
      { status: 404 }
    );
  }

  const targetName = updatedRow.full_name || updatedRow.email || user_id;
  const changes: string[] = [];
  if (role !== undefined) {
    changes.push(`role menjadi ${role === "admin" ? "HR Admin" : "HR Staff"}`);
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
  if (profile.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "Hanya HR Admin yang dapat menghapus akun tim." },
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

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, full_name, email, role")
    .eq("id", userId)
    .maybeSingle();

  if (!targetProfile) {
    return NextResponse.json(
      { ok: false, error: "Akun anggota tim tidak ditemukan." },
      { status: 404 }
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
