import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { parseCvDocument } from "@/lib/ai-cv-parser";
import { formatFileSizeMb, UPLOAD_LIMITS } from "@/lib/app-config";
import { scanDocumentSecurity } from "@/lib/file-security";
import {
  normalizeIncomingCandidate,
  validateFileMagicBytes,
} from "@/lib/normalize";
import { isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { upsertCandidatesWithDedup } from "@/lib/supabase/dedup";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const PlatformEnum = z.enum([
  "glints",
  "jobstreet",
  "linkedin",
  "facebook",
  "email",
  "whatsapp",
  "apply_link",
  "manual_upload",
]);

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Admin atau Recruiter yang dapat mengunggah CV." },
      { status: 403 }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { ok: false, error: "Request multipart tidak valid." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const jobId = String(formData.get("job_id") || "");
  const sourceRaw = String(formData.get("source_platform") || "manual_upload");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { ok: false, error: "File CV wajib disertakan." },
      { status: 400 }
    );
  }
  if (!z.string().uuid().safeParse(jobId).success) {
    return NextResponse.json(
      { ok: false, error: "Kotak lowongan tujuan tidak valid." },
      { status: 400 }
    );
  }
  const platParsed = PlatformEnum.safeParse(sourceRaw);
  const sourcePlatform = platParsed.success ? platParsed.data : "manual_upload";

  if (file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "File CV kosong. Silakan pilih file dokumen CV yang valid." },
      { status: 400 }
    );
  }
  if (file.size > UPLOAD_LIMITS.cvParseMaxBytes) {
    return NextResponse.json(
      {
        ok: false,
        error: `Ukuran file CV (${formatFileSizeMb(file.size)}) sudah melebihi batas maksimal ${UPLOAD_LIMITS.cvParseMaxMb} MB.`,
      },
      { status: 400 }
    );
  }

  const allowedJobIds = await getAllowedJobIdsForUser(profile);
  if (allowedJobIds && !allowedJobIds.has(jobId)) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki akses ke lowongan tujuan ini." },
      { status: 403 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const magic = validateFileMagicBytes(buffer, file.type, file.name);
  if (!magic.ok) {
    return NextResponse.json({ ok: false, error: magic.error }, { status: 400 });
  }
  const security = scanDocumentSecurity(buffer, magic.ext);
  if (!security.ok) {
    return NextResponse.json({ ok: false, error: security.reason }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("id, title")
    .eq("id", jobId)
    .maybeSingle();

  if (!job) {
    return NextResponse.json(
      { ok: false, error: "Kotak lowongan tidak ditemukan." },
      { status: 404 }
    );
  }

  const storagePath = `${jobId}/${crypto.randomUUID()}.${magic.ext}`;
  const { error: uploadErr } = await supabase.storage
    .from("resumes")
    .upload(storagePath, buffer, {
      contentType: magic.contentType,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { ok: false, error: `Gagal mengunggah ke Storage: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const { data: parsedCv, usedAi } = await parseCvDocument({
    buffer,
    ext: magic.ext,
    filename: file.name,
  });

  const normalized = normalizeIncomingCandidate(
    {
      ...parsedCv,
      skill_kriteria: (parsedCv.skills_list || []).join(", "),
      cv_file_path: storagePath,
      tanggal_melamar: new Date().toISOString().slice(0, 10),
    },
    jobId,
    sourcePlatform
  );

  let summary;
  try {
    summary = await upsertCandidatesWithDedup(
      supabase,
      jobId,
      [normalized],
      profile.id
    );
  } catch (err) {
    await supabase.storage
      .from("resumes")
      .remove([storagePath])
      .catch(() => null);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error && err.message
            ? `Gagal menyimpan kandidat ke database: ${err.message}`
            : "Gagal menyimpan kandidat ke database.",
      },
      { status: 500 }
    );
  }

  if (summary.ids.length === 0) {
    await supabase.storage
      .from("resumes")
      .remove([storagePath])
      .catch(() => null);
    return NextResponse.json(
      {
        ok: false,
        error: "Data CV gagal disimpan ke database. Silakan coba lagi.",
      },
      { status: 500 }
    );
  }

  if (summary.merged > 0) {
    const { data: savedRow } = await supabase
      .from("candidates")
      .select("cv_file_path")
      .eq("id", summary.ids[0])
      .maybeSingle();
    if (savedRow?.cv_file_path && savedRow.cv_file_path !== storagePath) {
      await supabase.storage
        .from("resumes")
        .remove([storagePath])
        .catch(() => null);
    }
  }

  invalidateWorkspaceCache(jobId);

  await recordActivity(supabase, profile, {
    action: "upload_cv",
    entity_type: "candidate",
    entity_id: summary.ids[0] || "",
    summary: `Mengunggah CV ${normalized.nama} (${sourcePlatform}) ke ${job.title}`,
  });

  return NextResponse.json({
    ok: true,
    candidateName: normalized.nama,
    merged: summary.merged > 0,
    usedAi,
    candidateId: summary.ids[0] || null,
  });
}
