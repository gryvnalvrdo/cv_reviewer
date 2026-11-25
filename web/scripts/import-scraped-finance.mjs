import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error("File web/.env.local tidak ditemukan.");
  }
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^=#\s]+)=(.*)$/);
    if (m) {
      process.env[m[1].trim()] = m[2].trim();
    }
  }
}

function normalizePhone(raw) {
  if (!raw) return "";
  let digits = String(raw).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  return digits;
}

function computeDedupHash(input) {
  const email = (input.email || "").trim().toLowerCase();
  if (email && email.includes("@") && !email.includes("*")) {
    return crypto.createHash("sha256").update(`email:${email}`).digest("hex");
  }
  const phone = normalizePhone(input.phone || "");
  if (phone.length >= 9) {
    return crypto.createHash("sha256").update(`phone:${phone}`).digest("hex");
  }
  const normName = (input.nama || "").trim().toLowerCase().replace(/\s+/g, " ");
  const normCity = (input.lokasi || "").split(",")[0].trim().toLowerCase();
  return crypto
    .createHash("sha256")
    .update(`name_loc:${normName}|${normCity}`)
    .digest("hex");
}

function parseSalaryRp(text) {
  if (!text) return 0;
  const mJt = String(text).match(/Rp\.?\s*([\d.,]+)\s*(jt|juta)/i);
  if (mJt) {
    const val = parseFloat(mJt[1].replace(",", "."));
    if (!Number.isNaN(val)) return Math.round(val * 1_000_000);
  }
  const mRb = String(text).match(/Rp\.?\s*([\d.,]+)\s*(rb|ribu)/i);
  if (mRb) {
    const val = parseFloat(mRb[1].replace(",", "."));
    if (!Number.isNaN(val)) return Math.round(val * 1_000);
  }
  const mRaw = String(text).match(/Rp\.?\s*([\d.]{6,})/i);
  if (mRaw) {
    const digits = mRaw[1].replace(/\D/g, "");
    if (digits) return parseInt(digits, 10) || 0;
  }
  return 0;
}

function parseExperienceYears(text) {
  if (!text) return 0;
  const m = String(text).match(
    /(\d+)\s*(?:tahun|thn)(?:\s*(\d+)\s*(?:bulan|bln))?(?:\s*(?:total\s*)?pengalaman)?/i
  );
  if (m) {
    const years = parseFloat(m[1]);
    const months = m[2] ? parseFloat(m[2]) : 0;
    return Math.round((years + months / 12) * 100) / 100;
  }
  const mMo = String(text).match(
    /(\d+)\s*(?:bulan|bln)(?:\s*(?:total\s*)?pengalaman)?/i
  );
  if (mMo) return Math.round((parseFloat(mMo[1]) / 12) * 100) / 100;
  return 0;
}

