import { after, NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { translateImportedCandidatesInBackground } from "@/lib/ai-translate";
import { normalizeIncomingCandidate } from "@/lib/normalize";
import { createAdminClient } from "@/lib/supabase/admin";
import { isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { upsertCandidatesWithDedup } from "@/lib/supabase/dedup";
import { createClient } from "@/lib/supabase/server";

const ImportJsonSchema = z.object({
  job_id: z.string().uuid("Kotak lowongan tujuan tidak valid."),
  source_platform: z
    .enum([
      "glints",
      "jobstreet",
      "linkedin",
      "facebook",
      "email",
      "whatsapp",
      "apply_link",
      "manual_upload",
    ])
    .default("glints"),
  candidates: z.array(z.record(z.string(), z.unknown())).min(1).max(500),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Admin atau Recruiter yang dapat mengimpor kandidat." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = ImportJsonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error:
          parsed.error.issues[0]?.message ||
          "Format JSON kandidat tidak valid.",
      },
      { status: 400 }
    );
  }

  const { job_id, source_platform, candidates } = parsed.data;
  const supabase = await createClient();

  const { data: job } = await supabase
    .from("jobs")
    .select("id, title")
    .eq("id", job_id)
    .maybeSingle();

  if (!job) {
    return NextResponse.json(
      { ok: false, error: "Kotak lowongan tidak ditemukan." },
      { status: 404 }
    );
  }

  const normalized = candidates
    .filter(
      (item) => typeof item.nama === "string" && item.nama.trim().length > 0
    )
    .map((item) => normalizeIncomingCandidate(item, job_id, source_platform));

  const summary = await upsertCandidatesWithDedup(
    supabase,
    job_id,
    normalized,
    profile.id
  );

  invalidateWorkspaceCache(job_id);

  if (summary.ids.length > 0) {
    after(async () => {
      const client = createAdminClient() || supabase;
      await translateImportedCandidatesInBackground(client, job_id, summary.ids);
    });
  }

  await recordActivity(supabase, profile, {
    action: "import_json",
    entity_type: "job",
    entity_id: job_id,
    summary: `Mengimpor ${summary.inserted} baru & ${summary.merged} duplikat (${source_platform}) ke ${job.title}`,
  });

  return NextResponse.json({
    ok: true,
    inserted: summary.inserted,
    merged: summary.merged,
    totalProcessed: normalized.length,
  });
}
