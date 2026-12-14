import { APP_BRAND } from "./app-config";
import type {
  ApplyFieldConfig,
  ApplyFieldKey,
  ApplyFieldsSettings,
  JobIntakeSettings,
  JobStatus,
  ScreeningQuestion,
} from "./types";
import type { TimezoneCode } from "./wa-templates";

export const APPLY_FIELD_ORDER: ApplyFieldKey[] = [
  "phone",
  "full_name",
  "location",
  "expected_salary",
  "email",
];

export const APPLY_FIELD_META: Record<
  ApplyFieldKey,
  {
    label: string;
    shortLabel: string;
    description: string;
    placeholder: string;
  }
> = {
  phone: {
    label: "Nomor WhatsApp Aktif",
    shortLabel: "No. WA",
    description:
      "Memastikan nomor WA bisa langsung dihubungi untuk undangan interview.",
    placeholder: "Contoh: 081234567890",
  },
  full_name: {
    label: "Nama Lengkap",
    shortLabel: "Nama",
    description:
      "Berguna jika CV berupa foto scan agar nama kandidat tetap terbaca jelas.",
    placeholder: "Tulis nama lengkap sesuai KTP",
  },
  location: {
    label: "Domisili / Kota Saat Ini",
    shortLabel: "Domisili",
    description:
      "Membantu HR menyaring pelamar yang sudah berdomisili di area penempatan.",
    placeholder: `Contoh: ${APP_BRAND.defaultCityPlaceholder}`,
  },
  expected_salary: {
    label: "Ekspektasi Gaji",
    shortLabel: "Gaji",
    description:
      "Menampilkan perkiraan gaji yang diharapkan sebelum proses wawancara.",
    placeholder: "Contoh: Rp 4.500.000",
  },
  email: {
    label: "Email Aktif",
    shortLabel: "Email",
    description:
      "Opsional apabila tim HR juga mengirim konfirmasi seleksi via email.",
    placeholder: "nama@email.com",
  },
};

export const SCREENING_QUESTION_TEMPLATES: string[] = [
  "Apakah bersedia ditempatkan di lokasi kerja yang tertera?",
  "Apakah memiliki kendaraan pribadi dan SIM aktif?",
  "Kapan Anda siap mulai bergabung jika diterima?",
  "Berapa lama pengalaman Anda di posisi serupa?",
  "Apakah bersedia bekerja dengan sistem shift atau hari libur?",
  "Software atau keahlian utama apa yang Anda kuasai?",
];

export const DEFAULT_APPLY_FIELDS: ApplyFieldsSettings = {
  phone: { enabled: true, required: true },
  full_name: { enabled: false, required: false },
  location: { enabled: false, required: false },
  expected_salary: { enabled: false, required: false },
  email: { enabled: false, required: false },
};

export const DEFAULT_JOB_INTAKE_SETTINGS: JobIntakeSettings = {
  paused: false,
  closes_at: "",
  max_applicants: 0,
  closed_message: "",
  show_other_jobs: false,
  apply_fields: {
    phone: { ...DEFAULT_APPLY_FIELDS.phone },
    full_name: { ...DEFAULT_APPLY_FIELDS.full_name },
    location: { ...DEFAULT_APPLY_FIELDS.location },
    expected_salary: { ...DEFAULT_APPLY_FIELDS.expected_salary },
    email: { ...DEFAULT_APPLY_FIELDS.email },
  },
};

function cloneDefaultApplyFields(): ApplyFieldsSettings {
  return {
    phone: { ...DEFAULT_APPLY_FIELDS.phone },
    full_name: { ...DEFAULT_APPLY_FIELDS.full_name },
    location: { ...DEFAULT_APPLY_FIELDS.location },
    expected_salary: { ...DEFAULT_APPLY_FIELDS.expected_salary },
    email: { ...DEFAULT_APPLY_FIELDS.email },
  };
}

export function normalizeApplyFields(raw: unknown): ApplyFieldsSettings {
  if (!raw || typeof raw !== "object") {
    return cloneDefaultApplyFields();
  }
  const src = raw as Record<string, unknown>;
  const out = cloneDefaultApplyFields();

  for (const key of APPLY_FIELD_ORDER) {
    const entry = src[key];
    if (entry && typeof entry === "object") {
      const obj = entry as Partial<ApplyFieldConfig>;
      const enabled = Boolean(obj.enabled);
      out[key] = {
        enabled,
        required: enabled ? Boolean(obj.required) : false,
      };
    }
  }

  return out;
}

