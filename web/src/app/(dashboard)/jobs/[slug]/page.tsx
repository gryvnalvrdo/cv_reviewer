import { notFound } from "next/navigation";
import { ScreeningWorkspace } from "@/components/screening/ScreeningWorkspace";
import { isAdminOrAbove } from "@/lib/roles";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedJobCandidates,
  getCachedJobs,
} from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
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

  const [jobs, allowedJobIds] = await Promise.all([
    getCachedJobs(),
    getAllowedJobIdsForUser(session.profile),
  ]);
  const visibleJobs = allowedJobIds
    ? jobs.filter((j) => allowedJobIds.has(j.id))
    : jobs;
  const job = visibleJobs.find((j) => j.slug === slug);

  if (!job) {
    notFound();
  }

  const [candidates, waSettings] = await Promise.all([
    getCachedJobCandidates(supabase, job.id),
    getWorkspaceWaSettings(supabase),
  ]);

  const uniqueHashes = Array.from(
    new Set(
      candidates
        .map((c) => String(c.dedup_hash || "").trim())
        .filter(Boolean)
    )
  );

  const otherRows: Array<{ dedup_hash: string; job_id: string; stage: string }> = [];
  if (visibleJobs.length > 1 && uniqueHashes.length > 0) {
    const chunkQueries: Array<
      PromiseLike<{
        data: Array<{ dedup_hash: string; job_id: string; stage: string }> | null;
      }>
    > = [];
    for (let i = 0; i < uniqueHashes.length; i += 200) {
      const slice = uniqueHashes.slice(i, i + 200);
      chunkQueries.push(
        supabase
          .from("candidates")
          .select("dedup_hash, job_id, stage")
          .neq("job_id", job.id)
          .in("dedup_hash", slice)
      );
    }
    const chunkResults = await Promise.all(chunkQueries);
    for (const res of chunkResults) {
      if (res.data) otherRows.push(...res.data);
    }
  }

  const jobMap = new Map(visibleJobs.map((j) => [j.id, j]));
  const crossJobByHash: Record<
    string,
    Array<{ jobTitle: string; stage: CandidateStage }>
  > = {};

  for (const row of otherRows) {
    const hash = String(row.dedup_hash || "");
    const targetJob = jobMap.get(String(row.job_id || ""));
    if (!hash || !targetJob) continue;
    if (!crossJobByHash[hash]) crossJobByHash[hash] = [];
    crossJobByHash[hash].push({
      jobTitle: targetJob.title,
      stage: row.stage as CandidateStage,
    });
  }

  const allJobs = visibleJobs.map((j) => ({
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
      initialCandidateId={sp.candidate || null}
      initialDrawerTab={initialDrawerTab}
      isAdmin={isAdminOrAbove(session.profile?.role)}
      waSettings={waSettings}
      allJobs={allJobs}
      crossJobByHash={crossJobByHash}
    />
  );
}
