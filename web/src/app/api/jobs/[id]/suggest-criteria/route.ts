import { NextResponse } from "next/server";
import { generateText, Output } from "ai";
import { z } from "zod";
import { isHrRole } from "@/lib/roles";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import {
  suggestCriteriaDeterministic,
  SuggestedCriteriaSchema,
} from "@/lib/suggest-criteria";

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
      { ok: false, error: "Anda tidak memiliki izin mengubah syarat lowongan." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "ID lowongan tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: job, error: jobErr } = await supabase
    .from("jobs")
    .select("id, title, department, location, description")
    .eq("id", id)
    .maybeSingle();

  if (jobErr || !job) {
    return NextResponse.json(
      { ok: false, error: "Lowongan tidak ditemukan." },
      { status: 404 }
    );
  }

  const jobInfo = {
    title: String(job.title || ""),
    department: String(job.department || ""),
    location: String(job.location || ""),
    description: String(job.description || ""),
  };

  const hasGatewayAuth =
    process.env.ENABLE_AI_GATEWAY === "true" &&
    Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);

  if (!hasGatewayAuth) {
    return NextResponse.json({
      ok: true,
      criteria: suggestCriteriaDeterministic(jobInfo),
      usedAi: false,
    });
  }

  const modelId = process.env.AI_CV_PARSER_MODEL || "google/gemini-2.5-flash";
  try {
    const { output } = await generateText({
      model: modelId,
      system:
        "Anda adalah pakar rekrutmen HR Indonesia. Ubah informasi lowongan menjadi kriteria screening kandidat yang terstruktur dan ringkas. Isi array kosong bila tidak disyaratkan.",
      output: Output.object({
        schema: SuggestedCriteriaSchema,
      }),
      prompt: `Judul Posisi: ${jobInfo.title}\nDivisi: ${jobInfo.department}\nLokasi: ${jobInfo.location}\nDeskripsi & Kualifikasi:\n${jobInfo.description || "(tidak ada deskripsi)"}`,
    });

    return NextResponse.json({
      ok: true,
      criteria: output,
      usedAi: true,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      criteria: suggestCriteriaDeterministic(jobInfo),
      usedAi: false,
    });
  }
}
