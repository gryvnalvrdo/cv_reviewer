import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import { generateInterviewQuestions } from "@/lib/ai-interview";
import { mergeCriteria } from "@/lib/constants";
import { detectCandidateRedFlags } from "@/lib/redflags";
import { detectWorkStatusAndType } from "@/lib/scoring";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import type { CandidateRecord } from "@/lib/types";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: cand, error: candErr } = await supabase
    .from("candidates")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (candErr || !cand) {
    return NextResponse.json(
      { ok: false, error: "Kandidat tidak ditemukan." },
      { status: 404 }
    );
  }

  const { data: job } = await supabase
    .from("jobs")
    .select("title, criteria")
    .eq("id", cand.job_id)
    .maybeSingle();

  const candidate = cand as CandidateRecord;
  const crit = mergeCriteria(job?.criteria);
  const wtInfo = detectWorkStatusAndType(candidate);
  const redFlags = detectCandidateRedFlags(
    candidate,
    wtInfo,
    crit.max_salary_rp
  );

  const { questions, usedAi } = await generateInterviewQuestions(
    candidate,
    job?.title || "Posisi Tersedia",
    redFlags
  );

  await supabase
    .from("candidates")
    .update({ interview_questions: questions })
    .eq("id", id);

  invalidateWorkspaceCache(cand.job_id);

  await recordActivity(supabase, profile, {
    action: "generate_interview_questions",
    entity_type: "candidate",
    entity_id: id,
    summary: `Membuat ${questions.length} pertanyaan interview untuk ${candidate.nama}`,
  });

  return NextResponse.json({ ok: true, questions, usedAi });
}
