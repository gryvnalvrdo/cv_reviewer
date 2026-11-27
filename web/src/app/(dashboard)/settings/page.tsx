import { redirect } from "next/navigation";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { isAdminOrAbove } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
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
  const admin = createAdminClient();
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
    allJobs,
    analyticsCandidates,
    jobMembersRes,
    authUsersRes,
  ] = await Promise.all([
    tokensQuery,
    supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: true }),
    getWorkspaceWaSettings(supabase),
    isAdmin ? getCachedJobs() : Promise.resolve([]),
    isAdmin ? getCachedJobStatsCandidates(supabase) : Promise.resolve([]),
    isAdmin
      ? supabase.from("job_members").select("user_id, job_id")
      : Promise.resolve({ data: [] }),
    admin
      ? admin.auth.admin.listUsers({ page: 1, perPage: 200 }).catch(() => null)
      : Promise.resolve(null),
  ]);

  const lastSignInByUser: Record<string, string> = {};
  for (const authUser of authUsersRes?.data?.users || []) {
    if (authUser.id && authUser.last_sign_in_at) {
      lastSignInByUser[authUser.id] = authUser.last_sign_in_at;
    }
  }

  const initialJobAccess: Record<string, string[]> = {};
  for (const row of jobMembersRes.data || []) {
    const uid = String(row.user_id || "");
    const jid = String(row.job_id || "");
    if (!uid || !jid) continue;
    if (!initialJobAccess[uid]) initialJobAccess[uid] = [];
    initialJobAccess[uid].push(jid);
  }

  return (
    <SettingsClient
      currentUser={profile}
      initialTokens={tokens || []}
      initialTeam={(profiles || []) as Profile[]}
      initialWaSettings={waSettings}
      initialTab={sp.tab}
      analyticsJobs={allJobs}
      analyticsCandidates={analyticsCandidates}
      allJobs={allJobs.map((j) => ({
        id: j.id,
        title: j.title,
        status: j.status,
      }))}
      initialJobAccess={initialJobAccess}
      lastSignInByUser={lastSignInByUser}
    />
  );
}