export function normalizeJobIntakeSettings(raw: unknown): JobIntakeSettings {
  const src =
    raw && typeof raw === "object"
      ? (raw as Record<string, unknown>)
      : {};

  const closesRaw =
    typeof src.closes_at === "string" ? src.closes_at.trim() : "";
  const closesAt = /^\d{4}-\d{2}-\d{2}$/.test(closesRaw) ? closesRaw : "";

  const rawMax = Number(src.max_applicants);
  const maxApplicants =
    Number.isFinite(rawMax) && rawMax > 0
      ? Math.min(100_000, Math.round(rawMax))
      : 0;

  const closedMessage =
    typeof src.closed_message === "string"
      ? src.closed_message.trim().slice(0, 400)
      : "";

  return {
    paused: Boolean(src.paused),
    closes_at: closesAt,
    max_applicants: maxApplicants,
    closed_message: closedMessage,
    show_other_jobs: Boolean(src.show_other_jobs),
    apply_fields: normalizeApplyFields(src.apply_fields),
  };
}

export function extractJobIntakeSettings(criteria: unknown): JobIntakeSettings {
  if (!criteria || typeof criteria !== "object") {
    return normalizeJobIntakeSettings({});
  }
  const obj = criteria as Record<string, unknown>;
  return normalizeJobIntakeSettings(obj.intake_settings);
}

export function stripIntakeSettingsFromCriteria(
  criteria: Record<string, unknown>
): Record<string, unknown> {
  const copy = { ...criteria };
  delete copy.intake_settings;
  return copy;
}

export type JobIntakePatch = Partial<Omit<JobIntakeSettings, "apply_fields">> & {
  apply_fields?: Partial<ApplyFieldsSettings>;
};

export function mergeIntakeSettingsIntoCriteria(
  existingCriteria: unknown,
  intakePatch: JobIntakePatch
): Record<string, unknown> {
  const base =
    existingCriteria && typeof existingCriteria === "object"
      ? { ...(existingCriteria as Record<string, unknown>) }
      : {};
  const prev = extractJobIntakeSettings(base);
  const mergedApplyFields = intakePatch.apply_fields
    ? normalizeApplyFields({
        ...prev.apply_fields,
        ...intakePatch.apply_fields,
      })
    : prev.apply_fields;

  const next = normalizeJobIntakeSettings({
    ...prev,
    ...intakePatch,
    apply_fields: mergedApplyFields,
  });

  return {
    ...base,
    intake_settings: next,
  };
}

export function normalizeScreeningQuestions(raw: unknown): ScreeningQuestion[] {
  if (!Array.isArray(raw)) return [];
  const results: ScreeningQuestion[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const label =
      typeof obj.label === "string" ? obj.label.trim().slice(0, 300) : "";
    if (!label) continue;
    const rawId =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 80)
        : `q_${i + 1}`;
    const id = seenIds.has(rawId) ? `${rawId}_${i + 1}` : rawId;
    seenIds.add(id);
    results.push({
      id,
      label,
      required: Boolean(obj.required),
    });
    if (results.length >= 15) break;
  }

  return results;
}

export function formatScreeningAnswersBlock(
  questions: ScreeningQuestion[],
  answers: Record<string, string>
): string {
  const blocks: string[] = [];
  for (const q of questions) {
    const cleanLabel = q.label.trim();
    const rawAns = answers[q.id];
    const cleanAnswer = typeof rawAns === "string" ? rawAns.trim() : "";
    if (!cleanLabel || !cleanAnswer) continue;
    blocks.push(`${cleanLabel}\n${cleanAnswer}`);
  }
  return blocks.join("\n\n");
}