function normalizeRow(raw, jobId) {
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const nama = str(raw.nama) || "Pelamar Tanpa Nama";
  const email = str(raw.email);
  const phone = normalizePhone(str(raw.phone) || str(raw.whatsapp));
  const lokasi = str(raw.lokasi);
  const gajiRaw = str(raw.gaji_raw);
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
  const dedupHash = computeDedupHash({ email, phone, nama, lokasi });

  return {
    job_id: jobId,
    external_key: externalKey,
    dedup_hash: dedupHash,
    source_platform: "glints",
    secondary_sources: [],
    stage: "new",
    shortlisted: false,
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
    tentang_saya: str(raw.tentang_saya),
    pengalaman_kerja: str(raw.pengalaman_kerja),
    tabel_pengalaman: str(raw.tabel_pengalaman),
    pendidikan: str(raw.pendidikan),
    tabel_pendidikan: str(raw.tabel_pendidikan),
    skill_kriteria: skillKriteria,
    skills_list: skillsList,
    preferensi_kerja: str(raw.preferensi_kerja),
    sertifikat: str(raw.sertifikat),
    organisasi: str(raw.organisasi),
    informasi_tambahan: str(raw.informasi_tambahan),
    profil_lengkap_raw: str(raw.profil_lengkap_raw),
    ai_summary: "",
    cv_file_path: null,
    tanggal_melamar: str(raw.tanggal_melamar) || new Date().toISOString().slice(0, 10),
    terakhir_aktif: str(raw.terakhir_aktif),
    applied_at: new Date().toISOString(),
  };
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum terisi.");
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const presetsPath = path.resolve(process.cwd(), "../data/presets.json");
  const candidatesPath = path.resolve(process.cwd(), "../data/candidates.json");
  if (!fs.existsSync(candidatesPath)) {
    throw new Error("File data/candidates.json tidak ditemukan.");
  }

  let financeCriteria = null;
  if (fs.existsSync(presetsPath)) {
    const presetsJson = JSON.parse(fs.readFileSync(presetsPath, "utf8"));
    const akuntan = presetsJson.find((p) => p.id === "akuntan-makassar");
    if (akuntan?.criteria) {
      financeCriteria = {
        ...akuntan.criteria,
        top_n: 0,
        location_mode: "both",
        skill_mode: "any",
        work_mode: "any",
        work_status: "Semua",
        exp_type: "Semua",
        active_status: "Semua",
        quality_filter: "Semua",
      };
    }
  }

  const { data: existingJob } = await admin
    .from("jobs")
    .select("id")
    .eq("slug", "finance")
    .maybeSingle();

  let financeJobId = existingJob?.id;
  if (!financeJobId) {
    const { data: createdJob, error: jobErr } = await admin
      .from("jobs")
      .insert({
        slug: "finance",
        title: "Finance & Accounting",
        department: "Finance",
        location: "Makassar",
        description:
          "Menangani pembukuan harian, rekonsiliasi bank, laporan keuangan, dan kepatuhan pajak perusahaan.",
        status: "active",
        criteria: financeCriteria || {},
      })
      .select("id")
      .single();
    if (jobErr) throw jobErr;
    financeJobId = createdJob.id;
  } else if (financeCriteria) {
    await admin
      .from("jobs")
      .update({ criteria: financeCriteria })
      .eq("id", financeJobId);
  }

  if (financeCriteria) {
    const { data: existingPreset } = await admin
      .from("screening_presets")
      .select("id")
      .eq("name", "Lowongan Akuntan / Finance (Makassar)")
      .maybeSingle();
    if (!existingPreset) {
      await admin.from("screening_presets").insert({
        name: "Lowongan Akuntan / Finance (Makassar)",
        criteria: financeCriteria,
      });
    }
  }

  await admin
    .from("candidates")
    .delete()
    .eq("job_id", financeJobId)
    .like("email", "%@example.com");
  await admin
    .from("candidates")
    .delete()
    .eq("job_id", financeJobId)
    .eq("external_key", "Sitti Humaerah|2026-11-22|Glints");

  const rawList = JSON.parse(fs.readFileSync(candidatesPath, "utf8"));
  const { data: existingRows } = await admin
    .from("candidates")
    .select("external_key, dedup_hash")
    .eq("job_id", financeJobId);

  const seenKeys = new Set();
  const seenHashes = new Set();
  for (const r of existingRows || []) {
    if (r.external_key) seenKeys.add(r.external_key);
    if (r.dedup_hash) seenHashes.add(r.dedup_hash);
  }

  const toInsert = [];
  let skipped = 0;

  for (const raw of rawList) {
    if (!raw || typeof raw.nama !== "string" || !raw.nama.trim()) continue;
    const row = normalizeRow(raw, financeJobId);
    if (
      (row.external_key && seenKeys.has(row.external_key)) ||
      (row.dedup_hash && seenHashes.has(row.dedup_hash))
    ) {
      skipped++;
      continue;
    }
    if (row.external_key) seenKeys.add(row.external_key);
    if (row.dedup_hash) seenHashes.add(row.dedup_hash);
    toInsert.push(row);
  }

  let insertedCount = 0;
  for (let i = 0; i < toInsert.length; i += 50) {
    const chunk = toInsert.slice(i, i + 50);
    const { data, error } = await admin
      .from("candidates")
      .insert(chunk)
      .select("id");
    if (error) throw error;
    insertedCount += (data || []).length;
  }

  const { count: finalTotal } = await admin
    .from("candidates")
    .select("id", { count: "exact", head: true })
    .eq("job_id", financeJobId);

  console.log({
    sourceFileCount: rawList.length,
    insertedCount,
    skippedDuplicates: skipped,
    financeJobTotal: finalTotal,
    criteriaApplied: Boolean(financeCriteria),
  });
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
