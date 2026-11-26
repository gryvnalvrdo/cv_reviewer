import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { extractQuickCvPreview, parseCvDocument } from "@/lib/ai-cv-parser";
import { translateImportedCandidatesInBackground } from "@/lib/ai-translate";
import { PUBLIC_SOURCE_MAP } from "@/lib/constants";
import {
  normalizeIncomingCandidate,
  normalizePhone,
  parseSalaryRp,
  validateFileMagicBytes,
} from "@/lib/normalize";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { upsertCandidatesWithDedup } from "@/lib/supabase/dedup";

const MAX_PUBLIC_BYTES = 4 * 1024 * 1024;

function formatPublicSizeExceededMessage(bytes: number): string {
  const sizeMb = (bytes / (1024 * 1024)).toFixed(1).replace(".", ",");
  return `Ukuran file CV (${sizeMb} MB) sudah melebihi batas maksimal 4 MB.`;
}

export const maxDuration = 60;

const PublicQuickCvJsonSchema = z.object({
  mode: z.literal("cv"),
  source: z.string().trim().max(40).optional().default("apply_link"),
  company_website: z.string().max(120).optional().default(""),
  fileName: z.string().trim().min(1).max(200),
  fileType: z.string().trim().max(150).optional().default(""),
  fileBase64: z.string().min(8).max(6 * 1024 * 1024),
});

const PublicApplyFieldsSchema = z.object({
  nama: z.string().trim().min(2, "Nama lengkap wajib diisi").max(120),
  email: z.string().trim().email("Format email tidak valid").max(150),
  phone: z.string().trim().min(8, "Nomor WhatsApp wajib diisi").max(30),
  usia: z.coerce.number().int().min(16).max(75).optional().default(0),
  gender: z.enum(["Perempuan", "Laki-laki", ""]).optional().default(""),
  lokasi: z.string().trim().min(2, "Kota domisili wajib diisi").max(120),
  gaji_raw: z.string().trim().max(50).optional().default(""),
  pendidikan: z.string().trim().max(300).optional().default(""),
  pengalaman_tahun: z.coerce.number().min(0).max(50).optional().default(0),
  pengalaman_kerja: z.string().trim().max(3000).optional().default(""),
  skill_kriteria: z.string().trim().max(500).optional().default(""),
  informasi_tambahan: z.string().trim().max(4000).optional().default(""),
  source: z.string().trim().max(40).optional().default("apply_link"),
  company_website: z.string().optional().default(""),
});

function logPublicApplyError(stage: string, meta: Record<string, unknown>) {
  console.error("[public-apply]", JSON.stringify({ stage, ...meta }));
}

async function removeStorageFileQuietly(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  path: string
) {
  try {
    await admin.storage.from("resumes").remove([path]);
  } catch (err) {
    logPublicApplyError("storage_cleanup_failed", {
      path,
      message: err instanceof Error ? err.message : "unknown",
    });
  }
}

