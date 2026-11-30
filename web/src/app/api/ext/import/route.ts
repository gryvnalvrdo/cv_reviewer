import { after, NextResponse } from "next/server";
import { z } from "zod";
import { translateImportedCandidatesInBackground } from "@/lib/ai-translate";
import { normalizeIncomingCandidate } from "@/lib/normalize";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyExtensionToken } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { upsertCandidatesWithDedup } from "@/lib/supabase/dedup";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const ExtImportSchema = z.object({
  job_id: z.string().uuid("Pilih Kotak Lowongan tujuan terlebih dahulu."),
  source_platform: z.enum(["glints", "jobstreet"]).default("glints"),
  candidates: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
});

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  const auth = await verifyExtensionToken(request.headers.get("authorization"));
  if (!auth.ok || !auth.profile) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: CORS_HEADERS }
    );
  }

  const rl = await checkRateLimitPersistent(`ext:${auth.tokenId}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Terlalu banyak permintaan. Coba lagi sebentar." },
      { status: 429, headers: CORS_HEADERS }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi." },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = ExtImportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Payload tidak valid." },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const { job_id, source_platform, candidates } = parsed.data;
  const [{ data: job }, allowedJobIds] = await Promise.all([
    admin.from("jobs").select("id, title").eq("id", job_id).maybeSingle(),
    getAllowedJobIdsForUser(auth.profile, admin),
  ]);

  if (!job) {
    return NextResponse.json(
      { ok: false, error: "Kotak lowongan tidak ditemukan." },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  if (allowedJobIds && !allowedJobIds.has(String(job.id))) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki akses ke lowongan ini." },
      { status: 403, headers: CORS_HEADERS }
    );
  }

  const normalized = candidates
    .filter((item) => typeof item.nama === "string" && item.nama.trim().length > 0)
    .map((item) => normalizeIncomingCandidate(item, job_id, source_platform));

  const summary = await upsertCandidatesWithDedup(
    admin,
    job_id,
    normalized,
    auth.profile.id
  );

  invalidateWorkspaceCache(job_id);

  if (summary.ids.length > 0) {
    after(async () => {
      await translateImportedCandidatesInBackground(admin, job_id, summary.ids);
    });
  }

  const platformLabel = source_platform === "jobstreet" ? "JobStreet" : "Glints";
  try {
    await admin.from("activity_logs").insert({
      actor_id: auth.profile.id,
      actor_name: auth.profile.full_name || auth.profile.email,
      actor_role: auth.profile.role,
      action: "extension_import",
      entity_type: "job",
      entity_id: job_id,
      summary: `Menarik ${normalized.length} pelamar (${summary.inserted} baru, ${summary.merged} diperbarui) dari ${platformLabel} ke "${job.title}" via Chrome Extension`,
      metadata: {
        source_platform,
        inserted: summary.inserted,
        merged: summary.merged,
        total: normalized.length,
      },
    });
  } catch {}

  return NextResponse.json(
    {
      ok: true,
      inserted: summary.inserted,
      merged: summary.merged,
      total: normalized.length,
    },
    { headers: CORS_HEADERS }
  );
}
