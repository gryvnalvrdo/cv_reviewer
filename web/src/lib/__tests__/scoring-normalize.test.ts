import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectWorkStatusAndType,
  evaluateCandidate,
  matchKeywordInText,
  rankAndFilterCandidates,
  stripCompanyNamesFromWork,
} from "../scoring";
import {
  computeDedupHash,
  normalizePhone,
  parseExperienceYears,
  parseSalaryRp,
  validateFileMagicBytes,
} from "../normalize";
import { detectCandidateRedFlags } from "../redflags";
import { mergeCriteria } from "../constants";
import {
  buildGoogleCalendarUrl,
  formatInterviewScheduleNote,
  parseInterviewScheduleNote,
} from "../interview-schedule";
import {
  buildPublicApplyPath,
} from "../apply-link";
import {
  derivePublicApplyCode,
  findJobByPublicApplyCode,
} from "../public-apply-code";
import {
  createShortlistShareToken,
  verifyShortlistShareToken,
} from "../share-token";
import type { CandidateRecord } from "../types";

function makeCandidate(overrides: Partial<CandidateRecord> = {}): CandidateRecord {
  return {
    id: "cand-1",
    job_id: "job-1",
    external_key: null,
    dedup_hash: "hash-1",
    source_platform: "glints",
    secondary_sources: [],
    stage: "new",
    shortlisted: false,
    nama: "Budi Santoso",
    email: "budi@example.com",
    phone: "6281234567890",
    usia: 26,
    gender: "Laki-laki",
    lokasi: "Makassar, Sulawesi Selatan",
    jarak_km: 5,
    gaji_raw: "Rp 4 Jt",
    gaji_rp: 4000000,
    pengalaman_raw: "2 tahun pengalaman",
    pengalaman_tahun: 2,
    tentang_saya: "",
    pengalaman_kerja: "Staff Akuntansi\nJan'24 - Sekarang\nPT Maju Jaya",
    tabel_pengalaman: "",
    pendidikan: "S1 di bidang Akuntansi\nUniversitas Hasanuddin",
    tabel_pendidikan: "S1 di bidang Akuntansi",
    skill_kriteria: "Accurate, Excel, Rekonsiliasi",
    skills_list: ["Accurate", "Excel", "Rekonsiliasi"],
    preferensi_kerja: "Makassar",
    sertifikat: "Brevet A & B",
    organisasi: "",
    informasi_tambahan: "",
    profil_lengkap_raw: "",
    ai_summary: "",
    cv_file_path: null,
    tanggal_melamar: "2026-11-24",
    terakhir_aktif: "Aktif hari ini",
    applied_at: "2026-11-24T00:00:00.000Z",
    ...overrides,
  };
}

