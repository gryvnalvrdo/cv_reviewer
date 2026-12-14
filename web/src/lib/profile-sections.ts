import {
  cleanDisplayText,
  extractCampusName,
  isSalaryOnlyDisplayLine,
  localizeScrapedTerms,
  matchCvSectionHeading,
  resolveCleanEducationField,
} from "./format";
import type { CandidateRecord } from "./types";

export { localizeScrapedTerms };

export interface TimelineEntry {
  title: string;
  period: string;
  duration: string;
  isCurrent: boolean;
  subtitle: string;
  badge: string;
  metaBadge?: string;
  descriptionLines: string[];
}

export type DescriptionBlock =
  | { type: "heading"; text: string }
  | { type: "bullet"; text: string }
  | { type: "numbered"; index: string; text: string }
  | { type: "tags"; label: string; items: string[] }
  | { type: "paragraph"; text: string };

export interface HrQaItem {
  question: string;
  answers: string[];
}

export interface WorkPreferenceGroup {
  label: string;
  items: string[];
}

const MONTH_NAME_PATTERN =
  "(?:Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agt|Aug|Sep|Sept|Okt|Oct|Nov|Des|Dec|Januari|Februari|Maret|April|Juni|Juli|Agustus|September|Oktober|November|Desember|January|February|March|June|July|August|October|December)";

const DATE_TOKEN_PATTERN = `(?:${MONTH_NAME_PATTERN}(?:['’]\\d{2}|\\s+\\d{4})|\\d{4})`;
const MONTH_YEAR_TOKEN_PATTERN = `${MONTH_NAME_PATTERN}(?:['’]\\d{2}|\\s+\\d{4})`;

const DATE_LINE_RE = new RegExp(
  `^(?:Diterbitkan pada:?\\s*)?${DATE_TOKEN_PATTERN}(?:\\s*[-\\u2013\\u2014]\\s*(?:${DATE_TOKEN_PATTERN}|Sekarang|Present|Saat ini|Kini)?)?(?:\\s*[·•|]\\s*.+)?$`,
  "i"
);

const RANGE_DATE_CORE = `${DATE_TOKEN_PATTERN}\\s*(?:-|–|—|\\bs\\.d\\.\\b|\\bto\\b|\\bhingga\\b)\\s*(?:${DATE_TOKEN_PATTERN}|Sekarang|Present|Saat ini|Kini)`;

const TRAILING_PAREN_DATE_RE = new RegExp(
  `^(.{3,130}?)\\s*\\((${RANGE_DATE_CORE}|${MONTH_YEAR_TOKEN_PATTERN})(?:\\s*[·•|]\\s*([^)]+))?\\)\\s*$`,
  "i"
);

const TRAILING_BARE_RANGE_RE = new RegExp(
  `^(.{3,130}?)\\s*[|·•\\u2013\\u2014]?\\s*(${RANGE_DATE_CORE})(?:\\s*[·•|]\\s*(\\d+\\s*(?:thn|tahun|bln|bulan|yr|yrs|years?|mo|mos|months?)[^\\n]*))?\\s*$`,
  "i"
);

const INLINE_TIMELINE_RE = new RegExp(
  `^(.+?)\\s*(?:\\||[-\\u2013\\u2014])\\s*(.+?)\\s*\\((${DATE_TOKEN_PATTERN}(?:\\s*[-\\u2013\\u2014]\\s*(?:${DATE_TOKEN_PATTERN}|Sekarang|Present|Saat ini|Kini))?(?:\\s*[·•|]\\s*[^)]+)?)\\)\\s*$`,
  "i"
);

const CURRENT_KEYWORD_RE = /\b(?:Sekarang|Present|Saat ini|Kini)\b/i;
const DURATION_TEXT_RE =
  /\b\d+\s*(?:thn|tahun|bln|bulan|yr|yrs|years?|mo|mos|months?)\b/i;
const BULLET_PREFIX_RE = /^(?:[•*°◦▪▸►]\s*|-(?:\s+|\s*(?=[A-Za-z])))/;
const NUMBERED_PREFIX_RE = /^(\d{1,2})[.)]\s*(?=[^\d\s])(.+)$/;
const WORK_BADGE_RE =
  /^(?:magang|intern|internship|freelance|kontrak|contract|paruh waktu|part[- ]?time|full[- ]?time|penuh waktu|sukarelawan|relawan|volunteer)$/i;
const NOISE_LINE_RE =
  /^(?:selengkapnya|lihat semua|view all|lihat|link pendukung|portofolio\/situs web)$/i;

const ACTION_VERB_START_RE =
  /^(?:menginput|mengelola|memproses|memverifikasi|melakukan|melaksanakan|membantu|menyusun|membuat|bertanggung\s+jawab|mengatur|mengontrol|menangani|berkoordinasi|menganalisis|menyiapkan|mengembangkan|memastikan|mencatat|mengarsipkan|menjalankan|memonitor|memantau|merancang|mengarahkan|memberikan|melayani|mendukung|menjaga|mengoperasikan|mengawasi|memimpin|merencanakan|meningkatkan|mengevaluasi|managed|assisted|prepared|developed|handled|supported|led|created|maintained|coordinated|processed|verified|responsible)\b/i;

const COMPANY_OR_ORG_RE =
  /^(?:PT\.?\s|CV\.?\s|UD\.?\s|RS\.?\s|RSU\.?\s|Klinik\s|Bank\s|Koperasi\s|Yayasan\s|Dinas\s|Unit\s+Pelaksana\b|UPTD\b|Kementerian\b|Badan\s|BUMN\b|PLN\b|Telkom\b|Pertamina\b|Toko\s|Hotel\s|Restoran\s|Kantor\s|Lembaga\s|Perumda\b|KKP\s|KAP\s|KJPP\s)/i;

const CAMPUS_NAME_RE =
  /\b(?:Universitas|University|Institut|Institute|Politeknik|Polytechnic|Sekolah\s+Tinggi|STIE|STIKOM|STMIK|UIN|IAIN|UPN|College|Akademi|SMA|SMK|Madrasah)\b|\bMAN\s+\d+/i;

