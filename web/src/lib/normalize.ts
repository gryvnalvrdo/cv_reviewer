import crypto from "node:crypto";
import { untangleCandidateSections } from "./profile-sections";
import type { CandidateRecord, PlatformSource } from "./types";

export function parseSalaryRp(text: string): number {
  if (!text) return 0;
  const mRangeJt = text.match(
    /Rp\.?\s*([\d.,]+)\s*(?:jt|juta)?\s*[-–—]\s*(?:Rp\.?\s*)?([\d.,]+)\s*(jt|juta)/i
  );
  if (mRangeJt) {
    const low = parseFloat(mRangeJt[1].replace(",", "."));
    const high = parseFloat(mRangeJt[2].replace(",", "."));
    const val = !Number.isNaN(low) ? low : high;
    if (!Number.isNaN(val)) return Math.round(val * 1_000_000);
  }
  const mRangeRb = text.match(
    /Rp\.?\s*([\d.,]+)\s*(?:rb|ribu)?\s*[-–—]\s*(?:Rp\.?\s*)?([\d.,]+)\s*(rb|ribu)/i
  );
  if (mRangeRb) {
    const low = parseFloat(mRangeRb[1].replace(",", "."));
    const high = parseFloat(mRangeRb[2].replace(",", "."));
    const val = !Number.isNaN(low) ? low : high;
    if (!Number.isNaN(val)) return Math.round(val * 1_000);
  }
  const mJt = text.match(/Rp\.?\s*([\d.,]+)\s*(jt|juta)/i);
  if (mJt) {
    const val = parseFloat(mJt[1].replace(",", "."));
    if (!Number.isNaN(val)) return Math.round(val * 1_000_000);
  }
  const mRb = text.match(/Rp\.?\s*([\d.,]+)\s*(rb|ribu)/i);
  if (mRb) {
    const val = parseFloat(mRb[1].replace(",", "."));
    if (!Number.isNaN(val)) return Math.round(val * 1_000);
  }
  const mRaw = text.match(/Rp\.?\s*([\d.]{6,})/i);
  if (mRaw) {
    const digits = mRaw[1].replace(/\D/g, "");
    if (digits) return parseInt(digits, 10) || 0;
  }
  return 0;
}

export function isSalaryOnlyText(text: string | null | undefined): boolean {
  const clean = String(text || "")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
  if (!clean || clean.length > 45) return false;
  return /^(?:[A-Z]\s+)?(?:Rp|IDR)\.?\s*[\d.,]+(?:\s*(?:jt|juta|rb|ribu))?(?:\s*[-–—]\s*(?:(?:Rp|IDR)\.?\s*)?[\d.,]+)?\s*(?:jt|juta|rb|ribu)?$/i.test(
    clean
  );
}

export function parseExperienceYears(text: string): number {
  if (!text) return 0;
  const m = text.match(
    /(\d+)\s*(?:tahun|thn)(?:\s*(\d+)\s*(?:bulan|bln))?(?:\s*(?:total\s*)?pengalaman)?/i
  );
  if (m) {
    const years = parseFloat(m[1]);
    const months = m[2] ? parseFloat(m[2]) : 0;
    return Math.round((years + months / 12) * 100) / 100;
  }
  const mMo = text.match(
    /(\d+)\s*(?:bulan|bln)(?:\s*(?:total\s*)?pengalaman)?/i
  );
  if (mMo) {
    return Math.round((parseFloat(mMo[1]) / 12) * 100) / 100;
  }
  return 0;
}

export function parseAgeGender(text: string): { age: number; gender: string } {
  let age = 0;
  let gender = "";
  if (!text) return { age, gender };
  const mAge = text.match(
    /(\d{2})\s*tahun\s*[·•-]\s*(Perempuan|Laki-laki|Pria|Wanita)/i
  );
  if (mAge) {
    age = parseInt(mAge[1], 10);
    gender = /perempuan|wanita/i.test(mAge[2]) ? "Perempuan" : "Laki-laki";
    return { age, gender };
  }
  const mAge2 = text.match(/\b([1-6]\d)\s*tahun\b/i);
  if (mAge2) age = parseInt(mAge2[1], 10);
  if (/\b(Perempuan|Wanita)\b/i.test(text)) gender = "Perempuan";
  else if (/\b(Laki-laki|Pria)\b/i.test(text)) gender = "Laki-laki";
  return { age, gender };
}

export function normalizePhone(raw: string): string {
  if (!raw) return "";
  let digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("620")) {
    digits = `62${digits.slice(3)}`;
  } else if (digits.startsWith("0")) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith("8")) {
    digits = `62${digits}`;
  }
  return digits;
}

