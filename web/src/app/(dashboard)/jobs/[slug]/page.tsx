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

export default async function JobScreeningPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ candidate?: string; tab?: string }>;
}) {
  const [{ slug }, sp, session, jobs] = await Promise.all([
    params,
    searchParams,
    getSessionProfile(),
    getCachedJobs(),
  ]);
  const [supabase, allowedJobIds] = await Promise.all([
    createClient(),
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
    />
  );
}
