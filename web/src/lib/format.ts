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
  [/\bSeptember\b/gi, "September"],
  [/\bSept\b/gi, "Sep"],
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

const EDU_VALID_RE =
  /\b(?:S1|S2|S3|D1|D2|D3|D4|SMA|SMK|MA|Sarjana|Diploma|Bachelor|Master|Associate|Universitas|Institut|Politeknik|Sekolah|STIE|STIKOM|STMIK|UIN|IAIN|UPN|IPK|GPA|Fakultas|(?:19|20)\d{2})\b|['’]\d{2}\b/i;

const SKILL_POLLUTED_EDU_RE =
  /(?:dengan target penjualan|tanpa target penjualan|jadwal kerja shift|jam kerja reguler|jam kerja fleksibel|layanan pelanggan|layanan konsumen|chat online|kerja tim|microsoft excel|analytical skills|rekrutmen & akuisisi|front desk)/i;

export function resolveCleanEducationField(
  c: Pick<CandidateRecord, "pendidikan" | "tabel_pendidikan" | "profil_lengkap_raw">
): string {
  const rawEdu = (c.pendidikan || "").trim();
  const tableEdu = (c.tabel_pendidikan || "").trim();
  if (!rawEdu) return tableEdu;

  if (!EDU_VALID_RE.test(rawEdu) && SKILL_POLLUTED_EDU_RE.test(rawEdu)) {
    const rawProfile = c.profil_lengkap_raw || "";
    if (rawProfile) {
      const skillIdx = rawProfile.search(/(?:^|\n)\s*Skill\s*&\s*Kriteria\s*(?:\n|$)/i);
      const head = skillIdx >= 0 ? rawProfile.slice(0, skillIdx) : rawProfile;
      const m = head.match(
        /(?:^|\n)\s*Pendidikan\s*\n([\s\S]*?)(?=\n\s*(?:Preferensi\s+Kerja|Sertifikat|Pengalaman\s+Organisasi|Informasi\s+Tambahan)\s*(?:\n|$)|$)/i
      );
      const recovered = (m ? m[1] : "").trim();
      if (recovered && EDU_VALID_RE.test(recovered)) {
        return recovered;
      }
    }
    return tableEdu;
  }

  return rawEdu;
}

const EDU_LINE_IN_ROLE_RE =
  /\b(?:Universitas|University|Institut|Institute|Politeknik|Polytechnic|Sekolah\s+Tinggi|STIE|STIKOM|STMIK|UIN|IAIN|UPN|SMA|SMK|Madrasah|Program\s+Studi|Fakultas|IPK|GPA)\b|\b(?:S1|S2|S3|D1|D2|D3|D4|Sarjana|Diploma)\s+(?:di\s+bidang|in)\b/i;

export function isSalaryOnlyDisplayLine(text: string | null | undefined): boolean {
  const clean = String(text || "")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
  if (!clean || clean.length > 45) return false;
  return /^(?:[A-Z]\s+)?(?:Rp|IDR)\.?\s*[\d.,]+(?:\s*(?:jt|juta|rb|ribu))?(?:\s*[-\u2013\u2014]\s*(?:(?:Rp|IDR)\.?\s*)?[\d.,]+)?\s*(?:jt|juta|rb|ribu)?$/i.test(
    clean
  );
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
        !isSalaryOnlyDisplayLine(ln) &&
        !EDU_LINE_IN_ROLE_RE.test(ln) &&
        !/^\d+(?:[.,]\d+)?\s*(?:tahun|thn|bulan|bln)\b/i.test(ln) &&
        !/^(Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agt|Aug|Sep|Sept|Okt|Oct|Nov|Des|Dec)['’]?\d{2,4}/i.test(
          ln
        ) &&
        !/^\d{4}\s*[-/]\s*(\d{4}|sekarang|present|kini)/i.test(ln)
    );

  const nonIntroLine = lines.find(
    (ln) =>
      ln.length <= 80 &&
      !/^(?:lulusan|saya|mahasiswa|berpengalaman|memiliki|tertarik)\b/i.test(ln)
  );
  const candidateRole = nonIntroLine || lines[0] || "";
  const localized = localizeScrapedTerms(
    candidateRole.replace(/\s*(?:\.{2,}|…)+$/, "").trim()
  );
  const firstRole = trimDisplayWords(localized, 75);
  const exp = localizeScrapedTerms((c.pengalaman_raw || "").trim());
  if (firstRole && exp && !firstRole.toLowerCase().includes(exp.toLowerCase())) {
    return `${firstRole} · ${exp}`;
  }
  return firstRole || exp || "Pengalaman belum diisi";
}

function trimDisplayWords(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLen * 0.55)) {
    return sliced.slice(0, lastSpace).trimEnd();
  }
  return sliced.trimEnd();
}

