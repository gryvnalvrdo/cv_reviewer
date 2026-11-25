import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getSessionProfile } from "@/lib/supabase/auth";
import { getCachedJobs } from "@/lib/supabase/data-cache";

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

  const activeJobs = jobs
    .filter((j) => j.status === "active")
    .map((j) => ({ id: j.id, slug: j.slug, title: j.title }));

  return (
    <AppShell profile={profile} activeJobs={activeJobs}>
      {children}
    </AppShell>
  );
}
