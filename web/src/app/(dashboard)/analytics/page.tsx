import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/auth";

export default async function AnalyticsPage() {
  const { profile } = await getSessionProfile();
  if (!profile) {
    redirect("/login");
  }
  if (profile.role === "admin") {
    redirect("/settings?tab=analytics");
  }
  redirect("/jobs");
}