export function extractCleanEducation(
  c: Pick<CandidateRecord, "tabel_pendidikan" | "pendidikan">
): string {
  const resolved = resolveCleanEducationField({
    pendidikan: c.pendidikan,
    tabel_pendidikan: c.tabel_pendidikan,
    profil_lengkap_raw: "",
  });
  const cleaned = cleanDisplayText(resolved);
  const first = cleaned
    .split("\n")
    .map((s) =>
      localizeScrapedTerms(s.replace(/\s*(?:\.{2,}|…)+$/, "").trim())
        .replace(
          /\s+(?:Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agt|Aug|Sep|Sept|Okt|Oct|Nov|Des|Dec)['’]?\s*(?:\d{2,4})?\s*[-\u2013\u2014]?\s*(?:(?:Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agt|Aug|Sep|Sept|Okt|Oct|Nov|Des|Dec)['’]?\s*(?:\d{2,4})?|\d{4}|Sekarang|Present)?$/i,
          ""
        )
        .replace(/\s+[-\u2013\u2014]\s+/g, " · ")
        .trim()
    )
    .find(Boolean);
  return first || "Pendidikan belum diisi";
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

export type CvSectionKey =
  | "header"
  | "contact"
  | "summary"
  | "skills"
  | "experience"
  | "projects"
  | "education"
  | "certificates"
  | "organizations"
  | "languages"
  | "misc";

const CV_SECTION_HEADINGS: Array<[CvSectionKey, RegExp]> = [
  [
    "contact",
    /^(?:contact(?: info| information| details)?|personal(?: info| information| data| details)?|kontak|informasi kontak|data pribadi|data diri|biodata|media sosial|social media)$/i,
  ],
  [
    "summary",
    /^(?:professional summary|career summary|summary|profile|about(?: me)?|career objective|objective|ringkasan(?: profil| karier)?|tentang saya|profil(?: singkat)?|deskripsi diri|tentang)$/i,
  ],
  [
    "skills",
    /^(?:technical skills|hard skills?|soft skills?|skills?(?:\s*(?:&|dan|\/)\s*(?:competencies|tools|expertise))?|core competencies|competencies|keahlian(?:\s*(?:&|dan|\/)\s*keterampilan)?|kemampuan|keterampilan)$/i,
  ],
  [
    "organizations",
    /^(?:organizational experience|organizations?|volunteer(?:ing)?|leadership(?: experience)?|extracurriculars?|pengalaman\s+organisasi(?:\s*(?:&|dan|\/)\s*kepanitiaan)?|organisasi(?:\s*(?:&|dan|\/)\s*kepanitiaan)?|kepanitiaan|relawan)$/i,
  ],
  [
    "experience",
    /^(?:work experience|professional experience|internship experience|experience|employment(?: history)?|pengalaman\s+kerja(?:\s*(?:&|dan|\/)\s*magang)?|pengalaman\s+magang|pengalaman\s+profesional|pengalaman|riwayat\s+(?:pekerjaan|kerja|pengalaman)|magang|internship)$/i,
  ],
  [
    "projects",
    /^(?:projects?|key projects?|selected projects?|portfolio|proyek|portofolio)$/i,
  ],
  [
    "education",
    /^(?:educational background|education|academic background|academics|pendidikan(?:\s+formal)?|riwayat\s+pendidikan|latar belakang pendidikan)$/i,
  ],
  [
    "certificates",
    /^(?:certifications?|certificates?|training|licenses?(?:\s*(?:&|dan|\/)\s*certifications?)?|awards?|achievements?|sertifikat|sertifikasi|pelatihan|kursus(?:\s*(?:&|dan|\/)\s*pelatihan)?|prestasi|penghargaan)$/i,
  ],
  [
    "languages",
    /^(?:languages?|language proficiency|bahasa|kemampuan bahasa)$/i,
  ],
  ["misc", /^(?:hobbies|interests?|references?|hobi|minat|referensi)$/i],
];

const FUZZY_HEADING_TOKENS: Array<[string, CvSectionKey]> = [
  ["languages", "languages"],
  ["language", "languages"],
  ["bahasa", "languages"],
  ["education", "education"],
  ["educational", "education"],
  ["pendidikan", "education"],
  ["experience", "experience"],
  ["pengalaman", "experience"],
  ["internship", "experience"],
  ["skills", "skills"],
  ["keahlian", "skills"],
  ["kemampuan", "skills"],
  ["keterampilan", "skills"],
  ["competencies", "skills"],
  ["contact", "contact"],
  ["kontak", "contact"],
  ["biodata", "contact"],
  ["profile", "summary"],
  ["summary", "summary"],
  ["objective", "summary"],
  ["ringkasan", "summary"],
  ["tentangsaya", "summary"],
  ["certificates", "certificates"],
  ["certifications", "certificates"],
  ["sertifikat", "certificates"],
  ["sertifikasi", "certificates"],
  ["pelatihan", "certificates"],
  ["organizations", "organizations"],
  ["organisasi", "organizations"],
  ["projects", "projects"],
  ["portfolio", "projects"],
  ["portofolio", "projects"],
  ["curriculumvitae", "contact"],
  ["hobbies", "misc"],
  ["references", "misc"],
];

