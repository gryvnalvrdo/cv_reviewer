import { NextResponse } from "next/server";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: current } = await supabase
    .from("candidates")
    .select("id, job_id, dedup_hash")
    .eq("id", id)
    .maybeSingle();

  if (!current) {
    return NextResponse.json({ ok: true, history: [] });
  }

  const { data: others } = await supabase
    .from("candidates")
    .select(
      "id, job_id, stage, source_platform, tanggal_melamar, job:jobs(title, slug)"
    )
    .eq("dedup_hash", current.dedup_hash)
    .neq("job_id", current.job_id)
    .order("applied_at", { ascending: false })
    .limit(10);

  if (!others || others.length === 0) {
    return NextResponse.json({ ok: true, history: [] });
  }

  const otherIds = others.map((o) => o.id);
  const { data: notes } = await supabase
    .from("candidate_notes")
    .select("candidate_id, note, created_at")
    .in("candidate_id", otherIds)
    .order("created_at", { ascending: false });

  const latestNoteByCand = new Map<string, string>();
  for (const n of notes || []) {
    if (!latestNoteByCand.has(n.candidate_id)) {
      latestNoteByCand.set(n.candidate_id, n.note);
    }
  }

  const history = others.map((o) => {
    const jobInfo = Array.isArray(o.job) ? o.job[0] : o.job;
    return {
      id: o.id,
      job_id: o.job_id,
      job_title: jobInfo?.title || "Lowongan Lain",
      job_slug: jobInfo?.slug || "",
      stage: o.stage,
      source_platform: o.source_platform,
      tanggal_melamar: o.tanggal_melamar,
      latest_note: latestNoteByCand.get(o.id) || null,
    };
  });

  return NextResponse.json({ ok: true, history });
}