export function summarizeApplyFormConfig(
  applyFields: ApplyFieldsSettings,
  questions: ScreeningQuestion[]
): string {
  const activeKeys = APPLY_FIELD_ORDER.filter((key) => applyFields[key]?.enabled);
  const qCount = questions.length;

  if (activeKeys.length === 0 && qCount === 0) {
    return "Drop CV saja";
  }

  const parts: string[] = [];
  if (activeKeys.length === 1 && activeKeys[0] === "phone") {
    parts.push(applyFields.phone.required ? "No. WA Wajib" : "No. WA Opsional");
  } else if (activeKeys.length > 0) {
    const lead = APPLY_FIELD_META[activeKeys[0]].shortLabel;
    parts.push(
      activeKeys.length === 1
        ? `${lead}${applyFields[activeKeys[0]].required ? " Wajib" : ""}`
        : `${activeKeys.length} kolom data`
    );
  }

  if (qCount > 0) {
    parts.push(`+${qCount} pertanyaan`);
  }

  return `${parts.join(" · ")} + CV`;
}

export function formatIntakeDateShort(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "";
  const dt = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function formatIntakeDateLong(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "";
  const dt = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export type JobIntakeCloseReason =
  | "open"
  | "draft"
  | "job_closed"
  | "paused"
  | "deadline_passed"
  | "quota_reached";

export interface JobIntakeEvaluation {
  accepting: boolean;
  reason: JobIntakeCloseReason;
  badgeLabel: string;
  tone: "success" | "warning" | "danger" | "neutral";
  deadlineLabel: string;
  deadlineLongLabel: string;
}

export function evaluateJobIntakeStatus(params: {
  jobStatus: JobStatus;
  intakeSettings: JobIntakeSettings;
  applicantCount?: number;
  now?: Date;
  timezone?: TimezoneCode;
}): JobIntakeEvaluation {
  const {
    jobStatus,
    intakeSettings,
    applicantCount = 0,
    now = new Date(),
    timezone = "WITA",
  } = params;

  const deadlineLabel = formatIntakeDateShort(intakeSettings.closes_at);
  const deadlineLongLabel = formatIntakeDateLong(intakeSettings.closes_at);

  if (jobStatus === "draft") {
    return {
      accepting: false,
      reason: "draft",
      badgeLabel: "Draft",
      tone: "neutral",
      deadlineLabel,
      deadlineLongLabel,
    };
  }

  if (jobStatus === "closed") {
    return {
      accepting: false,
      reason: "job_closed",
      badgeLabel: "Ditutup",
      tone: "danger",
      deadlineLabel,
      deadlineLongLabel,
    };
  }

  if (intakeSettings.paused) {
    return {
      accepting: false,
      reason: "paused",
      badgeLabel: "QR Ditutup",
      tone: "warning",
      deadlineLabel,
      deadlineLongLabel,
    };
  }

  if (intakeSettings.closes_at) {
    const offset = TIMEZONE_OFFSET_MAP[timezone] || "+08:00";
    const deadlineMs = Date.parse(`${intakeSettings.closes_at}T23:59:59${offset}`);
    if (Number.isFinite(deadlineMs) && now.getTime() > deadlineMs) {
      return {
        accepting: false,
        reason: "deadline_passed",
        badgeLabel: "Batas Lewat",
        tone: "warning",
        deadlineLabel,
        deadlineLongLabel,
      };
    }
  }

  if (
    intakeSettings.max_applicants > 0 &&
    applicantCount >= intakeSettings.max_applicants
  ) {
    return {
      accepting: false,
      reason: "quota_reached",
      badgeLabel: "Kuota Penuh",
      tone: "warning",
      deadlineLabel,
      deadlineLongLabel,
    };
  }

  return {
    accepting: true,
    reason: "open",
    badgeLabel: "QR Aktif",
    tone: "success",
    deadlineLabel,
    deadlineLongLabel,
  };
}

export function formatRelativeAppliedTime(
  iso: string | null | undefined,
  now: Date = new Date()
): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.max(0, Math.floor((now.getTime() - ms) / 60_000));
  if (diffMin < 2) return "Baru saja";
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Kemarin";
  if (diffDays < 30) return `${diffDays} hari lalu`;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(new Date(ms));
}

const TIMEZONE_OFFSET_MAP: Record<TimezoneCode, string> = {
  WIB: "+07:00",
  WITA: "+08:00",
  WIT: "+09:00",
};
