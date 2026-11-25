import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  formatManagerFeedbackNote,
  MANAGER_DECISION_LABEL,
  verifyShortlistShareToken,
} from "@/lib/share-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";

const FeedbackSchema = z.object({
  candidate_id: z.string().uuid("ID kandidat tidak valid."),
  reviewer_name: z
    .string()
    .trim()
    .min(2, "Isi nama Anda atau divisi (minimal 2 karakter).")
    .max(80),
  decision: z.enum(["approve", "consider", "reject"]),
  comment: z.string().trim().max(800).optional().default(""),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    (forwarded ? forwarded.split(",")[0].trim() : null) ||
    request.headers.get("x-real-ip") ||
    "public";

  const rl = checkRateLimit(`share-feedback:${ip}`, 30, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Terlalu banyak kiriman penilaian. Coba sebentar lagi." },
      { status: 429 }
    );
  }

  const { token } = await context.params;
  const verified = verifyShortlistShareToken(token);
  if (!verified.ok) {
    return NextResponse.json(
      { ok: false, error: verified.error },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = FeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Isian penilaian tidak valid.",
      },
      { status: 400 }
    );
  }

  const { candidate_id, reviewer_name, decision, comment } = parsed.data;
  if (!verified.payload.ids.includes(candidate_id)) {
    return NextResponse.json(
      { ok: false, error: "Kandidat tidak termasuk dalam tautan review ini." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Layanan penyimpanan tidak tersedia." },
      { status: 503 }
    );
  }

  const { data: cand } = await admin
    .from("candidates")
    .select("id, nama, job_id")
    .eq("id", candidate_id)
    .eq("job_id", verified.payload.j)
    .maybeSingle();

  if (!cand) {
    return NextResponse.json(
      { ok: false, error: "Data kandidat tidak ditemukan." },
      { status: 404 }
    );
  }

  let authorId = verified.payload.uid || "";
  if (!authorId) {
    const { data: fallbackAdmin } = await admin
      .from("profiles")
      .select("id")
      .eq("is_active", true)
      .in("role", ["admin", "recruiter"])
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    authorId = String(fallbackAdmin?.id || "");
  }

  if (!authorId) {
    return NextResponse.json(
      { ok: false, error: "Akun penampung catatan HR tidak tersedia." },
      { status: 500 }
    );
  }

  const noteText = formatManagerFeedbackNote(reviewer_name, decision, comment);
  const { data: inserted, error: insErr } = await admin
    .from("candidate_notes")
    .insert({
      candidate_id,
      author_id: authorId,
      note: noteText,
    })
    .select("id, candidate_id, created_at")
    .single();

  if (insErr || !inserted) {
    return NextResponse.json(
      { ok: false, error: insErr?.message || "Gagal menyimpan penilaian." },
      { status: 500 }
    );
  }

  const decisionLabel = MANAGER_DECISION_LABEL[decision];
  try {
    await admin.from("activity_logs").insert({
      actor_id: authorId,
      actor_name: reviewer_name,
      actor_role: "reviewer",
      action: "manager_shortlist_review",
      entity_type: "candidate",
      entity_id: candidate_id,
      summary: `Manager (${reviewer_name}) menilai ${cand.nama}: ${decisionLabel}`,
      metadata: { decision },
    });
  } catch {}

  invalidateWorkspaceCache(verified.payload.j);
  revalidatePath(`/share/${token}`);

  return NextResponse.json(
    {
      ok: true,
      item: {
        id: String(inserted.id),
        candidate_id,
        reviewerName: reviewer_name,
        decision,
        decisionLabel,
        comment: comment.trim(),
        created_at: String(inserted.created_at),
      },
    },
    { status: 201 }
  );
}
