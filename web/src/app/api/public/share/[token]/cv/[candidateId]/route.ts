import { NextResponse } from "next/server";
import { verifyShortlistShareToken } from "@/lib/share-token";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string; candidateId: string }> }
) {
  const { token, candidateId } = await context.params;
  const verified = verifyShortlistShareToken(token);
  if (!verified.ok) {
    return NextResponse.json({ error: verified.error }, { status: 403 });
  }

  if (!verified.payload.ids.includes(candidateId)) {
    return NextResponse.json(
      { error: "Kandidat tidak termasuk dalam daftar shortlist ini." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Layanan penyimpanan tidak tersedia." },
      { status: 503 }
    );
  }

  const { data: cand } = await admin
    .from("candidates")
    .select("cv_file_path")
    .eq("id", candidateId)
    .eq("job_id", verified.payload.j)
    .maybeSingle();

  if (!cand?.cv_file_path) {
    return NextResponse.json(
      { error: "File CV belum tersedia untuk kandidat ini." },
      { status: 404 }
    );
  }

  const { data: signed, error } = await admin.storage
    .from("resumes")
    .createSignedUrl(cand.cv_file_path, 300);

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Gagal membuka tautan CV." },
      { status: 500 }
    );
  }

  return NextResponse.redirect(signed.signedUrl);
}
