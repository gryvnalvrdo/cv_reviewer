import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import {
  canAssignTargetRole,
  formatRoleLabel,
  isAdminOrAbove,
} from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { getSuperAdminContext } from "@/lib/supabase/roles-server";
import { createClient } from "@/lib/supabase/server";

const CreateMemberSchema = z.object({
  full_name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100),
  email: z.string().trim().email("Format email tidak valid").max(150),
  password: z.string().min(8, "Kata sandi minimal 8 karakter").max(100),
  role: z.enum(["super_admin", "admin", "recruiter"]).default("recruiter"),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat membuat akun tim baru." },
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
  const parsed = CreateMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Data akun tidak valid.",
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const { hasActiveSuperAdmin, primarySuperAdminId } =
    await getSuperAdminContext(admin);
  const actorIsPrimarySuperAdmin = profile.id === primarySuperAdminId;

  if (
    !canAssignTargetRole(profile.role, input.role, hasActiveSuperAdmin, {
      actorIsPrimarySuperAdmin,
    })
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          input.role === "super_admin"
            ? "Hanya Super Admin Utama yang dapat membuat akun Super Admin (IT)."
            : "Hanya Super Admin (IT) yang dapat membuat akun HR Admin atau Super Admin.",
      },
      { status: 403 }
    );
  }

  const { data: created, error: createErr } =
    await admin.auth.admin.createUser({
      email: input.email.toLowerCase(),
      password: input.password,
      email_confirm: true,
      user_metadata: { full_name: input.full_name },
    });

  if (createErr || !created.user) {
    return NextResponse.json(
      {
        ok: false,
        error: createErr?.message || "Gagal membuat akun pengguna baru.",
      },
      { status: 400 }
    );
  }

  const userId = created.user.id;
  const { data: newProfile, error: profErr } = await admin
    .from("profiles")
    .upsert(
      {
        id: userId,
        email: input.email.toLowerCase(),
        full_name: input.full_name,
        role: input.role,
        is_active: true,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (profErr) {
    await admin.auth.admin.deleteUser(userId).catch(() => null);
    const needsMigration =
      profErr.message.includes("profiles_role_check") ||
      profErr.code === "23514";
    return NextResponse.json(
      {
        ok: false,
        error: needsMigration
          ? "Role Super Admin memerlukan migrasi SQL terbaru di Supabase SQL Editor terlebih dahulu."
          : profErr.message,
      },
      { status: 500 }
    );
  }

  const supabase = await createClient();
  const roleLabel = formatRoleLabel(input.role);
  await recordActivity(supabase, profile, {
    action: "create_user",
    entity_type: "profile",
    entity_id: userId,
    summary: `Membuat akun ${roleLabel} untuk ${input.full_name} (${input.email.toLowerCase()})`,
  });

  return NextResponse.json({ ok: true, profile: newProfile }, { status: 201 });
}
