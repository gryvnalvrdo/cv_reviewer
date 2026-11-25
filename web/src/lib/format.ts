import type { CandidateRecord } from "./types";

const SCRAPED_TERM_RULES: Array<[RegExp, string]> = [
  [/\bJanuary\b/gi, "Januari"],
  [/\bFebruary\b/gi, "Februari"],
  [/\bMarch\b/gi, "Maret"],
  [/\bMay(?=['’]\d{2}|\s+\d{4}|\s*[-\u2013\u2014]|\s+s\.d\.)/gi, "Mei"],
  [/\bJune\b/gi, "Juni"],
  [/\bJuly\b/gi, "Juli"],
  [/\bAugust\b/gi, "Agustus"],
  [/\bAug\b/gi, "Agt"],
  [/\bOctober\b/gi, "Oktober"],
  [/\bOct\b/gi, "Okt"],
  [/\bDecember\b/gi, "Desember"],
  [/\bDec\b/gi, "Des"],
  [/\bPresent\b/gi, "Sekarang"],
  [/(\d+)\s*(?:years?|yrs?)\b/gi, "$1 thn"],
  [/(\d+)\s*(?:months?|mos?)\b/gi, "$1 bln"],
  [/(\d+)\s*(?:weeks?|wks?)\b/gi, "$1 mgg"],
  [/(\d+)\s*days?\b/gi, "$1 hari"],
  [/(\d+)\s*(?:hours?|hrs?)\b/gi, "$1 jam"],
  [/\bActive\s+(.+?)\s+ago\b/gi, "Aktif $1 lalu"],
  [/\bJust now\b/gi, "Baru saja"],
  [/\bYesterday\b/gi, "Kemarin"],
  [/\bLess than a year\b/gi, "Kurang dari 1 tahun"],
  [/\bFresh Graduate\b/gi, "Lulusan Baru"],
  [/\bFull[- ]?time\b/gi, "Penuh Waktu"],
  [/\bPart[- ]?time\b/gi, "Paruh Waktu"],
  [/\bInternships?\b/gi, "Magang"],
  [/\bIntern\b/gi, "Magang"],
  [/\bContract\b/gi, "Kontrak"],
  [/\bVolunteer\b/gi, "Relawan"],
  [/\bBachelor(?:'s)?(?:\s+Degree)?(?:\s+of)?\b/gi, "S1"],
  [/\bMaster(?:'s)?(?:\s+Degree)?(?:\s+of)?\b/gi, "S2"],
  [/\bDoctoral(?:\s+Degree)?\b/gi, "S3"],
  [/\bAssociate(?:'s)?(?:\s+Degree)?\b/gi, "D3"],
  [/\bVocational High School\b/gi, "SMK"],
  [/\bSenior High School\b/gi, "SMA"],
  [/\bHigh School(?:\s+Diploma)?\b/gi, "SMA/SMK"],
  [/\b(SMA\/SMK|SMK|SMA|D3|D4|S1|S2|S3)\s+in\b/gi, "$1 bidang"],
  [/\bMale\b/gi, "Laki-laki"],
  [/\bFemale\b/gi, "Perempuan"],
];

export function localizeScrapedTerms(text: string): string {
  if (!text) return "";
  let out = text;
  for (const [pattern, replacement] of SCRAPED_TERM_RULES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function cleanDisplayText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .filter((line) => {
      if (!line) return true;
      const lower = line.toLowerCase();
      if (lower === "view all" || lower === "lihat semua") return false;
      if (/^[.…·•\-_=]+$/.test(line)) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractCleanRole(
  c: Pick<CandidateRecord, "tabel_pengalaman" | "pengalaman_kerja" | "pengalaman_raw">
): string {
  const rawSource = cleanDisplayText(c.tabel_pengalaman || c.pengalaman_kerja);
  const lines = rawSource
    .split("\n")
    .map((s) => s.trim())
    .filter(
      (ln) =>
        ln.length > 2 &&
        !/^Rp\.?\s*[\d.,]/i.test(ln) &&
        !/^\d+(?:[.,]\d+)?\s*(?:tahun|thn|bulan|bln)\b/i.test(ln) &&
        !/^(Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agt|Aug|Sep|Okt|Oct|Nov|Des|Dec)['’]?\d{2,4}/i.test(
          ln
        ) &&
        !/^\d{4}\s*[-/]\s*(\d{4}|sekarang|present|kini)/i.test(ln)
    );

  const firstRole = localizeScrapedTerms(
    (lines[0] || "").replace(/\s*\.{2,}$/, "").trim()
  );
  const exp = localizeScrapedTerms((c.pengalaman_raw || "").trim());
  if (firstRole && exp && !firstRole.toLowerCase().includes(exp.toLowerCase())) {
    return `${firstRole} · ${exp}`;
  }
  return firstRole || exp || "Pengalaman belum diisi";
}

export function extractCleanEducation(
  c: Pick<CandidateRecord, "tabel_pendidikan" | "pendidikan">
): string {
  const cleaned = cleanDisplayText(c.tabel_pendidikan || c.pendidikan);
  const first = cleaned
    .split("\n")
    .map((s) => localizeScrapedTerms(s.replace(/\s*\.{2,}$/, "").trim()))
    .find(Boolean);
  return (first || "Pendidikan belum diisi").slice(0, 160);
}

export function buildCandidateMetaLine(
  c: Pick<
    CandidateRecord,
    "usia" | "gender" | "lokasi" | "jarak_km" | "gaji_raw" | "terakhir_aktif"
  >
): string {
  const cityShort = (c.lokasi || "").split(",")[0].trim();
  const cityText = cityShort
    ? `${cityShort}${
        c.jarak_km !== null && c.jarak_km !== undefined ? ` (${c.jarak_km} km)` : ""
      }`
    : "";

  return [
    cityText,
    c.usia ? `${c.usia} thn` : "",
    localizeScrapedTerms((c.gaji_raw || "").trim()),
    localizeScrapedTerms((c.terakhir_aktif || "").trim()),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function extractCampusName(
  c: Pick<CandidateRecord, "pendidikan" | "tabel_pendidikan">
): string {
  const source = cleanDisplayText(c.tabel_pendidikan || c.pendidikan);
  if (!source) return "";

  const patterns = [
    /\b((?:Universitas|Institut|Politeknik|Sekolah Tinggi|STIE|STIKOM|STMIK|UIN|IAIN|UPN|ITB|ITS|UI|UGM|UNHAS|UNM|UMI)\s+[A-Za-z0-9'.& -]{2,48})/i,
    /\b([A-Za-z0-9'.& ]{2,42}\s+(?:University|Institute|Polytechnic|College))\b/i,
  ];

  for (const re of patterns) {
    const m = source.match(re);
    if (m && m[1]) {
      const cleaned = m[1]
        .replace(/\b(?:ipk|gpa|aktif|organisasi|jurusan|prodi|tahun|lulus|with)\b.*$/i, "")
        .replace(/[\u2013\u2014|·,;].*$/, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (cleaned.length >= 4 && cleaned.length <= 52) {
        return cleaned;
      }
    }
  }

  return "";
}
