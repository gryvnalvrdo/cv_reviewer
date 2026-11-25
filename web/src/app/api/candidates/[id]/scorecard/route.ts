import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const ScorecardSchema = z.object({
  communication: z.number().int().min(1).max(5),
  technical: z.number().int().min(1).max(5),
  attitude: z.number().int().min(1).max(5),
  culture_fit: z.number().int().min(1).max(5),
  recommendation: z.enum(["hire", "hold", "no"]),
  notes: z.string().trim().max(2000).default(""),
});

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
  const { data: scorecards, error: dbErr } = await supabase
    .from("interview_scorecards")
    .select(
      "id, candidate_id, reviewer_id, communication, technical, attitude, culture_fit, recommendation, notes, created_at, updated_at, reviewer:profiles(full_name, role)"
    )
    .eq("candidate_id", id)
    .order("updated_at", { ascending: false });

  if (dbErr) {
    return NextResponse.json({
      ok: true,
      scorecards: [],
      needsMigration: true,
    });
  }

  return NextResponse.json({
    ok: true,
    scorecards: scorecards || [],
    needsMigration: false,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = ScorecardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Nilai scorecard tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: cand } = await supabase
    .from("candidates")
    .select("nama")
    .eq("id", id)
    .maybeSingle();

  const { data: saved, error: dbErr } = await supabase
    .from("interview_scorecards")
    .upsert(
      {
        candidate_id: id,
        reviewer_id: profile.id,
        ...parsed.data,
      },
      { onConflict: "candidate_id,reviewer_id" }
    )
    .select(
      "id, candidate_id, reviewer_id, communication, technical, attitude, culture_fit, recommendation, notes, created_at, updated_at"
    )
    .single();

  if (dbErr) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Tabel scorecard belum aktif. Jalankan migrasi SQL Fase 2 terlebih dahulu.",
      },
      { status: 500 }
    );
  }

  await recordActivity(supabase, profile, {
    action: "submit_scorecard",
    entity_type: "candidate",
    entity_id: id,
    summary: `Mengisi scorecard interview untuk ${cand?.nama || "kandidat"} (Rekomendasi: ${parsed.data.recommendation})`,
  });

  return NextResponse.json({
    ok: true,
    scorecard: {
      ...saved,
      reviewer: { full_name: profile.full_name, role: profile.role },
    },
  });
}
