import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getSessionProfile } from "@/lib/supabase/auth";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const [{ profile }, jobs, waSettings] = await Promise.all([
    getSessionProfile(),
    getCachedJobs(),
    getWorkspaceWaSettings(supabase),
  ]);
  if (!profile) {
    redirect("/login");
  }

  const allowedJobIds = await getAllowedJobIdsForUser(profile);
  const activeJobs = jobs
    .filter(
      (j) =>
        j.status === "active" && (!allowedJobIds || allowedJobIds.has(j.id))
    )
    .map((j) => ({ id: j.id, slug: j.slug, title: j.title }));

  return (
    <AppShell
      profile={profile}
      activeJobs={activeJobs}
      appName={waSettings.app_name}
      appSubtitle={waSettings.app_subtitle}
    >
      {children}
    </AppShell>
  );
}
