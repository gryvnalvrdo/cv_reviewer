export type UserRole = "super_admin" | "admin" | "recruiter";

export type PlatformSource =
  | "glints"
  | "jobstreet"
  | "linkedin"
  | "facebook"
  | "email"
  | "whatsapp"
  | "apply_link"
  | "manual_upload";

export type CandidateStage =
  | "new"
  | "shortlisted"
  | "interview"
  | "offer"
  | "rejected";

export type JobStatus = "active" | "draft" | "closed";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface ScreeningWeights {
  edu: number;
  location: number;
  skill: number;
  work: number;
  exp_years: number;
  exp_type: number;
  work_status: number;
  salary: number;
  age: number;
  gender: number;
  cert: number;
  active: number;
}

export interface CustomRule {
  label: string;
  field:
    | "informasi_tambahan"
    | "all"
    | "tentang_saya"
    | "pengalaman_kerja"
    | "pendidikan"
    | "skill_kriteria"
    | "sertifikat"
    | "organisasi";
  mode: "any" | "all" | "not";
  keywords: string[];
  weight: number;
}

export type KnockoutCriterionKey =
  | "edu"
  | "location"
  | "skill"
  | "work"
  | "exp_years"
  | "salary"
  | "age"
  | "gender"
  | "cert";

export interface ScreeningCriteria {
  top_n: number;
  max_salary_rp: number;
  min_exp_years: number;
  min_age: number;
  max_age: number;
  gender: string;
  max_distance_km: number;
  location_keywords: string[];
  location_mode: "both" | "domicile";
  min_education_level: string;
  edu_keywords: string[];
  skill_keywords: string[];
  skill_mode: "all" | "any";
  work_keywords: string[];
  work_mode: "any" | "all";
  cert_keywords: string[];
  work_status: "Semua" | "SiapKerja" | "MasihBekerja";
  exp_type: "Semua" | "Fulltime" | "Intern";
  active_status: "Semua" | "1" | "3";
  quality_filter: "Semua" | "ExpBidang1Thn" | "DetailedOnly";
  weights: ScreeningWeights;
  custom_rules: CustomRule[];
  required_criteria?: KnockoutCriterionKey[];
}

export interface ScreeningPresetRecord {
  id: string;
  name: string;
  criteria: Partial<ScreeningCriteria>;
  created_at: string;
}

export interface ScreeningQuestion {
  id: string;
  label: string;
  required: boolean;
}

export type ApplyFieldKey =
  | "phone"
  | "full_name"
  | "location"
  | "expected_salary"
  | "email";

export interface ApplyFieldConfig {
  enabled: boolean;
  required: boolean;
}

export type ApplyFieldsSettings = Record<ApplyFieldKey, ApplyFieldConfig>;

export interface JobIntakeSettings {
  paused: boolean;
  closes_at: string;
  max_applicants: number;
  closed_message: string;
  show_other_jobs: boolean;
  apply_fields: ApplyFieldsSettings;
}

export interface JobRecord {
  id: string;
  slug: string;
  public_apply_code?: string;
  title: string;
  department: string;
  location: string;
  description: string;
  status: JobStatus;
  criteria: Partial<ScreeningCriteria> & {
    intake_settings?: Partial<Omit<JobIntakeSettings, "apply_fields">> & {
      apply_fields?: Partial<ApplyFieldsSettings>;
    };
  };
  screening_questions: ScreeningQuestion[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InterviewQuestionItem {
  question: string;
  focus: string;
}

export interface RedFlagItem {
  code: "job_hopper" | "career_gap" | "over_budget" | "under_1yr_field";
  label: string;
  detail: string;
  severity: "warning" | "danger";
}

export interface CrossJobHistoryItem {
  id: string;
  job_id: string;
  job_title: string;
  job_slug: string;
  stage: CandidateStage;
  source_platform: PlatformSource;
  tanggal_melamar: string;
  latest_note: string | null;
}

export interface CandidateRecord {
  id: string;
  job_id: string;
  external_key: string | null;
  dedup_hash: string;
  source_platform: PlatformSource;
  secondary_sources: string[];
  stage: CandidateStage;
  shortlisted: boolean;
  talent_pool?: boolean;
  talent_tags?: string[];
  whatsapp_invited_at?: string | null;
  interview_questions?: InterviewQuestionItem[];
  nama: string;
  email: string;
  phone: string;
  usia: number;
  gender: string;
  lokasi: string;
  jarak_km: number | null;
  gaji_raw: string;
  gaji_rp: number;
  pengalaman_raw: string;
  pengalaman_tahun: number;
  tentang_saya: string;
  pengalaman_kerja: string;
  tabel_pengalaman: string;
  pendidikan: string;
  tabel_pendidikan: string;
  skill_kriteria: string;
  skills_list: string[];
  preferensi_kerja: string;
  sertifikat: string;
  organisasi: string;
  informasi_tambahan: string;
  profil_lengkap_raw: string;
  ai_summary: string;
  cv_file_path: string | null;
  tanggal_melamar: string;
  terakhir_aktif: string;
  applied_at: string;
  raw_payload?: Record<string, unknown>;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface WorkTypeInfo {
  isCurrentlyWorking: boolean;
  hasFulltime: boolean;
  hasIntern: boolean;
  onlyIntern: boolean;
  claimsUnder1YearInField: boolean;
  hasDetailedWork: boolean;
  hasCertificate: boolean;
  activeDays: number;
  qualityPoints: number;
}

export interface EvaluationReason {
  passed: boolean;
  text: string;
  required?: boolean;
  criterionKey?: KnockoutCriterionKey;
}

export interface ScoredCandidate extends CandidateRecord {
  score: number;
  reasons: EvaluationReason[];
  wtInfo: WorkTypeInfo;
  redFlags: RedFlagItem[];
  allPassed: boolean;
  maxPoints: number;
  notesCount?: number;
  knockoutFailed?: boolean;
  failedRequiredLabels?: string[];
}

export interface CandidateNote {
  id: string;
  candidate_id: string;
  author_id: string;
  note: string;
  created_at: string;
  author?: {
    full_name: string;
    role: UserRole;
  } | null;
}

export interface InterviewScorecard {
  id: string;
  candidate_id: string;
  reviewer_id: string;
  communication: number;
  technical: number;
  attitude: number;
  culture_fit: number;
  recommendation: "hire" | "hold" | "no";
  notes: string;
  created_at: string;
  updated_at: string;
  reviewer?: {
    full_name: string;
    role: UserRole;
  } | null;
}

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
