import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import {
  canManageTargetUser,
  isAdminOrAbove,
  normalizeUserRole,
} from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { getSuperAdminContext } from "@/lib/supabase/roles-server";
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
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya Super Admin atau HR Admin yang dapat mereset kata sandi anggota tim.",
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
  const [{ data: targetProfile }, { hasActiveSuperAdmin, primarySuperAdminId }] =
    await Promise.all([
      admin
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("id", user_id)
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
          ? "Kata sandi Super Admin Utama tidak dapat direset oleh akun lain."
          : "Anda tidak memiliki izin mereset kata sandi akun ini.",
      },
      { status: 403 }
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
