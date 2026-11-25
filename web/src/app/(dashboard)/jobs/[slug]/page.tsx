import { notFound } from "next/navigation";
import { ScreeningWorkspace } from "@/components/screening/ScreeningWorkspace";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedJobCandidates,
  getCachedJobs,
  getCachedPresets,
} from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type { CandidateStage } from "@/lib/types";

export default async function JobScreeningPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ candidate?: string; tab?: string }>;
}) {
  const [{ slug }, sp, session] = await Promise.all([
    params,
    searchParams,
    getSessionProfile(),
  ]);
  const supabase = await createClient();

  const jobs = await getCachedJobs();
  const job = jobs.find((j) => j.slug === slug);

  if (!job) {
    notFound();
  }

  const [candidates, presets, otherRes, waSettings] = await Promise.all([
    getCachedJobCandidates(supabase, job.id),
    getCachedPresets(supabase),
    jobs.length > 1
      ? supabase
          .from("candidates")
          .select("dedup_hash, job_id, stage")
          .neq("job_id", job.id)
      : Promise.resolve({ data: [] }),
    getWorkspaceWaSettings(supabase),
  ]);

  const jobMap = new Map(jobs.map((j) => [j.id, j]));
  const crossJobByHash: Record<
    string,
    Array<{ jobTitle: string; stage: CandidateStage }>
  > = {};

  for (const row of otherRes.data || []) {
    const hash = String(row.dedup_hash || "");
    const targetJob = jobMap.get(String(row.job_id || ""));
    if (!hash || !targetJob) continue;
    if (!crossJobByHash[hash]) crossJobByHash[hash] = [];
    crossJobByHash[hash].push({
      jobTitle: targetJob.title,
      stage: row.stage as CandidateStage,
    });
  }

  const allJobs = jobs.map((j) => ({
    id: j.id,
    slug: j.slug,
    title: j.title,
    status: j.status,
  }));

  const initialDrawerTab =
    sp.tab === "cv" || sp.tab === "interview" || sp.tab === "notes"
      ? sp.tab
      : "profile";

  return (
    <ScreeningWorkspace
      key={job.id}
      job={job}
      initialCandidates={candidates}
      initialPresets={presets}
      initialCandidateId={sp.candidate || null}
      initialDrawerTab={initialDrawerTab}
      isAdmin={session.profile?.role === "admin"}
      waSettings={waSettings}
      allJobs={allJobs}
      crossJobByHash={crossJobByHash}
    />
  );
}
