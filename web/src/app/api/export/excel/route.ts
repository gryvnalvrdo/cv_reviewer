import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { PLATFORM_META, STAGE_META } from "@/lib/constants";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type { CandidateStage, PlatformSource } from "@/lib/types";

const ExportSchema = z.object({
  jobTitle: z.string().max(120).default("Screening Kandidat"),
  candidates: z.array(z.record(z.string(), z.unknown())).max(1000),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = ExportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Data export Excel tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const waSettings = await getWorkspaceWaSettings(supabase);
  const strongThreshold = waSettings.score_thresholds.strong;
  const mediumThreshold = waSettings.score_thresholds.medium;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Hasil Screening");

  const headers = [
    "Rank",
    "Skor (%)",
    "Status Rekomendasi",
    "Sumber Platform",
    "Stage Pipeline",
    "Shortlisted",
    "Nama Kandidat",
    "Email",
    "No. WhatsApp",
    "Usia",
    "Gender",
    "Ekspektasi Gaji",
    "Total Pengalaman",
    "Jarak (km)",
    "Lokasi / Domisili",
    "Pendidikan",
    "Skill & Kriteria",
    "Ringkasan AI",
    "Jawaban Pertanyaan HRD",
    "Evaluasi Kriteria HR",
    "Pengalaman Kerja Lengkap",
    "Sertifikat",
    "Tanggal Melamar",
    "Terakhir Aktif",
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF18181B" },
    };
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true, size: 10 };
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
  });

  parsed.data.candidates.forEach((c, idx) => {
    const score = Number(c.score ?? 100);
    const statusLabel =
      score >= strongThreshold
        ? "Cocok"
        : score >= mediumThreshold
          ? "Pertimbangan"
          : "Kurang Sesuai";

    const plat = String(c.source_platform || "manual_upload") as PlatformSource;
    const platLabel = PLATFORM_META[plat]?.label || plat;
    const stg = String(c.stage || "new") as CandidateStage;
    const stgLabel = STAGE_META[stg]?.label || stg;

    const reasonsArr = Array.isArray(c.reasons)
      ? (c.reasons as Array<{ passed?: boolean; text?: string }>)
      : [];
    const reasonsText = reasonsArr
      .map((r) => `${r.passed ? "[OK]" : "[!]"} ${r.text || ""}`)
      .join("\n");

    const row = sheet.addRow([
      idx + 1,
      score,
      statusLabel,
      platLabel,
      stgLabel,
      c.shortlisted ? "TERPILIH" : "Tidak",
      String(c.nama || ""),
      String(c.email || ""),
      String(c.phone || ""),
      c.usia || "",
      String(c.gender || ""),
      String(c.gaji_raw || ""),
      String(
        c.pengalaman_raw ||
          (c.pengalaman_tahun ? `${c.pengalaman_tahun} thn` : "")
      ),
      c.jarak_km ?? "",
      String(c.lokasi || ""),
      String(c.pendidikan || c.tabel_pendidikan || ""),
      String(c.skill_kriteria || ""),
      String(c.ai_summary || ""),
      String(c.informasi_tambahan || ""),
      reasonsText,
      String(c.pengalaman_kerja || c.tabel_pengalaman || ""),
      String(c.sertifikat || ""),
      String(c.tanggal_melamar || ""),
      String(c.terakhir_aktif || ""),
    ]);

    const fillArgb =
      score >= strongThreshold
        ? "FFDCFCE7"
        : score >= mediumThreshold
          ? "FFFEF9C3"
          : "FFFEE2E2";

    row.eachCell((cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });

    row.getCell(2).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: fillArgb },
    };
    row.getCell(2).font = { bold: true };
    row.getCell(3).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: fillArgb },
    };
  });

  const widths = [
    6, 10, 22, 16, 15, 12, 24, 24, 16, 8, 12, 16, 18, 11, 24, 30, 32, 34, 38,
    38, 42, 28, 15, 16,
  ];
  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const safeJob = parsed.data.jobTitle
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 40);
  const filename = `CV_Reviewer_${safeJob}_${new Date()
    .toISOString()
    .slice(0, 10)}.xlsx`;

  await recordActivity(supabase, profile, {
    action: "export_excel",
    entity_type: "export",
    summary: `Mengunduh Excel ${parsed.data.candidates.length} kandidat dari ${parsed.data.jobTitle}`,
  });

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