const PURE_EDU_DEGREE_RE =
  /^(?:S1|S2|S3|D1|D2|D3|D4|SMA|SMK|SLTA|Sarjana|Diploma|Bachelor|Master|Associate|Program\s+Studi|Fakultas|Jurusan|IPK|GPA)\b|\b(?:S1|S2|S3|D1|D2|D3|D4|Sarjana|Diploma|Bachelor|Master|Associate)\s+(?:di\s+bidang|in|jurusan|prodi)\b/i;

const WORK_ROLE_OR_COMPANY_RE =
  /^(?:PT\.?\s|CV\.?\s|UD\.?\s|KKP\s|KJPP\s|KAP\s|Bank\s|Koperasi\s|Yayasan\s|Toko\s|Kantor\s|Perumda\b|BUMN\b|RS\.?\s|RSU\.?\s|Klinik\s|Jabatan\s*:|Posisi\s*:|Masa\s*Kerja\s*:|Memiliki\s+pengalaman\s+kerja)|(?:\b(?:staff|staf|admin\b|manager|manajer|supervisor|koordinator|coordinator|intern|internship|magang|pkl|kasir|cashier|akuntan|accountant|operator|dosen|guru|tutor|instruktur|asisten|assistant|aslab|pegawai|karyawan|developer|engineer|programmer|analyst|analis|officer|driver|kurir|arsiparis|teller|resepsionis|receptionist|sekretaris|secretary|spg|spb|waiter|waitress|barista|cook|chef|auditor|konsultan|consultant|freelance|bekerja\s+sebagai|pengalaman\s+kerja)\b)/i;

const EMBEDDED_EXPERIENCE_HEADING_RE =
  /^(?:work\s+experience|professional\s+experience|internship\s+experience|employment(?:\s+history)?|pengalaman\s+(?:kerja(?:\s*(?:&|dan|\/)\s*magang)?|magang|profesional)|riwayat\s+(?:pekerjaan|kerja|pengalaman))[:\s]*$/i;

const IPK_GPA_RE =
  /\b(?:IPK|GPA|Cumulative GPA)\s*[:=]?\s*(\d(?:[.,]\d{1,2})?(?:\s*\/\s*\d(?:[.,]\d{1,2})?)?)/i;

const TAG_LIST_LABEL_RE =
  /^(Mata Kuliah Relevan|Relevant Coursework|Fokus Studi|Keahlian Terkait|Tools|Teknologi)\s*:\s*(.+)$/i;

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  januari: 0,
  feb: 1,
  february: 1,
  februari: 1,
  mar: 2,
  march: 2,
  maret: 2,
  apr: 3,
  april: 3,
  may: 4,
  mei: 4,
  jun: 5,
  june: 5,
  juni: 5,
  jul: 6,
  july: 6,
  juli: 6,
  aug: 7,
  august: 7,
  agt: 7,
  agustus: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  okt: 9,
  oktober: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
  des: 11,
  desember: 11,
};

function parseMonthYearToken(
  token: string
): { month: number; year: number } | null {
  const cleaned = token.trim();
  const m = cleaned.match(
    new RegExp(`^(${MONTH_NAME_PATTERN})(?:['’](\\d{2})|\\s+(\\d{4}))$`, "i")
  );
  if (m) {
    const monthIdx = MONTH_INDEX_MAP[m[1].toLowerCase()];
    if (monthIdx === undefined) return null;
    const year = m[3]
      ? parseInt(m[3], 10)
      : (() => {
          const y2 = parseInt(m[2], 10);
          return y2 < 70 ? 2000 + y2 : 1900 + y2;
        })();
    return { month: monthIdx, year };
  }
  const yearOnly = cleaned.match(/^((?:19|20)\d{2})$/);
  if (yearOnly) {
    return { month: 0, year: parseInt(yearOnly[1], 10) };
  }
  return null;
}

function computeAutoDuration(periodText: string): string {
  const parts = periodText.split(/\s*s\.d\.\s*/i);
  if (parts.length !== 2) return "";
  const start = parseMonthYearToken(parts[0]);
  if (!start) return "";
  const endToken = parts[1].trim();
  const end = CURRENT_KEYWORD_RE.test(endToken)
    ? (() => {
        const now = new Date();
        return { month: now.getMonth(), year: now.getFullYear() };
      })()
    : parseMonthYearToken(endToken);
  if (!end) return "";

  const totalMonths = (end.year - start.year) * 12 + (end.month - start.month);
  if (totalMonths <= 0 || totalMonths > 720) return "";
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years > 0 && months > 0) return `${years} thn ${months} bln`;
  if (years > 0) return `${years} thn`;
  return `${months} bln`;
}

function normalizePeriodAndDuration(rawLine: string): {
  period: string;
  duration: string;
  isCurrent: boolean;
} {
  const stripped = rawLine
    .replace(/^Diterbitkan pada:?\s*/i, "")
    .replace(/\s*[-\u2013\u2014]\s*$/, "")
    .trim();

  let periodRaw = stripped;
  let duration = "";

  const segments = stripped.split(/\s*[·•|]\s*/);
  if (
    segments.length >= 2 &&
    DURATION_TEXT_RE.test(segments[segments.length - 1])
  ) {
    duration = segments.pop()!.trim();
    periodRaw = segments.join(" · ").trim();
  }

  const period = localizeScrapedTerms(
    periodRaw
      .replace(/\s*(?:[-\u2013\u2014]|\bto\b|\bhingga\b)\s*/gi, " s.d. ")
      .replace(/\s{2,}/g, " ")
      .trim()
  );
  const isCurrent = CURRENT_KEYWORD_RE.test(period);

  if (!duration) {
    duration = computeAutoDuration(period);
  }

  return {
    period,
    duration: localizeScrapedTerms(duration),
    isCurrent,
  };
}

function splitSubtitleAndBadge(rawSubtitle: string): {
  subtitle: string;
  badge: string;
} {
  const parts = rawSubtitle.split(/\s*[·|]\s*/);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1].trim();
    if (WORK_BADGE_RE.test(last)) {
      parts.pop();
      return {
        subtitle: localizeScrapedTerms(parts.join(" · ").trim()),
        badge: localizeScrapedTerms(last),
      };
    }
  }
  return { subtitle: localizeScrapedTerms(rawSubtitle.trim()), badge: "" };
}

