import { NextResponse } from "next/server";
import { isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Akses ditolak." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const hash = (searchParams.get("hash") || "").trim();
  const candId = (searchParams.get("id") || "").trim();

  if (!hash && !candId) {
    return NextResponse.json(
      { ok: false, error: "Parameter pelamar tidak lengkap." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  let query = supabase
    .from("candidates")
    .select(
      "id, job_id, dedup_hash, nama, email, phone, lokasi, pendidikan, tabel_pendidikan, pengalaman_raw, pengalaman_tahun, stage, shortlisted, talent_pool, talent_tags, source_platform, secondary_sources, tanggal_melamar, whatsapp_invited_at, applied_at, cv_file_path, job:jobs(id, slug, title, status)"
    )
    .order("applied_at", { ascending: false })
    .limit(30);

  query = hash ? query.eq("dedup_hash", hash) : query.eq("id", candId);

  const { data: appRows, error: appErr } = await query;
  if (appErr) {
    return NextResponse.json(
      { ok: false, error: appErr.message },
      { status: 500 }
    );
  }

  const allowedJobIds = await getAllowedJobIdsForUser(profile);
  const apps = (appRows || []).filter(
    (app) => !allowedJobIds || allowedJobIds.has(String(app.job_id || ""))
  );
  if (apps.length === 0) {
    return NextResponse.json({
      ok: true,
      applications: [],
      notes: [],
      scorecards: [],
    });
  }

  const ids = apps.map((a) => String(a.id));
  const jobByCandId = new Map<string, { title: string; slug: string }>();
  for (const app of apps) {
    const j = Array.isArray(app.job) ? app.job[0] : app.job;
    jobByCandId.set(String(app.id), {
      title: String(j?.title || "Lowongan"),
      slug: String(j?.slug || ""),
    });
  }

  const [notesRes, scoresRes] = await Promise.all([
    supabase
      .from("candidate_notes")
      .select(
        "id, candidate_id, author_id, note, created_at, author:profiles(full_name, role)"
      )
      .in("candidate_id", ids)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("interview_scorecards")
      .select(
        "id, candidate_id, reviewer_id, communication, technical, attitude, culture_fit, recommendation, notes, created_at, reviewer:profiles(full_name, role)"
      )
      .in("candidate_id", ids)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const applications = apps.map((a) => {
    const j = Array.isArray(a.job) ? a.job[0] : a.job;
    return {
      ...a,
      job_title: j?.title || "Lowongan",
      job_slug: j?.slug || "",
      job_status: j?.status || "active",
    };
  });

  const notes = (notesRes.data || []).map((n) => {
    const meta = jobByCandId.get(String(n.candidate_id));
    return {
      ...n,
      job_title: meta?.title || "Lowongan",
      job_slug: meta?.slug || "",
    };
  });

  const scorecards = (scoresRes.data || []).map((s) => {
    const meta = jobByCandId.get(String(s.candidate_id));
    return {
      ...s,
      job_title: meta?.title || "Lowongan",
      job_slug: meta?.slug || "",
    };
  });

  return NextResponse.json({
    ok: true,
    applications,
    notes,
    scorecards,
  });
}
