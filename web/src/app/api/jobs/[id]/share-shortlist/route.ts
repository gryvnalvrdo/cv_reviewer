import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { isHrRole } from "@/lib/roles";
import { createShortlistShareToken } from "@/lib/share-token";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const ShareShortlistSchema = z.object({
  expires_days: z.number().int().min(1).max(30).default(7),
  candidate_ids: z.array(z.string().uuid()).max(50).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki izin membagikan daftar shortlist." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = ShareShortlistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Parameter tautan bagikan tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("id, title")
    .eq("id", id)
    .maybeSingle();

  if (!job) {
    return NextResponse.json(
      { ok: false, error: "Lowongan tidak ditemukan." },
      { status: 404 }
    );
  }

  let query = supabase
    .from("candidates")
    .select("id")
    .eq("job_id", id);

  if (parsed.data.candidate_ids && parsed.data.candidate_ids.length > 0) {
    query = query.in("id", parsed.data.candidate_ids);
  } else {
    query = query.eq("shortlisted", true);
  }

  const { data: rows, error: candErr } = await query.limit(50);
  if (candErr) {
    return NextResponse.json(
      { ok: false, error: candErr.message },
      { status: 500 }
    );
  }

  const ids = (rows || []).map((r) => String(r.id));
  if (ids.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Belum ada kandidat Shortlist untuk dibagikan." },
      { status: 400 }
    );
  }

  const exp = Date.now() + parsed.data.expires_days * 86_400_000;
  const token = createShortlistShareToken({
    j: id,
    ids,
    exp,
    by: profile.full_name || profile.email,
    uid: profile.id,
  });

  await recordActivity(supabase, profile, {
    action: "share_shortlist",
    entity_type: "job",
    entity_id: id,
    summary: `Membuat tautan review Shortlist (${ids.length} kandidat, ${parsed.data.expires_days} hari) untuk ${job.title}`,
  });

  return NextResponse.json({
    ok: true,
    token,
    expiresAt: new Date(exp).toISOString(),
    count: ids.length,
  });
}
