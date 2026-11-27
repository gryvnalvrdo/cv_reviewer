import { NextResponse } from "next/server";
import { isAdminOrAbove } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya HR Admin yang dapat melihat riwayat aktivitas." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const actorId = searchParams.get("actor_id") || "";
  const action = searchParams.get("action") || "";
  const role = searchParams.get("role") || "";

  const supabase = await createClient();
  let query = supabase
    .from("activity_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (actorId && actorId !== "all") {
    query = query.eq("actor_id", actorId);
  }
  if (action && action !== "all") {
    query = query.eq("action", action);
  }
  if (role && role !== "all") {
    query = query.eq("actor_role", role);
  }

  const { data: logs, error: dbErr } = await query;
  if (dbErr) {
    return NextResponse.json({
      ok: true,
      logs: [],
      needsMigration: true,
    });
  }

  return NextResponse.json({ ok: true, logs: logs || [], needsMigration: false });
}
