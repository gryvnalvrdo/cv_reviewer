import { redirect } from "next/navigation";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { isAdminOrAbove } from "@/lib/roles";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedJobs,
  getCachedJobStatsCandidates,
} from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type { Profile } from "@/lib/types";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ profile }, sp] = await Promise.all([
    getSessionProfile(),
    searchParams,
  ]);
  if (!profile) {
    redirect("/login");
  }

  const supabase = await createClient();
  const isAdmin = isAdminOrAbove(profile.role);
  let tokensQuery = supabase
    .from("api_tokens")
    .select("id, user_id, label, last_used_at, revoked_at, created_at")
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (!isAdmin) {
    tokensQuery = tokensQuery.eq("user_id", profile.id);
  }

  const [
    { data: tokens },
    { data: profiles },
    waSettings,
    analyticsJobs,
    analyticsCandidates,
  ] = await Promise.all([
    tokensQuery,
    supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: true }),
    getWorkspaceWaSettings(supabase),
    isAdmin ? getCachedJobs() : Promise.resolve([]),
    isAdmin ? getCachedJobStatsCandidates(supabase) : Promise.resolve([]),
  ]);

  return (
    <SettingsClient
      currentUser={profile}
      initialTokens={tokens || []}
      initialTeam={(profiles || []) as Profile[]}
      initialWaSettings={waSettings}
      initialTab={sp.tab}
      analyticsJobs={analyticsJobs}
      analyticsCandidates={analyticsCandidates}
    />
  );
}
