import { ImportHubClient } from "@/components/import/ImportHubClient";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type { JobRecord } from "@/lib/types";

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const jobs = await getCachedJobs(supabase);

  const lightJobs: Pick<JobRecord, "id" | "slug" | "title">[] = jobs.map(
    (j) => ({ id: j.id, slug: j.slug, title: j.title })
  );

  return (
    <ImportHubClient
      jobs={lightJobs}
      initialJobId={sp.job}
      initialTab={sp.tab}
    />
  );
}
