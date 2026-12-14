import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import {
  extractQuickCvPreview,
  isDeterministicFallbackSummary,
  isSuspiciousCandidateName,
  parseCvDocument,
} from "@/lib/ai-cv-parser";
import { formatFileSizeMb, UPLOAD_LIMITS } from "@/lib/app-config";
import { addBlacklistTag, isCandidateBlacklisted } from "@/lib/blacklist";
import { PUBLIC_SOURCE_MAP } from "@/lib/constants";
import { scanDocumentSecurity } from "@/lib/file-security";
import {
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
  formatScreeningAnswersBlock,
  normalizeScreeningQuestions,
} from "@/lib/job-intake";
import {
  computeDedupHash,
  normalizeIncomingCandidate,
  normalizePhone,
  parseSalaryRp,
  validateFileMagicBytes,
} from "@/lib/normalize";
import { findJobByPublicApplyCode } from "@/lib/public-apply-code";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import {
  buildMergePatch,
  EXISTING_DEDUP_SELECT,
  isCandidateMatchBlacklisted,
  upsertCandidatesWithDedup,
} from "@/lib/supabase/dedup";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type {
  ApplyFieldsSettings,
  JobStatus,
  ScreeningQuestion,
} from "@/lib/types";

function formatPublicSizeExceededMessage(bytes: number): string {
  return `Ukuran file CV (${formatFileSizeMb(bytes)}) sudah melebihi batas maksimal ${UPLOAD_LIMITS.cvParseMaxMb} MB.`;
}

export const maxDuration = 60;

const PublicQuickCvJsonSchema = z.object({
  mode: z.literal("cv").optional().default("cv"),
  source: z.string().trim().max(40).optional().default("apply_link"),
  company_website: z.string().max(120).optional().default(""),
  fileName: z.string().trim().min(1).max(200),
  fileType: z.string().trim().max(150).optional().default(""),
  fileBase64: z.string().min(8).max(Math.ceil(UPLOAD_LIMITS.cvParseMaxBytes * 1.5)),
  applicant_phone: z.string().trim().max(40).optional().default(""),
  applicant_name: z.string().trim().max(150).optional().default(""),
  applicant_email: z.string().trim().max(150).optional().default(""),
  applicant_location: z.string().trim().max(140).optional().default(""),
  applicant_salary: z.string().trim().max(80).optional().default(""),
  question_answers: z
    .record(z.string(), z.string().max(1000))
    .optional()
    .default({}),
});

interface SubmittedApplyExtras {
  phone: string;
  fullName: string;
  email: string;
  location: string;
  expectedSalary: string;
  answersBlock: string;
}

function parseAnswersRecord(raw: unknown): Record<string, string> {
  if (!raw) return {};
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof value === "string") {
      const trimmed = value.trim().slice(0, 1000);
      if (trimmed) clean[key] = trimmed;
    }
  }
  return clean;
}