const GENERIC_CANDIDATE_NAMES = new Set([
  "",
  "pelamar tanpa nama",
  "cv",
  "resume",
  "curriculum vitae",
  "daftar riwayat hidup",
  "lamaran",
  "berkas",
  "dokumen",
  "file",
  "document",
  "untitled",
  "new document",
  "cv terbaru",
  "cv update",
  "my cv",
  "my resume",
]);

function isGenericCandidateName(name: string): boolean {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return GENERIC_CANDIDATE_NAMES.has(cleaned);
}

export function computeDedupHash(input: {
  email?: string;
  phone?: string;
  nama?: string;
  lokasi?: string;
  uniqueFallback?: string;
}): string {
  const email = (input.email || "").trim().toLowerCase();
  if (email && email.includes("@") && !email.includes("*")) {
    return crypto.createHash("sha256").update(`email:${email}`).digest("hex");
  }
  const phone = normalizePhone(input.phone || "");
  if (phone.length >= 9) {
    return crypto.createHash("sha256").update(`phone:${phone}`).digest("hex");
  }
  if (isGenericCandidateName(input.nama || "") && input.uniqueFallback) {
    return crypto
      .createHash("sha256")
      .update(`file:${input.uniqueFallback}`)
      .digest("hex");
  }
  const normName = (input.nama || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const normCity = (input.lokasi || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return crypto
    .createHash("sha256")
    .update(`name_loc:${normName}|${normCity}`)
    .digest("hex");
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  return base || `lowongan-${Date.now()}`;
}

export type SupportedCvExt = "pdf" | "docx" | "jpg" | "png" | "webp";

export function isImageCvPath(path: string | null | undefined): boolean {
  return /\.(?:jpe?g|png|webp)$/i.test(path || "");
}

export function validateFileMagicBytes(
  buffer: Buffer,
  declaredMime: string,
  filename: string
):
  | { ok: true; ext: SupportedCvExt; contentType: string }
  | { ok: false; error: string } {
  const lower = filename.toLowerCase();
  const isPdfHeader =
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d;

  const isZipHeader =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  const isJpegHeader =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPngHeader =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const isWebpHeader =
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50;

  if (
    (declaredMime === "application/pdf" || lower.endsWith(".pdf")) &&
    isPdfHeader
  ) {
    return { ok: true, ext: "pdf", contentType: "application/pdf" };
  }

  if (
    (declaredMime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      lower.endsWith(".docx")) &&
    isZipHeader
  ) {
    if (!buffer.includes(Buffer.from("word/document.xml"))) {
      return {
        ok: false,
        error:
          "Format DOCX tidak valid. Pastikan file adalah dokumen Word (.docx) asli.",
      };
    }
    return {
      ok: true,
      ext: "docx",
      contentType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }

  if (
    (declaredMime === "image/jpeg" ||
      declaredMime === "image/jpg" ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg")) &&
    isJpegHeader
  ) {
    return { ok: true, ext: "jpg", contentType: "image/jpeg" };
  }

  if (
    (declaredMime === "image/png" || lower.endsWith(".png")) &&
    isPngHeader
  ) {
    return { ok: true, ext: "png", contentType: "image/png" };
  }

  if (
    (declaredMime === "image/webp" || lower.endsWith(".webp")) &&
    isWebpHeader
  ) {
    return { ok: true, ext: "webp", contentType: "image/webp" };
  }

  return {
    ok: false,
    error:
      "Format file tidak valid. Hanya dokumen PDF, DOCX, atau gambar CV (JPG, PNG, WebP) asli yang diperbolehkan.",
  };
}

function sanitizeText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\u0000/g, "")
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, " ")
    .trim();
}

function sanitizeJsonValue(value: unknown): unknown {
  if (typeof value === "string") return sanitizeText(value);
  if (Array.isArray(value)) return value.map(sanitizeJsonValue);
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      next[key] = sanitizeJsonValue(item);
    }
    return next;
  }
  return value;
}

