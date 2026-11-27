import { isAdminOrAbove } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export async function getAllowedJobIdsForUser(
  profile: Profile | null | undefined
): Promise<Set<string> | null> {
  if (!profile || isAdminOrAbove(profile.role)) {
    return null;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_members")
    .select("job_id")
    .eq("user_id", profile.id);

  if (error || !data || data.length === 0) {
    return null;
  }

  return new Set(
    data.map((row) => String(row.job_id || "")).filter(Boolean)
  );
}
