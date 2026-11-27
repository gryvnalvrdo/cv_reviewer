import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { normalizePhone } from "@/lib/normalize";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminOrAbove, isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

const PatchCandidateSchema = z.object({
  job_id: z.string().uuid().optional(),
  nama: z.string().trim().min(2).max(160).optional(),
  stage: z
    .enum(["new", "shortlisted", "interview", "offer", "rejected"])
    .optional(),
  shortlisted: z.boolean().optional(),
  phone: z.string().trim().max(40).optional(),
  talent_pool: z.boolean().optional(),
  talent_tags: z.array(z.string().trim().max(40)).max(15).optional(),
  whatsapp_invited_at: z.string().datetime().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchCandidateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Data pembaruan kandidat tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  let previousJobId: string | null = null;
  let targetJobTitle: string | null = null;

  if (parsed.data.job_id) {
    const [{ data: currentCand }, { data: targetJob }] = await Promise.all([
      supabase
        .from("candidates")
        .select("job_id, nama")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("jobs")
        .select("id, title")
        .eq("id", parsed.data.job_id)
        .maybeSingle(),
    ]);
    if (!currentCand) {
      return NextResponse.json(
        { ok: false, error: "Kandidat tidak ditemukan." },
        { status: 404 }
      );
    }
    if (!targetJob) {
      return NextResponse.json(
        { ok: false, error: "Lowongan tujuan tidak ditemukan." },
        { status: 404 }
      );
    }
    previousJobId = currentCand.job_id;
    targetJobTitle = targetJob.title;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.phone !== undefined) {
    updateData.phone = normalizePhone(parsed.data.phone);
  }

  const { data: candidate, error: dbErr } = await supabase
    .from("candidates")
    .update(updateData)
    .eq("id", id)
    .select(
      "id, job_id, nama, stage, shortlisted, phone, talent_pool, talent_tags, whatsapp_invited_at"
    )
    .single();

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache(candidate.job_id);
  if (previousJobId && previousJobId !== candidate.job_id) {
    invalidateWorkspaceCache(previousJobId);
  }

  const changes: string[] = [];
  if (targetJobTitle) changes.push(`dipindahkan ke lowongan ${targetJobTitle}`);
  if (parsed.data.stage) changes.push(`stage -> ${parsed.data.stage}`);
  if (parsed.data.shortlisted !== undefined) {
    changes.push(parsed.data.shortlisted ? "shortlisted" : "batal shortlist");
  }
  if (parsed.data.talent_pool !== undefined) {
    changes.push(
      parsed.data.talent_pool ? "masuk Talent Pool" : "keluar Talent Pool"
    );
  }
  if (parsed.data.whatsapp_invited_at) changes.push("kirim undangan WA");
  if (parsed.data.nama !== undefined) changes.push("perbarui nama");
  if (parsed.data.phone !== undefined) changes.push("perbarui nomor WA");

  if (changes.length > 0) {
    await recordActivity(supabase, profile, {
      action: "update_candidate",
      entity_type: "candidate",
      entity_id: id,
      summary: `Memperbarui ${candidate.nama}: ${changes.join(", ")}`,
    });
  }

  return NextResponse.json({ ok: true, candidate });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat menghapus pelamar permanen." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: candidate, error: findErr } = await supabase
    .from("candidates")
    .select("id, job_id, nama, cv_file_path")
    .eq("id", id)
    .maybeSingle();

  if (findErr || !candidate) {
    return NextResponse.json(
      { ok: false, error: "Pelamar tidak ditemukan." },
      { status: 404 }
    );
  }

  if (candidate.cv_file_path) {
    const storageClient = createAdminClient() || supabase;
    await storageClient.storage
      .from("resumes")
      .remove([candidate.cv_file_path])
      .catch(() => null);
  }

  const { error: delErr } = await supabase
    .from("candidates")
    .delete()
    .eq("id", id);

  if (delErr) {
    return NextResponse.json(
      { ok: false, error: delErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache(candidate.job_id);

  await recordActivity(supabase, profile, {
    action: "delete_candidate",
    entity_type: "candidate",
    entity_id: id,
    summary: `Menghapus pelamar: ${candidate.nama}`,
  });

  return NextResponse.json({ ok: true });
}
