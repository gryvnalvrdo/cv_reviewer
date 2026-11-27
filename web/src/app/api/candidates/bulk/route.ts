import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminOrAbove, isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

const BulkSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
  action: z.enum(["update", "delete"]).optional().default("update"),
  stage: z
    .enum(["new", "shortlisted", "interview", "offer", "rejected"])
    .optional(),
  shortlisted: z.boolean().optional(),
  talent_pool: z.boolean().optional(),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya HR Admin atau HR Staff yang dapat melakukan aksi massal.",
      },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = BulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Payload aksi massal tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  if (parsed.data.action === "delete") {
    if (!isAdminOrAbove(profile.role)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Hanya Super Admin atau HR Admin yang dapat menghapus pelamar secara massal.",
        },
        { status: 403 }
      );
    }
    const { data: cvRows } = await supabase
      .from("candidates")
      .select("cv_file_path")
      .in("id", parsed.data.ids)
      .not("cv_file_path", "is", null);

    const storagePaths = (cvRows || [])
      .map((r) => r.cv_file_path)
      .filter((p): p is string => Boolean(p));

    if (storagePaths.length > 0) {
      const storageClient = createAdminClient() || supabase;
      for (let i = 0; i < storagePaths.length; i += 50) {
        await storageClient.storage
          .from("resumes")
          .remove(storagePaths.slice(i, i + 50))
          .catch(() => null);
      }
    }

    const { error: delErr } = await supabase
      .from("candidates")
      .delete()
      .in("id", parsed.data.ids);

    if (delErr) {
      return NextResponse.json(
        { ok: false, error: delErr.message },
        { status: 500 }
      );
    }

    invalidateWorkspaceCache();

    await recordActivity(supabase, profile, {
      action: "bulk_delete_candidates",
      entity_type: "candidate",
      summary: `Menghapus permanen ${parsed.data.ids.length} pelamar`,
      metadata: { count: parsed.data.ids.length },
    });

    return NextResponse.json({ ok: true, count: parsed.data.ids.length });
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.stage !== undefined) patch.stage = parsed.data.stage;
  if (parsed.data.shortlisted !== undefined) {
    patch.shortlisted = parsed.data.shortlisted;
  }
  if (parsed.data.talent_pool !== undefined) {
    patch.talent_pool = parsed.data.talent_pool;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json(
      { ok: false, error: "Tidak ada perubahan yang dipilih." },
      { status: 400 }
    );
  }

  const { error: dbErr } = await supabase
    .from("candidates")
    .update(patch)
    .in("id", parsed.data.ids);

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache();

  const descParts: string[] = [];
  if (patch.stage) descParts.push(`stage menjadi ${patch.stage}`);
  if (patch.shortlisted !== undefined) {
    descParts.push(patch.shortlisted ? "shortlisted" : "hapus shortlist");
  }
  if (patch.talent_pool !== undefined) {
    descParts.push(
      patch.talent_pool ? "masuk Talent Pool" : "keluar Talent Pool"
    );
  }

  await recordActivity(supabase, profile, {
    action: "bulk_update_candidates",
    entity_type: "candidate",
    summary: `Memperbarui massal ${parsed.data.ids.length} pelamar (${descParts.join(", ")})`,
    metadata: { count: parsed.data.ids.length, patch },
  });

  return NextResponse.json({ ok: true, count: parsed.data.ids.length });
}
