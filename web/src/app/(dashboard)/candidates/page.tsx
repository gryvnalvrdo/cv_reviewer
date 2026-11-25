import { GlobalCandidatesClient } from "@/components/candidates/GlobalCandidatesClient";
import {
  getCachedGlobalCandidates,
  getCachedJobs,
} from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type { JobRecord } from "@/lib/types";

export default async function CandidatesPage() {
  const supabase = await createClient();

  const [candidates, jobs] = await Promise.all([
    getCachedGlobalCandidates(supabase),
    getCachedJobs(supabase),
  ]);

  const lightJobs: Pick<JobRecord, "id" | "slug" | "title">[] = jobs
    .map((j) => ({ id: j.id, slug: j.slug, title: j.title }))
    .sort((a, b) => a.title.localeCompare(b.title));

  return <GlobalCandidatesClient candidates={candidates} jobs={lightJobs} />;
}
