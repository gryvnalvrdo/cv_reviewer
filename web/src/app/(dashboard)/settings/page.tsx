import { redirect } from "next/navigation";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { getSessionProfile } from "@/lib/supabase/auth";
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
  const [{ data: tokens }, { data: profiles }, waSettings] = await Promise.all([
    supabase
      .from("api_tokens")
      .select("id, label, last_used_at, revoked_at, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: true }),
    getWorkspaceWaSettings(supabase),
  ]);

  return (
    <SettingsClient
      currentUser={profile}
      initialTokens={tokens || []}
      initialTeam={(profiles || []) as Profile[]}
      initialWaSettings={waSettings}
      initialTab={sp.tab}
    />
  );
}
