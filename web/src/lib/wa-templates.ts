import { APP_BRAND } from "./app-config";
import { REJECT_REASONS } from "./constants";
import { SCREENING_QUESTION_TEMPLATES } from "./job-intake";

export type WaTemplateKey = "interview" | "test" | "reminder" | "reject";
export type WaLaunchMode = "app" | "web";
export type TimezoneCode = "WIB" | "WITA" | "WIT";

export interface ScoreThresholds {
  strong: number;
  medium: number;
}

export interface ScorecardLabels {
  communication: string;
  technical: string;
  attitude: string;
  culture_fit: string;
}

export interface WorkspaceWaSettings {
  app_name: string;
  app_subtitle: string;
  company_name: string;
  default_city: string;
  default_location: string;
  timezone: TimezoneCode;
  default_interview_time: string;
  default_interview_duration_minutes: number;
  score_thresholds: ScoreThresholds;
  reject_reasons: string[];
  screening_question_templates: string[];
  scorecard_labels: ScorecardLabels;
  templates: Record<WaTemplateKey, string> & {
    share_shortlist: string;
  };
}

export const WA_SETTINGS_PRESET_NAME = "__system_wa_settings";

export const DEFAULT_SCORE_THRESHOLDS: ScoreThresholds = {
  strong: 75,
  medium: 50,
};

export const DEFAULT_SCORECARD_LABELS: ScorecardLabels = {
  communication: "Komunikasi",
  technical: "Teknis",
  attitude: "Sikap",
  culture_fit: "Budaya Kerja",
};

export const DEFAULT_SHARE_SHORTLIST_TEMPLATE =
  "Halo Bapak/Ibu, berikut daftar kandidat Shortlist untuk posisi {posisi} ({jumlah} kandidat): {link}";

export const TIMEZONE_CONFIG: Record<
  TimezoneCode,
  { offset: string; iana: string; label: string }
> = {
  WIB: {
    offset: "+07:00",
    iana: "Asia/Jakarta",
    label: "WIB (Jakarta, Sumatera, Jawa, Kalbar/Kalteng)",
  },
  WITA: {
    offset: "+08:00",
    iana: "Asia/Makassar",
    label: "WITA (Makassar, Bali, Kaltim/Kalsel/Kaltara, Sulawesi)",
  },
  WIT: {
    offset: "+09:00",
    iana: "Asia/Jayapura",
    label: "WIT (Maluku, Papua)",
  },
};

export const DEFAULT_WA_SETTINGS: WorkspaceWaSettings = {
  app_name: APP_BRAND.name,
  app_subtitle: APP_BRAND.subtitle,
  company_name: "Tim HR Perusahaan",
  default_city: APP_BRAND.defaultCityPlaceholder,
  default_location: "Google Meet / Kantor",
  timezone: "WITA",
  default_interview_time: "10:00",
  default_interview_duration_minutes: 60,
  score_thresholds: { ...DEFAULT_SCORE_THRESHOLDS },
  reject_reasons: [...REJECT_REASONS],
  screening_question_templates: [...SCREENING_QUESTION_TEMPLATES],
  scorecard_labels: { ...DEFAULT_SCORECARD_LABELS },
  templates: {
    interview:
      "Halo {nama}, kami dari {perusahaan} mengundang Anda untuk mengikuti tahap interview posisi {posisi} pada {tanggal}, {jam} bertempat di {lokasi}. Mohon konfirmasi kesediaan Anda. Terima kasih.",
    test:
      "Halo {nama}, kami dari {perusahaan} mengundang Anda mengikuti tahap Tes Praktik posisi {posisi} pada {tanggal}, {jam} ({lokasi}). Mohon konfirmasi kehadiran Anda. Terima kasih.",
    reminder:
      "Halo {nama}, sekadar mengingatkan jadwal interview posisi {posisi} bersama {perusahaan} pada {tanggal}, {jam} bertempat di {lokasi}. Sampai bertemu sesuai jadwal. Terima kasih.",
    reject:
      "Halo {nama}, terima kasih telah melamar posisi {posisi} di {perusahaan}. Saat ini profil Anda belum sesuai dengan kebutuhan posisi tersebut, namun data Anda kami simpan untuk peluang berikutnya. Sukses selalu.",
    share_shortlist: DEFAULT_SHARE_SHORTLIST_TEMPLATE,
  },
};

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function normalizeStringList(
  raw: unknown,
  fallback: readonly string[],
  maxItems = 20,
  maxLen = 200
): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = typeof item === "string" ? item.trim().slice(0, maxLen) : "";
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : [...fallback];
}