function validateAndNormalizeExtras(params: {
  applyFields: ApplyFieldsSettings;
  questions: ScreeningQuestion[];
  rawPhone: string;
  rawName: string;
  rawEmail: string;
  rawLocation: string;
  rawSalary: string;
  rawAnswers: unknown;
}):
  | { ok: true; value: SubmittedApplyExtras }
  | { ok: false; error: string } {
  const {
    applyFields,
    questions,
    rawPhone,
    rawName,
    rawEmail,
    rawLocation,
    rawSalary,
    rawAnswers,
  } = params;

  let cleanPhone = "";
  if (applyFields.phone.enabled) {
    const trimmedPhone = rawPhone.trim();
    const digitsOnly = normalizePhone(trimmedPhone);
    if (applyFields.phone.required && !trimmedPhone) {
      return { ok: false, error: "Nomor WhatsApp aktif wajib diisi." };
    }
    if (
      trimmedPhone &&
      (digitsOnly.length < 9 || digitsOnly.length > 15)
    ) {
      return {
        ok: false,
        error:
          "Nomor WhatsApp tidak valid. Masukkan 9 hingga 15 digit nomor aktif (contoh: 081234567890).",
      };
    }
    if (digitsOnly.length >= 9 && digitsOnly.length <= 15) {
      cleanPhone = digitsOnly;
    }
  }

  let cleanName = "";
  if (applyFields.full_name.enabled) {
    const trimmedName = rawName.trim().slice(0, 150);
    if (applyFields.full_name.required && trimmedName.length < 2) {
      return { ok: false, error: "Nama lengkap wajib diisi." };
    }
    cleanName = trimmedName;
  }

  let cleanEmail = "";
  if (applyFields.email.enabled) {
    const trimmedEmail = rawEmail.trim().slice(0, 150);
    if (applyFields.email.required && !trimmedEmail) {
      return { ok: false, error: "Email aktif wajib diisi." };
    }
    if (
      trimmedEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
    ) {
      return { ok: false, error: "Format alamat email tidak valid." };
    }
    cleanEmail = trimmedEmail;
  }

  let cleanLocation = "";
  if (applyFields.location.enabled) {
    const trimmedLocation = rawLocation.trim().slice(0, 140);
    if (applyFields.location.required && trimmedLocation.length < 2) {
      return { ok: false, error: "Domisili atau kota saat ini wajib diisi." };
    }
    cleanLocation = trimmedLocation;
  }

  let cleanSalary = "";
  if (applyFields.expected_salary.enabled) {
    const trimmedSalary = rawSalary.trim().slice(0, 80);
    if (applyFields.expected_salary.required && !trimmedSalary) {
      return { ok: false, error: "Ekspektasi gaji wajib diisi." };
    }
    cleanSalary = trimmedSalary;
  }

  const parsedAnswers = parseAnswersRecord(rawAnswers);
  for (const q of questions) {
    if (q.required && !parsedAnswers[q.id]) {
      return {
        ok: false,
        error: `Pertanyaan wajib dijawab: ${q.label}`,
      };
    }
  }

  return {
    ok: true,
    value: {
      phone: cleanPhone,
      fullName: cleanName,
      email: cleanEmail,
      location: cleanLocation,
      expectedSalary: cleanSalary,
      answersBlock: formatScreeningAnswersBlock(questions, parsedAnswers),
    },
  };
}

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
  extras: SubmittedApplyExtras;
}) {
  const { admin, jobId, buffer, declaredMime, filename, sourceRaw, extras } =
    params;

  if (buffer.length === 0) {
    return NextResponse.json(
      { ok: false, error: "File CV (PDF atau DOCX) wajib diunggah." },
      { status: 400 }
    );
  }
  if (buffer.length > UPLOAD_LIMITS.cvParseMaxBytes) {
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
  const security = scanDocumentSecurity(buffer, magic.ext);
  if (!security.ok) {
    return NextResponse.json(
      { ok: false, error: security.reason },
      { status: 400 }
    );
  }

  const fileSha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const fileRl = await checkRateLimitPersistent(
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

  const resolvedGajiRaw = extras.expectedSalary || parsedCv.gaji_raw;
  const normalized = normalizeIncomingCandidate(
    {
      ...parsedCv,
      nama: extras.fullName || parsedCv.nama,
      phone: extras.phone || parsedCv.phone,
      email: extras.email || parsedCv.email,
      lokasi: extras.location || parsedCv.lokasi,
      gaji_raw: resolvedGajiRaw,
      gaji_rp: parseSalaryRp(resolvedGajiRaw),
      informasi_tambahan: extras.answersBlock,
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
      .select("cv_file_path, ai_summary, nama")
      .eq("id", candidateId)
      .maybeSingle();
    if (
      existingRow?.cv_file_path &&
      existingRow.cv_file_path !== cvFilePath
    ) {
      await removeStorageFileQuietly(admin, cvFilePath);
    }

    const explicitPatch: Record<string, unknown> = {};
    if (extras.phone) explicitPatch.phone = extras.phone;
    if (extras.fullName && !isSuspiciousCandidateName(extras.fullName)) {
      explicitPatch.nama = extras.fullName;
    }
    if (extras.email) explicitPatch.email = extras.email;
    if (extras.location) explicitPatch.lokasi = extras.location;
    if (extras.expectedSalary) {
      explicitPatch.gaji_raw = extras.expectedSalary;
      const parsedSal = parseSalaryRp(extras.expectedSalary);
      if (parsedSal > 0) explicitPatch.gaji_rp = parsedSal;
    }
    if (extras.answersBlock) {
      explicitPatch.informasi_tambahan = extras.answersBlock;
    }
    if (Object.keys(explicitPatch).length > 0) {
      await admin.from("candidates").update(explicitPatch).eq("id", candidateId);
    }

    shouldEnrichAi =
      !existingRow?.ai_summary?.trim() ||
      isDeterministicFallbackSummary(existingRow.ai_summary) ||
      isSuspiciousCandidateName(existingRow.nama);
  }

  if (candidateId) {
    after(async () => {
      let activeCandidateId = candidateId;
      try {
        if (shouldEnrichAi) {
          const { data: enriched, usedAi } = await parseCvDocument({
            buffer,
            ext: magic.ext,
            filename,
          });
          if (usedAi) {
            const gajiRaw =
              extras.expectedSalary || enriched.gaji_raw || parsedCv.gaji_raw;
            const skillsList =
              enriched.skills_list.length > 0
                ? enriched.skills_list
                : parsedCv.skills_list;
            const pengalamanKerja =
              enriched.pengalaman_kerja || parsedCv.pengalaman_kerja;
            const pendidikan = enriched.pendidikan || parsedCv.pendidikan;
            const cleanPhone = normalizePhone(enriched.phone);
            const finalPhone =
              extras.phone || cleanPhone || normalizePhone(parsedCv.phone);
            const finalEmail = extras.email || enriched.email || parsedCv.email;
            const finalLokasi =
              extras.location || enriched.lokasi || parsedCv.lokasi;
            const cleanName = extras.fullName
              ? extras.fullName
              : !isSuspiciousCandidateName(enriched.nama)
                ? enriched.nama
                : parsedCv.nama;

            const enrichedNormalized = normalizeIncomingCandidate(
              {
                nama: cleanName,
                email: finalEmail,
                phone: finalPhone,
                usia: enriched.usia > 0 ? enriched.usia : parsedCv.usia,
                gender: enriched.gender,
                lokasi: finalLokasi,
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
                cv_file_path: cvFilePath,
                ...(extras.answersBlock
                  ? { informasi_tambahan: extras.answersBlock }
                  : {}),
              },
              jobId,
              sourcePlatform
            );

            const nextHash = computeDedupHash({
              email: enrichedNormalized.email,
              phone: enrichedNormalized.phone,
              nama: enrichedNormalized.nama,
              lokasi: enrichedNormalized.lokasi,
              uniqueFallback: fileSha256,
            });

            const { data: existingMatch } = await admin
              .from("candidates")
              .select(EXISTING_DEDUP_SELECT)
              .eq("job_id", jobId)
              .eq("dedup_hash", nextHash)
              .neq("id", candidateId)
              .maybeSingle();

            if (existingMatch) {
              const mergePatch =
                buildMergePatch(
                  existingMatch as unknown as Parameters<typeof buildMergePatch>[0],
                  enrichedNormalized
                ) || {};
              const matchedBlacklist = await isCandidateMatchBlacklisted(admin, {
                dedupHash: nextHash,
                phone: enrichedNormalized.phone,
                email: enrichedNormalized.email,
              });
              const curTags = Array.isArray(existingMatch.talent_tags)
                ? (existingMatch.talent_tags as string[])
                : [];
              if (matchedBlacklist && !isCandidateBlacklisted(curTags)) {
                mergePatch.talent_tags = addBlacklistTag(curTags);
              }
              if (Object.keys(mergePatch).length > 0) {
                await admin
                  .from("candidates")
                  .update(mergePatch)
                  .eq("id", existingMatch.id);
              }
              const tempStillHasCv =
                Boolean(existingMatch.cv_file_path) &&
                existingMatch.cv_file_path !== cvFilePath;
              await admin.from("candidates").delete().eq("id", candidateId);
              if (tempStillHasCv) {
                await admin.storage
                  .from("resumes")
                  .remove([cvFilePath])
                  .catch(() => null);
              }
              activeCandidateId = String(existingMatch.id);
            } else {
              const matchedBlacklist = await isCandidateMatchBlacklisted(admin, {
                dedupHash: nextHash,
                phone: enrichedNormalized.phone,
                email: enrichedNormalized.email,
              });
              const { data: curRow } = await admin
                .from("candidates")
                .select("talent_tags")
                .eq("id", candidateId)
                .maybeSingle();
              const curTags = Array.isArray(curRow?.talent_tags)
                ? (curRow.talent_tags as string[])
                : [];
              const nextTags =
                matchedBlacklist && !isCandidateBlacklisted(curTags)
                  ? addBlacklistTag(curTags)
                  : undefined;

              await admin
                .from("candidates")
                .update({
                  dedup_hash: nextHash,
                  nama: enrichedNormalized.nama,
                  email: enrichedNormalized.email,
                  phone: enrichedNormalized.phone,
                  usia: enrichedNormalized.usia,
                  gender: enrichedNormalized.gender,
                  lokasi: enrichedNormalized.lokasi,
                  gaji_raw: enrichedNormalized.gaji_raw,
                  gaji_rp: enrichedNormalized.gaji_rp,
                  pengalaman_raw: enrichedNormalized.pengalaman_raw,
                  pengalaman_tahun: enrichedNormalized.pengalaman_tahun,
                  tentang_saya: enrichedNormalized.tentang_saya,
                  pengalaman_kerja: enrichedNormalized.pengalaman_kerja,
                  tabel_pengalaman: enrichedNormalized.tabel_pengalaman,
                  pendidikan: enrichedNormalized.pendidikan,
                  tabel_pendidikan: enrichedNormalized.tabel_pendidikan,
                  skills_list: enrichedNormalized.skills_list,
                  skill_kriteria: enrichedNormalized.skill_kriteria,
                  preferensi_kerja: enrichedNormalized.preferensi_kerja,
                  sertifikat: enrichedNormalized.sertifikat,
                  organisasi: enrichedNormalized.organisasi,
                  ai_summary: enrichedNormalized.ai_summary,
                  ...(extras.answersBlock
                    ? { informasi_tambahan: extras.answersBlock }
                    : {}),
                  ...(nextTags ? { talent_tags: nextTags } : {}),
                })
                .eq("id", candidateId);
            }
          }
        }
        invalidateWorkspaceCache(jobId);
      } catch (err) {
        logPublicApplyError("background_enrich", {
          jobId,
          candidateId: activeCandidateId,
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
    const rl = await checkRateLimitPersistent(
      `public-apply:${slug}:${ip}`,
      25,
      15 * 60_000
    );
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

    const [{ data: activeJobs }, waSettings] = await Promise.all([
      admin
        .from("jobs")
        .select("id, status, title, criteria, screening_questions")
        .eq("status", "active"),
      getWorkspaceWaSettings(admin),
    ]);

    const job = findJobByPublicApplyCode(activeJobs || [], slug);

    if (!job || job.status !== "active") {
      return NextResponse.json(
        {
          ok: false,
          error: "Lowongan ini sudah ditutup atau tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    const intakeSettings = extractJobIntakeSettings(job.criteria);
    const screeningQuestions = normalizeScreeningQuestions(
      job.screening_questions
    );

    const { count: applicantCount } = await admin
      .from("candidates")
      .select("id", { count: "exact", head: true })
      .eq("job_id", job.id);

    const intakeStatus = evaluateJobIntakeStatus({
      jobStatus: job.status as JobStatus,
      intakeSettings,
      applicantCount: applicantCount ?? 0,
      timezone: waSettings.timezone,
    });

    if (!intakeStatus.accepting) {
      const closedError =
        intakeStatus.reason === "paused"
          ? `Penerimaan CV untuk posisi ${job.title} sedang dijeda sementara.`
          : intakeStatus.reason === "deadline_passed"
            ? `Masa penerimaan CV untuk posisi ${job.title} telah berakhir.`
            : intakeStatus.reason === "quota_reached"
              ? `Kuota pelamar untuk posisi ${job.title} telah terpenuhi.`
              : `Lowongan ${job.title} sudah ditutup dan tidak menerima lamaran baru.`;
      return NextResponse.json(
        { ok: false, error: closedError },
        { status: 410 }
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
      const extrasCheck = validateAndNormalizeExtras({
        applyFields: intakeSettings.apply_fields,
        questions: screeningQuestions,
        rawPhone: parsedJson.data.applicant_phone,
        rawName: parsedJson.data.applicant_name,
        rawEmail: parsedJson.data.applicant_email,
        rawLocation: parsedJson.data.applicant_location,
        rawSalary: parsedJson.data.applicant_salary,
        rawAnswers: parsedJson.data.question_answers,
      });
      if (!extrasCheck.ok) {
        return NextResponse.json(
          { ok: false, error: extrasCheck.error },
          { status: 400 }
        );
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
        extras: extrasCheck.value,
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

    const extrasCheck = validateAndNormalizeExtras({
      applyFields: intakeSettings.apply_fields,
      questions: screeningQuestions,
      rawPhone: String(formData.get("applicant_phone") || ""),
      rawName: String(formData.get("applicant_name") || ""),
      rawEmail: String(formData.get("applicant_email") || ""),
      rawLocation: String(formData.get("applicant_location") || ""),
      rawSalary: String(formData.get("applicant_salary") || ""),
      rawAnswers: formData.get("question_answers"),
    });
    if (!extrasCheck.ok) {
      return NextResponse.json(
        { ok: false, error: extrasCheck.error },
        { status: 400 }
      );
    }

    const file = formData.get("cv_file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { ok: false, error: "File CV (PDF atau DOCX) wajib diunggah." },
        { status: 400 }
      );
    }
    if (file.size > UPLOAD_LIMITS.cvParseMaxBytes) {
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
      extras: extrasCheck.value,
    });
  } catch (err) {
    logPublicApplyError("unhandled", {
      message: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      {
        ok: false,
        error:
          "Terjadi kendala saat memproses CV. Silakan coba beberapa saat lagi.",
      },
      { status: 500 }
    );
  }
}
