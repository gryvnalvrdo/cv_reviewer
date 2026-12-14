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
  normalizeIncomingCandidate,
  normalizePhone,
  parseExperienceYears,
  parseSalaryRp,
  validateFileMagicBytes,
} from "../normalize";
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
import { getVisibleTalentTags } from "../blacklist";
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

  it("respects weight 0 without falling back to default weights", () => {
    const crit = mergeCriteria({
      skill_keywords: ["Excel"],
      max_salary_rp: 5_000_000,
      weights: {
        skill: 0,
        salary: 20,
      },
    });
    const noSkillWithinBudget = makeCandidate({
      skill_kriteria: "",
      skills_list: [],
      gaji_rp: 4_000_000,
    });
    const ev = evaluateCandidate(noSkillWithinBudget, crit);
    assert.equal(ev.maxPoints, 20);
    assert.equal(ev.score, 100);
  });

  it("does not award full points when active salary, age, gender, or distance is missing from CV", () => {
    const crit = mergeCriteria({
      max_salary_rp: 5_000_000,
      min_age: 22,
      max_age: 35,
      gender: "Perempuan",
      max_distance_km: 15,
      required_criteria: ["salary", "age", "gender", "location"],
    });
    const incomplete = makeCandidate({
      gaji_rp: 0,
      gaji_raw: "",
      usia: 0,
      gender: "",
      jarak_km: null,
      lokasi: "",
    });
    const ev = evaluateCandidate(incomplete, crit);
    assert.equal(ev.score, 0);
    assert.equal(ev.allPassed, false);
    assert.equal(ev.knockoutFailed, true);
  });

  it("hides all internal __* tags including __reviewed from visible talent tags", () => {
    const tags = ["Prioritas", "__blacklist", "__reviewed"];
    assert.deepEqual(getVisibleTalentTags(tags), ["Prioritas"]);
  });
});

describe("normalization & security", () => {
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

  it("routes leaked education out of experience during incoming candidate normalization", () => {
    const normalized = normalizeIncomingCandidate(
      {
        nama: "Ari Nur Wicaksono",
        pendidikan: "Universitas Islam Negeri Walisongo - Semarang, Indonesia\nS1 Hukum Ekonomi Syariah",
        pengalaman_kerja:
          "Universitas Islam Negeri Walisongo - Semarang, Indonesia\n2019 - 2023\n\nAdmin Keuangan\nJan'24 - Des'24\nPT Nusantara",
      },
      "job-1",
      "apply_link"
    );
    assert.doesNotMatch(normalized.pengalaman_kerja, /Walisongo/i);
    assert.match(normalized.pengalaman_kerja, /Admin Keuangan/i);
    assert.match(normalized.pendidikan, /Walisongo/i);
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

  it("still detects school education level when school line sits below pasted work paragraphs", () => {
    const crit = mergeCriteria({
      min_education_level: "SMA",
      weights: { edu: 30 },
    });
    const cand = makeCandidate({
      pendidikan: [
        "Memiliki pengalaman kerja sebagai Pimpinan Shift.",
        "PT Indomarco Prismatama (Indomaret)",
        "Jabatan: Pimpinan Shift (Jr Leader)",
        "Masa Kerja: 1 Tahun 4 Bulan",
        "Mengawasi operasional toko setiap hari.",
        "Mengatur dan membagi tugas kepada karyawan.",
        "SMA NEGERI 1 KOTA TERNATE 2022/2026",
      ].join("\n"),
      tabel_pendidikan: "",
    });
    const ev = evaluateCandidate(cand, crit);
    assert.equal(ev.score, 100);
    assert.equal(ev.allPassed, true);
  });

  it("respects custom score thresholds in rankAndFilterCandidates", () => {
    const crit = mergeCriteria({
      min_education_level: "S1",
      skill_keywords: ["Excel"],
      weights: { edu: 70, skill: 30 },
    });
    const cand70 = makeCandidate({
      id: "cand-70",
      pendidikan: "S1 Akuntansi",
      skill_kriteria: "",
      skills_list: [],
    });
    const customRes = rankAndFilterCandidates([cand70], crit, {
      viewMode: "weighted70",
      scoreThresholds: { strong: 70, medium: 50 },
    });
    assert.equal(customRes.passedWeightedCount, 1);
    assert.equal(customRes.filtered.length, 1);

    const strictRes = rankAndFilterCandidates([cand70], crit, {
      viewMode: "weighted70",
      scoreThresholds: { strong: 80, medium: 50 },
    });
    assert.equal(strictRes.passedWeightedCount, 0);
    assert.equal(strictRes.filtered.length, 0);
  });

  it("uses dedicated HMAC secrets and fails closed in production if missing", () => {
    const env = process.env as Record<string, string | undefined>;
    const prevNodeEnv = env.NODE_ENV;
    const prevPhase = env.NEXT_PHASE;
    const prevApplySecret = env.APPLY_LINK_SECRET;
    const prevShareSecret = env.SHARE_TOKEN_SECRET;
    const prevServiceRole = env.SUPABASE_SERVICE_ROLE_KEY;

    try {
      env.NODE_ENV = "production";
      delete env.NEXT_PHASE;
      env.APPLY_LINK_SECRET = "custom-apply-secret-test";
      env.SHARE_TOKEN_SECRET = "custom-share-secret-test";
      delete env.SUPABASE_SERVICE_ROLE_KEY;

      const code = derivePublicApplyCode("ae35455b-5928-4cfd-8503-ccabab8f0cd6");
      assert.match(code, /^[23456789abcdefghjkmnpqrstuvwxyz]{12}$/);
      const token = createShortlistShareToken({
        j: "ae35455b-5928-4cfd-8503-ccabab8f0cd6",
        ids: ["cand-1"],
        exp: Date.now() + 60_000,
        by: "Admin",
      });
      assert.equal(verifyShortlistShareToken(token).ok, true);

      delete env.APPLY_LINK_SECRET;
      delete env.SHARE_TOKEN_SECRET;
      assert.throws(
        () => derivePublicApplyCode("ae35455b-5928-4cfd-8503-ccabab8f0cd6"),
        /APPLY_LINK_SECRET/
      );
      assert.throws(
        () =>
          createShortlistShareToken({
            j: "ae35455b-5928-4cfd-8503-ccabab8f0cd6",
            ids: ["cand-1"],
            exp: Date.now() + 60_000,
            by: "Admin",
          }),
        /SHARE_TOKEN_SECRET/
      );
    } finally {
      env.NODE_ENV = prevNodeEnv;
      if (prevPhase !== undefined) env.NEXT_PHASE = prevPhase;
      else delete env.NEXT_PHASE;
      if (prevApplySecret !== undefined) env.APPLY_LINK_SECRET = prevApplySecret;
      else delete env.APPLY_LINK_SECRET;
      if (prevShareSecret !== undefined) env.SHARE_TOKEN_SECRET = prevShareSecret;
      else delete env.SHARE_TOKEN_SECRET;
      if (prevServiceRole !== undefined) env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
      else delete env.SUPABASE_SERVICE_ROLE_KEY;
    }
  });
});
