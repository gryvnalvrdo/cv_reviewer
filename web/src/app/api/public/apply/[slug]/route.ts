import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { parseCvDocument } from "@/lib/ai-cv-parser";
import { translateImportedCandidatesInBackground } from "@/lib/ai-translate";
import { PUBLIC_SOURCE_MAP } from "@/lib/constants";
import {
  normalizeIncomingCandidate,
  validateFileMagicBytes,
} from "@/lib/normalize";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { upsertCandidatesWithDedup } from "@/lib/supabase/dedup";

const MAX_PUBLIC_BYTES = 5 * 1024 * 1024;

export const maxDuration = 60;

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

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`public-apply:${ip}`, 10, 15 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Terlalu banyak percobaan pengiriman. Silakan tunggu beberapa menit.",
        },
        { status: 429 }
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

    const { slug } = await context.params;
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
          { ok: false, error: "Ukuran file CV maksimal 5 MB." },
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

      const cvFilePath = `${job.id}/${crypto.randomUUID()}.${magic.ext}`;
      const { error: uploadErr } = await admin.storage
        .from("resumes")
        .upload(cvFilePath, buffer, {
          contentType: magic.contentType,
          upsert: false,
        });

      if (uploadErr) {
        return NextResponse.json(
          {
            ok: false,
            error: "Gagal mengunggah dokumen CV. Silakan coba lagi.",
          },
          { status: 500 }
        );
      }

      const srcKey = String(formData.get("source") || "apply_link")
        .trim()
        .toLowerCase()
        .slice(0, 40);
      const sourcePlatform = PUBLIC_SOURCE_MAP[srcKey] || "apply_link";

      const { data: parsedCv } = await parseCvDocument({
        buffer,
        ext: magic.ext,
        filename: file.name,
      });

      const normalized = normalizeIncomingCandidate(
        {
          ...parsedCv,
          skill_kriteria: (parsedCv.skills_list || []).join(", "),
          tabel_pendidikan: parsedCv.pendidikan,
          tabel_pengalaman: parsedCv.pengalaman_kerja,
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
      } catch {
        return NextResponse.json(
          {
            ok: false,
            error: "Gagal menyimpan data CV ke sistem. Silakan coba lagi.",
          },
          { status: 500 }
        );
      }

      invalidateWorkspaceCache(job.id);

      const candidateId = summary.ids[0];
      if (candidateId) {
        after(async () => {
          try {
            await translateImportedCandidatesInBackground(admin, job.id, [
              candidateId,
            ]);
          } catch {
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
    let pdfBufferForEnrich: {
      buffer: Buffer;
      ext: "pdf" | "docx";
      filename: string;
    } | null = null;

    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_PUBLIC_BYTES) {
        return NextResponse.json(
          { ok: false, error: "Ukuran file CV maksimal 5 MB." },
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

      cvFilePath = `${job.id}/${crypto.randomUUID()}.${magic.ext}`;
      const { error: uploadErr } = await admin.storage
        .from("resumes")
        .upload(cvFilePath, buffer, {
          contentType: magic.contentType,
          upsert: false,
        });

      if (uploadErr) {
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
    } catch {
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
    if (candidateId) {
      const fileToParse = pdfBufferForEnrich;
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
        } catch {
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
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Terjadi kendala saat memproses CV. Silakan coba beberapa saat lagi.",
      },
      { status: 500 }
    );
  }
}