function extractWorkBadgeFromRole(roleText: string): string {
  if (/\b(?:intern|internship|magang|pkl)\b/i.test(roleText)) return "Magang";
  if (/\b(?:freelance|pekerja lepas)\b/i.test(roleText)) return "Freelance";
  if (/\b(?:contract|kontrak)\b/i.test(roleText)) return "Kontrak";
  if (/\b(?:part[- ]?time|paruh waktu)\b/i.test(roleText)) return "Paruh Waktu";
  if (/\b(?:volunteer|relawan|sukarelawan)\b/i.test(roleText)) return "Relawan";
  return "";
}

function extractMetaBadge(text: string): {
  cleanText: string;
  metaBadge: string;
} {
  const match = text.match(IPK_GPA_RE);
  if (!match) {
    return { cleanText: text.trim(), metaBadge: "" };
  }
  const value = match[1].replace(/\s*\/\s*/, "/").trim();
  const metaBadge = `IPK ${value}`;
  const cleaned = text
    .replace(IPK_GPA_RE, "")
    .replace(/\s*[|·•,]\s*$/, "")
    .replace(/^\s*[|·•,]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { cleanText: cleaned, metaBadge };
}

function isBulletOrNumbered(line: string): boolean {
  return BULLET_PREFIX_RE.test(line) || NUMBERED_PREFIX_RE.test(line);
}

function normalizeHeadingPrefix(rawPrefix: string): string {
  return rawPrefix
    .replace(/[\s|·•,\-\u2013\u2014]+$/, "")
    .replace(/(\S)-\s+([A-Z])/g, "$1 · $2")
    .replace(/\s+-\s+/g, " · ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function parseTrailingDateLine(line: string): {
  prefix: string;
  dateRaw: string;
} | null {
  if (!line || isBulletOrNumbered(line)) return null;

  const parenMatch = line.match(TRAILING_PAREN_DATE_RE);
  if (parenMatch) {
    const prefix = normalizeHeadingPrefix(parenMatch[1]);
    if (
      prefix.length >= 3 &&
      !ACTION_VERB_START_RE.test(prefix) &&
      !/^periode\b/i.test(prefix)
    ) {
      const dateRaw = parenMatch[3]
        ? `${parenMatch[2]} · ${parenMatch[3]}`
        : parenMatch[2];
      return { prefix, dateRaw: dateRaw.trim() };
    }
  }

  const bareMatch = line.match(TRAILING_BARE_RANGE_RE);
  if (bareMatch) {
    const prefix = normalizeHeadingPrefix(bareMatch[1]);
    if (
      prefix.length >= 3 &&
      !ACTION_VERB_START_RE.test(prefix) &&
      !/^periode\b/i.test(prefix) &&
      !/[.;!?]$/.test(prefix)
    ) {
      const dateRaw = bareMatch[3]
        ? `${bareMatch[2]} · ${bareMatch[3]}`
        : bareMatch[2];
      return { prefix, dateRaw: dateRaw.trim() };
    }
  }

  return null;
}

export interface UntangledCandidateSections {
  education: string;
  experience: string;
  certificates: string;
  organizations: string;
  about: string;
  extraSkills: string[];
  wasUntangled: boolean;
}

export interface LatestEducationSummary {
  primary: string;
  secondary: string;
}

type SectionTargetBucket =
  | "education"
  | "experience"
  | "certificates"
  | "organizations"
  | "about"
  | "skills";

function mapCvHeadingToBucket(line: string): SectionTargetBucket | null {
  const key = matchCvSectionHeading(line);
  if (!key) return null;
  if (key === "education") return "education";
  if (key === "experience") return "experience";
  if (key === "certificates") return "certificates";
  if (key === "organizations") return "organizations";
  if (key === "summary") return "about";
  if (key === "skills") return "skills";
  return null;
}

function isPureEducationText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (WORK_ROLE_OR_COMPANY_RE.test(clean) || ACTION_VERB_START_RE.test(clean)) {
    return false;
  }
  return CAMPUS_NAME_RE.test(clean) || PURE_EDU_DEGREE_RE.test(clean);
}

function isPureWorkLine(line: string): boolean {
  const clean = line.trim();
  if (!clean) return false;
  if (CAMPUS_NAME_RE.test(clean) || PURE_EDU_DEGREE_RE.test(clean)) {
    return false;
  }
  return (
    COMPANY_OR_ORG_RE.test(clean) ||
    /^(?:Jabatan|Posisi|Masa\s*Kerja|Memiliki\s+pengalaman\s+kerja)\b/i.test(
      clean
    ) ||
    ACTION_VERB_START_RE.test(clean)
  );
}

function appendUniqueSectionText(existing: string, incoming: string): string {
  const nextTrim = incoming.trim();
  if (!nextTrim) return existing;
  const currentTrim = existing.trim();
  if (!currentTrim) return nextTrim;
  const firstLine =
    nextTrim
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) || "";
  if (
    firstLine &&
    currentTrim.toLowerCase().includes(firstLine.toLowerCase())
  ) {
    return currentTrim;
  }
  return `${currentTrim}\n\n${nextTrim}`;
}

