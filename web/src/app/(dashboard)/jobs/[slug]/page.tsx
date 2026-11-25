import { notFound } from "next/navigation";
import { ScreeningWorkspace } from "@/components/screening/ScreeningWorkspace";
import {
  getCachedJobCandidates,
  getCachedJobs,
  getCachedPresets,
} from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

export default async function JobScreeningPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ candidate?: string }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();

  const jobs = await getCachedJobs(supabase);
  const job = jobs.find((j) => j.slug === slug);

  if (!job) {
    notFound();
  }

  const [candidates, presets] = await Promise.all([
    getCachedJobCandidates(supabase, job.id),
    getCachedPresets(supabase),
  ]);

  const allJobs = jobs.map((j) => ({
    id: j.id,
    slug: j.slug,
    title: j.title,
    status: j.status,
  }));

  return (
    <ScreeningWorkspace
      job={job}
      initialCandidates={candidates}
      initialPresets={presets}
      initialCandidateId={sp.candidate || null}
      allJobs={allJobs}
    />
  );
}
