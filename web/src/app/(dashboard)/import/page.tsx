import { ImportHubClient } from "@/components/import/ImportHubClient";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedJobs,
  getCachedJobStatsCandidates,
} from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type { JobRecord } from "@/lib/types";

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string; tab?: string }>;
}) {
  const supabase = await createClient();
  const [sp, jobs, session, allCandidates, waSettings] = await Promise.all([
    searchParams,
    getCachedJobs(),
    getSessionProfile(),
    getCachedJobStatsCandidates(supabase),
    getWorkspaceWaSettings(supabase),
  ]);

  const allowedJobIds = await getAllowedJobIdsForUser(session.profile);
  const visibleJobs = allowedJobIds
    ? jobs.filter((j) => allowedJobIds.has(j.id))
    : jobs;

  const applicantCounts: Record<string, number> = {};
  for (const cand of allCandidates) {
    if (allowedJobIds && !allowedJobIds.has(cand.job_id)) continue;
    applicantCounts[cand.job_id] = (applicantCounts[cand.job_id] || 0) + 1;
  }

  const lightJobs: Pick<
    JobRecord,
    | "id"
    | "slug"
    | "title"
    | "public_apply_code"
    | "status"
    | "criteria"
    | "screening_questions"
  >[] = visibleJobs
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
      applicantCounts={applicantCounts}
      timezone={waSettings.timezone}
      questionTemplates={waSettings.screening_question_templates}
      initialJobId={sp.job}
      initialTab={sp.tab}
    />
  );
}
