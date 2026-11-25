import type { SupabaseClient } from "@supabase/supabase-js";
import { getCachedWaSettings } from "./data-cache";
import type { WorkspaceWaSettings } from "../wa-templates";

export async function getWorkspaceWaSettings(
  supabase: SupabaseClient
): Promise<WorkspaceWaSettings> {
  return getCachedWaSettings(supabase);
}
