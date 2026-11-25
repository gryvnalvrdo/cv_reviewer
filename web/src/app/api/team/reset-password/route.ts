import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const ResetPasswordSchema = z.object({
  user_id: z.string().uuid(),
  new_password: z.string().min(8, "Kata sandi minimal 8 karakter").max(100),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (profile.role !== "admin") {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya HR Admin yang dapat mereset kata sandi anggota tim.",
      },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.",
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = ResetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Data reset sandi tidak valid.",
      },
      { status: 400 }
    );
  }

  const { user_id, new_password } = parsed.data;
  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .eq("id", user_id)
    .maybeSingle();

  if (!targetProfile) {
    return NextResponse.json(
      { ok: false, error: "Akun anggota tim tidak ditemukan." },
      { status: 404 }
    );
  }

  const { error: resetErr } = await admin.auth.admin.updateUserById(user_id, {
    password: new_password,
  });

  if (resetErr) {
    return NextResponse.json(
      { ok: false, error: resetErr.message },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  await recordActivity(supabase, profile, {
    action: "reset_user_password",
    entity_type: "profile",
    entity_id: user_id,
    summary: `Mereset kata sandi untuk ${
      targetProfile.full_name || targetProfile.email || user_id
    }`,
  });

  return NextResponse.json({ ok: true });
}
