import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { normalizePhone, parseSalaryRp } from "@/lib/normalize";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminOrAbove, isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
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
  tentang_saya: z.string().trim().max(4000).optional(),
  pengalaman_kerja: z.string().trim().max(8000).optional(),
  pendidikan: z.string().trim().max(3000).optional(),
  sertifikat: z.string().trim().max(3000).optional(),
  organisasi: z.string().trim().max(3000).optional(),
  email: z.string().trim().max(160).optional(),
  lokasi: z.string().trim().max(140).optional(),
  gaji_raw: z.string().trim().max(80).optional(),
  skills_list: z.array(z.string().trim().max(80)).max(60).optional(),
  pengalaman_tahun: z.number().min(0).max(60).optional(),
  pengalaman_raw: z.string().trim().max(90).optional(),
});

function formatExperienceDuration(years: number): string {
  if (!Number.isFinite(years) || years <= 0) return "";
  const totalMonths = Math.round(years * 12);
  const y = Math.floor(totalMonths / 12);
  const m = totalMonths % 12;
  if (y > 0 && m > 0) return `${y} thn ${m} bln pengalaman`;
  if (y > 0) return `${y} thn pengalaman`;
  return `${m} bln pengalaman`;
}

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

  const hasProfileEdit =
    parsed.data.tentang_saya !== undefined ||
    parsed.data.pengalaman_kerja !== undefined ||
    parsed.data.pendidikan !== undefined ||
    parsed.data.sertifikat !== undefined ||
    parsed.data.organisasi !== undefined ||
    parsed.data.email !== undefined ||
    parsed.data.lokasi !== undefined ||
    parsed.data.gaji_raw !== undefined ||
    parsed.data.skills_list !== undefined ||
    parsed.data.pengalaman_tahun !== undefined ||
    parsed.data.pengalaman_raw !== undefined;

  if (hasProfileEdit && !isHrRole(profile.role)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya HR Admin atau HR Staff yang dapat menyunting isi profil kandidat.",
      },
      { status: 403 }
    );
  }

  if (
    parsed.data.email !== undefined &&
    parsed.data.email !== "" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(parsed.data.email)
  ) {
    return NextResponse.json(
      { ok: false, error: "Format email tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const allowedJobIds = await getAllowedJobIdsForUser(profile, supabase);
  const { data: currentCand } = await supabase
    .from("candidates")
    .select("job_id, nama")
    .eq("id", id)
    .maybeSingle();

  if (!currentCand) {
    return NextResponse.json(
      { ok: false, error: "Kandidat tidak ditemukan." },
      { status: 404 }
    );
  }
  if (allowedJobIds && !allowedJobIds.has(String(currentCand.job_id))) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki akses ke kandidat ini." },
      { status: 403 }
    );
  }

  let previousJobId: string | null = null;
  let targetJobTitle: string | null = null;

  if (parsed.data.job_id) {
    if (allowedJobIds && !allowedJobIds.has(parsed.data.job_id)) {
      return NextResponse.json(
        { ok: false, error: "Anda tidak memiliki akses ke lowongan tujuan." },
        { status: 403 }
      );
    }
    const { data: targetJob } = await supabase
      .from("jobs")
      .select("id, title")
      .eq("id", parsed.data.job_id)
      .maybeSingle();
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
  if (parsed.data.pengalaman_kerja !== undefined) {
    updateData.tabel_pengalaman = parsed.data.pengalaman_kerja;
  }
  if (parsed.data.pendidikan !== undefined) {
    updateData.tabel_pendidikan = parsed.data.pendidikan;
  }
  if (parsed.data.gaji_raw !== undefined) {
    updateData.gaji_raw = parsed.data.gaji_raw;
    updateData.gaji_rp = parseSalaryRp(parsed.data.gaji_raw);
  }
  if (parsed.data.skills_list !== undefined) {
    const cleanSkills: string[] = [];
    const seen = new Set<string>();
    for (const rawSkill of parsed.data.skills_list) {
      const cleaned = rawSkill.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleanSkills.push(cleaned);
    }
    updateData.skills_list = cleanSkills;
    updateData.skill_kriteria = cleanSkills.join(", ");
  }
  if (parsed.data.pengalaman_tahun !== undefined) {
    const roundedYears = Math.round(parsed.data.pengalaman_tahun * 10) / 10;
    updateData.pengalaman_tahun = roundedYears;
    if (parsed.data.pengalaman_raw === undefined) {
      updateData.pengalaman_raw = formatExperienceDuration(roundedYears);
    }
  }

  const { data: candidate, error: dbErr } = await supabase
    .from("candidates")
    .update(updateData)
    .eq("id", id)
    .select(
      "id, job_id, nama, stage, shortlisted, phone, email, lokasi, gaji_raw, gaji_rp, skills_list, skill_kriteria, talent_pool, talent_tags, whatsapp_invited_at, tentang_saya, pengalaman_kerja, tabel_pengalaman, pengalaman_raw, pengalaman_tahun, pendidikan, tabel_pendidikan, sertifikat, organisasi"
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
  if (hasProfileEdit) changes.push("perbarui struktur profil");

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
  const allowedJobIds = await getAllowedJobIdsForUser(profile, supabase);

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
  if (allowedJobIds && !allowedJobIds.has(String(candidate.job_id))) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki akses ke lowongan pelamar ini." },
      { status: 403 }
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
