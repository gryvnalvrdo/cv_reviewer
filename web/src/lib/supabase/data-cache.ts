import { cache } from "react";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./server";
import type {
  CandidateRecord,
  JobRecord,
  ScreeningPreset,
} from "../types";
import {
  normalizeWaSettings,
  WA_SETTINGS_PRESET_NAME,
  type WorkspaceWaSettings,
} from "../wa-templates";

const DATA_TTL_MS = 30_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface WorkspaceCacheStore {
  jobs: CacheEntry<JobRecord[]> | null;
  jobStatsCandidates: CacheEntry<CandidateRecord[]> | null;
  presets: CacheEntry<ScreeningPreset[]> | null;
  waSettings: CacheEntry<WorkspaceWaSettings> | null;
  globalCandidates: CacheEntry<CandidateRecord[]> | null;
  jobCandidates: Map<string, CacheEntry<CandidateRecord[]>>;
}

const STORE_KEY = Symbol.for("cv_reviewer.workspace_cache");

function getCacheStore(): WorkspaceCacheStore {
  const g = globalThis as Record<symbol, WorkspaceCacheStore | undefined>;
  if (!g[STORE_KEY]) {
    g[STORE_KEY] = {
      jobs: null,
      jobStatsCandidates: null,
      presets: null,
      waSettings: null,
      globalCandidates: null,
      jobCandidates: new Map(),
    };
  }
  return g[STORE_KEY]!;
}

const JOB_STATS_SELECT =
  "id, job_id, source_platform, stage, shortlisted, phone, whatsapp_invited_at, applied_at, nama, lokasi, tabel_pengalaman, tabel_pendidikan, tentang_saya, pengalaman_kerja, pengalaman_raw, pendidikan, skill_kriteria, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, pengalaman_tahun, gaji_rp, usia, gender, jarak_km, terakhir_aktif";

const JOB_CANDIDATES_SELECT =
  "id, job_id, external_key, dedup_hash, source_platform, secondary_sources, stage, shortlisted, talent_pool, talent_tags, whatsapp_invited_at, interview_questions, nama, email, phone, usia, gender, lokasi, jarak_km, gaji_raw, gaji_rp, pengalaman_raw, pengalaman_tahun, tentang_saya, pengalaman_kerja, tabel_pengalaman, pendidikan, tabel_pendidikan, skill_kriteria, skills_list, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, ai_summary, cv_file_path, tanggal_melamar, terakhir_aktif, applied_at";

const GLOBAL_CANDIDATES_SELECT =
  "id, job_id, dedup_hash, source_platform, secondary_sources, stage, shortlisted, talent_pool, talent_tags, nama, email, phone, usia, gender, lokasi, gaji_raw, pendidikan, tabel_pendidikan, pengalaman_raw, pengalaman_tahun, skill_kriteria, whatsapp_invited_at, tanggal_melamar, cv_file_path, applied_at";

export function invalidateWorkspaceCache(jobId?: string) {
  const store = getCacheStore();
  store.jobs = null;
  store.jobStatsCandidates = null;
  store.globalCandidates = null;
  if (jobId) {
    store.jobCandidates.delete(jobId);
  } else {
    store.jobCandidates.clear();
    store.presets = null;
    store.waSettings = null;
  }
  try {
    revalidatePath("/", "layout");
  } catch {}
}

export const getCachedJobs = cache(async (): Promise<JobRecord[]> => {
  const store = getCacheStore();
  if (store.jobs && store.jobs.expiresAt > Date.now()) {
    return store.jobs.value;
  }
  const supabase = await createClient();
  const { data } = await supabase
    .from("jobs")
    .select("*")
    .order("created_at", { ascending: false });
  const rows = (data || []) as JobRecord[];
  store.jobs = {
    value: rows,
    expiresAt: Date.now() + DATA_TTL_MS,
  };
  return rows;
});

export async function getCachedWaSettings(
  supabase: SupabaseClient
): Promise<WorkspaceWaSettings> {
  const store = getCacheStore();
  if (store.waSettings && store.waSettings.expiresAt > Date.now()) {
    return store.waSettings.value;
  }
  const { data } = await supabase
    .from("screening_presets")
    .select("criteria")
    .eq("name", WA_SETTINGS_PRESET_NAME)
    .maybeSingle();
  const value = normalizeWaSettings(data?.criteria);
  store.waSettings = {
    value,
    expiresAt: Date.now() + DATA_TTL_MS,
  };
  return value;
}

export async function getCachedJobStatsCandidates(
  supabase: SupabaseClient
): Promise<CandidateRecord[]> {
  const store = getCacheStore();
  if (
    store.jobStatsCandidates &&
    store.jobStatsCandidates.expiresAt > Date.now()
  ) {
    return store.jobStatsCandidates.value;
  }
  const { data } = await supabase.from("candidates").select(JOB_STATS_SELECT);
  const rows = (data || []) as CandidateRecord[];
  store.jobStatsCandidates = {
    value: rows,
    expiresAt: Date.now() + DATA_TTL_MS,
  };
  return rows;
}

export async function getCachedJobCandidates(
  supabase: SupabaseClient,
  jobId: string
): Promise<CandidateRecord[]> {
  const store = getCacheStore();
  const existing = store.jobCandidates.get(jobId);
  if (existing && existing.expiresAt > Date.now()) {
    return existing.value;
  }
  const { data } = await supabase
    .from("candidates")
    .select(JOB_CANDIDATES_SELECT)
    .eq("job_id", jobId)
    .order("applied_at", { ascending: false });
  const rows = (data || []) as CandidateRecord[];
  store.jobCandidates.set(jobId, {
    value: rows,
    expiresAt: Date.now() + DATA_TTL_MS,
  });
  return rows;
}

export async function getCachedPresets(
  supabase: SupabaseClient
): Promise<ScreeningPreset[]> {
  const store = getCacheStore();
  if (store.presets && store.presets.expiresAt > Date.now()) {
    return store.presets.value;
  }
  const { data } = await supabase
    .from("screening_presets")
    .select("id, name, criteria, created_at")
    .order("created_at", { ascending: true });
  const rows = ((data || []) as ScreeningPreset[]).filter(
    (p) => !String(p.name || "").startsWith("__system_")
  );
  store.presets = { value: rows, expiresAt: Date.now() + DATA_TTL_MS };
  return rows;
}

export async function getCachedGlobalCandidates(
  supabase: SupabaseClient
): Promise<CandidateRecord[]> {
  const store = getCacheStore();
  if (store.globalCandidates && store.globalCandidates.expiresAt > Date.now()) {
    return store.globalCandidates.value;
  }
  const { data } = await supabase
    .from("candidates")
    .select(GLOBAL_CANDIDATES_SELECT)
    .order("applied_at", { ascending: false })
    .limit(1000);
  const rows = (data || []) as CandidateRecord[];
  store.globalCandidates = {
    value: rows,
    expiresAt: Date.now() + DATA_TTL_MS,
  };
  return rows;
}