describe("scoring parity", () => {
  it("enforces whole-word boundary for <=4 char keywords (ERP vs Perpajakan)", () => {
    assert.equal(
      matchKeywordInText("Menguasai Perpajakan dan berpengalaman", "ERP"),
      false
    );
    assert.equal(
      matchKeywordInText("Menguasai SAP / ERP dan Accurate", "ERP"),
      true
    );
  });

  it("matches Indonesian affixes for >=5 char keywords", () => {
    assert.equal(
      matchKeywordInText("Mengelola perpajakan perusahaan", "Pajak"),
      true
    );
    assert.equal(
      matchKeywordInText("Melakukan penjurnalan buku besar", "Jurnal"),
      true
    );
  });

  it("strips company names like PT BCA FINANCE before matching role keywords", () => {
    const cleaned = stripCompanyNamesFromWork(
      "Kurir Lapangan\nPT BCA FINANCE\nJan'23 - Des'24",
      "Driver di PT BCA FINANCE"
    );
    assert.equal(matchKeywordInText(cleaned, "Finance"), false);
  });

  it("calculates weighted score and orders tie-breakers accurately", () => {
    const crit = mergeCriteria({
      min_education_level: "S1",
      edu_keywords: ["Akuntansi"],
      location_keywords: ["Makassar"],
      skill_keywords: ["Accurate", "Excel"],
      skill_mode: "all",
      work_keywords: ["Akuntansi"],
    });

    const strong = makeCandidate({ id: "strong" });
    const weak = makeCandidate({
      id: "weak",
      pendidikan: "S1 Teknik Informatika",
      tabel_pendidikan: "S1 Teknik Informatika",
      pengalaman_kerja: "Staff IT\nPT BCA FINANCE",
      skill_kriteria: "Photoshop",
      skills_list: ["Photoshop"],
      sertifikat: "",
    });

    const evalStrong = evaluateCandidate(strong, crit);
    const evalWeak = evaluateCandidate(weak, crit);
    assert.equal(evalStrong.score, 100);
    assert.ok(evalWeak.score < 50);

    const ranked = rankAndFilterCandidates([weak, strong], crit, {
      viewMode: "all",
    });
    assert.equal(ranked.filtered[0].id, "strong");
  });

  it("evaluates required_criteria knockout status without breaking weighted scores", () => {
    const crit = mergeCriteria({
      location_keywords: ["Makassar"],
      skill_keywords: ["Excel"],
      required_criteria: ["location"],
    });

    const remoteCand = makeCandidate({
      id: "remote",
      lokasi: "Jakarta Selatan",
      preferensi_kerja: "Jakarta",
    });
    const localCand = makeCandidate({ id: "local" });

    const remoteEval = evaluateCandidate(remoteCand, crit);
    const localEval = evaluateCandidate(localCand, crit);

    assert.equal(remoteEval.knockoutFailed, true);
    assert.deepEqual(remoteEval.failedRequiredLabels, ["Lokasi"]);
    assert.equal(localEval.knockoutFailed, false);
    assert.deepEqual(localEval.failedRequiredLabels, []);
  });
});

