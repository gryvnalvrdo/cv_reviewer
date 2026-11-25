import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error("File web/.env.local tidak ditemukan.");
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^([^=#\s]+)=(.*)$/);
    if (m) {
      process.env[m[1].trim()] = m[2].trim();
    }
  }
}

function hashDedup(key) {
  return crypto.createHash("sha256").update(key).digest("hex");
}

async function ensureDemoUser(admin, spec) {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listErr) throw listErr;

  const existing = listData.users.find(
    (u) => (u.email || "").toLowerCase() === spec.email.toLowerCase()
  );

  let userId = existing?.id;
  if (!userId) {
    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: spec.email,
        password: spec.password,
        email_confirm: true,
        user_metadata: { full_name: spec.fullName },
      });
    if (createErr) throw createErr;
    userId = created.user.id;
  } else {
    await admin.auth.admin.updateUserById(userId, {
      password: spec.password,
      email_confirm: true,
      user_metadata: { full_name: spec.fullName },
    });
  }

  const { error: profErr } = await admin.from("profiles").upsert(
    {
      id: userId,
      email: spec.email,
      full_name: spec.fullName,
      role: spec.role,
      is_active: true,
    },
    { onConflict: "id" }
  );
  if (profErr) throw profErr;

  return userId;
}

async function removeDemoUserByEmail(admin, email) {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listErr) throw listErr;

  const existing = listData.users.find(
    (u) => (u.email || "").toLowerCase() === email.toLowerCase()
  );
  if (!existing) return;

  const { error: delErr } = await admin.auth.admin.deleteUser(existing.id);
  if (delErr) throw delErr;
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

  await removeDemoUserByEmail(admin, "finance@cvreviewer.demo");

  const adminId = await ensureDemoUser(admin, {
    email: "admin@cvreviewer.demo",
    password: "DemoAdmin123!",
    fullName: "Rina Kartika (HR Admin)",
    role: "admin",
  });

  await ensureDemoUser(admin, {
    email: "hr@cvreviewer.demo",
    password: "DemoHR123!",
    fullName: "Dian Pratama (HR Staff)",
    role: "recruiter",
  });

  const { data: financeJob } = await admin
    .from("jobs")
    .select("id, slug")
    .eq("slug", "finance")
    .maybeSingle();

  let financeJobId = financeJob?.id;
  if (!financeJobId) {
    const { data: insertedFinance } = await admin
      .from("jobs")
      .insert({
        slug: "finance",
        title: "Finance & Accounting",
        department: "Finance",
        location: "Makassar",
        status: "active",
      })
      .select("id")
      .single();
    financeJobId = insertedFinance?.id;
  }

  const { data: adminOpJob } = await admin
    .from("jobs")
    .select("id")
    .eq("slug", "admin-operasional")
    .maybeSingle();

  let adminOpJobId = adminOpJob?.id;
  if (!adminOpJobId) {
    const { data: insertedOp } = await admin
      .from("jobs")
      .insert({
        slug: "admin-operasional",
        title: "Admin Operasional",
        department: "Operasional",
        location: "Makassar",
        description:
          "Mengelola dokumen pengiriman, input faktur harian, serta rekap kas kecil operasional.",
        status: "active",
        criteria: {
          top_n: 20,
          max_salary_rp: 4000000,
          min_exp_years: 0.5,
          location_keywords: ["Makassar"],
          location_mode: "both",
          min_education_level: "D3",
          edu_keywords: ["Administrasi", "Manajemen", "Akuntansi"],
          skill_keywords: ["Excel / Google Sheets", "Administrasi"],
          skill_mode: "any",
          work_keywords: ["Admin", "Operasional", "Kasir"],
          work_mode: "any",
          cert_keywords: [],
          work_status: "Semua",
          exp_type: "Semua",
          active_status: "Semua",
          quality_filter: "Semua",
          custom_rules: [],
        },
        screening_questions: [
          {
            id: "q1",
            label: "Apakah Anda terbiasa membuat laporan harian di Excel / Google Sheets?",
            required: true,
          },
        ],
      })
      .select("id")
      .single();
    adminOpJobId = insertedOp?.id;
  }

  const { count } = await admin
    .from("candidates")
    .select("id", { count: "exact", head: true });

  if ((count || 0) === 0 && financeJobId) {
    const nowIso = new Date().toISOString();
    const repeatHash = hashDedup("email:nadia.putri@example.com");

    const sampleCandidates = [
      {
        job_id: financeJobId,
        external_key: "Sitti Humaerah|2026-11-22|Glints",
        dedup_hash: hashDedup("name_loc:sitti humaerah|makassar"),
        source_platform: "glints",
        secondary_sources: [],
        stage: "shortlisted",
        shortlisted: true,
        nama: "Sitti Humaerah",
        email: "",
        phone: "",
        usia: 25,
        gender: "Perempuan",
        lokasi: "Makassar, Sulawesi Selatan",
        jarak_km: 3.3,
        gaji_raw: "Rp 4 Jt",
        gaji_rp: 4000000,
        pengalaman_raw: "2 tahun 2 bulan pengalaman",
        pengalaman_tahun: 2.17,
        tentang_saya:
          "Lulusan S1 Akuntansi UIN Alauddin Makassar yang berorientasi pada pembukuan, rekonsiliasi bank, dan pelaporan keuangan.",
        pengalaman_kerja:
          "Akuntan\nJul'25 - Sekarang\nPT Rumah Wadah Indonesia\nMenyusun laporan keuangan bulanan dan rekonsiliasi bank.\n\nKasir\nAgt'24 - Jun'25\nPT Kongkow Kitchen Global",
        tabel_pengalaman: "Akuntan di PT Rumah Wadah Indonesia",
        pendidikan: "S1 di bidang Akuntansi\nUniversitas Islam Negeri Alauddin Makassar",
        tabel_pendidikan: "S1 di bidang Akuntansi",
        skill_kriteria: "Accurate, Microsoft Excel, Rekonsiliasi bank, Buku besar, Zahir",
        skills_list: ["Accurate", "Microsoft Excel", "Rekonsiliasi bank", "Buku besar", "Zahir"],
        preferensi_kerja: "Makassar, Sulawesi Selatan",
        sertifikat: "Brevet A & B",
        organisasi: "",
        informasi_tambahan:
          "Software akuntansi: Accurate, Zahir, MYOB\nPengalaman di bidang keuangan: 2 tahun",
        profil_lengkap_raw: "",
        ai_summary: "",
        cv_file_path: null,
        tanggal_melamar: "2026-11-22",
        terakhir_aktif: "Aktif hari ini",
        applied_at: nowIso,
        created_by: adminId,
      },
      {
        job_id: financeJobId,
        external_key: null,
        dedup_hash: repeatHash,
        source_platform: "linkedin",
        secondary_sources: ["email"],
        stage: "interview",
        shortlisted: true,
        nama: "Nadia Putri Pratama",
        email: "nadia.putri@example.com",
        phone: "6281244556677",
        usia: 26,
        gender: "Perempuan",
        lokasi: "Makassar, Sulawesi Selatan",
        jarak_km: 4.5,
        gaji_raw: "Rp 4,3 Jt",
        gaji_rp: 4300000,
        pengalaman_raw: "3 tahun pengalaman",
        pengalaman_tahun: 3,
        tentang_saya:
          "Berpengalaman menangani pajak PPh 21/23, PPN e-Faktur, serta tutup buku bulanan.",
        pengalaman_kerja:
          "Finance & Tax Staff\nJan'23 - Okt'26\nPT Sinar Niaga Mandiri\nMenangani rekonsiliasi bank, laporan arus kas, dan pelaporan SPT masa.",
        tabel_pengalaman: "Finance & Tax Staff",
        pendidikan: "S1 Akuntansi\nUniversitas Hasanuddin",
        tabel_pendidikan: "S1 Akuntansi",
        skill_kriteria: "Accurate, Excel, Google Sheets, Rekonsiliasi, e-Faktur",
        skills_list: ["Accurate", "Excel", "Google Sheets", "Rekonsiliasi", "e-Faktur"],
        preferensi_kerja: "Makassar",
        sertifikat: "Brevet Pajak A & B, Sertifikasi Accurate",
        organisasi: "",
        informasi_tambahan: "Siap bergabung dalam 2 minggu.",
        profil_lengkap_raw: "",
        ai_summary:
          "Kandidat S1 Akuntansi Unhas dengan 3 tahun pengalaman langsung di Finance & Pajak menggunakan Accurate dan e-Faktur.",
        cv_file_path: null,
        tanggal_melamar: "2026-11-23",
        terakhir_aktif: "Aktif 1 hari lalu",
        applied_at: nowIso,
        created_by: adminId,
      },
      {
        job_id: financeJobId,
        external_key: null,
        dedup_hash: hashDedup("email:andi.rizky@example.com"),
        source_platform: "facebook",
        secondary_sources: [],
        stage: "new",
        shortlisted: false,
        nama: "Andi Rizky Ramadhan",
        email: "andi.rizky@example.com",
        phone: "6285299887766",
        usia: 24,
        gender: "Laki-laki",
        lokasi: "Gowa, Sulawesi Selatan",
        jarak_km: 9.2,
        gaji_raw: "Rp 3,8 Jt",
        gaji_rp: 3800000,
        pengalaman_raw: "1 tahun 6 bulan pengalaman",
        pengalaman_tahun: 1.5,
        tentang_saya: "Teliti, terbiasa menggunakan Accurate dan Google Sheets.",
        pengalaman_kerja:
          "Junior Accounting\nMei'25 - Nov'26\nCV Karya Sejahtera\nMembantu input jurnal harian dan rekonsiliasi piutang.",
        tabel_pengalaman: "Junior Accounting",
        pendidikan: "S1 Manajemen Keuangan\nUniversitas Muslim Indonesia",
        tabel_pendidikan: "S1 Manajemen Keuangan",
        skill_kriteria: "Accurate, Google Sheets, Excel, Piutang",
        skills_list: ["Accurate", "Google Sheets", "Excel", "Piutang"],
        preferensi_kerja: "Makassar, Gowa",
        sertifikat: "",
        organisasi: "",
        informasi_tambahan:
          "Software akuntansi: Accurate\nPengalaman bidang Finance: 1.5 tahun",
        profil_lengkap_raw: "",
        ai_summary: "",
        cv_file_path: null,
        tanggal_melamar: "2026-11-23",
        terakhir_aktif: "Baru saja melamar",
        applied_at: nowIso,
        created_by: adminId,
      },
      {
        job_id: financeJobId,
        external_key: null,
        dedup_hash: hashDedup("email:kevin.wijaya@example.com"),
        source_platform: "whatsapp",
        secondary_sources: [],
        stage: "new",
        shortlisted: false,
        nama: "Kevin Wijaya",
        email: "kevin.wijaya@example.com",
        phone: "6281177665544",
        usia: 28,
        gender: "Laki-laki",
        lokasi: "Makassar, Sulawesi Selatan",
        jarak_km: 6.1,
        gaji_raw: "Rp 6,5 Jt",
        gaji_rp: 6500000,
        pengalaman_raw: "2 tahun pengalaman",
        pengalaman_tahun: 2,
        tentang_saya: "Berpengalaman sebagai staff administrasi dan kasir di beberapa perusahaan.",
        pengalaman_kerja:
          "Staff Finance\nJan'26 - Apr'26\nPT Maju Cepat\n\nAdmin Keuangan\nAgt'25 - Des'25\nPT Nusantara Jaya\n\nKasir\nFeb'25 - Jun'25\nCV Harapan Baru",
        tabel_pengalaman: "Staff Finance",
        pendidikan: "S1 Ekonomi\nUniversitas Negeri Makassar",
        tabel_pendidikan: "S1 Ekonomi",
        skill_kriteria: "Excel, Zahir, Kasir",
        skills_list: ["Excel", "Zahir", "Kasir"],
        preferensi_kerja: "Makassar",
        sertifikat: "",
        organisasi: "",
        informasi_tambahan: "Ekspektasi gaji Rp 6.500.000",
        profil_lengkap_raw: "",
        ai_summary:
          "Kandidat memiliki 3 riwayat kerja dengan durasi singkat (3 sampai 5 bulan) dan ekspektasi gaji di atas anggaran posisi.",
        cv_file_path: null,
        tanggal_melamar: "2026-11-24",
        terakhir_aktif: "Aktif 2 hari lalu",
        applied_at: nowIso,
        created_by: adminId,
      },
      {
        job_id: financeJobId,
        external_key: null,
        dedup_hash: hashDedup("email:dinda.lestari@example.com"),
        source_platform: "email",
        secondary_sources: [],
        stage: "new",
        shortlisted: false,
        nama: "Dinda Lestari",
        email: "dinda.lestari@example.com",
        phone: "6282133445566",
        usia: 23,
        gender: "Perempuan",
        lokasi: "Makassar, Sulawesi Selatan",
        jarak_km: 2.8,
        gaji_raw: "Rp 3,5 Jt",
        gaji_rp: 3500000,
        pengalaman_raw: "1 tahun pengalaman",
        pengalaman_tahun: 1,
        tentang_saya: "Fresh graduate berpengalaman magang dan junior accounting.",
        pengalaman_kerja:
          "Accounting Intern\nJan'25 - Jun'25\nPT Semen Tonasa · Magang\nMembantu arsip faktur dan rekonsiliasi data vendor.",
        tabel_pengalaman: "Accounting Intern",
        pendidikan: "S1 Akuntansi\nUniversitas Hasanuddin",
        tabel_pendidikan: "S1 Akuntansi",
        skill_kriteria: "Excel, Accurate, Buku besar",
        skills_list: ["Excel", "Accurate", "Buku besar"],
        preferensi_kerja: "Makassar",
        sertifikat: "Pelatihan Accurate Online",
        organisasi: "",
        informasi_tambahan: "kurang dari 1 tahun pengalaman penuh waktu",
        profil_lengkap_raw: "",
        ai_summary: "",
        cv_file_path: null,
        tanggal_melamar: "2026-11-24",
        terakhir_aktif: "Aktif hari ini",
        applied_at: nowIso,
        created_by: adminId,
      },
      {
        job_id: financeJobId,
        external_key: null,
        dedup_hash: hashDedup("email:fajar.nugroho@example.com"),
        source_platform: "apply_link",
        secondary_sources: [],
        stage: "rejected",
        shortlisted: false,
        nama: "Fajar Nugroho",
        email: "fajar.nugroho@example.com",
        phone: "6281988776655",
        usia: 27,
        gender: "Laki-laki",
        lokasi: "Maros, Sulawesi Selatan",
        jarak_km: 28,
        gaji_raw: "Rp 5 Jt",
        gaji_rp: 5000000,
        pengalaman_raw: "2 tahun pengalaman",
        pengalaman_tahun: 2,
        tentang_saya: "Kurir dan logistik lapangan yang ingin beralih ke bidang administrasi.",
        pengalaman_kerja: "Kurir Lapangan\nJan'24 - Jan'26\nPT BCA FINANCE",
        tabel_pengalaman: "Kurir Lapangan di PT BCA FINANCE",
        pendidikan: "S1 Teknik Informatika\nSTMIK Makassar",
        tabel_pendidikan: "S1 Teknik Informatika",
        skill_kriteria: "Microsoft Word, Mengemudi",
        skills_list: ["Microsoft Word", "Mengemudi"],
        preferensi_kerja: "Maros",
        sertifikat: "",
        organisasi: "",
        informasi_tambahan: "",
        profil_lengkap_raw: "",
        ai_summary: "",
        cv_file_path: null,
        tanggal_melamar: "2026-11-21",
        terakhir_aktif: "Aktif 4 hari lalu",
        applied_at: nowIso,
        created_by: adminId,
      },
    ];

    if (adminOpJobId) {
      sampleCandidates.push({
        job_id: adminOpJobId,
        external_key: null,
        dedup_hash: repeatHash,
        source_platform: "glints",
        secondary_sources: [],
        stage: "rejected",
        shortlisted: false,
        nama: "Nadia Putri Pratama",
        email: "nadia.putri@example.com",
        phone: "6281244556677",
        usia: 26,
        gender: "Perempuan",
        lokasi: "Makassar, Sulawesi Selatan",
        jarak_km: 4.5,
        gaji_raw: "Rp 4,3 Jt",
        gaji_rp: 4300000,
        pengalaman_raw: "3 tahun pengalaman",
        pengalaman_tahun: 3,
        tentang_saya: "Berpengalaman administrasi dan keuangan.",
        pengalaman_kerja: "Finance & Tax Staff\nJan'23 - Okt'26\nPT Sinar Niaga Mandiri",
        tabel_pengalaman: "Finance & Tax Staff",
        pendidikan: "S1 Akuntansi\nUniversitas Hasanuddin",
        tabel_pendidikan: "S1 Akuntansi",
        skill_kriteria: "Excel, Google Sheets, Accurate",
        skills_list: ["Excel", "Google Sheets", "Accurate"],
        preferensi_kerja: "Makassar",
        sertifikat: "",
        organisasi: "",
        informasi_tambahan: "",
        profil_lengkap_raw: "",
        ai_summary: "",
        cv_file_path: null,
        tanggal_melamar: "2026-10-12",
        terakhir_aktif: "Aktif 1 hari lalu",
        applied_at: nowIso,
        created_by: adminId,
      });
    }

    await admin.from("candidates").insert(sampleCandidates);
  }

  console.log("Demo accounts and sample data are ready.");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
