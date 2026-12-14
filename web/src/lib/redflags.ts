import type { CandidateRecord, RedFlagItem, WorkTypeInfo } from "./types";

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agt: 7,
  agu: 7,
  agustus: 7,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11,
};

const MONTH_NAME_GROUP =
  "(?:Jan(?:uari|uary)?|Feb(?:ruari|ruary)?|Mar(?:et|ch)?|Apr(?:il)?|Mei|May|Jun(?:i|e)?|Jul(?:i|y)?|Agu(?:stus)?|Agt|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Oct(?:ober)?|Nov(?:ember)?|Des(?:ember)?|Dec(?:ember)?)";

function parseMonthToken(token: string): number | null {
  const m = token
    .trim()
    .toLowerCase()
    .match(new RegExp(`^(${MONTH_NAME_GROUP})[\\s'’./-]*(\\d{2,4})$`, "i"));
  if (!m) return null;
  const month = MONTH_INDEX[m[1].toLowerCase()];
  if (month === undefined) return null;
  let year = parseInt(m[2], 10);
  if (year < 100) year += 2000;
  return year * 12 + month;
}

function extractPeriods(workText: string): Array<{ start: number; end: number }> {
  const periods: Array<{ start: number; end: number }> = [];
  const now = new Date();
  const currentYm = now.getFullYear() * 12 + now.getMonth();

  const re = new RegExp(
    `(${MONTH_NAME_GROUP}[\\s'’./-]*\\d{2,4})\\s*(?:-|–|—|s\\.?d\\.?|sampai|to)\\s*(Sekarang|Present|Saat\\s+ini|${MONTH_NAME_GROUP}[\\s'’./-]*\\d{2,4})`,
    "gi"
  );

  let match: RegExpExecArray | null;
  while ((match = re.exec(workText)) !== null) {
    const start = parseMonthToken(match[1]);
    const end = /sekarang|present|saat\s+ini/i.test(match[2])
      ? currentYm
      : parseMonthToken(match[2]);
    if (start !== null && end !== null && end >= start) {
      periods.push({ start, end });
    }
  }
  return periods;
}

export function detectCandidateRedFlags(
  cand: CandidateRecord,
  wtInfo: WorkTypeInfo,
  maxSalaryRp = 0
): RedFlagItem[] {
  const flags: RedFlagItem[] = [];
  const workText = `${cand.pengalaman_kerja || ""}\n${cand.tabel_pengalaman || ""}`;
  const periods = extractPeriods(workText);

  const shortStints = periods.filter((p) => p.end - p.start <= 6);
  if (shortStints.length >= 2) {
    flags.push({
      code: "job_hopper",
      label: "Sering Pindah Kerja",
      detail: `${shortStints.length} riwayat kerja berdurasi 6 bulan atau kurang.`,
      severity: "warning",
    });
  }

  if (periods.length >= 2) {
    const sorted = [...periods].sort((a, b) => a.start - b.start);
    let maxGap = 0;
    let coveredEnd = sorted[0].end;
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i].start - coveredEnd;
      if (gap > maxGap) maxGap = gap;
      if (sorted[i].end > coveredEnd) coveredEnd = sorted[i].end;
    }
    if (maxGap >= 9) {
      flags.push({
        code: "career_gap",
        label: "Jeda Kerja Panjang",
        detail: `Terdapat jeda sekitar ${maxGap} bulan antar pengalaman kerja.`,
        severity: "warning",
      });
    }
  }

  if (maxSalaryRp > 0 && Number(cand.gaji_rp || 0) > maxSalaryRp) {
    const diffPct = Math.round(
      ((Number(cand.gaji_rp) - maxSalaryRp) / maxSalaryRp) * 100
    );
    flags.push({
      code: "over_budget",
      label: "Gaji di Atas Anggaran",
      detail: `Ekspektasi ${cand.gaji_raw} (+${diffPct}% dari batas kotak).`,
      severity: diffPct >= 25 ? "danger" : "warning",
    });
  }

  if (wtInfo.claimsUnder1YearInField && Number(cand.pengalaman_tahun || 0) >= 1) {
    flags.push({
      code: "under_1yr_field",
      label: "Pengalaman Bidang < 1 Thn",
      detail: "Total pengalaman >= 1 thn, tetapi di bidang ini mengaku < 1 thn.",
      severity: "warning",
    });
  }

  return flags;
}
