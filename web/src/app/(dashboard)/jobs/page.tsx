import {
  JobsBoardClient,
  type JobCardStats,
  type TopCandidatePreview,
} from "@/components/jobs/JobsBoardClient";
import { mergeCriteria } from "@/lib/constants";
import { evaluateCandidate } from "@/lib/scoring";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedJobs,
  getCachedJobStatsCandidates,
} from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type {
  CandidateStage,
  PlatformSource,
} from "@/lib/types";

export default async function JobsPage() {
  const supabase = await createClient();

  const [jobs, candidates, session] = await Promise.all([
    getCachedJobs(supabase),
    getCachedJobStatsCandidates(supabase),
    getSessionProfile(),
  ]);

  const jobMap = new Map(jobs.map((j) => [j.id, j]));
  const statsByJob: Record<string, JobCardStats> = {};
  const scoredTopPool: TopCandidatePreview[] = [];

  for (const j of jobs) {
    statsByJob[j.id] = {
      total: 0,
      newCount: 0,
      shortlisted: 0,
      interviewCount: 0,
      highMatch: 0,
      byPlatform: {},
    };
  }

  for (const c of candidates) {
    const plat = c.source_platform as PlatformSource;
    const st = statsByJob[c.job_id];
    if (!st) continue;
    st.total += 1;
    if (c.stage === "new") st.newCount += 1;
    if (c.shortlisted || c.stage === "shortlisted") st.shortlisted += 1;
    if (c.stage === "interview") st.interviewCount += 1;
    st.byPlatform[plat] = (st.byPlatform[plat] || 0) + 1;

    const job = jobMap.get(c.job_id);
    if (job) {
      const crit = mergeCriteria(job.criteria);
      const ev = evaluateCandidate(c, crit);
      if (ev.score >= 75) st.highMatch += 1;
      if (job.status === "active" && c.stage !== "rejected") {
        scoredTopPool.push({
          id: c.id,
          nama: c.nama,
          jobTitle: job.title,
          jobSlug: job.slug,
          score: ev.score,
          stage: c.stage as CandidateStage,
          source_platform: plat,
          pendidikan: c.tabel_pendidikan || c.pendidikan || "",
          pengalaman_raw:
            c.pengalaman_raw ||
            (c.pengalaman_tahun ? `${c.pengalaman_tahun} thn` : ""),
          lokasi: c.lokasi || "",
          shortlisted: Boolean(c.shortlisted),
        });
      }
    }
  }

  scoredTopPool.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.shortlisted ? 1 : 0) - (a.shortlisted ? 1 : 0);
  });

  return (
    <JobsBoardClient
      initialJobs={jobs}
      statsByJob={statsByJob}
      topCandidates={scoredTopPool.slice(0, 5)}
      isAdmin={session.profile?.role === "admin"}
    />
  );
}