describe("normalization, red-flags & security", () => {
  it("parses Indonesian salary, experience, and phone formats", () => {
    assert.equal(parseSalaryRp("Rp 4,5 jt"), 4500000);
    assert.equal(parseSalaryRp("Rp 4.500.000"), 4500000);
    assert.equal(parseExperienceYears("2 tahun 6 bulan pengalaman"), 2.5);
    assert.equal(normalizePhone("0812-3456-7890"), "6281234567890");
    assert.equal(normalizePhone("+62 0812-3456-7890"), "6281234567890");
  });

  it("produces stable dedup_hash prioritizing email > phone > name+city and avoids generic name collisions", () => {
    const h1 = computeDedupHash({ email: "Budi@Example.com", nama: "Budi" });
    const h2 = computeDedupHash({ email: "budi@example.com", nama: "Budi S" });
    assert.equal(h1, h2);

    const genericA = computeDedupHash({
      nama: "CV",
      uniqueFallback: "sha-file-a",
    });
    const genericB = computeDedupHash({
      nama: "Pelamar Tanpa Nama",
      uniqueFallback: "sha-file-b",
    });
    assert.notEqual(genericA, genericB);

    const sameEmailStillMerges = computeDedupHash({
      email: "budi@example.com",
      nama: "CV",
      uniqueFallback: "sha-file-c",
    });
    assert.equal(sameEmailStillMerges, h1);
  });

  it("validates PDF & DOCX magic bytes and rejects spoofed files", () => {
    const validPdf = Buffer.from("%PDF-1.7\n...");
    const spoofPdf = Buffer.from("<script>alert(1)</script>");
    const validDocx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      Buffer.from("word/document.xml"),
    ]);
    const spoofZipAsDocx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      Buffer.from("xl/workbook.xml"),
    ]);

    assert.equal(
      validateFileMagicBytes(validPdf, "application/pdf", "cv.pdf").ok,
      true
    );
    assert.equal(
      validateFileMagicBytes(spoofPdf, "application/pdf", "cv.pdf").ok,
      false
    );
    assert.equal(
      validateFileMagicBytes(
        validDocx,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "cv.docx"
      ).ok,
      true
    );
    assert.equal(
      validateFileMagicBytes(
        spoofZipAsDocx,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "palsu.docx"
      ).ok,
      false
    );
  });

  it("detects job_hopper, career_gap, and over_budget red flags", () => {
    const flagged = makeCandidate({
      gaji_raw: "Rp 6,5 Jt",
      gaji_rp: 6500000,
      pengalaman_kerja:
        "Staff\nJan'26 - Apr'26\nPT A\n\nAdmin\nJan'25 - Apr'25\nPT B\n\nKasir\nJan'23 - Apr'23\nPT C",
    });
    const wt = detectWorkStatusAndType(flagged);
    const flags = detectCandidateRedFlags(flagged, wt, 4500000);
    const codes = flags.map((f) => f.code);
    assert.ok(codes.includes("job_hopper"));
    assert.ok(codes.includes("career_gap"));
    assert.ok(codes.includes("over_budget"));
  });

  it("parses interview schedules, builds calendar URLs, and verifies shortlist share tokens", () => {
    const note = formatInterviewScheduleNote("2026-12-01", "10:30", "Google Meet");
    const parsed = parseInterviewScheduleNote(note);
    assert.ok(parsed);
    assert.equal(parsed.date, "2026-12-01");
    assert.equal(parsed.time, "10:30");
    assert.equal(parsed.location, "Google Meet");
    assert.equal(parsed.slotKey, "2026-12-01|10:30");

    const calUrl = buildGoogleCalendarUrl({
      candidateName: "Siti Rahma",
      jobTitle: "Finance & Accounting",
      date: "2026-12-01",
      time: "10:30",
      location: "Kantor Makassar",
    });
    assert.ok(calUrl.includes("calendar.google.com/calendar/render"));
    assert.ok(calUrl.includes("ctz=Asia%2FMakassar"));

    const token = createShortlistShareToken({
      j: "11111111-1111-1111-1111-111111111111",
      ids: ["22222222-2222-2222-2222-222222222222"],
      exp: Date.now() + 60_000,
      by: "Rina HR",
    });
    const ok = verifyShortlistShareToken(token);
    assert.equal(ok.ok, true);

    const tampered = verifyShortlistShareToken(`${token}x`);
    assert.equal(tampered.ok, false);

    const expiredToken = createShortlistShareToken({
      j: "11111111-1111-1111-1111-111111111111",
      ids: ["22222222-2222-2222-2222-222222222222"],
      exp: Date.now() - 1_000,
      by: "Rina HR",
    });
    const expired = verifyShortlistShareToken(expiredToken);
    assert.equal(expired.ok, false);
  });

  it("derives opaque public apply codes and rejects raw slugs", () => {
    const jobs = [
      { id: "ae35455b-5928-4cfd-8503-ccabab8f0cd6", slug: "finance" },
      { id: "2ecd14f6-16db-4ff2-b95a-6751de85bc40", slug: "support-lead" },
    ];
    const codeFin = derivePublicApplyCode(jobs[0].id);
    const codeSup = derivePublicApplyCode(jobs[1].id);

    assert.match(codeFin, /^[23456789abcdefghjkmnpqrstuvwxyz]{12}$/);
    assert.match(codeSup, /^[23456789abcdefghjkmnpqrstuvwxyz]{12}$/);
    assert.notEqual(codeFin, codeSup);
    assert.ok(!codeFin.includes("finance"));
    assert.ok(!codeSup.includes("support"));

    assert.equal(findJobByPublicApplyCode(jobs, codeSup)?.id, jobs[1].id);
    assert.equal(findJobByPublicApplyCode(jobs, "support-lead"), null);
    assert.equal(findJobByPublicApplyCode(jobs, "finance"), null);
    assert.equal(buildPublicApplyPath(codeSup), `/apply/${codeSup}`);
    assert.equal(
      buildPublicApplyPath(codeSup, "linkedin"),
      `/apply/${codeSup}?src=linkedin`
    );
  });
});
