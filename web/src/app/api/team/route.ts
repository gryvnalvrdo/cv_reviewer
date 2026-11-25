import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile, invalidateProfileCache } from "@/lib/supabase/auth";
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

  if (role !== undefined || is_active !== undefined) {
    const patch: Record<string, unknown> = {};
    if (role !== undefined) patch.role = role;
    if (is_active !== undefined) patch.is_active = is_active;
    const { error: upErr } = await writer
      .from("profiles")
      .update(patch)
      .eq("id", user_id);
    if (upErr) {
      return NextResponse.json(
        { ok: false, error: upErr.message },
        { status: 500 }
      );
    }
    invalidateProfileCache(user_id);
  }

  await recordActivity(supabase, profile, {
    action: "update_team",
    entity_type: "profile",
    entity_id: user_id,
    summary: `Mengubah izin tim untuk pengguna ${user_id}`,
  });

  return NextResponse.json({ ok: true });
}
