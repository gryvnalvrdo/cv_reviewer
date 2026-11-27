import { revalidatePath } from "next/cache";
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

const UpdateJobAccessSchema = z.object({
  user_id: z.string().uuid("ID anggota tim tidak valid."),
  job_ids: z.array(z.string().uuid()).max(200),
});

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat melihat akses lowongan." },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const reader = createAdminClient() || supabase;
  const { data, error: dbErr } = await reader
    .from("job_members")
    .select("user_id, job_id");

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  const accessByUser: Record<string, string[]> = {};
  for (const row of data || []) {
    const uid = String(row.user_id || "");
    const jid = String(row.job_id || "");
    if (!uid || !jid) continue;
    if (!accessByUser[uid]) accessByUser[uid] = [];
    accessByUser[uid].push(jid);
  }

  return NextResponse.json({ ok: true, accessByUser });
}

export async function PUT(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat mengatur akses lowongan." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = UpdateJobAccessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Data akses lowongan tidak valid.",
      },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const writer = createAdminClient() || supabase;
  const uniqueJobIds = Array.from(new Set(parsed.data.job_ids));

  const [{ data: target }, { hasActiveSuperAdmin, primarySuperAdminId }] =
    await Promise.all([
      writer
        .from("profiles")
        .select("id, full_name, email, role")
        .eq("id", parsed.data.user_id)
        .maybeSingle(),
      getSuperAdminContext(writer),
    ]);

  if (!target) {
    return NextResponse.json(
      { ok: false, error: "Akun anggota tim tidak ditemukan." },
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
        error: "Anda tidak memiliki izin mengubah akses lowongan untuk akun ini.",
      },
      { status: 403 }
    );
  }

  const { error: delErr } = await writer
    .from("job_members")
    .delete()
    .eq("user_id", target.id);

  if (delErr) {
    return NextResponse.json(
      { ok: false, error: delErr.message },
      { status: 500 }
    );
  }

  if (uniqueJobIds.length > 0) {
    const rows = uniqueJobIds.map((jobId) => ({
      user_id: target.id,
      job_id: jobId,
    }));
    const { error: insErr } = await writer.from("job_members").insert(rows);
    if (insErr) {
      return NextResponse.json(
        { ok: false, error: insErr.message },
        { status: 500 }
      );
    }
  }

  await recordActivity(supabase, profile, {
    action: "team.job_access",
    entity_type: "profile",
    entity_id: target.id,
    summary:
      uniqueJobIds.length === 0
        ? `Membuka akses semua lowongan untuk ${target.full_name || target.email}`
        : `Membatasi akses ${uniqueJobIds.length} lowongan untuk ${target.full_name || target.email}`,
  });

  revalidatePath("/settings");
  revalidatePath("/", "layout");

  return NextResponse.json({
    ok: true,
    user_id: target.id,
    job_ids: uniqueJobIds,
  });
}