function normalizeInterviewTime(raw: unknown, fallback = "10:00"): string {
  if (typeof raw !== "string") return fallback;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const hh = Number.parseInt(match[1], 10);
  const mm = Number.parseInt(match[2], 10);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function normalizeWaSettings(raw: unknown): WorkspaceWaSettings {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const tzRaw = typeof obj.timezone === "string" ? obj.timezone : "WITA";
  const timezone: TimezoneCode =
    tzRaw === "WIB" || tzRaw === "WITA" || tzRaw === "WIT" ? tzRaw : "WITA";

  const tplObj =
    obj.templates && typeof obj.templates === "object"
      ? (obj.templates as Record<string, unknown>)
      : {};

  const pickTpl = (key: WaTemplateKey) => {
    const val = tplObj[key];
    return typeof val === "string" && val.trim().length > 0
      ? val.trim()
      : DEFAULT_WA_SETTINGS.templates[key];
  };

  const threshObj =
    obj.score_thresholds && typeof obj.score_thresholds === "object"
      ? (obj.score_thresholds as Record<string, unknown>)
      : {};
  const strong = clampInt(
    threshObj.strong,
    DEFAULT_SCORE_THRESHOLDS.strong,
    50,
    99
  );
  const medium = clampInt(
    threshObj.medium,
    DEFAULT_SCORE_THRESHOLDS.medium,
    10,
    Math.min(strong - 5, 90)
  );

  const labelObj =
    obj.scorecard_labels && typeof obj.scorecard_labels === "object"
      ? (obj.scorecard_labels as Record<string, unknown>)
      : {};
  const pickScorecardLabel = (key: keyof ScorecardLabels) => {
    const val = labelObj[key];
    return typeof val === "string" && val.trim().length > 0
      ? val.trim().slice(0, 40)
      : DEFAULT_SCORECARD_LABELS[key];
  };

  const shareTpl =
    typeof tplObj.share_shortlist === "string" &&
    tplObj.share_shortlist.trim().length > 0
      ? tplObj.share_shortlist.trim()
      : DEFAULT_SHARE_SHORTLIST_TEMPLATE;

  return {
    app_name:
      typeof obj.app_name === "string" && obj.app_name.trim()
        ? obj.app_name.trim().slice(0, 60)
        : DEFAULT_WA_SETTINGS.app_name,
    app_subtitle:
      typeof obj.app_subtitle === "string" && obj.app_subtitle.trim()
        ? obj.app_subtitle.trim().slice(0, 80)
        : DEFAULT_WA_SETTINGS.app_subtitle,
    company_name:
      typeof obj.company_name === "string" && obj.company_name.trim()
        ? obj.company_name.trim()
        : DEFAULT_WA_SETTINGS.company_name,
    default_city:
      typeof obj.default_city === "string" && obj.default_city.trim()
        ? obj.default_city.trim().slice(0, 80)
        : DEFAULT_WA_SETTINGS.default_city,
    default_location:
      typeof obj.default_location === "string" && obj.default_location.trim()
        ? obj.default_location.trim()
        : DEFAULT_WA_SETTINGS.default_location,
    timezone,
    default_interview_time: normalizeInterviewTime(
      obj.default_interview_time,
      DEFAULT_WA_SETTINGS.default_interview_time
    ),
    default_interview_duration_minutes: clampInt(
      obj.default_interview_duration_minutes,
      DEFAULT_WA_SETTINGS.default_interview_duration_minutes,
      15,
      240
    ),
    score_thresholds: { strong, medium },
    reject_reasons: normalizeStringList(
      obj.reject_reasons,
      DEFAULT_WA_SETTINGS.reject_reasons
    ),
    screening_question_templates: normalizeStringList(
      obj.screening_question_templates,
      DEFAULT_WA_SETTINGS.screening_question_templates
    ),
    scorecard_labels: {
      communication: pickScorecardLabel("communication"),
      technical: pickScorecardLabel("technical"),
      attitude: pickScorecardLabel("attitude"),
      culture_fit: pickScorecardLabel("culture_fit"),
    },
    templates: {
      interview: pickTpl("interview"),
      test: pickTpl("test"),
      reminder: pickTpl("reminder"),
      reject: pickTpl("reject"),
      share_shortlist: shareTpl,
    },
  };
}

export function buildWhatsAppUrl(
  cleanedPhone: string,
  message: string,
  mode: WaLaunchMode
): string {
  const encoded = encodeURIComponent(message);
  if (mode === "web") {
    return `https://web.whatsapp.com/send?phone=${cleanedPhone}&text=${encoded}`;
  }
  return `https://api.whatsapp.com/send?phone=${cleanedPhone}&text=${encoded}`;
}

export function formatIndonesianDateLabel(dateStr?: string): string {
  if (!dateStr) return "besok";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function renderWaTemplate(
  settings: WorkspaceWaSettings,
  key: WaTemplateKey,
  vars: {
    nama: string;
    posisi: string;
    dateStr?: string;
    timeStr?: string;
    locationStr?: string;
  }
): string {
  const template = settings.templates[key] || DEFAULT_WA_SETTINGS.templates[key];
  const tanggal = formatIndonesianDateLabel(vars.dateStr);
  const jamAngka =
    (vars.timeStr || "").trim() || settings.default_interview_time || "10.00";
  const zona = settings.timezone || "WITA";
  const jam = `pukul ${jamAngka} ${zona}`;
  const lokasi =
    (vars.locationStr || "").trim() || settings.default_location || "Kantor";
  const perusahaan = settings.company_name || DEFAULT_WA_SETTINGS.company_name;

  return template
    .replace(/\{nama\}/gi, vars.nama || "Kandidat")
    .replace(/\{posisi\}/gi, vars.posisi || "Posisi Tersedia")
    .replace(/\{tanggal\}/gi, tanggal)
    .replace(/\{jam\}/gi, jam)
    .replace(/\{zona_waktu\}/gi, zona)
    .replace(/\{lokasi\}/gi, lokasi)
    .replace(/\{perusahaan\}/gi, perusahaan)
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function renderShareShortlistWaMessage(
  settings: WorkspaceWaSettings,
  vars: {
    posisi: string;
    jumlah: number;
    link: string;
  }
): string {
  const template =
    settings.templates.share_shortlist || DEFAULT_SHARE_SHORTLIST_TEMPLATE;
  const perusahaan = settings.company_name || DEFAULT_WA_SETTINGS.company_name;
  return template
    .replace(/\{posisi\}/gi, vars.posisi || "Posisi Tersedia")
    .replace(/\{jumlah\}/gi, String(vars.jumlah))
    .replace(/\{link\}/gi, vars.link)
    .replace(/\{perusahaan\}/gi, perusahaan)
    .replace(/\s{2,}/g, " ")
    .trim();
}
