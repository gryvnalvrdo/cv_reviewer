import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deterministicFallbackFromText,
  isSuspiciousCandidateName,
} from "../ai-cv-parser";
import { resolveCleanEducationField } from "../format";
import {
  cleanAboutText,
  computeTotalTimelineDurationLabel,
  extractLatestEducationSummary,
  localizeScrapedTerms,
  parseDescriptionLines,
  parseHrQaItems,
  parseSkillChips,
  parseTimelineEntries,
  parseWorkPreferences,
  splitEmbeddedExperienceFromEducation,
  untangleCandidateSections,
} from "../profile-sections";

describe("profile sections parser", () => {
  it("parses work experience timeline with periods, durations, badges, and current flag", () => {
    const raw = `
Finance, Accounting & Tax
Des'25 - Agt'26 · 8 bln
PT. MAHADAYA MITRA UTAMA
• Mengelola transaksi keuangan melalui Kledo dan Excel.

Admin Finance
Feb'21 - Apr'25 · 4 thn 2 bln
Pt Adhi Prima Mandiri Persada
1. Teliti, jujur, komunikatif, mampu bekerja mandiri
atau dalam tim, serta berorientasi deadline

Staff Administrasi
Okt'20 - Feb'21
Konsultan Pajak · Magang

Akuntan
Jul'25 - Sekarang
PT Maju Jaya
`;

    const entries = parseTimelineEntries(raw);
    assert.equal(entries.length, 4);

    assert.equal(entries[0].title, "Finance, Accounting & Tax");
    assert.equal(entries[0].period, "Des'25 s.d. Agt'26");
    assert.equal(entries[0].duration, "8 bln");
    assert.equal(entries[0].isCurrent, false);
    assert.equal(entries[0].subtitle, "PT. MAHADAYA MITRA UTAMA");

    assert.equal(entries[1].title, "Admin Finance");
    assert.equal(entries[1].duration, "4 thn 2 bln");
    const desc1 = parseDescriptionLines(entries[1].descriptionLines);
    assert.equal(desc1.length, 1);
    assert.equal(desc1[0].type, "numbered");
    if (desc1[0].type === "numbered") {
      assert.equal(
        desc1[0].text,
        "Teliti, jujur, komunikatif, mampu bekerja mandiri atau dalam tim, serta berorientasi deadline"
      );
    }

    assert.equal(entries[2].title, "Staff Administrasi");
    assert.equal(entries[2].duration, "4 bln");
    assert.equal(entries[2].subtitle, "Konsultan Pajak");
    assert.equal(entries[2].badge, "Magang");

    assert.equal(entries[3].period, "Jul'25 s.d. Sekarang");
    assert.equal(entries[3].isCurrent, true);
  });

  it("parses certificates with single date or trailing dash and organization subheadings", () => {
    const certRaw = `
Sertifikat Penghargaan Mahasiswa Berprestasi
Sep'16
UNIVERSITAS ISLAM MAKASSAR
Nukti atau catatan formal.

Accurate Accounting
Mei'25 -
Pusat Pelatihan Pajak
`;
    const certs = parseTimelineEntries(certRaw);
    assert.equal(certs.length, 2);
    assert.equal(certs[0].title, "Sertifikat Penghargaan Mahasiswa Berprestasi");
    assert.equal(certs[0].period, "Sep'16");
    assert.equal(certs[0].subtitle, "UNIVERSITAS ISLAM MAKASSAR");
    assert.equal(certs[1].period, "Mei'25");
    assert.equal(certs[1].subtitle, "Pusat Pelatihan Pajak");

    const orgRaw = `
Himpunan Jurusan Administrasi Fiskal
Jul'18 - Sep'19 · 1 thn 2 bln
Sekretaris
1. Administrasi Umum:
° Pengelolaan Surat Masuk
`;
    const orgs = parseTimelineEntries(orgRaw);
    assert.equal(orgs.length, 1);
    assert.equal(orgs[0].title, "Himpunan Jurusan Administrasi Fiskal");
    assert.equal(orgs[0].subtitle, "Sekretaris");
    const blocks = parseDescriptionLines(orgs[0].descriptionLines);
    assert.deepEqual(blocks, [
      { type: "heading", text: "1. Administrasi Umum:" },
      { type: "bullet", text: "Pengelolaan Surat Masuk" },
    ]);
  });

  it("parses HR Q&A items, skill chips preserving parentheses, work preferences, and about text", () => {
    const qaRaw = `
Sebutkan aplikasi Microsoft Office yang Anda kuasai

Word
Excel

Berapa tahun pengalaman Anda?
2 tahun

Link Pendukung

Lihat
`;
    const qa = parseHrQaItems(qaRaw);
    assert.equal(qa.length, 2);
    assert.deepEqual(qa[0], {
      question: "Sebutkan aplikasi Microsoft Office yang Anda kuasai",
      answers: ["Word", "Excel"],
    });
    assert.deepEqual(qa[1], {
      question: "Berapa tahun pengalaman Anda?",
      answers: ["2 tahun"],
    });

    const skills = parseSkillChips(
      "Excel tingkat lanjut (VLOOKUP, pivot table), Microsoft Word, Accurate, Microsoft Word, Selengkapnya",
      ["Accurate", "Pajak"]
    );
    assert.deepEqual(skills, [
      "Excel tingkat lanjut (VLOOKUP, pivot table)",
      "Microsoft Word",
      "Accurate",
      "Pajak",
    ]);

    const prefs = parseWorkPreferences(`
Minat
Akuntan
Selengkapnya
Preferensi Lokasi Kerja
Makassar, Sulawesi Selatan
`);
    assert.deepEqual(prefs, [
      { label: "Minat", items: ["Akuntan"] },
      {
        label: "Preferensi Lokasi Kerja",
        items: ["Makassar, Sulawesi Selatan"],
      },
    ]);

    const about = cleanAboutText(`
Lulusan S1 Akuntansi yang teliti.

Portofolio/Situs Web

Lihat
`);
    assert.equal(about, "Lulusan S1 Akuntansi yang teliti.");
  });

  it("falls back to empty timeline when text has no date lines", () => {
    assert.deepEqual(parseTimelineEntries("Rp 4 jt"), []);
  });

  it("parses hyphen bullets with or without leading space without breaking negative numbers", () => {
    const blocks = parseDescriptionLines([
      "-Membantu proses administrasi dan pengarsipan dokumen nasabah",
      "- Melayani nasabah dalam transaksi sederhana di bawah supervisi",
      "-Menginput data ke sistem perbankan",
      "-5% selisih rekonsiliasi berhasil ditekan",
    ]);

    assert.deepEqual(blocks, [
      {
        type: "bullet",
        text: "Membantu proses administrasi dan pengarsipan dokumen nasabah",
      },
      {
        type: "bullet",
        text: "Melayani nasabah dalam transaksi sederhana di bawah supervisi",
      },
      {
        type: "bullet",
        text: "Menginput data ke sistem perbankan",
      },
      {
        type: "paragraph",
        text: "-5% selisih rekonsiliasi berhasil ditekan",
      },
    ]);
  });

  it("localizes English scraped metadata, headings, and detects English profile prose", () => {
    assert.equal(
      localizeScrapedTerms("Bachelor in Accounting · Active 2 days ago · Male"),
      "S1 bidang Accounting · Aktif 2 hari lalu · Laki-laki"
    );
    assert.equal(
      localizeScrapedTerms("Master of Finance · Full-time · Intern · Just now"),
      "S2 Finance · Penuh Waktu · Magang · Baru saja"
    );

    const timeline = parseTimelineEntries(`
Finance Staff
May'24 - Present · 1 yr 2 mos
PT Maju Jaya · Intern
-Prepared monthly financial reports
`);
    assert.equal(timeline.length, 1);
    assert.equal(timeline[0].period, "Mei'24 s.d. Sekarang");
    assert.equal(timeline[0].duration, "1 thn 2 bln");
    assert.equal(timeline[0].isCurrent, true);
    assert.equal(timeline[0].badge, "Magang");

    const prefs = parseWorkPreferences(`
Interests
Accounting
Expected Salary
Rp 5.000.000
Job Type
Full-time
Availability
Immediately
`);
    assert.deepEqual(prefs, [
      { label: "Minat", items: ["Accounting"] },
      { label: "Ekspektasi Gaji", items: ["Rp 5.000.000"] },
      { label: "Tipe Pekerjaan", items: ["Penuh Waktu"] },
      { label: "Ketersediaan", items: ["Immediately"] },
    ]);
  });

  it("recovers polluted Glints education text from raw profile or table fallback", () => {
    const recovered = resolveCleanEducationField({
      pendidikan:
        "Dengan target penjualan\nLayanan Konsumen\nLayanan Keuangan\nMicrosoft Excel",
      tabel_pendidikan: "S1 di bidang Forestry\nUniversitas Hasanuddin",
      profil_lengkap_raw:
        "Pengalaman Kerja\nStaff\n\nPendidikan\n\nS1 di bidang Kehutanan\nOkt'06 - Jan'10\nUniversitas Hasanuddin\n\nSkill & Kriteria\n\nPendidikan\nDengan target penjualan",
    });
    assert.match(recovered, /S1 di bidang Kehutanan/);
    assert.match(recovered, /Universitas Hasanuddin/);

    const fallback = resolveCleanEducationField({
      pendidikan:
        "Dengan target penjualan\nLayanan Pelanggan\nMicrosoft Excel\nKerja Tim",
      tabel_pendidikan: "S1 di bidang Akuntansi\nUIN Alauddin Makassar",
      profil_lengkap_raw: "",
    });
    assert.equal(fallback, "S1 di bidang Akuntansi\nUIN Alauddin Makassar");

    const normal = resolveCleanEducationField({
      pendidikan: "S1 Akuntansi\nUniversitas Hasanuddin\n2018 - 2022",
      tabel_pendidikan: "S1 di bidang Accounting",
      profil_lengkap_raw: "",
    });
    assert.equal(normal, "S1 Akuntansi\nUniversitas Hasanuddin\n2018 - 2022");
  });

  it("extracts intro bio without leaking PENGALAMAN KERJA into tentang_saya or slicing mid-word", () => {
    const rawCv = `
SYAHRUL RAMADHAN
Kota Makassar · +62 812-3456-7890 · syahrul@example.com
linkedin.com/in/syahrul-ramadhan | github.com/syahrul

Mahasiswa Informatika yang memiliki pengalaman dalam pengembangan backend,
aplikasi web, serta pengelolaan infrastruktur dan deployment aplikasi.
Menguasai dasar pengembangan REST API menggunakan Golang, pengelolaan database PostgreSQL dan MySQL.

PENGALAMAN KERJA
PT Kota Cloud Indonesia - Kota Makassar
Backend Engineer
Mei 2025 - Mei 2026
Bertanggung jawab dalam pengembangan layanan backend berbasis Golang dan perancangan REST API.

PLN UP3 Makassar Selatan
Administrasi Konstruksi
Oktober 2025 - Desember 2025
Melaksanakan kegiatan administrasi proyek dan pelaporan lapangan.
`;

    const parsed = deterministicFallbackFromText(rawCv, "CV_Syahrul.pdf");
    assert.equal(parsed.nama, "SYAHRUL RAMADHAN");
    assert.match(parsed.tentang_saya, /pengembangan backend/i);
    assert.match(parsed.tentang_saya, /PostgreSQL dan MySQL/i);
    assert.doesNotMatch(parsed.tentang_saya, /PENGALAMAN KERJA/i);
    assert.doesNotMatch(parsed.tentang_saya, /PT Kota Cloud/i);
    assert.doesNotMatch(parsed.tentang_saya, /Backend Engineer/i);
    assert.match(parsed.pengalaman_kerja, /PT Kota Cloud Indonesia/i);
  });

  it("handles two-column PDFs with kerned headings, false gender phrases, and PENGALAMAN KERJA/MAGANG", () => {
    const weirdPdfText = `
LANGUAGS E
Bahasa Indonesia (Aktif)
Bahasa Inggris (Pasif)

NURUL HIKMAH
Makassar · 0812-3456-7890 · nurul.hikmah@example.com
Lulusan S1 Psikologi Universitas Negeri Makassar dengan pengalaman magang dan kerja di bidang administrasi dan HRD.

PENGALAMAN ORGANISASI
Unit Pelaksana Teknis Daerah Perlindungan Perempuan dan Anak- Makassar Feb 2024 - Jul 2024
Anggota Divisi Pendampingan

PENDIDIKAN
UNIVERSITAS NEGERI MAKASSAR Aug 2021- Dec 2025
Program Studi Psikologi | IPK 3.45/4.00
Mata Kuliah Relevan: Metode Wawancara, Metode Observasi, Psikologi Industri dan Organisasi, Pengukuran Kepribadian Proyektif, Analisis Jabatan, Psikologi Konseling dan Psikologi Konsumen

PENGALAMAN KERJA/MAGANG
PT MAHAMERU MITRA MAKMUR- Makassar Jul 2026 - Sept 2026
Admin
Menginput 100+ data suplai depo berdasarkan dokumen administrasi yang tersedia.
Menginput 50+ data suplai kontainer setiap bulan ke dalam sistem.
Memverifikasi data Purchase Order (PO) melalui email dan sistem pelanggan, termasuk Indomaret,
Hero,
Alfamidi, Alfamart, Lotte Mart, dan Lotte Shopping.

PT Trans Kalla Makassar Aug 2025 - Sep 2025
Internship Department HR dan GA
Melakukan screening 200+ CV kandidat berdasarkan kualifikasi dan persyaratan posisi yang dilamar.
Melaksanakan tes psikologi terhadap 50+ kandidat dalam proses rekrutmen dan seleksi karyawan.
`;

    const parsed = deterministicFallbackFromText(weirdPdfText, "CV_Nurul.pdf");
    assert.equal(parsed.nama, "NURUL HIKMAH");
    assert.equal(parsed.gender, "");
    assert.equal(parsed.lokasi, "Makassar");
    assert.match(parsed.pendidikan, /UNIVERSITAS NEGERI MAKASSAR/i);
    assert.match(parsed.pendidikan, /IPK 3\.45\/4\.00/);
    assert.doesNotMatch(parsed.pendidikan, /PENGALAMAN KERJA/i);
    assert.doesNotMatch(parsed.pendidikan, /PT MAHAMERU/i);
    assert.match(parsed.pengalaman_kerja, /PT MAHAMERU MITRA MAKMUR/i);
    assert.match(parsed.pengalaman_kerja, /PT Trans Kalla Makassar/i);
    assert.match(parsed.organisasi, /Perlindungan Perempuan dan Anak/i);
    assert.doesNotMatch(parsed.pengalaman_raw, /0\.\d+ thn/);
  });

  it("untangles embedded experience from polluted education and parses trailing-date PDF work & education cards", () => {
    const legacyPollutedEdu = `
UNIVERSITAS NEGERI MAKASSAR Aug 2021- Dec 2025
Program Studi Psikologi | IPK 3.45/4.00
Mata Kuliah Relevan: Metode Wawancara, Metode Observasi, Psikologi Industri dan Organisasi
PENGALAMAN KERJA/MAGANG
PT MAHAMERU MITRA MAKMUR- Makassar Jul 2026 - Sept 2026
Admin
Menginput 100+ data suplai depo berdasarkan dokumen administrasi yang tersedia.
Memverifikasi data Purchase Order (PO) melalui email dan sistem pelanggan, termasuk Indomaret,
Hero,
Alfamidi, Alfamart, Lotte Mart, dan Lotte Shopping.
PT Trans Kalla Makassar Aug 2025 - Sep 2025
Internship Department HR dan GA
Melakukan screening 200+ CV kandidat berdasarkan kualifikasi posisi.
Melaksanakan tes psikologi terhadap 50+ kandidat dalam proses seleksi.
`;

    const split = splitEmbeddedExperienceFromEducation(
      legacyPollutedEdu,
      "Unit Pelaksana Teknis Daerah Perlindungan Perempuan dan Anak- Makassar Feb 2024 - Jul 2024"
    );
    assert.equal(split.wasUntangled, true);
    assert.doesNotMatch(split.education, /PT MAHAMERU/i);
    assert.match(split.experience, /PT MAHAMERU MITRA MAKMUR/i);
    assert.match(split.experience, /PT Trans Kalla Makassar/i);

    const eduEntries = parseTimelineEntries(split.education, { mode: "education" });
    assert.equal(eduEntries.length, 1);
    assert.equal(eduEntries[0].title, "Program Studi Psikologi");
    assert.equal(eduEntries[0].subtitle, "UNIVERSITAS NEGERI MAKASSAR");
    assert.equal(eduEntries[0].period, "Agt 2021 s.d. Des 2025");
    assert.equal(eduEntries[0].duration, "4 thn 4 bln");
    assert.equal(eduEntries[0].metaBadge, "IPK 3.45/4.00");

    const eduBlocks = parseDescriptionLines(eduEntries[0].descriptionLines);
    assert.deepEqual(eduBlocks, [
      {
        type: "tags",
        label: "Mata Kuliah Relevan",
        items: [
          "Metode Wawancara",
          "Metode Observasi",
          "Psikologi Industri dan Organisasi",
        ],
      },
    ]);

    const workEntries = parseTimelineEntries(split.experience, { mode: "work" });
    assert.equal(workEntries.length, 3);
    assert.equal(workEntries[1].title, "Admin");
    assert.equal(workEntries[1].subtitle, "PT MAHAMERU MITRA MAKMUR · Makassar");
    assert.equal(workEntries[1].period, "Jul 2026 s.d. Sep 2026");
    assert.equal(workEntries[1].duration, "2 bln");

    const workBlocks1 = parseDescriptionLines(workEntries[1].descriptionLines, {
      promoteActionBullets: true,
    });
    assert.equal(workBlocks1.length, 2);
    assert.equal(workBlocks1[0].type, "bullet");
    assert.equal(workBlocks1[1].type, "bullet");
    if (workBlocks1[1].type === "bullet") {
      assert.match(
        workBlocks1[1].text,
        /termasuk Indomaret, Hero, Alfamidi, Alfamart, Lotte Mart, dan Lotte Shopping\.$/
      );
    }

    assert.equal(workEntries[2].title, "Magang Department HR dan GA");
    assert.equal(workEntries[2].subtitle, "PT Trans Kalla Makassar");
    assert.equal(workEntries[2].badge, "Magang");
    assert.equal(workEntries[2].duration, "1 bln");
    assert.equal(
      computeTotalTimelineDurationLabel(workEntries),
      "8 bln pengalaman"
    );
  });

  it("flags kerned headings and boilerplate words as suspicious candidate names", () => {
    assert.equal(isSuspiciousCandidateName("LANGUAGS E"), true);
    assert.equal(isSuspiciousCandidateName("L A N G U A G E S"), true);
    assert.equal(isSuspiciousCandidateName("SKILLS"), true);
    assert.equal(isSuspiciousCandidateName("CONTACT"), true);
    assert.equal(isSuspiciousCandidateName("CURRICULUM VITAE"), true);
    assert.equal(isSuspiciousCandidateName("Pelamar Tanpa Nama"), true);

    assert.equal(isSuspiciousCandidateName("Aisyah Putri"), false);
    assert.equal(isSuspiciousCandidateName("SYAHRUL RAMADHAN"), false);
    assert.equal(isSuspiciousCandidateName("Muhammad A. Pratama"), false);
    assert.equal(isSuspiciousCandidateName("St Alfaysa Maharani Adeilla"), false);
  });

  it("extracts full latest education summary without ellipsis across Glints, Drop CV, and multi-degree entries", () => {
    const glintsLong = extractLatestEducationSummary({
      pendidikan:
        "S1 di bidang Elementary School Teacher Education (PGSD)\nAgt 2019 - Jul 2023\nUniversitas Negeri Makassar\nIPK 3.78/4.00",
      tabel_pendidikan: "S1 di bidang Elementary School Teacher Education...",
      pengalaman_kerja: "",
      tabel_pengalaman: "",
      sertifikat: "",
      organisasi: "",
      tentang_saya: "",
      profil_lengkap_raw: "",
    });
    assert.equal(
      glintsLong.primary,
      "S1 di bidang Elementary School Teacher Education (PGSD)"
    );
    assert.equal(
      glintsLong.secondary,
      "Universitas Negeri Makassar · Agt 2019 s.d. Jul 2023 · IPK 3.78/4.00"
    );

    const chronological = extractLatestEducationSummary({
      pendidikan: [
        "SMA Negeri 1 Makassar",
        "Jul 2015 - Mei 2018",
        "",
        "Universitas Hasanuddin",
        "Agt 2018 - Jul 2022",
        "S1 Akuntansi · IPK 3.65/4.00",
      ].join("\n"),
      tabel_pendidikan: "",
      pengalaman_kerja: "",
      tabel_pengalaman: "",
      sertifikat: "",
      organisasi: "",
      tentang_saya: "",
      profil_lengkap_raw: "",
    });
    assert.equal(chronological.primary, "S1 Akuntansi");
    assert.equal(
      chronological.secondary,
      "Universitas Hasanuddin · Agt 2018 s.d. Jul 2022 · IPK 3.65/4.00"
    );

    const dropCvSwapped = extractLatestEducationSummary({
      pendidikan:
        "Universitas Islam Negeri Walisongo - Semarang, Indonesia\nS1 Hukum Ekonomi Syariah",
      tabel_pendidikan: "",
      pengalaman_kerja: "",
      tabel_pengalaman: "",
      sertifikat: "",
      organisasi: "",
      tentang_saya: "",
      profil_lengkap_raw: "",
    });
    assert.equal(dropCvSwapped.primary, "S1 Hukum Ekonomi Syariah");
    assert.equal(
      dropCvSwapped.secondary,
      "Universitas Islam Negeri Walisongo · Semarang, Indonesia"
    );
  });

  it("untangles misplaced education, work, certificates, and organizations across sections and avoids fresh-grad CV leakage", () => {
    const untangled = untangleCandidateSections({
      pendidikan:
        "PT Indomarco Prismatama\nJabatan: Staff Gudang\nUniversitas Hasanuddin\nS1 Manajemen",
      tabel_pendidikan: "",
      pengalaman_kerja: [
        "Universitas Islam Negeri Walisongo - Semarang, Indonesia",
        "2019 - 2023",
        "",
        "Admin Pajak",
        "Jan'24 - Des'24",
        "PT Maju Bersama",
        "",
        "SERTIFIKAT",
        "Brevet Pajak A & B",
        "2024",
        "",
        "ORGANISASI",
        "Himpunan Mahasiswa Akuntansi",
        "2021 - 2022",
      ].join("\n"),
      tabel_pengalaman: "",
      sertifikat: "",
      organisasi: "",
      tentang_saya: "",
      profil_lengkap_raw: "",
    });

    assert.match(untangled.education, /Universitas Hasanuddin/i);
    assert.match(untangled.education, /Walisongo/i);
    assert.doesNotMatch(untangled.experience, /Walisongo/i);
    assert.match(untangled.experience, /Admin Pajak/i);
    assert.match(untangled.experience, /PT Indomarco/i);
    assert.match(untangled.certificates, /Brevet Pajak A & B/i);
    assert.match(untangled.organizations, /Himpunan Mahasiswa Akuntansi/i);

    const freshGradCv = `
ARI NUR WICAKSONO
Semarang · 0812-3456-7890 · ari@example.com

PENDIDIKAN
Universitas Islam Negeri Walisongo - Semarang, Indonesia
2019 - 2023
S1 Hukum Ekonomi Syariah
`;
    const parsedFreshGrad = deterministicFallbackFromText(
      freshGradCv,
      "CV_Ari.pdf"
    );
    assert.equal(parsedFreshGrad.pengalaman_kerja, "");
    assert.match(parsedFreshGrad.pendidikan, /Walisongo/i);
  });
});
