import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { derivePublicApplyCode } from "@/lib/public-apply-code";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

const PatchJobSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  department: z.string().trim().max(80).optional(),
  location: z.string().trim().max(100).optional(),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(["active", "draft", "closed"]).optional(),
  archive_shortlisted_to_pool: z.boolean().optional(),
  criteria: z.record(z.string(), z.unknown()).optional(),
  screening_questions: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().min(1).max(300),
        required: z.boolean().default(false),
      })
    )
    .max(15)
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki izin mengubah lowongan." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Payload pembaruan lowongan tidak valid." },
      { status: 400 }
    );
  }

  const { archive_shortlisted_to_pool, ...jobPatch } = parsed.data;
  const supabase = await createClient();
  const { data: job, error: dbErr } = await supabase
    .from("jobs")
    .update(jobPatch)
    .eq("id", id)
    .select("*")
    .single();

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  if (jobPatch.status === "closed" && archive_shortlisted_to_pool) {
    await supabase
      .from("candidates")
      .update({ talent_pool: true })
      .eq("job_id", id)
      .neq("stage", "rejected")
      .or("shortlisted.eq.true,stage.eq.shortlisted,stage.eq.interview");
  }

  invalidateWorkspaceCache(id);

  await recordActivity(supabase, profile, {
    action: "update_job",
    entity_type: "job",
    entity_id: id,
    summary: `Memperbarui lowongan: ${job.title}`,
  });

  return NextResponse.json({
    ok: true,
    job: {
      ...job,
      public_apply_code: derivePublicApplyCode(String(job.id)),
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (profile.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "Hanya HR Admin yang dapat menghapus lowongan." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: existingJob } = await supabase
    .from("jobs")
    .select("title")
    .eq("id", id)
    .maybeSingle();

  if (!existingJob) {
    return NextResponse.json(
      { ok: false, error: "Lowongan tidak ditemukan." },
      { status: 404 }
    );
  }

  const { data: cvRows } = await supabase
    .from("candidates")
    .select("cv_file_path")
    .eq("job_id", id)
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

  const { data: deletedRows, error: dbErr } = await supabase
    .from("jobs")
    .delete()
    .eq("id", id)
    .select("id");

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  if (!deletedRows || deletedRows.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: "Gagal menghapus lowongan. Pastikan akun Anda memiliki izin HR Admin.",
      },
      { status: 403 }
    );
  }

  invalidateWorkspaceCache(id);

  await recordActivity(supabase, profile, {
    action: "delete_job",
    entity_type: "job",
    entity_id: id,
    summary: `Menghapus lowongan: ${existingJob.title || id}`,
  });

  return NextResponse.json({ ok: true });
}
