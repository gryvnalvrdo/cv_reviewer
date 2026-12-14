import type {
  CandidateStage,
  JobStatus,
  PlatformSource,
  ScreeningCriteria,
  ScreeningWeights,
} from "./types";

export const PLATFORM_META: Record<
  PlatformSource,
  { label: string; className: string }
> = {
  glints: {
    label: "Glints",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  jobstreet: {
    label: "JobStreet",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  linkedin: {
    label: "LinkedIn",
    className: "bg-sky-50 text-sky-800 border-sky-200",
  },
  facebook: {
    label: "Facebook",
    className: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
  email: {
    label: "Email",
    className: "bg-violet-50 text-violet-700 border-violet-200",
  },
  whatsapp: {
    label: "WhatsApp",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  apply_link: {
    label: "Drop CV",
    className: "bg-teal-50 text-teal-700 border-teal-200",
  },
  manual_upload: {
    label: "Upload CV",
    className: "bg-zinc-100 text-zinc-700 border-zinc-300",
  },
};

export function isExternalJobPortal(platform: PlatformSource): boolean {
  return platform === "glints" || platform === "jobstreet";
}

export const STAGE_META: Record<
  CandidateStage,
  { label: string; className: string }
> = {
  new: {
    label: "Baru Masuk",
    className: "bg-zinc-100 text-zinc-700 border-zinc-200",
  },
  shortlisted: {
    label: "Shortlisted",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  interview: {
    label: "Interview",
    className: "bg-sky-50 text-sky-800 border-sky-200",
  },
  offer: {
    label: "Offer",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  rejected: {
    label: "Ditolak",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export const JOB_STATUS_META: Record<
  JobStatus,
  { label: string; className: string }
> = {
  active: {
    label: "Aktif",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  draft: {
    label: "Draft",
    className: "bg-zinc-100 text-zinc-700 border-zinc-200",
  },
  closed: {
    label: "Ditutup",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export const REJECT_REASONS: readonly string[] = [
  "Ekspektasi gaji melebihi budget",
  "Domisili terlalu jauh",
  "Pengalaman belum sesuai",
  "Kualifikasi pendidikan belum sesuai",
  "Kurang responsif / mengundurkan diri",
  "Posisi sudah terisi",
];

export const DEFAULT_WEIGHTS: ScreeningWeights = {
  edu: 35,
  location: 25,
  skill: 20,
  work: 15,
  exp_years: 15,
  exp_type: 15,
  work_status: 15,
  salary: 10,
  age: 10,
  gender: 10,
  cert: 10,
  active: 10,
};

export const DEFAULT_CRITERIA: ScreeningCriteria = {
  top_n: 0,
  max_salary_rp: 0,
  min_exp_years: 0,
  min_age: 0,
  max_age: 0,
  gender: "Semua",
  max_distance_km: 0,
  location_keywords: [],
  location_mode: "both",
  min_education_level: "Semua",
  edu_keywords: [],
  skill_keywords: [],
  skill_mode: "all",
  work_keywords: [],
  work_mode: "any",
  cert_keywords: [],
  work_status: "Semua",
  exp_type: "Semua",
  active_status: "Semua",
  quality_filter: "Semua",
  weights: { ...DEFAULT_WEIGHTS },
  custom_rules: [],
  required_criteria: [],
};

export function mergeCriteria(
  partial?:
    | (Omit<Partial<ScreeningCriteria>, "weights"> & {
        weights?: Partial<ScreeningWeights>;
      })
    | null
): ScreeningCriteria {
  if (!partial) {
    return {
      ...DEFAULT_CRITERIA,
      weights: { ...DEFAULT_WEIGHTS },
      custom_rules: [],
      required_criteria: [],
    };
  }
  return {
    ...DEFAULT_CRITERIA,
    ...partial,
    location_keywords: Array.isArray(partial.location_keywords)
      ? partial.location_keywords
      : [],
    edu_keywords: Array.isArray(partial.edu_keywords) ? partial.edu_keywords : [],
    skill_keywords: Array.isArray(partial.skill_keywords)
      ? partial.skill_keywords
      : [],
    work_keywords: Array.isArray(partial.work_keywords) ? partial.work_keywords : [],
    cert_keywords: Array.isArray(partial.cert_keywords) ? partial.cert_keywords : [],
    weights: {
      ...DEFAULT_WEIGHTS,
      ...(partial.weights || {}),
    },
    custom_rules: Array.isArray(partial.custom_rules) ? partial.custom_rules : [],
    required_criteria: Array.isArray(partial.required_criteria)
      ? partial.required_criteria
      : [],
  };
}

export const PUBLIC_SOURCE_MAP: Record<string, PlatformSource> = {
  fb: "facebook",
  facebook: "facebook",
  li: "linkedin",
  linkedin: "linkedin",
  wa: "whatsapp",
  whatsapp: "whatsapp",
  ig: "apply_link",
  email: "email",
  glints: "glints",
  jobstreet: "jobstreet",
  apply_link: "apply_link",
};
