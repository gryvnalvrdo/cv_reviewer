import type { JobIntakeSettings, JobStatus } from "./types";
import type { TimezoneCode } from "./wa-templates";

export const DEFAULT_JOB_INTAKE_SETTINGS: JobIntakeSettings = {
  paused: false,
  closes_at: "",
  max_applicants: 0,
  closed_message: "",
  show_other_jobs: false,
};

const TIMEZONE_OFFSET_MAP: Record<TimezoneCode, string> = {
  WIB: "+07:00",
  WITA: "+08:00",
  WIT: "+09:00",
};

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
  };
}

export function extractJobIntakeSettings(criteria: unknown): JobIntakeSettings {
  if (!criteria || typeof criteria !== "object") {
    return { ...DEFAULT_JOB_INTAKE_SETTINGS };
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

export function mergeIntakeSettingsIntoCriteria(
  existingCriteria: unknown,
  intakePatch: Partial<JobIntakeSettings>
): Record<string, unknown> {
  const base =
    existingCriteria && typeof existingCriteria === "object"
      ? { ...(existingCriteria as Record<string, unknown>) }
      : {};
  const prev = extractJobIntakeSettings(base);
  const next = normalizeJobIntakeSettings({
    ...prev,
    ...intakePatch,
  });
  return {
    ...base,
    intake_settings: next,
  };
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