export function untangleCandidateSections(
  candidate: Pick<
    CandidateRecord,
    | "pendidikan"
    | "tabel_pendidikan"
    | "pengalaman_kerja"
    | "tabel_pengalaman"
    | "sertifikat"
    | "organisasi"
    | "tentang_saya"
    | "profil_lengkap_raw"
  >
): UntangledCandidateSections {
  const buckets: Record<
    "education" | "experience" | "certificates" | "organizations" | "about",
    string
  > = {
    education: cleanDisplayText(resolveCleanEducationField(candidate)),
    experience: cleanDisplayText(
      candidate.pengalaman_kerja || candidate.tabel_pengalaman
    ),
    certificates: cleanDisplayText(candidate.sertifikat),
    organizations: cleanDisplayText(candidate.organisasi),
    about: cleanDisplayText(candidate.tentang_saya),
  };

  const extraSkills: string[] = [];
  let wasUntangled = false;

  const sourceOrder: Array<keyof typeof buckets> = [
    "education",
    "experience",
    "certificates",
    "organizations",
    "about",
  ];

  for (const fieldKey of sourceOrder) {
    const rawText = buckets[fieldKey];
    if (!rawText) continue;
    const lines = rawText.split("\n");
    let hasForeignHeading = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const mapped = mapCvHeadingToBucket(trimmed);
      if (mapped && mapped !== fieldKey) {
        hasForeignHeading = true;
        break;
      }
      if (fieldKey === "education" && EMBEDDED_EXPERIENCE_HEADING_RE.test(trimmed)) {
        hasForeignHeading = true;
        break;
      }
    }
    if (!hasForeignHeading) continue;

    const keptLines: string[] = [];
    const routedBuckets: Record<SectionTargetBucket, string[]> = {
      education: [],
      experience: [],
      certificates: [],
      organizations: [],
      about: [],
      skills: [],
    };
    let activeTarget: SectionTargetBucket = fieldKey;

    for (const line of lines) {
      const trimmed = line.trim();
      const mapped =
        trimmed
          ? mapCvHeadingToBucket(trimmed) ||
            (fieldKey === "education" &&
            EMBEDDED_EXPERIENCE_HEADING_RE.test(trimmed)
              ? "experience"
              : null)
          : null;

      if (mapped && mapped !== activeTarget) {
        activeTarget = mapped;
        wasUntangled = true;
        continue;
      }
      if (activeTarget === fieldKey) {
        keptLines.push(line);
      } else {
        routedBuckets[activeTarget].push(line);
      }
    }

    buckets[fieldKey] = keptLines.join("\n").trim();
    for (const targetKey of sourceOrder) {
      if (targetKey === fieldKey) continue;
      const chunk = routedBuckets[targetKey].join("\n").trim();
      if (chunk) {
        buckets[targetKey] = appendUniqueSectionText(buckets[targetKey], chunk);
      }
    }
    if (routedBuckets.skills.length > 0) {
      for (const sk of parseSkillChips(routedBuckets.skills.join("\n"))) {
        if (!extraSkills.some((e) => e.toLowerCase() === sk.toLowerCase())) {
          extraSkills.push(sk);
        }
      }
    }
  }

  for (const fieldKey of ["education", "experience"] as const) {
    if (!buckets[fieldKey]) continue;
    const kept: string[] = [];
    for (const line of buckets[fieldKey].split("\n")) {
      if (isSalaryOnlyDisplayLine(line)) {
        wasUntangled = true;
        continue;
      }
      kept.push(line);
    }
    buckets[fieldKey] = kept.join("\n").trim();
  }

  if (buckets.experience) {
    const expBlocks = buckets.experience.split(/\n\s*\n/);
    const keptBlocks: string[] = [];
    for (const block of expBlocks) {
      const blockLines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (blockLines.length === 0) continue;

      const blockHasWorkIndicator = blockLines.some(
        (l) =>
          WORK_ROLE_OR_COMPANY_RE.test(l) || ACTION_VERB_START_RE.test(l)
      );
      const blockHasEduIndicator = blockLines.some(
        (l) => CAMPUS_NAME_RE.test(l) || PURE_EDU_DEGREE_RE.test(l)
      );

      if (blockHasEduIndicator && !blockHasWorkIndicator) {
        buckets.education = appendUniqueSectionText(buckets.education, block);
        wasUntangled = true;
        continue;
      }

      if (expBlocks.length === 1 && blockLines.length > 1) {
        const keptSingleLines: string[] = [];
        for (let i = 0; i < blockLines.length; i++) {
          const line = blockLines[i];
          const prevLine = blockLines[i - 1] || "";
          const nextLine = blockLines[i + 1] || "";
          const adjacentHasWork =
            WORK_ROLE_OR_COMPANY_RE.test(prevLine) ||
            WORK_ROLE_OR_COMPANY_RE.test(nextLine);
          if (isPureEducationText(line) && !adjacentHasWork) {
            buckets.education = appendUniqueSectionText(buckets.education, line);
            wasUntangled = true;
            continue;
          }
          keptSingleLines.push(line);
        }
        if (keptSingleLines.length > 0) {
          keptBlocks.push(keptSingleLines.join("\n"));
        }
      } else {
        keptBlocks.push(block);
      }
    }
    buckets.experience = keptBlocks.join("\n\n").trim();
  }

  if (buckets.education) {
    const eduLines = buckets.education
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const hasEduLine = eduLines.some(
      (l) => CAMPUS_NAME_RE.test(l) || PURE_EDU_DEGREE_RE.test(l)
    );
    if (hasEduLine) {
      const workLinesInEdu: string[] = [];
      const cleanEduLines: string[] = [];
      for (const line of eduLines) {
        if (isPureWorkLine(line)) {
          workLinesInEdu.push(line);
          wasUntangled = true;
        } else {
          cleanEduLines.push(line);
        }
      }
      if (workLinesInEdu.length > 0 && cleanEduLines.length > 0) {
        buckets.education = cleanEduLines.join("\n");
        buckets.experience = appendUniqueSectionText(
          buckets.experience,
          workLinesInEdu.join("\n")
        );
      }
    }
  }

  if (buckets.education && buckets.experience) {
    const eduNormSet = new Set(
      buckets.education
        .split("\n")
        .map((l) => l.trim().toLowerCase())
        .filter((l) => l.length > 4)
    );
    const expLines = buckets.experience.split("\n");
    const dedupedExpLines: string[] = [];
    for (const line of expLines) {
      const trimmed = line.trim();
      const norm = trimmed.toLowerCase();
      if (
        norm.length > 4 &&
        eduNormSet.has(norm) &&
        !DATE_LINE_RE.test(trimmed) &&
        !WORK_ROLE_OR_COMPANY_RE.test(trimmed)
      ) {
        wasUntangled = true;
        continue;
      }
      dedupedExpLines.push(line);
    }
    buckets.experience = dedupedExpLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  return {
    education: buckets.education,
    experience: buckets.experience,
    certificates: buckets.certificates,
    organizations: buckets.organizations,
    about: buckets.about,
    extraSkills,
    wasUntangled,
  };
}

