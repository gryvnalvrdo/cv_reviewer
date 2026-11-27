import { GlobalCandidatesClient } from "@/components/candidates/GlobalCandidatesClient";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedGlobalCandidates,
  getCachedJobs,
} from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";
import type { JobRecord } from "@/lib/types";

export default async function CandidatesPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; shortlisted?: string; pool?: string }>;
}) {
  const supabase = await createClient();

  const [candidates, jobs, sp, session] = await Promise.all([
    getCachedGlobalCandidates(supabase),
    getCachedJobs(),
    searchParams,
    getSessionProfile(),
  ]);

  const allowedJobIds = await getAllowedJobIdsForUser(session.profile);
  const visibleJobs = allowedJobIds
    ? jobs.filter((j) => allowedJobIds.has(j.id))
    : jobs;
  const visibleCandidates = allowedJobIds
    ? candidates.filter((c) => allowedJobIds.has(c.job_id))
    : candidates;

  const lightJobs: Pick<JobRecord, "id" | "slug" | "title">[] = visibleJobs
    .map((j) => ({ id: j.id, slug: j.slug, title: j.title }))
    .sort((a, b) => a.title.localeCompare(b.title));

  const initialStage =
    sp.stage === "new" ||
    sp.stage === "shortlisted" ||
    sp.stage === "interview" ||
    sp.stage === "offer" ||
    sp.stage === "rejected"
      ? sp.stage
      : "all";

  return (
    <GlobalCandidatesClient
      candidates={visibleCandidates}
      jobs={lightJobs}
      initialStage={initialStage}
      initialOnlyShortlisted={sp.shortlisted === "1"}
      initialOnlyTalentPool={sp.pool === "1"}
    />
  );
}
