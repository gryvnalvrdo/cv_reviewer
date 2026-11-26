import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deterministicFallbackFromText } from "../ai-cv-parser";
import { resolveCleanEducationField } from "../format";
import {
  cleanAboutText,
  hasEnglishProfileContent,
  localizeScrapedTerms,
  parseDescriptionLines,
  parseHrQaItems,
  parseSkillChips,
  parseTimelineEntries,
  parseWorkPreferences,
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

    assert.equal(
      hasEnglishProfileContent([
        "Prepared monthly financial statements and assisted the finance team with bank reconciliation.",
      ]),
      true
    );
    assert.equal(
      hasEnglishProfileContent([
        "Mengelola laporan keuangan harian menggunakan Microsoft Excel, SAP, dan Kledo.",
      ]),
      false
    );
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
});
