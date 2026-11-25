import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "./types";

export async function recordActivity(
  supabase: SupabaseClient,
  actor: Pick<Profile, "id" | "full_name" | "role">,
  payload: {
    action: string;
    entity_type: string;
    entity_id?: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await supabase.from("activity_logs").insert({
      actor_id: actor.id,
      actor_name: actor.full_name || "Staf HR",
      actor_role: actor.role,
      action: payload.action,
      entity_type: payload.entity_type,
      entity_id: payload.entity_id || "",
      summary: payload.summary,
      metadata: payload.metadata || {},
    });
  } catch {
  }
}
