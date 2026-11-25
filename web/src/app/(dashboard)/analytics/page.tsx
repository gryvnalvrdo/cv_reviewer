import { AnalyticsClient } from "@/components/analytics/AnalyticsClient";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type { CandidateRecord } from "@/lib/types";

const ANALYTICS_CANDIDATE_SELECT =
  "id, job_id, source_platform, stage, shortlisted, whatsapp_invited_at, applied_at, nama, lokasi, tabel_pengalaman, tabel_pendidikan, tentang_saya, pengalaman_kerja, pengalaman_raw, pendidikan, skill_kriteria, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, pengalaman_tahun, gaji_rp, usia, gender, jarak_km, terakhir_aktif";

export default async function AnalyticsPage() {
  const supabase = await createClient();
  const [jobs, candRes] = await Promise.all([
    getCachedJobs(),
    supabase.from("candidates").select(ANALYTICS_CANDIDATE_SELECT),
  ]);

  return (
    <AnalyticsClient
      jobs={jobs}
      candidates={(candRes.data || []) as CandidateRecord[]}
    />
  );
}
