import type { CandidateRecord } from "./types";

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

  const firstRole = (lines[0] || "").replace(/\s*\.{2,}$/, "").trim();
  const exp = (c.pengalaman_raw || "").trim();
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
    .map((s) => s.replace(/\s*\.{2,}$/, "").trim())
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
    (c.gaji_raw || "").trim(),
    (c.terakhir_aktif || "").trim(),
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
