import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getSessionProfile } from "@/lib/supabase/auth";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ profile }, supabase] = await Promise.all([
    getSessionProfile(),
    createClient(),
  ]);
  if (!profile) {
    redirect("/login");
  }

  const jobs = await getCachedJobs(supabase);
  const activeJobs = jobs
    .filter((j) => j.status === "active")
    .map((j) => ({ id: j.id, slug: j.slug, title: j.title }));

  return (
    <AppShell profile={profile} activeJobs={activeJobs}>
      {children}
    </AppShell>
  );
}
