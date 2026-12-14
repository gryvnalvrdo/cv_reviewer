import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeRecruitmentAnalytics } from "../analytics";
import { mergeCriteria } from "../constants";
import {
  createShortlistShareToken,
  formatManagerFeedbackNote,
  parseManagerFeedbackNote,
  verifyShortlistShareToken,
} from "../share-token";
import type { CandidateRecord, JobRecord } from "../types";
import {
  normalizeWaSettings,
  renderShareShortlistWaMessage,
  renderWaTemplate,
} from "../wa-templates";
import { buildShortlistPrintHtml } from "../print-shortlist";
import {
  buildIcsContent,
  formatInterviewCancelledNote,
  formatInterviewConfirmationNote,
  isInterviewCancelledNote,
  parseInterviewConfirmationNote,
  parseInterviewScheduleNote,
} from "../interview-schedule";

function makeJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    slug: "finance-staff",
    title: "Finance Staff",
    department: "Finance",
    location: "Makassar",
    description: "",
    status: "active",
    criteria: {},
    screening_questions: [],
    created_by: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeCand(overrides: Partial<CandidateRecord> = {}): CandidateRecord {
  return {
    id: "cand-1",
    job_id: "11111111-1111-1111-1111-111111111111",
    external_key: null,
    dedup_hash: "h1",
    source_platform: "glints",
    secondary_sources: [],
    stage: "new",
    shortlisted: false,
    nama: "Budi Santoso",
    email: "",
    phone: "6281234567890",
    usia: 25,
    gender: "Laki-laki",
    lokasi: "Makassar",
    jarak_km: 5,
    gaji_raw: "Rp 5 jt",
    gaji_rp: 5_000_000,
    pengalaman_raw: "3 tahun pengalaman",
    pengalaman_tahun: 3,
    tentang_saya: "",
    pengalaman_kerja: "Finance Staff",
    tabel_pengalaman: "Finance Staff",
    pendidikan: "S1 Akuntansi",
    tabel_pendidikan: "S1 Akuntansi",
    skill_kriteria: "Excel",
    skills_list: ["Excel"],
    preferensi_kerja: "",
    sertifikat: "",
    organisasi: "",
    informasi_tambahan: "",
    profil_lengkap_raw: "",
    ai_summary: "",
    cv_file_path: null,
    tanggal_melamar: "2026-11-20",
    terakhir_aktif: "Hari ini",
    applied_at: "2026-11-20T01:00:00.000Z",
    ...overrides,
  };
}

