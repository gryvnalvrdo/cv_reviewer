import { PublicCareerPortal, type PublicCareerJob } from "@/components/apply/PublicCareerPortal";
import {
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
} from "@/lib/job-intake";
import { derivePublicApplyCode } from "@/lib/public-apply-code";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";

export const dynamic = "force-dynamic";

export default async function PublicCareerPage() {
  const admin = createAdminClient();
  let jobs: PublicCareerJob[] = [];
  let companyName = "Portal Karier";

  if (admin) {
    const [{ data: rawJobs }, waSettings] = await Promise.all([
      admin
        .from("jobs")
        .select("id, title, department, location, description, status, criteria, created_at")
        .eq("status", "active")
        .order("created_at", { ascending: false }),
      getWorkspaceWaSettings(admin),
    ]);

    if (waSettings.company_name?.trim()) {
      companyName = waSettings.company_name.trim();
    }

    const activeJobIds = (rawJobs || [])
      .map((row) => String(row.id || ""))
      .filter(Boolean);
    const countByJob = new Map<string, number>();

    if (activeJobIds.length > 0) {
      for (let page = 0; page < 10; page++) {
        const from = page * 1000;
        const { data: candidateCounts } = await admin
          .from("candidates")
          .select("job_id")
          .in("job_id", activeJobIds)
          .range(from, from + 999);
        const batch = candidateCounts || [];
        for (const row of batch) {
          const jid = String(row.job_id || "");
          if (!jid) continue;
          countByJob.set(jid, (countByJob.get(jid) || 0) + 1);
        }
        if (batch.length < 1000) break;
      }
    }

    jobs = (rawJobs || [])
      .map((row): PublicCareerJob | null => {
        const id = String(row.id || "");
        const intake = extractJobIntakeSettings(row.criteria);
        const count = countByJob.get(id) || 0;
        const evalStatus = evaluateJobIntakeStatus({
          jobStatus: "active",
          intakeSettings: intake,
          applicantCount: count,
          timezone: waSettings.timezone,
        });
        if (!evalStatus.accepting) return null;

        return {
          id,
          title: String(row.title || "Lowongan"),
          department: String(row.department || ""),
          location: String(row.location || ""),
          description: String(row.description || ""),
          applyCode: derivePublicApplyCode(id),
          deadlineLabel: evalStatus.deadlineLabel || null,
        };
      })
      .filter((item): item is PublicCareerJob => Boolean(item));
  }

  return <PublicCareerPortal companyName={companyName} jobs={jobs} />;
}
