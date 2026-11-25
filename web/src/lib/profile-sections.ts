import { cleanDisplayText, localizeScrapedTerms } from "./format";

export { localizeScrapedTerms };

export interface TimelineEntry {
  title: string;
  period: string;
  duration: string;
  isCurrent: boolean;
  subtitle: string;
  badge: string;
  descriptionLines: string[];
}

export type DescriptionBlock =
  | { type: "heading"; text: string }
  | { type: "bullet"; text: string }
  | { type: "numbered"; index: string; text: string }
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

const DATE_LINE_RE = new RegExp(
  `^(?:Diterbitkan pada:?\\s*)?${DATE_TOKEN_PATTERN}(?:\\s*[-\\u2013\\u2014]\\s*(?:${DATE_TOKEN_PATTERN}|Sekarang|Present|Saat ini|Kini)?)?(?:\\s*[·•|]\\s*.+)?$`,
  "i"
);

const INLINE_TIMELINE_RE = new RegExp(
  `^(.+?)\\s*(?:\\||[-\\u2013\\u2014])\\s*(.+?)\\s*\\((${DATE_TOKEN_PATTERN}(?:\\s*[-\\u2013\\u2014]\\s*(?:${DATE_TOKEN_PATTERN}|Sekarang|Present|Saat ini|Kini))?(?:\\s*[·•|]\\s*[^)]+)?)\\)\\s*$`,
  "i"
);

const CURRENT_KEYWORD_RE = /\b(?:Sekarang|Present|Saat ini|Kini)\b/i;
const DURATION_TEXT_RE = /\b\d+\s*(?:thn|tahun|bln|bulan|yr|yrs|years?|mo|mos|months?)\b/i;
const BULLET_PREFIX_RE = /^(?:[•*°◦▪▸►]\s*|-(?:\s+|\s*(?=[A-Za-z])))/;
const NUMBERED_PREFIX_RE = /^(\d{1,2})[.)]\s*(?=[^\d\s])(.+)$/;
const WORK_BADGE_RE =
  /^(?:magang|intern|internship|freelance|kontrak|contract|paruh waktu|part[- ]?time|full[- ]?time|penuh waktu|sukarelawan|relawan|volunteer)$/i;
const NOISE_LINE_RE =
  /^(?:selengkapnya|lihat semua|view all|lihat|link pendukung|portofolio\/situs web)$/i;

const ENGLISH_PROFILE_TOKEN_RE =
  /\b(?:the|and|with|for|from|that|this|have|has|was|were|are|assisted|prepared|managed|responsible|worked|graduated|monthly|statements|entries|including|across|under|during|between|through|ensure|ensuring|maintain|maintaining|developed|supported|duties|responsibilities|achievements)\b/gi;

export function hasEnglishProfileContent(
  fields: Array<string | null | undefined>
): boolean {
  const joined = fields.filter(Boolean).join("\n");
  if (!joined) return false;
  const matches = joined.match(ENGLISH_PROFILE_TOKEN_RE);
  if (!matches || matches.length < 4) return false;
  const unique = new Set(matches.map((m) => m.toLowerCase()));
  return unique.size >= 3;
}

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
  const m = token
    .trim()
    .match(new RegExp(`^(${MONTH_NAME_PATTERN})(?:['’](\\d{2})|\\s+(\\d{4}))$`, "i"));
  if (!m) return null;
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
      .replace(/\s*[-\u2013\u2014]\s*/g, " s.d. ")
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

function isBulletOrNumbered(line: string): boolean {
  return BULLET_PREFIX_RE.test(line) || NUMBERED_PREFIX_RE.test(line);
}

export function parseTimelineEntries(raw: string | null | undefined): TimelineEntry[] {
  const cleaned = cleanDisplayText(raw);
  if (!cleaned) return [];

  const lines = cleaned
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !NOISE_LINE_RE.test(l));

  if (lines.length === 0) return [];

  const dateIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (DATE_LINE_RE.test(lines[i]) && lines[i].length <= 65) {
      dateIndices.push(i);
    }
  }

  if (dateIndices.length > 0) {
    const entries: TimelineEntry[] = [];
    for (let i = 0; i < dateIndices.length; i++) {
      const dateIdx = dateIndices[i];
      const prevContentFloor = i === 0 ? 0 : dateIndices[i - 1] + 1;
      const candidateTitleIdx = dateIdx - 1;
      const hasDistinctTitle =
        candidateTitleIdx >= prevContentFloor &&
        !isBulletOrNumbered(lines[candidateTitleIdx]) &&
        lines[candidateTitleIdx].length <= 140;

      const title = hasDistinctTitle
        ? localizeScrapedTerms(lines[candidateTitleIdx])
        : "";
      const { period, duration, isCurrent } = normalizePeriodAndDuration(
        lines[dateIdx]
      );

      const nextDateIdx =
        i + 1 < dateIndices.length ? dateIndices[i + 1] : lines.length;
      let bodyEnd = nextDateIdx;
      if (i + 1 < dateIndices.length) {
        const nextTitleIdx = nextDateIdx - 1;
        if (
          nextTitleIdx > dateIdx &&
          !isBulletOrNumbered(lines[nextTitleIdx]) &&
          lines[nextTitleIdx].length <= 140
        ) {
          bodyEnd = nextTitleIdx;
        }
      }

      const afterLines = lines.slice(dateIdx + 1, Math.max(dateIdx + 1, bodyEnd));
      let subtitle = "";
      let badge = "";
      let descriptionLines = afterLines;

      if (
        afterLines.length > 0 &&
        !isBulletOrNumbered(afterLines[0]) &&
        afterLines[0].length <= 120
      ) {
        const split = splitSubtitleAndBadge(afterLines[0]);
        subtitle = split.subtitle;
        badge = split.badge;
        descriptionLines = afterLines.slice(1);
      }

      entries.push({
        title: title || subtitle,
        period,
        duration,
        isCurrent,
        subtitle: title ? subtitle : "",
        badge,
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

  if (inlineEntries.length > 0 && inlineEntries.length >= Math.ceil(lines.length / 2)) {
    return inlineEntries;
  }

  return [];
}

export function parseDescriptionLines(lines: string[]): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];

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

    if (line.length <= 85 && line.endsWith(":")) {
      blocks.push({ type: "heading", text: line });
      continue;
    }

    const prev = blocks[blocks.length - 1];
    if (
      prev &&
      (prev.type === "bullet" ||
        prev.type === "numbered" ||
        prev.type === "paragraph") &&
      /^[a-z]/.test(line)
    ) {
      prev.text = `${prev.text} ${line}`;
      continue;
    }

    blocks.push({ type: "paragraph", text: line });
  }

  return blocks;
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