describe("feature helpers", () => {
  it("normalizes WA settings and renders timezone + placeholders", () => {
    const settings = normalizeWaSettings({
      company_name: "PT Nusantara Maju",
      default_location: "Jl. Sudirman No. 8",
      timezone: "WIB",
      templates: {
        interview:
          "Halo {nama}, {perusahaan} mengundang Anda untuk {posisi} pada {tanggal} {jam} ({zona_waktu}) di {lokasi}.",
      },
    });

    assert.equal(settings.timezone, "WIB");
    const msg = renderWaTemplate(settings, "interview", {
      nama: "Siti Aminah",
      posisi: "Admin Gudang",
      dateStr: "2026-12-01",
      timeStr: "14:00",
    });

    assert.ok(msg.includes("Siti Aminah"));
    assert.ok(msg.includes("PT Nusantara Maju"));
    assert.ok(msg.includes("Admin Gudang"));
    assert.ok(msg.includes("pukul 14:00 WIB"));
    assert.ok(msg.includes("Jl. Sudirman No. 8"));
  });

  it("formats and parses manager review notes plus uid in shortlist tokens", () => {
    const note = formatManagerFeedbackNote(
      "Pak Hendra",
      "approve",
      "Jadwalkan interview Selasa pagi"
    );
    const parsed = parseManagerFeedbackNote(note);
    assert.ok(parsed);
    assert.equal(parsed?.reviewerName, "Pak Hendra");
    assert.equal(parsed?.decision, "approve");
    assert.equal(parsed?.decisionLabel, "Pilih untuk Interview");
    assert.equal(parsed?.comment, "Jadwalkan interview Selasa pagi");

    const token = createShortlistShareToken({
      j: "job-1",
      ids: ["c1", "c2"],
      exp: Date.now() + 60_000,
      by: "Rina Kartika",
      uid: "user-admin-1",
    });
    const verified = verifyShortlistShareToken(token);
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.payload.uid, "user-admin-1");
    }
  });

  it("computes recruitment funnel, platform quality, and WA response metrics", () => {
    const job = makeJob({
      criteria: {
        skill_keywords: ["Excel"],
      },
    });
    const c1 = makeCand({
      id: "c1",
      source_platform: "glints",
      stage: "interview",
      shortlisted: true,
      applied_at: "2026-11-20T00:00:00.000Z",
      whatsapp_invited_at: "2026-11-20T04:00:00.000Z",
    });
    const c2 = makeCand({
      id: "c2",
      source_platform: "jobstreet",
      stage: "rejected",
      skill_kriteria: "",
      skills_list: [],
    });

    const report = computeRecruitmentAnalytics([job], [c1, c2]);
    assert.equal(report.summary.total, 2);
    assert.equal(report.summary.matched70, 1);
    assert.equal(report.summary.matchedRate, 50);
    assert.equal(report.summary.interview, 1);
    assert.equal(report.summary.avgResponseHours, 4);
    assert.equal(report.byPlatform.length, 2);
    assert.equal(report.byJob[0]?.total, 2);

    const unscoredJob = makeJob({ id: "unscored-job", criteria: {} });
    const unscoredReport = computeRecruitmentAnalytics(
      [unscoredJob],
      [makeCand({ job_id: "unscored-job" })]
    );
    assert.equal(unscoredReport.summary.matched70, 0);
    assert.equal(unscoredReport.byPlatform[0]?.avgScore, 0);
  });

  it("renders printable shortlist HTML and escapes special HTML characters", () => {
    const html = buildShortlistPrintHtml({
      companyName: "PT <Test> & Co",
      jobTitle: "Finance & Accounting",
      jobLocation: "Makassar",
      generatedAtLabel: "25 November 2026",
      items: [
        {
          nama: "Budi <script>alert(1)</script>",
          score: 92,
          stageLabel: "Shortlisted",
          platformLabel: "Glints",
          lokasi: "Makassar",
          pengalaman: "4 tahun",
          pendidikan: "S1 Akuntansi",
          gaji: "Rp 5 jt",
          phone: "6281234567890",
          summary: "Berpengalaman membuat laporan keuangan bulanan.",
          highlights: ["S1 Akuntansi", "Domisili sesuai"],
        },
      ],
    });

    assert.ok(html.includes("PT &lt;Test&gt; &amp; Co"));
    assert.ok(html.includes("Finance &amp; Accounting"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.equal(html.includes("<script>alert(1)</script>"), false);
    assert.ok(html.includes("92%"));
  });

  it("formats and detects cancelled interview schedule notes", () => {
    const withReason = formatInterviewCancelledNote("Kandidat sakit");
    const noReason = formatInterviewCancelledNote();

    assert.equal(isInterviewCancelledNote(withReason), true);
    assert.equal(isInterviewCancelledNote(noReason), true);
    assert.equal(parseInterviewScheduleNote(withReason, "WITA"), null);
    assert.equal(parseInterviewScheduleNote(noReason, "WITA"), null);
  });

  it("formats and parses interview attendance confirmation notes", () => {
    const confirmed = formatInterviewConfirmationNote("confirmed");
    const reschedule = formatInterviewConfirmationNote("reschedule");
    const noShow = formatInterviewConfirmationNote("no_show");

    assert.equal(parseInterviewConfirmationNote(confirmed), "confirmed");
    assert.equal(parseInterviewConfirmationNote(reschedule), "reschedule");
    assert.equal(parseInterviewConfirmationNote(noShow), "no_show");
    assert.equal(parseInterviewConfirmationNote("Catatan biasa"), null);
  });

  it("clamps dynamic workspace settings and renders share-shortlist WA message", () => {
    const normalized = normalizeWaSettings({
      app_name: "Portal Rekrutmen Maju",
      company_name: "PT Maju Jaya",
      default_interview_time: "9:30",
      default_interview_duration_minutes: 999,
      score_thresholds: { strong: 105, medium: 98 },
      reject_reasons: ["Alasan Custom A", "Alasan Custom A", "Alasan Custom B"],
      screening_question_templates: ["Punya SIM B1?"],
      scorecard_labels: {
        communication: "Public Speaking",
        technical: "Akuntansi",
      },
      templates: {
        share_shortlist:
          "Tim {perusahaan}: shortlist {posisi} ({jumlah} kandidat) cek di {link}",
      },
    });

    assert.equal(normalized.app_name, "Portal Rekrutmen Maju");
    assert.equal(normalized.default_interview_time, "09:30");
    assert.equal(normalized.default_interview_duration_minutes, 240);
    assert.equal(normalized.score_thresholds.strong, 99);
    assert.equal(normalized.score_thresholds.medium, 90);
    assert.deepEqual(normalized.reject_reasons, [
      "Alasan Custom A",
      "Alasan Custom B",
    ]);
    assert.deepEqual(normalized.screening_question_templates, ["Punya SIM B1?"]);
    assert.equal(normalized.scorecard_labels.communication, "Public Speaking");
    assert.equal(normalized.scorecard_labels.technical, "Akuntansi");
    assert.equal(normalized.scorecard_labels.attitude, "Sikap");

    const shareMsg = renderShareShortlistWaMessage(normalized, {
      posisi: "Staff Pajak",
      jumlah: 4,
      link: "https://contoh.id/share/xyz",
    });
    assert.equal(
      shareMsg,
      "Tim PT Maju Jaya: shortlist Staff Pajak (4 kandidat) cek di https://contoh.id/share/xyz"
    );

    const ics = buildIcsContent({
      candidateName: "Siti Rahma",
      jobTitle: "Staff Pajak",
      date: "2026-12-01",
      time: "10:00",
      location: "Kantor Pusat",
      timezone: "WIB",
      durationMinutes: 45,
      appName: "Portal Rekrutmen Maju",
      calendarDomain: "rekrutmen.example.id",
    });
    assert.ok(ics.includes("PRODID://Portal Rekrutmen Maju//Interview Scheduler//ID"));
    assert.ok(ics.includes("@rekrutmen.example.id"));
    assert.ok(ics.includes("DTSTART:20261201T030000Z"));
    assert.ok(ics.includes("DTEND:20261201T034500Z"));
  });

  it("supports custom score thresholds in computeRecruitmentAnalytics", () => {
    const job = makeJob({
      criteria: mergeCriteria({
        min_education_level: "S1",
        skill_keywords: ["Excel"],
        weights: { edu: 70, skill: 30 },
      }),
    });
    const cand70 = makeCand({
      id: "c70",
      pendidikan: "S1 Akuntansi",
      skill_kriteria: "",
      skills_list: [],
    });

    const strictReport = computeRecruitmentAnalytics([job], [cand70], {
      scoreThresholds: { strong: 80, medium: 50 },
    });
    assert.equal(strictReport.summary.matched70, 0);

    const relaxedReport = computeRecruitmentAnalytics([job], [cand70], {
      scoreThresholds: { strong: 70, medium: 45 },
    });
    assert.equal(relaxedReport.summary.matched70, 1);
  });
});