export function splitEmbeddedExperienceFromEducation(
  educationRaw: string | null | undefined,
  experienceRaw: string | null | undefined
): {
  education: string;
  experience: string;
  wasUntangled: boolean;
} {
  const eduCleaned = cleanDisplayText(educationRaw);
  const expCleaned = cleanDisplayText(experienceRaw);
  if (!eduCleaned) {
    return {
      education: "",
      experience: expCleaned,
      wasUntangled: false,
    };
  }

  const lines = eduCleaned.split("\n");
  const splitIdx = lines.findIndex((line) =>
    EMBEDDED_EXPERIENCE_HEADING_RE.test(line.trim())
  );

  if (splitIdx < 0) {
    return {
      education: eduCleaned,
      experience: expCleaned,
      wasUntangled: false,
    };
  }

  const cleanEdu = lines.slice(0, splitIdx).join("\n").trim();
  const leakedTail = lines.slice(splitIdx + 1).join("\n").trim();

  if (!leakedTail) {
    return {
      education: cleanEdu,
      experience: expCleaned,
      wasUntangled: true,
    };
  }

  const firstLeakedLine =
    leakedTail.split("\n").find((l) => l.trim())?.trim() || "";
  if (
    expCleaned &&
    firstLeakedLine &&
    expCleaned.toLowerCase().includes(firstLeakedLine.toLowerCase())
  ) {
    return {
      education: cleanEdu,
      experience: expCleaned,
      wasUntangled: true,
    };
  }

  return {
    education: cleanEdu,
    experience: [expCleaned, leakedTail].filter(Boolean).join("\n\n"),
    wasUntangled: true,
  };
}

