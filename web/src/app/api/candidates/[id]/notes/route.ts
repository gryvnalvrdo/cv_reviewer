import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const AddNoteSchema = z.object({
  note: z.string().trim().min(1, "Catatan tidak boleh kosong").max(3000),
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

  const { data: notes, error: dbErr } = await supabase
    .from("candidate_notes")
    .select(
      "id, candidate_id, author_id, note, created_at, author:profiles(full_name, role)"
    )
    .eq("candidate_id", id)
    .order("created_at", { ascending: false });

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, notes: notes || [] });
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
  const parsed = AddNoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Catatan tidak valid.",
      },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: cand } = await supabase
    .from("candidates")
    .select("nama")
    .eq("id", id)
    .maybeSingle();

  const { data: inserted, error: dbErr } = await supabase
    .from("candidate_notes")
    .insert({
      candidate_id: id,
      author_id: profile.id,
      note: parsed.data.note,
    })
    .select("id, candidate_id, author_id, note, created_at")
    .single();

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  await recordActivity(supabase, profile, {
    action: "add_note",
    entity_type: "candidate",
    entity_id: id,
    summary: `Menambah catatan untuk ${cand?.nama || "kandidat"}`,
  });

  revalidatePath("/interviews");
  revalidatePath("/jobs");

  return NextResponse.json(
    {
      ok: true,
      note: {
        ...inserted,
        author: { full_name: profile.full_name, role: profile.role },
      },
    },
    { status: 201 }
  );
}
