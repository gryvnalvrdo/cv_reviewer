import { ImportHubClient } from "@/components/import/ImportHubClient";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import type { JobRecord } from "@/lib/types";

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string; tab?: string }>;
}) {
  const [sp, jobs] = await Promise.all([searchParams, getCachedJobs()]);

  const lightJobs: Pick<
    JobRecord,
    | "id"
    | "slug"
    | "title"
    | "public_apply_code"
    | "status"
    | "criteria"
    | "screening_questions"
  >[] = jobs
    .filter((j) => j.status !== "closed" || j.id === sp.job)
    .sort((a, b) => {
      if (a.status === "active" && b.status !== "active") return -1;
      if (a.status !== "active" && b.status === "active") return 1;
      return 0;
    })
    .map((j) => ({
      id: j.id,
      slug: j.slug,
      title: j.title,
      public_apply_code: j.public_apply_code,
      status: j.status,
      criteria: j.criteria,
      screening_questions: j.screening_questions,
    }));

  return (
    <ImportHubClient
      jobs={lightJobs}
      initialJobId={sp.job}
      initialTab={sp.tab}
    />
  );
}
