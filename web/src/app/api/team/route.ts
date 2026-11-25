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
