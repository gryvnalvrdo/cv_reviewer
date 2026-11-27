import { redirect } from "next/navigation";
import { isAdminOrAbove } from "@/lib/roles";
import { getSessionProfile } from "@/lib/supabase/auth";

export default async function AnalyticsPage() {
  const { profile } = await getSessionProfile();
  if (!profile) {
    redirect("/login");
  }
  if (isAdminOrAbove(profile.role)) {
    redirect("/settings?tab=analytics");
  }
  redirect("/jobs");
}
