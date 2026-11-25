import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CandidateRecord,
  JobRecord,
  ScreeningPreset,
} from "../types";

const DATA_TTL_MS = 45_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const JOB_STATS_SELECT =
  "id, job_id, source_platform, stage, shortlisted, nama, lokasi, tabel_pengalaman, tabel_pendidikan, tentang_saya, pengalaman_kerja, pengalaman_raw, pendidikan, skill_kriteria, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, pengalaman_tahun, gaji_rp, usia, gender, jarak_km, terakhir_aktif";

const JOB_CANDIDATES_SELECT =
  "id, job_id, external_key, dedup_hash, source_platform, secondary_sources, stage, shortlisted, talent_pool, talent_tags, whatsapp_invited_at, interview_questions, nama, email, phone, usia, gender, lokasi, jarak_km, gaji_raw, gaji_rp, pengalaman_raw, pengalaman_tahun, tentang_saya, pengalaman_kerja, tabel_pengalaman, pendidikan, tabel_pendidikan, skill_kriteria, skills_list, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, ai_summary, cv_file_path, tanggal_melamar, terakhir_aktif, applied_at";

const GLOBAL_CANDIDATES_SELECT =
  "id, job_id, source_platform, secondary_sources, stage, shortlisted, talent_pool, talent_tags, nama, email, lokasi, pendidikan, tabel_pendidikan, pengalaman_raw, pengalaman_tahun, skill_kriteria, applied_at";

let jobsCache: CacheEntry<JobRecord[]> | null = null;
let jobStatsCandidatesCache: CacheEntry<CandidateRecord[]> | null = null;
let presetsCache: CacheEntry<ScreeningPreset[]> | null = null;
let globalCandidatesCache: CacheEntry<CandidateRecord[]> | null = null;
const jobCandidatesCache = new Map<string, CacheEntry<CandidateRecord[]>>();

export function invalidateWorkspaceCache(jobId?: string) {
  jobsCache = null;
  jobStatsCandidatesCache = null;
  globalCandidatesCache = null;
  if (jobId) {
    jobCandidatesCache.delete(jobId);
  } else {
    jobCandidatesCache.clear();
    presetsCache = null;
  }
}

export async function getCachedJobs(
  supabase: SupabaseClient
): Promise<JobRecord[]> {
  if (jobsCache && jobsCache.expiresAt > Date.now()) {
    return jobsCache.value;
  }
  const { data } = await supabase
    .from("jobs")
    .select("*")
    .order("created_at", { ascending: false });
  const rows = (data || []) as JobRecord[];
  jobsCache = { value: rows, expiresAt: Date.now() + DATA_TTL_MS };
  return rows;
}

export async function getCachedJobStatsCandidates(
  supabase: SupabaseClient
): Promise<CandidateRecord[]> {
  if (
    jobStatsCandidatesCache &&
    jobStatsCandidatesCache.expiresAt > Date.now()
  ) {
    return jobStatsCandidatesCache.value;
  }
  const { data } = await supabase.from("candidates").select(JOB_STATS_SELECT);
  const rows = (data || []) as CandidateRecord[];
  jobStatsCandidatesCache = { value: rows, expiresAt: Date.now() + DATA_TTL_MS };
  return rows;
}

export async function getCachedJobCandidates(
  supabase: SupabaseClient,
  jobId: string
): Promise<CandidateRecord[]> {
  const existing = jobCandidatesCache.get(jobId);
  if (existing && existing.expiresAt > Date.now()) {
    return existing.value;
  }
  const { data } = await supabase
    .from("candidates")
    .select(JOB_CANDIDATES_SELECT)
    .eq("job_id", jobId)
    .order("applied_at", { ascending: false });
  const rows = (data || []) as CandidateRecord[];
  jobCandidatesCache.set(jobId, {
    value: rows,
    expiresAt: Date.now() + DATA_TTL_MS,
  });
  return rows;
}

export async function getCachedPresets(
  supabase: SupabaseClient
): Promise<ScreeningPreset[]> {
  if (presetsCache && presetsCache.expiresAt > Date.now()) {
    return presetsCache.value;
  }
  const { data } = await supabase
    .from("screening_presets")
    .select("id, name, criteria, created_at")
    .order("created_at", { ascending: true });
  const rows = (data || []) as ScreeningPreset[];
  presetsCache = { value: rows, expiresAt: Date.now() + DATA_TTL_MS };
  return rows;
}

export async function getCachedGlobalCandidates(
  supabase: SupabaseClient
): Promise<CandidateRecord[]> {
  if (
    globalCandidatesCache &&
    globalCandidatesCache.expiresAt > Date.now()
  ) {
    return globalCandidatesCache.value;
  }
  const { data } = await supabase
    .from("candidates")
    .select(GLOBAL_CANDIDATES_SELECT)
    .order("applied_at", { ascending: false })
    .limit(400);
  const rows = (data || []) as CandidateRecord[];
  globalCandidatesCache = { value: rows, expiresAt: Date.now() + DATA_TTL_MS };
  return rows;
}
