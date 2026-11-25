import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizeWaSettings,
  WA_SETTINGS_PRESET_NAME,
  type WorkspaceWaSettings,
} from "../wa-templates";

export async function getWorkspaceWaSettings(
  supabase: SupabaseClient
): Promise<WorkspaceWaSettings> {
  const { data } = await supabase
    .from("screening_presets")
    .select("criteria")
    .eq("name", WA_SETTINGS_PRESET_NAME)
    .maybeSingle();
  return normalizeWaSettings(data?.criteria);
}
