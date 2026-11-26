import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { JOB_CANDIDATES_SELECT } from "@/lib/supabase/data-cache";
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
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "ID lowongan tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error: dbErr } = await supabase
    .from("candidates")
    .select(JOB_CANDIDATES_SELECT)
    .eq("job_id", id)
    .order("applied_at", { ascending: false });

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil daftar pelamar terbaru." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, candidates: data || [] });
}
