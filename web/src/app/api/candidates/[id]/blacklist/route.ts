import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import {
  addBlacklistTag,
  formatBlacklistNote,
  removeBlacklistTag,
} from "@/lib/blacklist";
import { normalizePhone } from "@/lib/normalize";
import { isHrRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";

const BlacklistSchema = z.object({
  blacklisted: z.boolean(),
  reason: z.string().trim().max(300).optional().default(""),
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
      { ok: false, error: "Hanya tim HR yang dapat mengelola daftar blacklist." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "ID kandidat tidak valid." },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = BlacklistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Data blacklist tidak valid.",
      },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const allowedJobIds = await getAllowedJobIdsForUser(profile, supabase);
  const writer = createAdminClient() || supabase;

  const { data: candidate, error: candErr } = await writer
    .from("candidates")
    .select("id, job_id, nama, dedup_hash, phone, email, talent_tags")
    .eq("id", id)
    .maybeSingle();

  if (candErr || !candidate) {
    return NextResponse.json(
      { ok: false, error: "Kandidat tidak ditemukan." },
      { status: 404 }
    );
  }
  if (allowedJobIds && !allowedJobIds.has(String(candidate.job_id))) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki akses ke kandidat ini." },
      { status: 403 }
    );
  }

  const queries: Array<
    PromiseLike<{
      data: Array<{ id: string; job_id: string; talent_tags: unknown }> | null;
    }>
  > = [];
  if (candidate.dedup_hash) {
    queries.push(
      writer
        .from("candidates")
        .select("id, job_id, talent_tags")
        .eq("dedup_hash", candidate.dedup_hash)
    );
  }
  const cleanPhone = normalizePhone(String(candidate.phone || ""));
  if (cleanPhone.length >= 9) {
    queries.push(
      writer
        .from("candidates")
        .select("id, job_id, talent_tags")
        .eq("phone", cleanPhone)
    );
  }
  const cleanEmail = String(candidate.email || "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@")) {
    queries.push(
      writer
        .from("candidates")
        .select("id, job_id, talent_tags")
        .ilike("email", cleanEmail)
    );
  }

  const matchResults = queries.length > 0 ? await Promise.all(queries) : [];
  const rowMap = new Map<
    string,
    { id: string; job_id: string; talent_tags: unknown }
  >();
  rowMap.set(String(candidate.id), {
    id: String(candidate.id),
    job_id: String(candidate.job_id),
    talent_tags: candidate.talent_tags,
  });
  for (const res of matchResults) {
    for (const r of res.data || []) {
      rowMap.set(String(r.id), r);
    }
  }
  const rows = Array.from(rowMap.values());
  let primaryNextTags: string[] = [];
  const touchedJobIds = new Set<string>();

  for (const row of rows) {
    const curTags = Array.isArray(row.talent_tags)
      ? (row.talent_tags as string[])
      : [];
    const nextTags = parsed.data.blacklisted
      ? addBlacklistTag(curTags)
      : removeBlacklistTag(curTags);

    if (row.id === candidate.id) {
      primaryNextTags = nextTags;
    }

    await writer
      .from("candidates")
      .update({ talent_tags: nextTags })
      .eq("id", row.id);

    if (row.job_id) {
      touchedJobIds.add(String(row.job_id));
    }
  }

  const noteText = parsed.data.blacklisted
    ? formatBlacklistNote(parsed.data.reason)
    : `[BLACKLIST] Status blacklist dicabut oleh ${profile.full_name || profile.email}`;

  await supabase.from("candidate_notes").insert({
    candidate_id: candidate.id,
    author_id: profile.id,
    note: noteText,
  });

  for (const jobId of touchedJobIds) {
    invalidateWorkspaceCache(jobId);
  }

  await recordActivity(supabase, profile, {
    action: parsed.data.blacklisted ? "candidate.blacklist" : "candidate.unblacklist",
    entity_type: "candidate",
    entity_id: candidate.id,
    summary: parsed.data.blacklisted
      ? `Menandai ${candidate.nama} sebagai Blacklist lintas lowongan (${rows.length} entri)`
      : `Mencabut status Blacklist untuk ${candidate.nama} (${rows.length} entri)`,
  });

  return NextResponse.json({
    ok: true,
    updatedCount: rows.length,
    talent_tags: primaryNextTags,
  });
}
