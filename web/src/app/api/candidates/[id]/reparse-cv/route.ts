import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import { isSuspiciousCandidateName, parseCvDocument } from "@/lib/ai-cv-parser";
import {
  normalizeIncomingCandidate,
  type SupportedCvExt,
} from "@/lib/normalize";
import { createAdminClient } from "@/lib/supabase/admin";
import { isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type { PlatformSource } from "@/lib/types";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya HR Admin atau HR Staff yang dapat membaca ulang CV." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: candidate, error: candErr } = await supabase
    .from("candidates")
    .select("id, job_id, nama, source_platform, cv_file_path")
    .eq("id", id)
    .maybeSingle();

  if (candErr || !candidate) {
    return NextResponse.json(
      { ok: false, error: "Pelamar tidak ditemukan." },
      { status: 404 }
    );
  }

  if (!candidate.cv_file_path) {
    return NextResponse.json(
      { ok: false, error: "Pelamar belum memiliki lampiran file CV." },
      { status: 400 }
    );
  }

  const storageClient = createAdminClient() || supabase;
  const { data: blob, error: dlErr } = await storageClient.storage
    .from("resumes")
    .download(candidate.cv_file_path);

  if (dlErr || !blob) {
    return NextResponse.json(
      { ok: false, error: `Gagal membaca file CV dari storage: ${dlErr?.message || "tidak ditemukan"}` },
      { status: 500 }
    );
  }

  const lowerPath = candidate.cv_file_path.toLowerCase();
  const ext: SupportedCvExt = lowerPath.endsWith(".docx")
    ? "docx"
    : lowerPath.endsWith(".png")
      ? "png"
      : lowerPath.endsWith(".webp")
        ? "webp"
        : lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")
          ? "jpg"
          : "pdf";
  const buffer = Buffer.from(await blob.arrayBuffer());
  const filename = candidate.cv_file_path.split("/").pop() || `cv.${ext}`;

  const { data: parsedCv, usedAi } = await parseCvDocument({
    buffer,
    ext,
    filename,
  });

  const normalized = normalizeIncomingCandidate(
    { ...parsedCv },
    candidate.job_id,
    candidate.source_platform as PlatformSource
  );

  const patch: Record<string, unknown> = {
    pendidikan: normalized.pendidikan,
    tabel_pendidikan: normalized.pendidikan,
    pengalaman_kerja: normalized.pengalaman_kerja,
    tabel_pengalaman: normalized.pengalaman_kerja,
    pengalaman_raw: normalized.pengalaman_raw,
    pengalaman_tahun: normalized.pengalaman_tahun,
    skills_list: normalized.skills_list,
    skill_kriteria: normalized.skill_kriteria,
    tentang_saya: normalized.tentang_saya,
    lokasi: normalized.lokasi,
    sertifikat: normalized.sertifikat,
    organisasi: normalized.organisasi,
    preferensi_kerja: normalized.preferensi_kerja,
    ai_summary: normalized.ai_summary,
  };
  if (normalized.nama && !isSuspiciousCandidateName(normalized.nama)) {
    patch.nama = normalized.nama;
  }
  if (normalized.usia > 0) patch.usia = normalized.usia;
  if (usedAi || normalized.gender) patch.gender = normalized.gender;
  if (normalized.gaji_raw) {
    patch.gaji_raw = normalized.gaji_raw;
    patch.gaji_rp = normalized.gaji_rp;
  }
  if (normalized.email) patch.email = normalized.email;
  if (normalized.phone) patch.phone = normalized.phone;

  const { error: upErr } = await supabase
    .from("candidates")
    .update(patch)
    .eq("id", id);

  if (upErr) {
    return NextResponse.json(
      { ok: false, error: upErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache(candidate.job_id);

  await recordActivity(supabase, profile, {
    action: "reparse_cv",
    entity_type: "candidate",
    entity_id: id,
    summary: `Membaca ulang data CV untuk ${candidate.nama}`,
  });

  return NextResponse.json({
    ok: true,
    usedAi,
    patch,
  });
}