function sanitizeEducationSegment(raw: string): string {
  return localizeScrapedTerms(raw)
    .replace(/\s*(?:\.{2,}|…)+$/, "")
    .replace(/\s+[-\u2013\u2014]\s+/g, " · ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function getEducationDegreeRank(text: string): number {
  const u = text.toUpperCase();
  if (/\bS3\b|DOKTOR|PH\.?D|DOCTORATE/.test(u)) return 6;
  if (/\bS2\b|MAGISTER|MASTER|\bM\.?(?:B\.?A|M|KOM|SC|A)\b/.test(u)) return 5;
  if (/\bS1\b|\bD4\b|SARJANA|BACHELOR|\bS\.?(?:E|KOM|T|AK|PSI|H|SOS|PD)\b/.test(u)) {
    return 4;
  }
  if (/\bD3\b|DIPLOMA|ASSOCIATE|\bA\.?MD\b/.test(u)) return 3;
  if (/\bD1\b|\bD2\b/.test(u)) return 2;
  if (/\bSMA\b|\bSMK\b|SLTA|MADRASAH|\bMAN\s+\d+|HIGH SCHOOL/.test(u)) return 1;
  return 0;
}

function getLatestYearFromPeriod(period: string, isCurrent: boolean): number {
  if (isCurrent) return new Date().getFullYear() + 1;
  const fullYears = Array.from(period.matchAll(/\b((?:19|20)\d{2})\b/g)).map(
    (m) => parseInt(m[1], 10)
  );
  if (fullYears.length > 0) return Math.max(...fullYears);
  const shortYears = Array.from(period.matchAll(/['’](\d{2})\b/g)).map((m) => {
    const y2 = parseInt(m[1], 10);
    return y2 < 70 ? 2000 + y2 : 1900 + y2;
  });
  if (shortYears.length > 0) return Math.max(...shortYears);
  return 0;
}

export function extractLatestEducationSummary(
  candidate: Pick<
    CandidateRecord,
    | "pendidikan"
    | "tabel_pendidikan"
    | "pengalaman_kerja"
    | "tabel_pengalaman"
    | "sertifikat"
    | "organisasi"
    | "tentang_saya"
    | "profil_lengkap_raw"
  >
): LatestEducationSummary {
  const untangled = untangleCandidateSections(candidate);
  const source =
    untangled.education || cleanDisplayText(candidate.tabel_pendidikan);
  if (!source) {
    return { primary: "", secondary: "" };
  }

  const entries = parseTimelineEntries(source, { mode: "education" });
  if (entries.length > 0) {
    let best = entries[0];
    let bestYear = getLatestYearFromPeriod(best.period, best.isCurrent);
    let bestRank = getEducationDegreeRank(`${best.title} ${best.subtitle}`);

    for (let i = 1; i < entries.length; i++) {
      const candEntry = entries[i];
      const candYear = getLatestYearFromPeriod(
        candEntry.period,
        candEntry.isCurrent
      );
      const candRank = getEducationDegreeRank(
        `${candEntry.title} ${candEntry.subtitle}`
      );
      if (
        candYear > bestYear ||
        (candYear === bestYear && candRank > bestRank)
      ) {
        best = candEntry;
        bestYear = candYear;
        bestRank = candRank;
      }
    }

    let rawPrimary = sanitizeEducationSegment(best.title);
    let rawCampus = sanitizeEducationSegment(best.subtitle);

    if (
      rawCampus &&
      CAMPUS_NAME_RE.test(rawPrimary) &&
      !CAMPUS_NAME_RE.test(rawCampus)
    ) {
      const swapped = rawPrimary;
      rawPrimary = rawCampus;
      rawCampus = swapped;
    }

    if (!rawCampus) {
      const tableCampus = sanitizeEducationSegment(
        extractCampusName({
          pendidikan: "",
          tabel_pendidikan: candidate.tabel_pendidikan,
        })
      );
      if (
        tableCampus &&
        !rawPrimary.toLowerCase().includes(tableCampus.toLowerCase())
      ) {
        rawCampus = tableCampus;
      }
    }

    const periodClean = sanitizeEducationSegment(best.period);
    const metaClean = best.metaBadge
      ? sanitizeEducationSegment(best.metaBadge)
      : "";
    const secondary = [rawCampus, periodClean, metaClean]
      .filter(Boolean)
      .join(" · ");

    return {
      primary: rawPrimary,
      secondary,
    };
  }

  const lines = source
    .split("\n")
    .map((l) => l.trim())
    .filter(
      (l) =>
        Boolean(l) &&
        !NOISE_LINE_RE.test(l) &&
        !isBulletOrNumbered(l) &&
        !TAG_LIST_LABEL_RE.test(l) &&
        !isPureWorkLine(l)
    );

  if (lines.length === 0) {
    return { primary: "", secondary: "" };
  }

  const firstEduIdx = lines.findIndex(
    (l) => CAMPUS_NAME_RE.test(l) || PURE_EDU_DEGREE_RE.test(l)
  );
  const effectiveLines = firstEduIdx > 0 ? lines.slice(firstEduIdx) : lines;

  const firstMeta = extractMetaBadge(effectiveLines[0]);
  const secondMeta = effectiveLines[1]
    ? extractMetaBadge(effectiveLines[1])
    : { cleanText: "", metaBadge: "" };

  let line0 = sanitizeEducationSegment(
    firstMeta.cleanText || effectiveLines[0]
  );
  let line1 = effectiveLines[1]
    ? sanitizeEducationSegment(secondMeta.cleanText || effectiveLines[1])
    : "";

  if (line1 && CAMPUS_NAME_RE.test(line0) && !CAMPUS_NAME_RE.test(line1)) {
    const swapped = line0;
    line0 = line1;
    line1 = swapped;
  }

  if (line1 && line1.toLowerCase() === line0.toLowerCase()) {
    line1 = "";
  }

  if (!line1) {
    const tableCampus = sanitizeEducationSegment(
      extractCampusName({
        pendidikan: "",
        tabel_pendidikan: candidate.tabel_pendidikan,
      })
    );
    if (
      tableCampus &&
      !line0.toLowerCase().includes(tableCampus.toLowerCase())
    ) {
      line1 = tableCampus;
    }
  }

  const metaBadge = sanitizeEducationSegment(
    firstMeta.metaBadge || secondMeta.metaBadge || ""
  );
  const secondary = [line1, metaBadge].filter(Boolean).join(" · ");

  return {
    primary: line0,
    secondary,
  };
}

type LineMarker =
  | { kind: "standalone"; index: number; dateRaw: string }
  | { kind: "trailing"; index: number; prefix: string; dateRaw: string };

function isSentenceLikeLine(line: string): boolean {
  return (
    isBulletOrNumbered(line) ||
    ACTION_VERB_START_RE.test(line) ||
    line.length > 75 ||
    /[.;!?]$/.test(line)
  );
}

export function parseTimelineEntries(
  raw: string | null | undefined,
  options?: { mode?: "work" | "education" | "generic" }
): TimelineEntry[] {
  const cleaned = cleanDisplayText(raw);
  if (!cleaned) return [];

  const mode = options?.mode ?? "generic";
  const lines = cleaned
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !NOISE_LINE_RE.test(l));

  if (lines.length === 0) return [];

  const markers: LineMarker[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (DATE_LINE_RE.test(lines[i]) && lines[i].length <= 65) {
      markers.push({ kind: "standalone", index: i, dateRaw: lines[i] });
      continue;
    }
    const trailing = parseTrailingDateLine(lines[i]);
    if (trailing) {
      markers.push({
        kind: "trailing",
        index: i,
        prefix: trailing.prefix,
        dateRaw: trailing.dateRaw,
      });
    }
  }

  if (markers.length > 0) {
    const startLineOfMarker: number[] = markers.map((marker, idx) => {
      if (marker.kind === "trailing") return marker.index;
      const prevMarkerEnd = idx === 0 ? 0 : markers[idx - 1].index + 1;
      const titleIdx = marker.index - 1;
      if (
        titleIdx < prevMarkerEnd ||
        isBulletOrNumbered(lines[titleIdx]) ||
        lines[titleIdx].length > 140
      ) {
        return marker.index;
      }
      const companyAboveIdx = titleIdx - 1;
      const nextLineAfterDate = lines[marker.index + 1] || "";
      if (
        companyAboveIdx >= prevMarkerEnd &&
        !isBulletOrNumbered(lines[companyAboveIdx]) &&
        lines[companyAboveIdx].length <= 100 &&
        (COMPANY_OR_ORG_RE.test(lines[companyAboveIdx]) ||
          lines[companyAboveIdx].includes(" · ")) &&
        nextLineAfterDate &&
        isSentenceLikeLine(nextLineAfterDate)
      ) {
        return companyAboveIdx;
      }
      return titleIdx;
    });

    const entries: TimelineEntry[] = [];
    for (let i = 0; i < markers.length; i++) {
      const marker = markers[i];
      const { period, duration, isCurrent } = normalizePeriodAndDuration(
        marker.dateRaw
      );
      const bodyEnd =
        i + 1 < markers.length ? startLineOfMarker[i + 1] : lines.length;
      const afterLines = lines.slice(
        marker.index + 1,
        Math.max(marker.index + 1, bodyEnd)
      );

      let title = "";
      let subtitle = "";
      let badge = "";
      let metaBadge = "";
      let descriptionLines = afterLines;

      if (marker.kind === "standalone") {
        const consumedAboveCount = marker.index - startLineOfMarker[i];
        const aboveTitle =
          consumedAboveCount >= 1
            ? localizeScrapedTerms(lines[marker.index - 1])
            : "";
        const aboveCompany =
          consumedAboveCount === 2
            ? localizeScrapedTerms(lines[marker.index - 2])
            : "";

        title = aboveTitle;
        if (aboveCompany) {
          subtitle = aboveCompany;
        } else if (
          afterLines.length > 0 &&
          !isBulletOrNumbered(afterLines[0]) &&
          afterLines[0].length <= 120
        ) {
          const split = splitSubtitleAndBadge(afterLines[0]);
          subtitle = split.subtitle;
          badge = split.badge;
          descriptionLines = afterLines.slice(1);
        }

        if (!title && subtitle) {
          title = subtitle;
          subtitle = "";
        }
      } else {
        const headingPrefix = localizeScrapedTerms(marker.prefix);
        const firstBody =
          afterLines.length > 0 && !isSentenceLikeLine(afterLines[0])
            ? localizeScrapedTerms(afterLines[0])
            : "";

        if (
          mode === "work" &&
          firstBody &&
          firstBody.length <= 75 &&
          (COMPANY_OR_ORG_RE.test(headingPrefix) ||
            headingPrefix.includes(" · ") ||
            headingPrefix === headingPrefix.toUpperCase())
        ) {
          const splitSub = splitSubtitleAndBadge(headingPrefix);
          title = firstBody;
          subtitle = splitSub.subtitle;
          badge = splitSub.badge || extractWorkBadgeFromRole(firstBody);
          descriptionLines = afterLines.slice(1);
        } else if (
          mode === "education" &&
          firstBody &&
          firstBody.length <= 110 &&
          CAMPUS_NAME_RE.test(headingPrefix)
        ) {
          title = firstBody;
          subtitle = headingPrefix;
          descriptionLines = afterLines.slice(1);
        } else {
          const splitParts = headingPrefix.split(/\s*[|·]\s*/);
          if (
            mode === "work" &&
            splitParts.length === 2 &&
            splitParts[0].length <= 65 &&
            splitParts[1].length <= 75 &&
            COMPANY_OR_ORG_RE.test(splitParts[1])
          ) {
            title = splitParts[0].trim();
            subtitle = splitParts[1].trim();
            badge = extractWorkBadgeFromRole(title);
          } else {
            title = headingPrefix;
            if (firstBody && firstBody.length <= 95) {
              const split = splitSubtitleAndBadge(firstBody);
              subtitle = split.subtitle;
              badge = split.badge;
              descriptionLines = afterLines.slice(1);
            }
          }
        }
      }

      if (mode === "work" && !badge && title) {
        badge = extractWorkBadgeFromRole(title);
      }

      if (mode === "education") {
        const fromTitle = extractMetaBadge(title);
        if (fromTitle.metaBadge) {
          title = fromTitle.cleanText || title;
          metaBadge = fromTitle.metaBadge;
        }
        const fromSubtitle = extractMetaBadge(subtitle);
        if (fromSubtitle.metaBadge) {
          subtitle = fromSubtitle.cleanText;
          metaBadge = metaBadge || fromSubtitle.metaBadge;
        }
        if (!metaBadge && descriptionLines.length > 0) {
          const remainingDesc: string[] = [];
          for (const dLine of descriptionLines) {
            if (!metaBadge) {
              const fromDesc = extractMetaBadge(dLine);
              if (fromDesc.metaBadge) {
                metaBadge = fromDesc.metaBadge;
                if (fromDesc.cleanText) {
                  remainingDesc.push(fromDesc.cleanText);
                }
                continue;
              }
            }
            remainingDesc.push(dLine);
          }
          descriptionLines = remainingDesc;
        }
      }

      entries.push({
        title,
        period,
        duration,
        isCurrent,
        subtitle,
        badge,
        ...(metaBadge ? { metaBadge } : {}),
        descriptionLines,
      });
    }
    return entries;
  }

  const inlineEntries: TimelineEntry[] = [];
  for (const line of lines) {
    const m = line.match(INLINE_TIMELINE_RE);
    if (!m) continue;
    const { period, duration, isCurrent } = normalizePeriodAndDuration(m[3]);
    inlineEntries.push({
      title: localizeScrapedTerms(m[1].trim()),
      period,
      duration,
      isCurrent,
      subtitle: localizeScrapedTerms(m[2].trim()),
      badge: "",
      descriptionLines: [],
    });
  }

  if (
    inlineEntries.length > 0 &&
    inlineEntries.length >= Math.ceil(lines.length / 2)
  ) {
    return inlineEntries;
  }

  return [];
}

function endsWithContinuationMarker(text: string): boolean {
  return /(?:,|;|\(|:\s*$|\b(?:dan|serta|atau|untuk|dengan|termasuk|seperti|melalui|dari|ke|yang|and|or|with|including|such\s+as))$/i.test(
    text.trim()
  );
}

function splitTagItems(rawList: string): string[] {
  return rawList
    .split(/[,;]+/)
    .map((item) => item.replace(/\.\s*$/, "").trim())
    .filter((item) => item.length > 1);
}

export function parseDescriptionLines(
  lines: string[],
  options?: { promoteActionBullets?: boolean }
): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  const promoteActionBullets = Boolean(options?.promoteActionBullets);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || NOISE_LINE_RE.test(line)) continue;

    const numbered = line.match(NUMBERED_PREFIX_RE);
    if (numbered) {
      const idx = numbered[1];
      const text = numbered[2].trim();
      if (line.length <= 85 && text.endsWith(":")) {
        blocks.push({ type: "heading", text: `${idx}. ${text}` });
      } else {
        blocks.push({ type: "numbered", index: idx, text });
      }
      continue;
    }

    if (BULLET_PREFIX_RE.test(line)) {
      const text = line.replace(BULLET_PREFIX_RE, "").trim();
      if (text) {
        blocks.push({ type: "bullet", text });
      }
      continue;
    }

    const tagMatch = line.match(TAG_LIST_LABEL_RE);
    if (tagMatch) {
      const items = splitTagItems(tagMatch[2]);
      if (items.length >= 2) {
        blocks.push({ type: "tags", label: tagMatch[1].trim(), items });
        continue;
      }
    }

    if (line.length <= 85 && line.endsWith(":")) {
      blocks.push({ type: "heading", text: line });
      continue;
    }

    const prev = blocks[blocks.length - 1];
    const isNegativeMetric = /^-\d/.test(line);
    if (prev && prev.type === "tags" && !isNegativeMetric && !ACTION_VERB_START_RE.test(line)) {
      const extraItems = splitTagItems(line);
      if (extraItems.length > 0 && line.length <= 160 && !/[!?]$/.test(line)) {
        prev.items.push(...extraItems);
        continue;
      }
    }

    if (
      prev &&
      (prev.type === "bullet" ||
        prev.type === "numbered" ||
        prev.type === "paragraph") &&
      !isNegativeMetric &&
      (/^[a-z]/.test(line) ||
        (endsWithContinuationMarker(prev.text) &&
          !ACTION_VERB_START_RE.test(line)))
    ) {
      prev.text = `${prev.text} ${line}`;
      continue;
    }

    blocks.push({ type: "paragraph", text: line });
  }

  if (promoteActionBullets) {
    const actionIndices = blocks
      .map((b, idx) =>
        b.type === "paragraph" && ACTION_VERB_START_RE.test(b.text) ? idx : -1
      )
      .filter((idx) => idx >= 0);

    if (actionIndices.length >= 2) {
      for (const idx of actionIndices) {
        const block = blocks[idx];
        if (block.type === "paragraph") {
          blocks[idx] = { type: "bullet", text: block.text };
        }
      }
    }
  }

  return blocks;
}