async function handleQuickCvUpload(params: {
  admin: NonNullable<ReturnType<typeof createAdminClient>>;
  jobId: string;
  buffer: Buffer;
  declaredMime: string;
  filename: string;
  sourceRaw: string;
}) {
  const { admin, jobId, buffer, declaredMime, filename, sourceRaw } = params;

  if (buffer.length === 0) {
    return NextResponse.json(
      { ok: false, error: "File CV (PDF atau DOCX) wajib diunggah." },
      { status: 400 }
    );
  }
  if (buffer.length > MAX_PUBLIC_BYTES) {
    return NextResponse.json(
      { ok: false, error: formatPublicSizeExceededMessage(buffer.length) },
      { status: 400 }
    );
  }

  const magic = validateFileMagicBytes(buffer, declaredMime, filename);
  if (!magic.ok) {
    return NextResponse.json(
      { ok: false, error: magic.error },
      { status: 400 }
    );
  }

  const fileSha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const fileRl = checkRateLimit(
    `public-apply-file:${jobId}:${fileSha256}`,
    3,
    15 * 60_000
  );
  if (!fileRl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "File CV yang sama baru saja dikirim berulang kali. Tunggu beberapa menit sebelum mencoba lagi.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(fileRl.retryAfterSec) },
      }
    );
  }

  const preview = await extractQuickCvPreview({
    buffer,
    ext: magic.ext,
    filename,
  });
  if (preview.encrypted) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "File PDF Anda terkunci password. Hapus password PDF terlebih dahulu lalu unggah ulang.",
      },
      { status: 400 }
    );
  }
  const parsedCv = preview.data;

  const cvFilePath = `${jobId}/${crypto.randomUUID()}.${magic.ext}`;
  const { error: uploadErr } = await admin.storage
    .from("resumes")
    .upload(cvFilePath, buffer, {
      contentType: magic.contentType,
      upsert: false,
    });

  if (uploadErr) {
    logPublicApplyError("storage_upload", {
      jobId,
      ext: magic.ext,
      size: buffer.length,
      message: uploadErr.message,
    });
    return NextResponse.json(
      {
        ok: false,
        error: "Gagal mengunggah dokumen CV. Silakan coba lagi.",
      },
      { status: 500 }
    );
  }

  const srcKey = sourceRaw.trim().toLowerCase().slice(0, 40);
  const sourcePlatform = PUBLIC_SOURCE_MAP[srcKey] || "apply_link";

  const normalized = normalizeIncomingCandidate(
    {
      ...parsedCv,
      file_sha256: fileSha256,
      skill_kriteria: (parsedCv.skills_list || []).join(", "),
      tabel_pendidikan: parsedCv.pendidikan,
      tabel_pengalaman: parsedCv.pengalaman_kerja,
      cv_file_path: cvFilePath,
      tanggal_melamar: new Date().toISOString().slice(0, 10),
      terakhir_aktif: "Baru saja melamar",
    },
    jobId,
    sourcePlatform
  );

  let summary;
  try {
    summary = await upsertCandidatesWithDedup(admin, jobId, [normalized], null);
  } catch (err) {
    logPublicApplyError("db_upsert", {
      jobId,
      ext: magic.ext,
      size: buffer.length,
      message: err instanceof Error ? err.message : "unknown",
    });
    await removeStorageFileQuietly(admin, cvFilePath);
    return NextResponse.json(
      {
        ok: false,
        error: "Gagal menyimpan data CV ke sistem. Silakan coba lagi.",
      },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache(jobId);

  const candidateId = summary.ids[0];
  let shouldEnrichAi = true;
  if (candidateId && summary.merged > 0) {
    const { data: existingRow } = await admin
      .from("candidates")
      .select("cv_file_path, ai_summary")
      .eq("id", candidateId)
      .maybeSingle();
    if (
      existingRow?.cv_file_path &&
      existingRow.cv_file_path !== cvFilePath
    ) {
      await removeStorageFileQuietly(admin, cvFilePath);
    }
    shouldEnrichAi = !(
      existingRow?.ai_summary && existingRow.ai_summary.trim().length > 0
    );
  }

  if (candidateId) {
    after(async () => {
      try {
        if (shouldEnrichAi) {
          const { data: enriched, usedAi } = await parseCvDocument({
            buffer,
            ext: magic.ext,
            filename,
          });
          if (usedAi) {
            const gajiRaw = enriched.gaji_raw || parsedCv.gaji_raw;
            const skillsList =
              enriched.skills_list.length > 0
                ? enriched.skills_list
                : parsedCv.skills_list;
            const pengalamanKerja =
              enriched.pengalaman_kerja || parsedCv.pengalaman_kerja;
            const pendidikan = enriched.pendidikan || parsedCv.pendidikan;
            const cleanPhone = normalizePhone(enriched.phone);
            await admin
              .from("candidates")
              .update({
                nama: enriched.nama || parsedCv.nama,
                email: enriched.email || parsedCv.email,
                phone: cleanPhone || normalizePhone(parsedCv.phone),
                usia: enriched.usia > 0 ? enriched.usia : parsedCv.usia,
                gender: enriched.gender || parsedCv.gender,
                lokasi: enriched.lokasi || parsedCv.lokasi,
                gaji_raw: gajiRaw,
                gaji_rp: parseSalaryRp(gajiRaw),
                pengalaman_raw:
                  enriched.pengalaman_raw || parsedCv.pengalaman_raw,
                pengalaman_tahun:
                  enriched.pengalaman_tahun > 0
                    ? enriched.pengalaman_tahun
                    : parsedCv.pengalaman_tahun,
                tentang_saya: enriched.tentang_saya || parsedCv.tentang_saya,
                pengalaman_kerja: pengalamanKerja,
                tabel_pengalaman: pengalamanKerja,
                pendidikan,
                tabel_pendidikan: pendidikan,
                skills_list: skillsList,
                skill_kriteria: skillsList.join(", "),
                preferensi_kerja:
                  enriched.preferensi_kerja || parsedCv.preferensi_kerja,
                sertifikat: enriched.sertifikat || parsedCv.sertifikat,
                organisasi: enriched.organisasi || parsedCv.organisasi,
                ai_summary: enriched.ai_summary || parsedCv.ai_summary,
              })
              .eq("id", candidateId);
          }
        }
        await translateImportedCandidatesInBackground(admin, jobId, [
          candidateId,
        ]);
        invalidateWorkspaceCache(jobId);
      } catch (err) {
        logPublicApplyError("background_enrich", {
          jobId,
          candidateId,
          message: err instanceof Error ? err.message : "unknown",
        });
      }
    });
  }

  return NextResponse.json(
    {
      ok: true,
      referenceCode: `CVR-${(candidateId || crypto.randomUUID()).slice(0, 8).toUpperCase()}`,
    },
    { status: 201 }
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ip = getClientIp(request);
    const rl = checkRateLimit(`public-apply:${slug}:${ip}`, 25, 15 * 60_000);
    if (!rl.allowed) {
      const waitMin = Math.max(1, Math.ceil(rl.retryAfterSec / 60));
      return NextResponse.json(
        {
          ok: false,
          error: `Terlalu banyak percobaan pengiriman dari jaringan ini. Silakan tunggu sekitar ${waitMin} menit lalu coba lagi.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) },
        }
      );
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        {
          ok: false,
          error: "Layanan penerimaan lamaran sedang tidak tersedia.",
        },
        { status: 503 }
      );
    }

    const { data: job } = await admin
      .from("jobs")
      .select("id, status, title")
      .eq("slug", slug)
      .maybeSingle();

    if (!job || job.status !== "active") {
      return NextResponse.json(
        {
          ok: false,
          error: "Lowongan ini sudah ditutup atau tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = await request.json().catch(() => null);
      const parsedJson = PublicQuickCvJsonSchema.safeParse(body);
      if (!parsedJson.success) {
        return NextResponse.json(
          { ok: false, error: "Format unggahan CV tidak valid." },
          { status: 400 }
        );
      }
      if (parsedJson.data.company_website.trim().length > 0) {
        return NextResponse.json({ ok: true, referenceCode: "REF-OK" });
      }
      const base64Clean = parsedJson.data.fileBase64
        .replace(/^data:[^;]+;base64,/, "")
        .replace(/\s+/g, "");
      const buffer = Buffer.from(base64Clean, "base64");
      return handleQuickCvUpload({
        admin,
        jobId: job.id,
        buffer,
        declaredMime: parsedJson.data.fileType,
        filename: parsedJson.data.fileName,
        sourceRaw: parsedJson.data.source,
      });
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { ok: false, error: "Data form tidak valid." },
        { status: 400 }
      );
    }

    if (String(formData.get("company_website") || "").trim().length > 0) {
      return NextResponse.json({ ok: true, referenceCode: "REF-OK" });
    }

    const applyMode = String(formData.get("mode") || "full");

    if (applyMode === "cv") {
      const file = formData.get("cv_file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
          { ok: false, error: "File CV (PDF atau DOCX) wajib diunggah." },
          { status: 400 }
        );
      }
      if (file.size > MAX_PUBLIC_BYTES) {
        return NextResponse.json(
          { ok: false, error: formatPublicSizeExceededMessage(file.size) },
          { status: 400 }
        );
      }

      let buffer: Buffer;
      try {
        buffer = Buffer.from(await file.arrayBuffer());
      } catch {
        return NextResponse.json(
          { ok: false, error: "File CV gagal dibaca. Silakan pilih ulang." },
          { status: 400 }
        );
      }

      return handleQuickCvUpload({
        admin,
        jobId: job.id,
        buffer,
        declaredMime: file.type,
        filename: file.name,
        sourceRaw: String(formData.get("source") || "apply_link"),
      });
    }

    const rawFields: Record<string, unknown> = {};
    for (const key of [
      "nama",
      "email",
      "phone",
      "usia",
      "gender",
      "lokasi",
      "gaji_raw",
      "pendidikan",
      "pengalaman_tahun",
      "pengalaman_kerja",
      "skill_kriteria",
      "informasi_tambahan",
      "source",
      "company_website",
    ]) {
      rawFields[key] = formData.get(key) ?? "";
    }

    const parsed = PublicApplyFieldsSchema.safeParse(rawFields);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Isian form belum lengkap.",
        },
        { status: 400 }
      );
    }

    if (parsed.data.company_website.trim().length > 0) {
      return NextResponse.json({ ok: true, referenceCode: "REF-OK" });
    }

    const file = formData.get("cv_file");
    let cvFilePath: string | null = null;
    let fileSha256: string | null = null;
    let pdfBufferForEnrich: {
      buffer: Buffer;
      ext: "pdf" | "docx";
      filename: string;
    } | null = null;

    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_PUBLIC_BYTES) {
        return NextResponse.json(
          { ok: false, error: formatPublicSizeExceededMessage(file.size) },
          { status: 400 }
        );
      }

      let buffer: Buffer;
      try {
        buffer = Buffer.from(await file.arrayBuffer());
      } catch {
        return NextResponse.json(
          { ok: false, error: "File CV gagal dibaca. Silakan pilih ulang." },
          { status: 400 }
        );
      }

      const magic = validateFileMagicBytes(buffer, file.type, file.name);
      if (!magic.ok) {
        return NextResponse.json(
          { ok: false, error: magic.error },
          { status: 400 }
        );
      }

      const preview = await extractQuickCvPreview({
        buffer,
        ext: magic.ext,
        filename: file.name,
      });
      if (preview.encrypted) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "File PDF Anda terkunci password. Hapus password PDF terlebih dahulu lalu unggah ulang.",
          },
          { status: 400 }
        );
      }

      fileSha256 = crypto.createHash("sha256").update(buffer).digest("hex");
      cvFilePath = `${job.id}/${crypto.randomUUID()}.${magic.ext}`;
      const { error: uploadErr } = await admin.storage
        .from("resumes")
        .upload(cvFilePath, buffer, {
          contentType: magic.contentType,
          upsert: false,
        });

      if (uploadErr) {
        logPublicApplyError("storage_upload_full", {
          jobId: job.id,
          ext: magic.ext,
          size: buffer.length,
          message: uploadErr.message,
        });
        return NextResponse.json(
          {
            ok: false,
            error: "Gagal mengunggah dokumen CV. Silakan coba lagi.",
          },
          { status: 500 }
        );
      }

      pdfBufferForEnrich = { buffer, ext: magic.ext, filename: file.name };
    }

    const srcKey = parsed.data.source.toLowerCase();
    const sourcePlatform = PUBLIC_SOURCE_MAP[srcKey] || "apply_link";

    const normalized = normalizeIncomingCandidate(
      {
        ...parsed.data,
        file_sha256: fileSha256 || undefined,
        pengalaman_raw:
          parsed.data.pengalaman_tahun > 0
            ? `${parsed.data.pengalaman_tahun} tahun pengalaman`
            : "Fresh Graduate / < 1 tahun",
        tabel_pendidikan: parsed.data.pendidikan,
        tabel_pengalaman: parsed.data.pengalaman_kerja,
        cv_file_path: cvFilePath,
        tanggal_melamar: new Date().toISOString().slice(0, 10),
        terakhir_aktif: "Baru saja melamar",
      },
      job.id,
      sourcePlatform
    );

    let summary;
    try {
      summary = await upsertCandidatesWithDedup(
        admin,
        job.id,
        [normalized],
        null
      );
    } catch (err) {
      logPublicApplyError("db_upsert_full", {
        jobId: job.id,
        message: err instanceof Error ? err.message : "unknown",
      });
      if (cvFilePath) {
        await removeStorageFileQuietly(admin, cvFilePath);
      }
      return NextResponse.json(
        {
          ok: false,
          error: "Gagal menyimpan data lamaran ke sistem. Silakan coba lagi.",
        },
        { status: 500 }
      );
    }

    invalidateWorkspaceCache(job.id);

    const candidateId = summary.ids[0];
    let shouldEnrichAi = true;
    if (candidateId && summary.merged > 0) {
      const { data: existingRow } = await admin
        .from("candidates")
        .select("cv_file_path, ai_summary")
        .eq("id", candidateId)
        .maybeSingle();
      if (
        cvFilePath &&
        existingRow?.cv_file_path &&
        existingRow.cv_file_path !== cvFilePath
      ) {
        await removeStorageFileQuietly(admin, cvFilePath);
      }
      shouldEnrichAi = !(
        existingRow?.ai_summary && existingRow.ai_summary.trim().length > 0
      );
    }

    if (candidateId) {
      const fileToParse = shouldEnrichAi ? pdfBufferForEnrich : null;
      after(async () => {
        try {
          if (fileToParse) {
            const { data: enriched } = await parseCvDocument(fileToParse);
            await admin
              .from("candidates")
              .update({
                ai_summary: enriched.ai_summary || undefined,
                sertifikat: enriched.sertifikat || undefined,
                organisasi: enriched.organisasi || undefined,
              })
              .eq("id", candidateId)
              .eq("ai_summary", "");
          }
          await translateImportedCandidatesInBackground(admin, job.id, [
            candidateId,
          ]);
        } catch (err) {
          logPublicApplyError("background_enrich_full", {
            jobId: job.id,
            candidateId,
            message: err instanceof Error ? err.message : "unknown",
          });
        }
      });
    }

    return NextResponse.json(
      {
        ok: true,
        referenceCode: `CVR-${(candidateId || crypto.randomUUID()).slice(0, 8).toUpperCase()}`,
      },
      { status: 201 }
    );
  } catch (err) {
    logPublicApplyError("unhandled", {
      message: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      {
        ok: false,
        error: "Terjadi kendala saat memproses CV. Silakan coba beberapa saat lagi.",
      },
      { status: 500 }
    );
  }
}
