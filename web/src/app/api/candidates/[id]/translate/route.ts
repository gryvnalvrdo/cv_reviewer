import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import {
  TRANSLATABLE_SELECT,
  translateCandidateProfileFields,
  type TranslatableCandidateRow,
} from "@/lib/ai-translate";
import { isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya admin atau recruiter yang dapat menerjemahkan profil.",
      },
      { status: 403 }
    );
  }

  const hasAiKey = Boolean(
    process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN
  );
  if (!hasAiKey) {
    return NextResponse.json(
      { ok: false, error: "Layanan AI belum dikonfigurasi di server." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: cand, error: candErr } = await supabase
    .from("candidates")
    .select(TRANSLATABLE_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (candErr || !cand) {
    return NextResponse.json(
      { ok: false, error: "Kandidat tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    const typedCand = cand as TranslatableCandidateRow;
    const patch = await translateCandidateProfileFields(typedCand);

    if (!patch) {
      return NextResponse.json(
        { ok: false, error: "Model AI tidak mengembalikan hasil terjemahan." },
        { status: 502 }
      );
    }

    const { error: updErr } = await supabase
      .from("candidates")
      .update(patch)
      .eq("id", id);

    if (updErr) {
      return NextResponse.json(
        { ok: false, error: "Gagal menyimpan hasil terjemahan." },
        { status: 500 }
      );
    }

    invalidateWorkspaceCache(typedCand.job_id);

    await recordActivity(supabase, profile, {
      action: "translate_profile",
      entity_type: "candidate",
      entity_id: id,
      summary: `Menerjemahkan profil ${typedCand.nama} ke Bahasa Indonesia`,
    });

    return NextResponse.json({ ok: true, patch });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menerjemahkan profil kandidat.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