function durationLabelToMonths(duration: string): number {
  if (!duration) return 0;
  let months = 0;
  const yr = duration.match(/(\d+)\s*(?:thn|tahun|yr|yrs|years?)/i);
  const mo = duration.match(/(\d+)\s*(?:bln|bulan|mo|mos|months?)/i);
  if (yr) months += parseInt(yr[1], 10) * 12;
  if (mo) months += parseInt(mo[1], 10);
  return months;
}

export function computeTotalTimelineDurationLabel(
  entries: TimelineEntry[]
): string {
  const totalMonths = entries.reduce(
    (sum, entry) => sum + durationLabelToMonths(entry.duration),
    0
  );
  if (totalMonths <= 0) return "";
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years > 0 && months > 0) return `${years} thn ${months} bln pengalaman`;
  if (years > 0) return `${years} thn pengalaman`;
  return `${months} bln pengalaman`;
}

function isLikelyQuestion(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.endsWith("?")) return true;
  return /^(?:sebutkan|berapa|apakah|jelaskan|ceritakan|bagaimana|mengapa|kapan|dimana|di mana|apa\s|siap|bersedia|ketersediaan|pengalaman|keahlian|domisili|gaji)\b/i.test(
    trimmed
  );
}

export function parseHrQaItems(raw: string | null | undefined): HrQaItem[] {
  const cleaned = cleanDisplayText(raw);
  if (!cleaned) return [];

  const chunks = cleaned
    .split(/\n\s*\n/)
    .map((chunk) =>
      chunk
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => Boolean(l) && !NOISE_LINE_RE.test(l))
    )
    .filter((lines) => lines.length > 0);

  const items: HrQaItem[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const current = chunks[i];
    if (current.length >= 2 && isLikelyQuestion(current[0])) {
      items.push({
        question: current[0],
        answers: current.slice(1),
      });
      continue;
    }

    if (
      current.length === 1 &&
      isLikelyQuestion(current[0]) &&
      i + 1 < chunks.length &&
      !isLikelyQuestion(chunks[i + 1][0])
    ) {
      items.push({
        question: current[0],
        answers: chunks[i + 1],
      });
      i += 1;
      continue;
    }

    items.push({
      question: current[0],
      answers: current.slice(1),
    });
  }

  return items;
}

