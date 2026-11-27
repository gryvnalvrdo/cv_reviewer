import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getSessionProfile } from "@/lib/supabase/auth";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ profile }, jobs] = await Promise.all([
    getSessionProfile(),
    getCachedJobs(),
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
    <AppShell profile={profile} activeJobs={activeJobs}>
      {children}
    </AppShell>
  );
}
