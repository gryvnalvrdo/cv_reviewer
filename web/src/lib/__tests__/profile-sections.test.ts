import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cleanAboutText,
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
});