export function parseSkillChips(
  raw: string | null | undefined,
  skillsList?: string[]
): string[] {
  const tokens: string[] = [];
  const cleaned = cleanDisplayText(raw);

  if (cleaned) {
    let current = "";
    let depth = 0;
    for (const ch of cleaned) {
      if (ch === "(") {
        depth += 1;
        current += ch;
      } else if (ch === ")") {
        depth = Math.max(0, depth - 1);
        current += ch;
      } else if ((ch === "," || ch === "\n" || ch === ";") && depth === 0) {
        if (current.trim()) tokens.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    if (current.trim()) tokens.push(current.trim());
  }

  for (const s of skillsList || []) {
    if (s && s.trim()) tokens.push(s.trim());
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of tokens) {
    const normalized = token.replace(/^[-•*]\s+/, "").trim();
    if (!normalized || NOISE_LINE_RE.test(normalized) || normalized === "-") {
      continue;
    }
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }

  return result;
}

const PREF_GROUP_HEADING_MAP: Record<string, string> = {
  minat: "Minat",
  interests: "Minat",
  "preferensi lokasi kerja": "Preferensi Lokasi Kerja",
  "preferred work location": "Preferensi Lokasi Kerja",
  "lokasi kerja": "Lokasi Kerja",
  "work location": "Lokasi Kerja",
  "ekspektasi gaji": "Ekspektasi Gaji",
  "gaji yang diharapkan": "Gaji yang Diharapkan",
  "expected salary": "Ekspektasi Gaji",
  "tipe pekerjaan": "Tipe Pekerjaan",
  "job type": "Tipe Pekerjaan",
  "work type": "Tipe Pekerjaan",
  "status pekerjaan": "Status Pekerjaan",
  "employment status": "Status Pekerjaan",
  ketersediaan: "Ketersediaan",
  availability: "Ketersediaan",
};

export function parseWorkPreferences(
  raw: string | null | undefined
): WorkPreferenceGroup[] {
  const cleaned = cleanDisplayText(raw);
  if (!cleaned) return [];

  const lines = cleaned
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !NOISE_LINE_RE.test(l));

  const groups: WorkPreferenceGroup[] = [];
  let activeGroup: WorkPreferenceGroup | null = null;

  for (const line of lines) {
    const mappedHeading = PREF_GROUP_HEADING_MAP[line.toLowerCase()];
    if (mappedHeading) {
      activeGroup = { label: mappedHeading, items: [] };
      groups.push(activeGroup);
      continue;
    }
    if (!activeGroup) {
      activeGroup = { label: "Preferensi", items: [] };
      groups.push(activeGroup);
    }
    activeGroup.items.push(localizeScrapedTerms(line));
  }

  return groups.filter((g) => g.items.length > 0);
}

export function cleanAboutText(raw: string | null | undefined): string {
  const cleaned = cleanDisplayText(raw);
  if (!cleaned) return "";
  return cleaned
    .split("\n")
    .filter((l) => !NOISE_LINE_RE.test(l.trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
