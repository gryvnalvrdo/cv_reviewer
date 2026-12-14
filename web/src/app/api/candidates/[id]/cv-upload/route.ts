import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import { formatFileSizeMb, UPLOAD_LIMITS } from "@/lib/app-config";
import { scanDocumentSecurity } from "@/lib/file-security";
import { validateFileMagicBytes } from "@/lib/normalize";
import { isHrRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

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
      { ok: false, error: "Hanya Admin atau Recruiter yang dapat melampirkan CV." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { ok: false, error: "Request upload file tidak valid." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { ok: false, error: "File CV wajib disertakan." },
      { status: 400 }
    );
  }
  if (file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "File CV kosong." },
      { status: 400 }
    );
  }
  if (file.size > UPLOAD_LIMITS.cvAttachMaxBytes) {
    return NextResponse.json(
      {
        ok: false,
        error: `Ukuran file CV (${formatFileSizeMb(file.size)}) sudah melebihi batas maksimal ${UPLOAD_LIMITS.cvAttachMaxMb} MB.`,
      },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const magic = validateFileMagicBytes(buffer, file.type, file.name);
  if (!magic.ok) {
    return NextResponse.json({ ok: false, error: magic.error }, { status: 400 });
  }
  const security = scanDocumentSecurity(buffer, magic.ext);
  if (!security.ok) {
    return NextResponse.json({ ok: false, error: security.reason }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: candidate, error: candErr } = await supabase
    .from("candidates")
    .select("id, job_id, nama, cv_file_path")
    .eq("id", id)
    .maybeSingle();

  if (candErr || !candidate) {
    return NextResponse.json(
      { ok: false, error: "Pelamar tidak ditemukan." },
      { status: 404 }
    );
  }

  const storageClient = createAdminClient() || supabase;
  const storagePath = `${candidate.job_id}/${crypto.randomUUID()}.${magic.ext}`;

  const { error: uploadErr } = await storageClient.storage
    .from("resumes")
    .upload(storagePath, buffer, {
      contentType: magic.contentType,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { ok: false, error: `Gagal mengunggah ke Storage: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  if (candidate.cv_file_path) {
    await storageClient.storage
      .from("resumes")
      .remove([candidate.cv_file_path])
      .catch(() => null);
  }

  const { error: updateErr } = await supabase
    .from("candidates")
    .update({ cv_file_path: storagePath })
    .eq("id", id);

  if (updateErr) {
    return NextResponse.json(
      { ok: false, error: updateErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache(candidate.job_id);

  await recordActivity(supabase, profile, {
    action: "attach_cv",
    entity_type: "candidate",
    entity_id: id,
    summary: `Melampirkan file CV baru untuk ${candidate.nama}`,
  });

  const { data: signed } = await storageClient.storage
    .from("resumes")
    .createSignedUrl(storagePath, 300);

  return NextResponse.json({
    ok: true,
    cv_file_path: storagePath,
    url: signed?.signedUrl || null,
    isPdf: magic.ext === "pdf",
    isImage:
      magic.ext === "jpg" || magic.ext === "png" || magic.ext === "webp",
  });
}