const CV_KNOWN_CITY_LOWER = new Set([
  "makassar",
  "jakarta",
  "jakarta selatan",
  "jakarta barat",
  "jakarta timur",
  "jakarta utara",
  "jakarta pusat",
  "surabaya",
  "bandung",
  "medan",
  "semarang",
  "yogyakarta",
  "tangerang",
  "tangerang selatan",
  "bekasi",
  "depok",
  "bogor",
  "palembang",
  "balikpapan",
  "samarinda",
  "manado",
  "denpasar",
  "malang",
  "batam",
  "solo",
  "surakarta",
  "pontianak",
  "banjarmasin",
  "pekanbaru",
  "padang",
  "lampung",
  "gowa",
  "maros",
]);

function levenshteinDist(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function normalizeHeadingProbe(line: string): string {
  const stripped = line
    .replace(/^[\u2022\u25CF\u25CB\-*|#:.\s\d]+/, "")
    .replace(/[:.\s|*\-_]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped) return "";
  const tokens = stripped.split(" ");
  if (
    tokens.length >= 4 &&
    tokens.every((t) => t.length === 1 && /[A-Za-z]/.test(t))
  ) {
    return tokens.join("");
  }
  return stripped;
}

export function matchCvSectionHeading(line: string): CvSectionKey | null {
  const normalized = normalizeHeadingProbe(line);
  if (!normalized || normalized.length > 52) return null;

  for (const [key, pattern] of CV_SECTION_HEADINGS) {
    if (pattern.test(normalized)) {
      return key;
    }
  }

  const isMostlyAlphaHeading =
    /^[A-Za-z\s/&]+$/.test(normalized) &&
    normalized.split(/\s+/).length <= 3 &&
    normalized === normalized.toUpperCase();
  const hasKernedSplit =
    normalized.split(/\s+/).length === 2 &&
    normalized.split(/\s+/)[1].length === 1 &&
    normalized.split(/\s+/)[0].length >= 4;

  if (isMostlyAlphaHeading || hasKernedSplit) {
    const compact = normalized.toLowerCase().replace(/[^a-z]/g, "");
    if (compact.length >= 5 && compact.length <= 20) {
      for (const [token, sectionKey] of FUZZY_HEADING_TOKENS) {
        const maxDist = token.length <= 6 ? 1 : 2;
        if (Math.abs(compact.length - token.length) <= maxDist) {
          if (levenshteinDist(compact, token) <= maxDist) {
            return sectionKey;
          }
        }
      }
    }
  }

  return null;
}

export function isSuspiciousCandidateName(
  rawName: string | null | undefined
): boolean {
  const name = (rawName || "").trim();
  if (!name || name.length < 2 || name.length > 90) return true;
  if (/[@\d:/\\|]/.test(name)) return true;
  if (
    /^(?:pelamar tanpa nama|untitled|document|cv|resume|curriculum vitae|daftar riwayat hidup|my cv|my resume)$/i.test(
      name
    )
  ) {
    return true;
  }
  if (matchCvSectionHeading(name) !== null) return true;

  const words = name.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 7) return true;

  if (
    words.length === 2 &&
    words[0].length >= 4 &&
    words[1].length === 1 &&
    name === name.toUpperCase() &&
    !/\.$/.test(words[1])
  ) {
    return true;
  }

  if (
    /^(?:bahasa|english|indonesia|native|fluent|active|passive|aktif|pasif|fresh graduate|internship|admin|staff|manager|supervisor|pt\.?|cv\.?|ud\.?|universitas|institut|politeknik|sekolah|unit pelaksana|program studi|mata kuliah|ipk|gpa)/i.test(
      name
    )
  ) {
    return true;
  }

  if (
    /\b(?:lulusan|memiliki|berpengalaman|menginput|melakukan|mengelola|bertanggung|kandidat|pelamar|perusahaan|akuntansi|psikologi|informatika)\b/i.test(
      name
    )
  ) {
    return true;
  }

  if (CV_KNOWN_CITY_LOWER.has(name.toLowerCase())) return true;

  return false;
}

export function isDeterministicFallbackSummary(
  summary: string | null | undefined
): boolean {
  const clean = (summary || "").trim();
  if (!clean) return true;
  if (
    clean.startsWith("CV terbaca oleh sistem dari dokumen") ||
    clean.startsWith("Dokumen berupa scan gambar tanpa teks") ||
    clean.startsWith("Foto CV diterima.")
  ) {
    return true;
  }
  return /^(?:Pendidikan:\s|Pengalaman sekitar\s|Keahlian utama:\s)/.test(
    clean
  );
}