export function normalizeIncomingCandidate(
  raw: Record<string, unknown>,
  jobId: string,
  sourcePlatform: PlatformSource
): Omit<CandidateRecord, "id" | "created_at" | "updated_at"> {
  const str = sanitizeText;
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const nama = str(raw.nama) || "Pelamar Tanpa Nama";
  const email = str(raw.email);
  const phone = normalizePhone(str(raw.phone) || str(raw.whatsapp));
  const lokasi = str(raw.lokasi);
  const rawPengalamanKerja = str(raw.pengalaman_kerja);
  const rawTabelPengalaman = str(raw.tabel_pengalaman);
  let gajiRaw = str(raw.gaji_raw);
  if (!gajiRaw && isSalaryOnlyText(rawPengalamanKerja)) {
    gajiRaw = rawPengalamanKerja;
  } else if (!gajiRaw && isSalaryOnlyText(rawTabelPengalaman)) {
    gajiRaw = rawTabelPengalaman;
  }
  const gajiRp = num(raw.gaji_rp) || parseSalaryRp(gajiRaw);
  const expRaw = str(raw.pengalaman_raw);
  const expYears = num(raw.pengalaman_tahun) || parseExperienceYears(expRaw);

  const skillsList = Array.isArray(raw.skills_list)
    ? raw.skills_list.map((s) => String(s).trim()).filter(Boolean)
    : str(raw.skill_kriteria)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

  const skillKriteria = str(raw.skill_kriteria) || skillsList.join(", ");
  const jarakRaw = raw.jarak_km;
  const jarakKm =
    jarakRaw !== null && jarakRaw !== undefined && jarakRaw !== ""
      ? Number(jarakRaw)
      : null;

  const externalKey = str(raw.key) || str(raw.external_key) || null;
  const dedupHash = computeDedupHash({
    email,
    phone,
    nama,
    lokasi,
    uniqueFallback: str(raw.file_sha256) || str(raw.cv_file_path) || undefined,
  });

  const stageRaw = str(raw.stage);
  const stage = (
    ["new", "shortlisted", "interview", "offer", "rejected"].includes(stageRaw)
      ? stageRaw
      : raw.shortlisted
        ? "shortlisted"
        : "new"
  ) as CandidateRecord["stage"];

  const cleanedRawExp = isSalaryOnlyText(rawPengalamanKerja)
    ? ""
    : rawPengalamanKerja;
  const cleanedRawTableExp = isSalaryOnlyText(rawTabelPengalaman)
    ? ""
    : rawTabelPengalaman;

  const untangled = untangleCandidateSections({
    pendidikan: str(raw.pendidikan),
    tabel_pendidikan: str(raw.tabel_pendidikan),
    pengalaman_kerja: cleanedRawExp,
    tabel_pengalaman: cleanedRawTableExp,
    sertifikat: str(raw.sertifikat),
    organisasi: str(raw.organisasi),
    tentang_saya: str(raw.tentang_saya),
    profil_lengkap_raw: str(raw.profil_lengkap_raw),
  });

  const mergedSkills = [...skillsList];
  for (const extraSk of untangled.extraSkills) {
    if (!mergedSkills.some((s) => s.toLowerCase() === extraSk.toLowerCase())) {
      mergedSkills.push(extraSk);
    }
  }
  const finalSkillKriteria =
    untangled.extraSkills.length > 0
      ? mergedSkills.join(", ")
      : skillKriteria;

  return {
    job_id: jobId,
    external_key: externalKey,
    dedup_hash: dedupHash,
    source_platform: sourcePlatform,
    secondary_sources: [],
    stage,
    shortlisted: Boolean(raw.shortlisted),
    nama,
    email,
    phone,
    usia: Math.max(0, Math.round(num(raw.usia))),
    gender: str(raw.gender),
    lokasi,
    jarak_km: Number.isFinite(jarakKm) ? jarakKm : null,
    gaji_raw: gajiRaw,
    gaji_rp: Math.max(0, Math.round(gajiRp)),
    pengalaman_raw: expRaw,
    pengalaman_tahun: Math.max(0, expYears),
    tentang_saya: untangled.about,
    pengalaman_kerja: untangled.experience,
    tabel_pengalaman: untangled.wasUntangled
      ? untangled.experience
      : cleanedRawTableExp,
    pendidikan: untangled.education,
    tabel_pendidikan: str(raw.tabel_pendidikan) || untangled.education,
    skill_kriteria: finalSkillKriteria,
    skills_list: mergedSkills,
    preferensi_kerja: str(raw.preferensi_kerja),
    sertifikat: untangled.certificates,
    organisasi: untangled.organizations,
    informasi_tambahan: str(raw.informasi_tambahan),
    profil_lengkap_raw: str(raw.profil_lengkap_raw),
    ai_summary: str(raw.ai_summary),
    cv_file_path: str(raw.cv_file_path) || null,
    tanggal_melamar:
      str(raw.tanggal_melamar) || new Date().toISOString().slice(0, 10),
    terakhir_aktif: str(raw.terakhir_aktif),
    applied_at: new Date().toISOString(),
    raw_payload: sanitizeJsonValue(raw) as Record<string, unknown>,
  };
}
