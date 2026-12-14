import { cache } from "react";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./server";
import { derivePublicApplyCode } from "../public-apply-code";
import type { CandidateRecord, JobRecord } from "../types";
import {
  normalizeWaSettings,
  WA_SETTINGS_PRESET_NAME,
  type WorkspaceWaSettings,
} from "../wa-templates";

const JOB_STATS_SELECT =
  "id, job_id, source_platform, stage, shortlisted, phone, whatsapp_invited_at, applied_at, nama, lokasi, tabel_pengalaman, tabel_pendidikan, tentang_saya, pengalaman_kerja, pengalaman_raw, pendidikan, skill_kriteria, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, pengalaman_tahun, gaji_rp, usia, gender, jarak_km, terakhir_aktif";

export const JOB_CANDIDATES_SELECT =
  "id, job_id, external_key, dedup_hash, source_platform, secondary_sources, stage, shortlisted, talent_pool, talent_tags, whatsapp_invited_at, interview_questions, nama, email, phone, usia, gender, lokasi, jarak_km, gaji_raw, gaji_rp, pengalaman_raw, pengalaman_tahun, tentang_saya, pengalaman_kerja, tabel_pengalaman, pendidikan, tabel_pendidikan, skill_kriteria, skills_list, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, ai_summary, cv_file_path, tanggal_melamar, terakhir_aktif, applied_at";

const GLOBAL_CANDIDATES_SELECT =
  "id, job_id, dedup_hash, source_platform, secondary_sources, stage, shortlisted, talent_pool, talent_tags, nama, email, phone, usia, gender, lokasi, gaji_raw, pendidikan, tabel_pendidikan, pengalaman_raw, pengalaman_tahun, skill_kriteria, whatsapp_invited_at, tanggal_melamar, cv_file_path, applied_at";

export function invalidateWorkspaceCache(_jobId?: string) {
  try {
    revalidatePath("/", "layout");
    revalidatePath("/jobs");
    revalidatePath("/candidates");
    revalidatePath("/interviews");
  } catch {}
}

export const getCachedJobs = cache(async (): Promise<JobRecord[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("jobs")
    .select("*")
    .order("created_at", { ascending: false });
  return ((data || []) as JobRecord[]).map((job) => ({
    ...job,
    public_apply_code: derivePublicApplyCode(job.id),
  }));
});

export const getCachedWaSettings = cache(
  async (supabase: SupabaseClient): Promise<WorkspaceWaSettings> => {
    const { data } = await supabase
      .from("screening_presets")
      .select("criteria")
      .eq("name", WA_SETTINGS_PRESET_NAME)
      .maybeSingle();
    return normalizeWaSettings(data?.criteria);
  }
);

function resolveMaxFetchPages(): number {
  const parsed = Number.parseInt(
    String(process.env.MAX_CANDIDATES_FETCH_PAGES || ""),
    10
  );
  if (!Number.isFinite(parsed)) return 25;
  return Math.max(1, Math.min(100, parsed));
}

async function fetchAllPaged<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null }>
): Promise<T[]> {
  const PAGE_SIZE = 1000;
  const MAX_PAGES = resolveMaxFetchPages();
  const all: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data } = await fetchPage(from, to);
    const rows = data || [];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return all;
}

export const getCachedJobStatsCandidates = cache(
  async (supabase: SupabaseClient): Promise<CandidateRecord[]> => {
    return fetchAllPaged<CandidateRecord>((from, to) =>
      supabase
        .from("candidates")
        .select(JOB_STATS_SELECT)
        .range(from, to)
        .returns<CandidateRecord[]>()
    );
  }
);

export const getCachedJobCandidates = cache(
  async (
    supabase: SupabaseClient,
    jobId: string
  ): Promise<CandidateRecord[]> => {
    return fetchAllPaged<CandidateRecord>((from, to) =>
      supabase
        .from("candidates")
        .select(JOB_CANDIDATES_SELECT)
        .eq("job_id", jobId)
        .order("applied_at", { ascending: false })
        .range(from, to)
        .returns<CandidateRecord[]>()
    );
  }
);

export const getCachedGlobalCandidates = cache(
  async (supabase: SupabaseClient): Promise<CandidateRecord[]> => {
    return fetchAllPaged<CandidateRecord>((from, to) =>
      supabase
        .from("candidates")
        .select(GLOBAL_CANDIDATES_SELECT)
        .order("applied_at", { ascending: false })
        .range(from, to)
        .returns<CandidateRecord[]>()
    );
  }
);
