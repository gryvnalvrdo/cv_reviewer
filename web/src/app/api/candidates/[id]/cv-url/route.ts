import { NextResponse } from "next/server";
import { isImageCvPath } from "@/lib/normalize";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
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
  const supabase = await createClient();

  const { data: candidate, error: candErr } = await supabase
    .from("candidates")
    .select("id, cv_file_path")
    .eq("id", id)
    .maybeSingle();

  if (candErr || !candidate) {
    return NextResponse.json(
      { ok: false, error: "Kandidat tidak ditemukan." },
      { status: 404 }
    );
  }

  if (!candidate.cv_file_path) {
    return NextResponse.json({ ok: true, url: null });
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("resumes")
    .createSignedUrl(candidate.cv_file_path, 300);

  if (signErr || !signed) {
    console.error("[cv-url] signed_url_failed", { candidateId: id });
    return NextResponse.json(
      { ok: false, error: "Gagal membuat tautan CV." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    url: signed.signedUrl,
    isPdf: candidate.cv_file_path.toLowerCase().endsWith(".pdf"),
    isImage: isImageCvPath(candidate.cv_file_path),
  });
}
