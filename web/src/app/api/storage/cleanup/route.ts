import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import { isAdminOrAbove } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

async function findCleanableCandidates() {
  const supabase = await createClient();
  const [{ data: rejected }, { data: closedJobs }] = await Promise.all([
    supabase
      .from("candidates")
      .select("id, cv_file_path")
      .eq("stage", "rejected")
      .not("cv_file_path", "is", null),
    supabase.from("jobs").select("id").eq("status", "closed"),
  ]);

  const closedIds = (closedJobs || []).map((j) => j.id);
  let closedCandidates: Array<{ id: string; cv_file_path: string | null }> = [];
  if (closedIds.length > 0) {
    const { data } = await supabase
      .from("candidates")
      .select("id, cv_file_path")
      .in("job_id", closedIds)
      .not("cv_file_path", "is", null);
    closedCandidates = data || [];
  }

  const uniqueMap = new Map<string, string>();
  for (const row of [...(rejected || []), ...closedCandidates]) {
    if (row.cv_file_path) {
      uniqueMap.set(row.id, row.cv_file_path);
    }
  }

  return { supabase, uniqueMap };
}

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Khusus Super Admin atau HR Admin." },
      { status: 403 }
    );
  }

  const { uniqueMap } = await findCleanableCandidates();
  return NextResponse.json({ ok: true, cleanableCount: uniqueMap.size });
}

export async function POST() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat membersihkan file PDF." },
      { status: 403 }
    );
  }

  const { supabase, uniqueMap } = await findCleanableCandidates();
  if (uniqueMap.size === 0) {
    return NextResponse.json({ ok: true, cleanedCount: 0 });
  }

  const paths = Array.from(uniqueMap.values());
  const ids = Array.from(uniqueMap.keys());

  for (let i = 0; i < paths.length; i += 50) {
    await supabase.storage.from("resumes").remove(paths.slice(i, i + 50));
  }

  for (let i = 0; i < ids.length; i += 100) {
    await supabase
      .from("candidates")
      .update({ cv_file_path: null })
      .in("id", ids.slice(i, i + 100));
  }

  invalidateWorkspaceCache();

  await recordActivity(supabase, profile, {
    action: "cleanup_storage",
    entity_type: "storage",
    summary: `Membersihkan ${paths.length} file PDF dari kandidat ditolak atau lowongan ditutup`,
    metadata: { cleanedCount: paths.length },
  });

  return NextResponse.json({ ok: true, cleanedCount: paths.length });
}
