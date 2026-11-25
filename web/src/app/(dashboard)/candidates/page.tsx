import { GlobalCandidatesClient } from "@/components/candidates/GlobalCandidatesClient";
import {
  getCachedGlobalCandidates,
  getCachedJobs,
} from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type { JobRecord } from "@/lib/types";

export default async function CandidatesPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; shortlisted?: string; pool?: string }>;
}) {
  const supabase = await createClient();

  const [candidates, jobs, sp] = await Promise.all([
    getCachedGlobalCandidates(supabase),
    getCachedJobs(),
    searchParams,
  ]);

  const lightJobs: Pick<JobRecord, "id" | "slug" | "title">[] = jobs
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
      candidates={candidates}
      jobs={lightJobs}
      initialStage={initialStage}
      initialOnlyShortlisted={sp.shortlisted === "1"}
      initialOnlyTalentPool={sp.pool === "1"}
    />
  );
}
