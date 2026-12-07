"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  Filter,
  History,
  LayoutList,
  ListChecks,
  Lock,
  LockOpen,
  MapPin,
  MessageCircle,
  Paperclip,
  Pencil,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { JobIntakePanel } from "@/components/import/JobIntakePanel";
import { JobFormModal } from "@/components/jobs/JobFormModal";
import { CriteriaPanel } from "@/components/screening/CriteriaPanel";
import { ScoreFilterPopover } from "@/components/screening/ScoreFilterPopover";
import { StagePill, JobStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { HighlightText } from "@/components/ui/HighlightText";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { isCandidateBlacklisted } from "@/lib/blacklist";
import {
  isExternalJobPortal,
  mergeCriteria,
  PLATFORM_META,
  REJECT_REASONS,
  STAGE_META,
} from "@/lib/constants";
import {
  buildCandidateMetaLine,
  extractCampusName,
  extractCleanEducation,
  extractCleanRole,
} from "@/lib/format";
import {
  detectLatestIntakeBatch,
  formatBatchTimestamp,
  formatSinceDateLabel,
  getCandidateArrivalMs,
  matchesIntakeDateFilter,
  parseSinceCutoffMs,
  type DateFilterPreset,
} from "@/lib/intake-batch";
import {
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
} from "@/lib/job-intake";
import { openShortlistPrintWindow } from "@/lib/print-shortlist";
import { normalizePhone } from "@/lib/normalize";
import {
  getActiveHighlightKeywords,
  matchKeywordInText,
  rankAndFilterCandidates,
} from "@/lib/scoring";
import type {
  CandidateRecord,
  CandidateStage,
  InterviewQuestionItem,
  JobRecord,
  PlatformSource,
  ScoredCandidate,
  ScreeningCriteria,
} from "@/lib/types";
import {
  buildWhatsAppUrl,
  DEFAULT_WA_SETTINGS,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

const CandidateDrawer = dynamic(
  () =>
    import("@/components/screening/CandidateDrawer").then(
      (m) => m.CandidateDrawer
    ),
  { ssr: false }
);

const CompareModal = dynamic(
  () =>
    import("@/components/screening/CompareModal").then((m) => m.CompareModal),
  { ssr: false }
);

const SpeedReviewView = dynamic(
  () =>
    import("@/components/screening/SpeedReviewView").then(
      (m) => m.SpeedReviewView
    ),
  { ssr: false }
);

const BatchWaModal = dynamic(
  () =>
    import("@/components/screening/BatchWaModal").then((m) => m.BatchWaModal),
  { ssr: false }
);

type DisplayMode = "list" | "focus";
type CriteriaFitMode = "min" | "strict" | "all";
type StagePreset =
  | "all"
  | "new"
  | "shortlisted"
  | "interview"
  | "offer"
  | "rejected"
  | "talent_pool";

function formatFitSummary(
  reasons: ScoredCandidate["reasons"]
): { allMatched: boolean; text: string } {
  if (reasons.length === 0) {
    return { allMatched: true, text: "Belum ada syarat" };
  }
  const passedCount = reasons.filter((r) => r.passed).length;
  return {
    allMatched: passedCount === reasons.length,
    text: `${passedCount}/${reasons.length} syarat`,
  };
}

export function ScreeningWorkspace({
  job,
  initialCandidates,
  initialCandidateId = null,
  initialDrawerTab = "profile",
  isAdmin = false,
  waSettings = DEFAULT_WA_SETTINGS,
  allJobs = [],
  crossJobByHash = {},
}: {
  job: JobRecord;
  initialCandidates: CandidateRecord[];
  initialCandidateId?: string | null;
  initialDrawerTab?: "profile" | "cv" | "interview" | "notes";
  isAdmin?: boolean;
  waSettings?: WorkspaceWaSettings;
  allJobs?: Array<{ id: string; slug: string; title: string; status: string }>;
  crossJobByHash?: Record<
    string,
    Array<{ jobTitle: string; stage: CandidateStage }>
  >;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const [candidates, setCandidates] =
    React.useState<CandidateRecord[]>(initialCandidates);
  const pendingIntakeRefreshRef = React.useRef(false);
  const preIntakeIdsRef = React.useRef<Set<string>>(new Set());
  const [recentAddedNotice, setRecentAddedNotice] = React.useState<{
    count: number;
    sinceIso: string;
  } | null>(null);

  React.useEffect(() => {
    if (pendingIntakeRefreshRef.current) {
      pendingIntakeRefreshRef.current = false;
      const addedRows = initialCandidates.filter(
        (c) => !preIntakeIdsRef.current.has(c.id)
      );
      if (addedRows.length > 0) {
        let minMs = Number.POSITIVE_INFINITY;
        for (const row of addedRows) {
          const ms = getCandidateArrivalMs(row);
          if (Number.isFinite(ms) && ms < minMs) {
            minMs = ms;
          }
        }
        const sinceIso = Number.isFinite(minMs)
          ? new Date(minMs).toISOString()
          : new Date().toISOString();
        setRecentAddedNotice({
          count: addedRows.length,
          sinceIso,
        });
      }
    }
    setCandidates(initialCandidates);
  }, [initialCandidates]);

  const [criteria, setCriteria] = React.useState<ScreeningCriteria>(() =>
    mergeCriteria(job.criteria)
  );
  const lastSavedCriteriaRef = React.useRef<string>(
    JSON.stringify(mergeCriteria(job.criteria))
  );
  const [criteriaSaveStatus, setCriteriaSaveStatus] = React.useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  const [displayMode, setDisplayMode] = React.useState<DisplayMode>(() => {
    return searchParams.get("view") === "focus" ? "focus" : "list";
  });
  const [minScoreThreshold, setMinScoreThreshold] = React.useState<number>(() => {
    const minParam = searchParams.get("min");
    if (minParam !== null) {
      const parsed = Number(minParam);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) {
        return Math.round(parsed);
      }
    }
    if (searchParams.get("fit") === "matched70") {
      return 70;
    }
    return 75;
  });
  const [criteriaFitMode, setCriteriaFitMode] = React.useState<CriteriaFitMode>(
    () => {
      const minRaw = searchParams.get("min");
      if (minRaw !== null) {
        const minNum = Number(minRaw);
        if (Number.isFinite(minNum)) {
          if (minNum <= 0) return "all";
          if (minNum >= 100) return "strict";
          return "min";
        }
      }
      const f = searchParams.get("fit");
      if (f === "matched70") return "min";
      if (f === "strict" || f === "all") return f;
      const initEval = rankAndFilterCandidates(
        initialCandidates,
        mergeCriteria(job.criteria),
        { applyTopN: false }
      );
      if (
        initEval.activeMaxPoints > 0 &&
        initEval.allScored.some((c) => c.score >= 75)
      ) {
        return "min";
      }
      return "all";
    }
  );
  const [jobState, setJobState] = React.useState<JobRecord>(job);
  const [editJobOpen, setEditJobOpen] = React.useState(false);
  const [closeJobModalOpen, setCloseJobModalOpen] = React.useState(false);
  const [archivePoolOnClose, setArchivePoolOnClose] = React.useState(true);
  const [updatingJobStatus, setUpdatingJobStatus] = React.useState(false);
  const [qrControlOpen, setQrControlOpen] = React.useState(false);
  const [qrDraftClosesAt, setQrDraftClosesAt] = React.useState(() =>
    extractJobIntakeSettings(job.criteria).closes_at
  );
  const [qrDraftMaxApplicants, setQrDraftMaxApplicants] = React.useState(() => {
    const m = extractJobIntakeSettings(job.criteria).max_applicants;
    return m > 0 ? String(m) : "";
  });
  const [showCriteria, setShowCriteria] = React.useState(false);

  React.useEffect(() => {
    setJobState(job);
  }, [job]);

  const jobIntakeSettings = React.useMemo(
    () => extractJobIntakeSettings(jobState.criteria),
    [jobState.criteria]
  );

  React.useEffect(() => {
    setQrDraftClosesAt(jobIntakeSettings.closes_at);
    setQrDraftMaxApplicants(
      jobIntakeSettings.max_applicants > 0
        ? String(jobIntakeSettings.max_applicants)
        : ""
    );
  }, [jobIntakeSettings.closes_at, jobIntakeSettings.max_applicants]);

  const jobIntakeStatus = React.useMemo(
    () =>
      evaluateJobIntakeStatus({
        jobStatus: jobState.status,
        intakeSettings: jobIntakeSettings,
        applicantCount: candidates.length,
        timezone: waSettings.timezone,
      }),
    [jobState.status, jobIntakeSettings, candidates.length, waSettings.timezone]
  );
  const [intakeModalOpen, setIntakeModalOpen] = React.useState(false);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [actionsOpen, setActionsOpen] = React.useState(false);
  const actionsRef = React.useRef<HTMLDivElement | null>(null);
  const [stagePreset, setStagePreset] = React.useState<StagePreset>(() => {
    const s = searchParams.get("stage");
    return s === "new" ||
      s === "shortlisted" ||
      s === "interview" ||
      s === "offer" ||
      s === "rejected" ||
      s === "talent_pool"
      ? s
      : "all";
  });
  const [pageSize, setPageSize] = React.useState<20 | 50 | 100>(20);
  const [platformFilter, setPlatformFilter] = React.useState(
    () => searchParams.get("platform") || "all"
  );
  const [campusFilter, setCampusFilter] = React.useState(
    () => searchParams.get("campus") || "all"
  );
  const [salaryFilter, setSalaryFilter] = React.useState<
    | "all"
    | "in_budget"
    | "le_4m"
    | "le_5m"
    | "le_7m"
    | "le_10m"
    | "gt_10m"
    | "unspecified"
  >(() => {
    const sal = searchParams.get("sal");
    if (
      sal === "in_budget" ||
      sal === "le_4m" ||
      sal === "le_5m" ||
      sal === "le_7m" ||
      sal === "le_10m" ||
      sal === "gt_10m" ||
      sal === "unspecified"
    ) {
      return sal;
    }
    if (searchParams.get("budget") === "1") {
      return "in_budget";
    }
    return "all";
  });
  const [skillFilter, setSkillFilter] = React.useState(
    () => searchParams.get("skill") || "all"
  );
  const [onlyWithCv, setOnlyWithCv] = React.useState(
    () => searchParams.get("cv") === "1"
  );
  const [onlyWithPhone, setOnlyWithPhone] = React.useState(
    () => searchParams.get("wa") === "1"
  );
  const [onlyUninvitedWa, setOnlyUninvitedWa] = React.useState(
    () => searchParams.get("unwa") === "1"
  );
  const [customSinceDate, setCustomSinceDate] = React.useState(() => {
    const raw = searchParams.get("since") || "";
    return parseSinceCutoffMs(raw) !== null ? raw : "";
  });
  const [dateFilter, setDateFilter] = React.useState<DateFilterPreset>(() => {
    const d = searchParams.get("date");
    if (d === "since") {
      return parseSinceCutoffMs(searchParams.get("since") || "") !== null
        ? "since"
        : "all";
    }
    return d === "latest" || d === "today" || d === "3d" || d === "7d"
      ? d
      : "all";
  });
  const [cityFilter, setCityFilter] = React.useState(
    () => searchParams.get("city") || "all"
  );
  const [redFlagFilter, setRedFlagFilter] = React.useState<
    "all" | "clean" | "flagged"
  >(() => {
    const rf = searchParams.get("rf");
    return rf === "clean" || rf === "flagged" ? rf : "all";
  });
  const [onlyMustPass, setOnlyMustPass] = React.useState(
    () => searchParams.get("req") === "1"
  );
  const [autoSuggestingCriteria, setAutoSuggestingCriteria] =
    React.useState(false);
  const [quickQuery, setQuickQuery] = React.useState(
    () => searchParams.get("q") || ""
  );
  const [sortBy, setSortBy] = React.useState<
    "score" | "newest" | "exp" | "salary" | "active"
  >(() => {
    const s = searchParams.get("sort");
    return s === "newest" || s === "exp" || s === "salary" || s === "active"
      ? s
      : "score";
  });
  const [page, setPage] = React.useState(() => {
    const p = Number.parseInt(searchParams.get("page") || "1", 10);
    return Number.isFinite(p) && p >= 1 ? p : 1;
  });
  const hasHydratedPageRef = React.useRef(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [prevStageByActionKey, setPrevStageByActionKey] = React.useState<
    Record<string, { stage: CandidateStage; shortlisted: boolean }>
  >({});
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [confirmRejectLow, setConfirmRejectLow] = React.useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = React.useState(false);
  const [bulkRejectOpen, setBulkRejectOpen] = React.useState(false);
  const [bulkRejectReason, setBulkRejectReason] = React.useState("");
  const [bulkRejectExtra, setBulkRejectExtra] = React.useState("");
  const [bulkRejectPool, setBulkRejectPool] = React.useState(false);
  const [confirmDeleteJob, setConfirmDeleteJob] = React.useState(false);
  const [deletingJob, setDeletingJob] = React.useState(false);
  const [deleteTarget, setDeleteTarget] =
    React.useState<ScoredCandidate | null>(null);
  const [deletingTarget, setDeletingTarget] = React.useState(false);
  const [batchWaOpen, setBatchWaOpen] = React.useState(false);
  const [batchWaSource, setBatchWaSource] = React.useState<"selected" | "shortlist">(
    "selected"
  );
  const [drawerTabOverride, setDrawerTabOverride] = React.useState<
    "profile" | "cv" | "interview" | "notes"
  >(initialDrawerTab);

  const [activeCandidateId, setActiveCandidateId] = React.useState<
    string | null
  >(
    initialCandidateId &&
      initialCandidates.some((c) => c.id === initialCandidateId)
      ? initialCandidateId
      : null
  );
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [compareSource, setCompareSource] = React.useState<
    "shortlist" | "selected"
  >("shortlist");
  const [shareModalOpen, setShareModalOpen] = React.useState(false);
  const [shareDays, setShareDays] = React.useState<3 | 7 | 14>(7);
  const [shareUrl, setShareUrl] = React.useState("");
  const [generatingShare, setGeneratingShare] = React.useState(false);
  const [copiedShare, setCopiedShare] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  React.useEffect(() => {
    if (!actionsOpen) return;
    function onDocMouseDown(e: MouseEvent) {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setActionsOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [actionsOpen]);

  const activeFilterCount =
    (platformFilter !== "all" ? 1 : 0) +
    (campusFilter !== "all" ? 1 : 0) +
    (cityFilter !== "all" ? 1 : 0) +
    (dateFilter !== "all" ? 1 : 0) +
    (salaryFilter !== "all" ? 1 : 0) +
    (skillFilter !== "all" ? 1 : 0) +
    (redFlagFilter !== "all" ? 1 : 0) +
    (onlyMustPass ? 1 : 0) +
    (onlyWithCv ? 1 : 0) +
    (onlyWithPhone ? 1 : 0) +
    (onlyUninvitedWa ? 1 : 0);

  const availablePlatforms = React.useMemo(() => {
    const seen = new Set<PlatformSource>();
    for (const c of candidates) {
      if (c.source_platform) seen.add(c.source_platform);
    }
    return Array.from(seen);
  }, [candidates]);

  const {
    allScored,
    filtered: baseFiltered,
    activeMaxPoints,
    perfect100Count,
  } = React.useMemo(
    () =>
      rankAndFilterCandidates(candidates, criteria, {
        viewMode: "all",
        quickQuery,
        platformFilter,
        stageFilter: "all",
        applyTopN: false,
      }),
    [candidates, criteria, quickQuery, platformFilter]
  );

  const scorePresetCounts = React.useMemo(() => {
    let ge75 = 0;
    let current = 0;
    for (const c of baseFiltered) {
      if (c.score >= 75) ge75 += 1;
      if (c.score >= minScoreThreshold) current += 1;
    }
    return { ge75, current };
  }, [baseFiltered, minScoreThreshold]);

  const criteriaFiltered = React.useMemo(() => {
    if (
      activeMaxPoints > 0 &&
      criteriaFitMode === "min" &&
      minScoreThreshold > 0
    ) {
      return baseFiltered.filter((c) => c.score >= minScoreThreshold);
    }
    if (activeMaxPoints > 0 && criteriaFitMode === "strict") {
      return baseFiltered.filter((c) => c.allPassed);
    }
    return baseFiltered;
  }, [baseFiltered, activeMaxPoints, criteriaFitMode, minScoreThreshold]);

  const tierCounts = React.useMemo(() => {
    const unrejectedLowIds: string[] = [];
    for (const c of allScored) {
      if (activeMaxPoints > 0 && c.score < 50 && c.stage !== "rejected") {
        unrejectedLowIds.push(c.id);
      }
    }
    return { unrejectedLowIds };
  }, [allScored, activeMaxPoints]);

  const stageCounts = React.useMemo(() => {
    const counts = {
      all: criteriaFiltered.length,
      new: 0,
      shortlisted: 0,
      interview: 0,
      offer: 0,
      rejected: 0,
      talentPool: 0,
    };
    for (const c of baseFiltered) {
      if (c.shortlisted || c.stage === "shortlisted") {
        counts.shortlisted += 1;
      }
    }
    for (const c of criteriaFiltered) {
      if (c.stage === "new") counts.new += 1;
      if (c.stage === "interview") counts.interview += 1;
      if (c.stage === "offer") counts.offer += 1;
      if (c.stage === "rejected") counts.rejected += 1;
      if (c.talent_pool) counts.talentPool += 1;
    }
    return counts;
  }, [baseFiltered, criteriaFiltered]);

  const detectedCampuses = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of allScored) {
      const campus = extractCampusName(c);
      if (campus) {
        counts.set(campus, (counts.get(campus) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([name, count]) => ({ name, count }));
  }, [allScored]);

  const detectedSkills = React.useMemo(() => {
    const labelByKey = new Map<string, string>();
    for (const kw of criteria.skill_keywords) {
      const cleaned = kw.trim();
      if (cleaned.length >= 2 && !labelByKey.has(cleaned.toLowerCase())) {
        labelByKey.set(cleaned.toLowerCase(), cleaned);
      }
    }
    for (const c of allScored) {
      const list = c.skills_list?.length
        ? c.skills_list
        : c.skill_kriteria.split(",");
      for (const raw of list) {
        const cleaned = raw.trim();
        if (cleaned.length >= 2 && cleaned.length <= 40) {
          const key = cleaned.toLowerCase();
          if (!labelByKey.has(key)) {
            labelByKey.set(key, cleaned);
          }
        }
      }
    }

    const result: Array<{ name: string; count: number }> = [];
    for (const [, label] of labelByKey) {
      let count = 0;
      for (const c of allScored) {
        const haystack = [
          c.skill_kriteria,
          ...(c.skills_list || []),
          c.pengalaman_kerja,
          c.tentang_saya,
        ]
          .filter(Boolean)
          .join(" ");
        if (matchKeywordInText(haystack, label)) {
          count += 1;
        }
      }
      if (count > 0) {
        result.push({ name: label, count });
      }
    }

    return result
      .sort((a, b) => {
        const aInCrit = criteria.skill_keywords.some(
          (k) => k.toLowerCase() === a.name.toLowerCase()
        )
          ? 1
          : 0;
        const bInCrit = criteria.skill_keywords.some(
          (k) => k.toLowerCase() === b.name.toLowerCase()
        )
          ? 1
          : 0;
        if (aInCrit !== bInCrit) return bInCrit - aInCrit;
        return b.count - a.count;
      })
      .slice(0, 15);
  }, [allScored, criteria.skill_keywords]);

  const withCvCount = React.useMemo(
    () => criteriaFiltered.filter((c) => Boolean(c.cv_file_path)).length,
    [criteriaFiltered]
  );

  const withPhoneCount = React.useMemo(
    () =>
      criteriaFiltered.filter((c) => normalizePhone(c.phone).length >= 9)
        .length,
    [criteriaFiltered]
  );

  const inBudgetCount = React.useMemo(() => {
    if (!(criteria.max_salary_rp > 0)) return 0;
    return criteriaFiltered.filter(
      (c) => Number(c.gaji_rp || 0) === 0 || Number(c.gaji_rp) <= criteria.max_salary_rp
    ).length;
  }, [criteriaFiltered, criteria.max_salary_rp]);

  const uninvitedWaCount = React.useMemo(
    () => criteriaFiltered.filter((c) => !c.whatsapp_invited_at).length,
    [criteriaFiltered]
  );

  const detectedCities = React.useMemo(() => {
    const labelByKey = new Map<string, string>();
    const counts = new Map<string, number>();
    for (const c of allScored) {
      const rawCity = (c.lokasi || "").split(",")[0]?.trim() || "";
      if (rawCity.length < 2 || rawCity.length > 40) continue;
      const key = rawCity.toLowerCase();
      if (!labelByKey.has(key)) labelByKey.set(key, rawCity);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([key, count]) => ({
        name: labelByKey.get(key) || key,
        count,
      }));
  }, [allScored]);

  const latestBatch = React.useMemo(
    () => detectLatestIntakeBatch(candidates),
    [candidates]
  );

  const { dateFilterCounts, dateFilterScoreCounts } = React.useMemo(() => {
    const nowMs = Date.now();
    const empty = { latest: 0, today: 0, d3: 0, d7: 0 };
    const total = { ...empty };
    const scored = { ...empty };
    for (const c of baseFiltered) {
      const ms = getCandidateArrivalMs(c);
      if (
        latestBatch.hasDistinctBatch &&
        matchesIntakeDateFilter(ms, "latest", {
          nowMs,
          latestBatchCutoffMs: latestBatch.cutoffMs,
        })
      ) {
        total.latest += 1;
      }
      if (matchesIntakeDateFilter(ms, "today", { nowMs })) total.today += 1;
      if (matchesIntakeDateFilter(ms, "3d", { nowMs })) total.d3 += 1;
      if (matchesIntakeDateFilter(ms, "7d", { nowMs })) total.d7 += 1;
    }
    for (const c of criteriaFiltered) {
      const ms = getCandidateArrivalMs(c);
      if (
        latestBatch.hasDistinctBatch &&
        matchesIntakeDateFilter(ms, "latest", {
          nowMs,
          latestBatchCutoffMs: latestBatch.cutoffMs,
        })
      ) {
        scored.latest += 1;
      }
      if (matchesIntakeDateFilter(ms, "today", { nowMs })) scored.today += 1;
      if (matchesIntakeDateFilter(ms, "3d", { nowMs })) scored.d3 += 1;
      if (matchesIntakeDateFilter(ms, "7d", { nowMs })) scored.d7 += 1;
    }
    return { dateFilterCounts: total, dateFilterScoreCounts: scored };
  }, [
    baseFiltered,
    criteriaFiltered,
    latestBatch.hasDistinctBatch,
    latestBatch.cutoffMs,
  ]);

  const { activeDateBaseCount, activeDateScoreCount } = React.useMemo(() => {
    if (dateFilter === "all") {
      return { activeDateBaseCount: 0, activeDateScoreCount: 0 };
    }
    if (dateFilter === "latest") {
      return {
        activeDateBaseCount: dateFilterCounts.latest,
        activeDateScoreCount: dateFilterScoreCounts.latest,
      };
    }
    if (dateFilter === "today") {
      return {
        activeDateBaseCount: dateFilterCounts.today,
        activeDateScoreCount: dateFilterScoreCounts.today,
      };
    }
    if (dateFilter === "3d") {
      return {
        activeDateBaseCount: dateFilterCounts.d3,
        activeDateScoreCount: dateFilterScoreCounts.d3,
      };
    }
    if (dateFilter === "7d") {
      return {
        activeDateBaseCount: dateFilterCounts.d7,
        activeDateScoreCount: dateFilterScoreCounts.d7,
      };
    }
    const nowMs = Date.now();
    const opts = {
      nowMs,
      latestBatchCutoffMs: latestBatch.cutoffMs,
      customSinceDate,
    };
    let baseCount = 0;
    let scoreCount = 0;
    for (const c of baseFiltered) {
      if (matchesIntakeDateFilter(getCandidateArrivalMs(c), "since", opts)) {
        baseCount += 1;
      }
    }
    for (const c of criteriaFiltered) {
      if (matchesIntakeDateFilter(getCandidateArrivalMs(c), "since", opts)) {
        scoreCount += 1;
      }
    }
    return { activeDateBaseCount: baseCount, activeDateScoreCount: scoreCount };
  }, [
    dateFilter,
    dateFilterCounts,
    dateFilterScoreCounts,
    baseFiltered,
    criteriaFiltered,
    latestBatch.cutoffMs,
    customSinceDate,
  ]);

  const redFlagCounts = React.useMemo(() => {
    let clean = 0;
    let flagged = 0;
    for (const c of criteriaFiltered) {
      if (c.redFlags.length > 0) flagged += 1;
      else clean += 1;
    }
    return { clean, flagged };
  }, [criteriaFiltered]);

  const hasRequiredCriteria = (criteria.required_criteria || []).length > 0;

  const mustPassCount = React.useMemo(() => {
    if (!hasRequiredCriteria) return 0;
    return criteriaFiltered.filter((c) => !c.knockoutFailed).length;
  }, [criteriaFiltered, hasRequiredCriteria]);

  const visibleSelectCount =
    (availablePlatforms.length > 1 ? 1 : 0) +
    (detectedCities.length > 0 ? 1 : 0) +
    (detectedCampuses.length > 0 ? 1 : 0) +
    1 +
    (detectedSkills.length > 0 ? 1 : 0);

  const attributeGridClass =
    visibleSelectCount <= 2
      ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      : visibleSelectCount === 3
        ? "grid grid-cols-1 sm:grid-cols-3 gap-2.5"
        : visibleSelectCount === 4
          ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
          : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5";

  const filtered = React.useMemo(() => {
    let list =
      stagePreset === "shortlisted" ? baseFiltered : criteriaFiltered;

    if (stagePreset === "new") {
      list = list.filter((c) => c.stage === "new");
    } else if (stagePreset === "shortlisted") {
      list = list.filter((c) => c.shortlisted || c.stage === "shortlisted");
    } else if (stagePreset === "interview") {
      list = list.filter((c) => c.stage === "interview");
    } else if (stagePreset === "offer") {
      list = list.filter((c) => c.stage === "offer");
    } else if (stagePreset === "rejected") {
      list = list.filter((c) => c.stage === "rejected");
    } else if (stagePreset === "talent_pool") {
      list = list.filter((c) => c.talent_pool);
    }

    if (onlyWithCv) {
      list = list.filter((c) => Boolean(c.cv_file_path));
    }
    if (onlyWithPhone) {
      list = list.filter((c) => normalizePhone(c.phone).length >= 9);
    }
    if (onlyUninvitedWa) {
      list = list.filter((c) => !c.whatsapp_invited_at);
    }
    if (onlyMustPass && hasRequiredCriteria) {
      list = list.filter((c) => !c.knockoutFailed);
    }
    if (redFlagFilter === "clean") {
      list = list.filter((c) => c.redFlags.length === 0);
    } else if (redFlagFilter === "flagged") {
      list = list.filter((c) => c.redFlags.length > 0);
    }
    if (dateFilter !== "all") {
      const nowMs = Date.now();
      list = list.filter((c) =>
        matchesIntakeDateFilter(getCandidateArrivalMs(c), dateFilter, {
          nowMs,
          latestBatchCutoffMs: latestBatch.cutoffMs,
          customSinceDate,
        })
      );
    }
    if (cityFilter !== "all") {
      const targetCity = cityFilter.toLowerCase();
      list = list.filter((c) => {
        const candCity = (c.lokasi || "").split(",")[0]?.trim().toLowerCase();
        return candCity === targetCity;
      });
    }
    if (campusFilter !== "all") {
      list = list.filter(
        (c) =>
          extractCampusName(c).toLowerCase() === campusFilter.toLowerCase()
      );
    }
    if (salaryFilter !== "all") {
      list = list.filter((c) => {
        const sal = Number(c.gaji_rp || 0);
        if (salaryFilter === "in_budget") {
          return (
            !(criteria.max_salary_rp > 0) ||
            sal <= 0 ||
            sal <= criteria.max_salary_rp
          );
        }
        if (salaryFilter === "unspecified") return sal <= 0;
        if (salaryFilter === "gt_10m") return sal > 10_000_000;
        if (sal <= 0) return false;
        if (salaryFilter === "le_4m") return sal <= 4_000_000;
        if (salaryFilter === "le_5m") return sal <= 5_000_000;
        if (salaryFilter === "le_7m") return sal <= 7_000_000;
        if (salaryFilter === "le_10m") return sal <= 10_000_000;
        return true;
      });
    }
    if (skillFilter !== "all") {
      list = list.filter((c) => {
        const haystack = [
          c.skill_kriteria,
          ...(c.skills_list || []),
          c.pengalaman_kerja,
          c.tentang_saya,
        ]
          .filter(Boolean)
          .join(" ");
        return matchKeywordInText(haystack, skillFilter);
      });
    }

    if (sortBy !== "score") {
      list = [...list].sort((a, b) => {
        if (sortBy === "newest") {
          const tb = Date.parse(b.applied_at || b.tanggal_melamar || "") || 0;
          const ta = Date.parse(a.applied_at || a.tanggal_melamar || "") || 0;
          return tb - ta;
        }
        if (sortBy === "exp") {
          return (
            (Number(b.pengalaman_tahun) || 0) - (Number(a.pengalaman_tahun) || 0)
          );
        }
        if (sortBy === "salary") {
          const sa = Number(a.gaji_rp) || 999_999_999;
          const sb = Number(b.gaji_rp) || 999_999_999;
          return sa - sb;
        }
        return (a.wtInfo?.activeDays ?? 99) - (b.wtInfo?.activeDays ?? 99);
      });
    }

    return list;
  }, [
    baseFiltered,
    criteriaFiltered,
    stagePreset,
    onlyWithCv,
    onlyWithPhone,
    onlyUninvitedWa,
    onlyMustPass,
    hasRequiredCriteria,
    redFlagFilter,
    dateFilter,
    latestBatch.cutoffMs,
    customSinceDate,
    cityFilter,
    campusFilter,
    salaryFilter,
    skillFilter,
    criteria.max_salary_rp,
    sortBy,
  ]);

  React.useEffect(() => {
    if (!hasHydratedPageRef.current) {
      hasHydratedPageRef.current = true;
      return;
    }
    setPage(1);
  }, [
    criteriaFitMode,
    minScoreThreshold,
    platformFilter,
    campusFilter,
    cityFilter,
    dateFilter,
    customSinceDate,
    salaryFilter,
    skillFilter,
    redFlagFilter,
    onlyMustPass,
    onlyWithCv,
    onlyWithPhone,
    onlyUninvitedWa,
    quickQuery,
    stagePreset,
    pageSize,
    sortBy,
  ]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (activeCandidateId) params.set("candidate", activeCandidateId);
    if (displayMode !== "list") params.set("view", displayMode);
    if (criteriaFitMode === "strict") {
      params.set("fit", "strict");
    } else if (criteriaFitMode === "min" && minScoreThreshold > 0) {
      params.set("min", String(minScoreThreshold));
    } else if (criteriaFitMode === "all" && activeMaxPoints > 0) {
      params.set("fit", "all");
    }
    if (stagePreset !== "all") params.set("stage", stagePreset);
    if (platformFilter !== "all") params.set("platform", platformFilter);
    if (campusFilter !== "all") params.set("campus", campusFilter);
    if (cityFilter !== "all") params.set("city", cityFilter);
    if (dateFilter !== "all") params.set("date", dateFilter);
    if (dateFilter === "since" && customSinceDate) {
      params.set("since", customSinceDate);
    }
    if (salaryFilter !== "all") params.set("sal", salaryFilter);
    if (skillFilter !== "all") params.set("skill", skillFilter);
    if (redFlagFilter !== "all") params.set("rf", redFlagFilter);
    if (onlyMustPass) params.set("req", "1");
    if (sortBy !== "score") params.set("sort", sortBy);
    if (onlyWithCv) params.set("cv", "1");
    if (onlyWithPhone) params.set("wa", "1");
    if (onlyUninvitedWa) params.set("unwa", "1");
    if (quickQuery.trim()) params.set("q", quickQuery.trim());
    if (page > 1) params.set("page", String(page));

    const qs = params.toString();
    const targetUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    window.history.replaceState(null, "", targetUrl);
  }, [
    activeCandidateId,
    displayMode,
    criteriaFitMode,
    minScoreThreshold,
    activeMaxPoints,
    stagePreset,
    platformFilter,
    campusFilter,
    cityFilter,
    dateFilter,
    customSinceDate,
    salaryFilter,
    skillFilter,
    redFlagFilter,
    onlyMustPass,
    sortBy,
    onlyWithCv,
    onlyWithPhone,
    onlyUninvitedWa,
    quickQuery,
    page,
  ]);

  React.useEffect(() => {
    if (selectedIds.size === 0) {
      setConfirmBulkDelete(false);
    }
    if (selectedIds.size > 0) {
      document.documentElement.dataset.cvrBulkBar = "open";
    } else {
      delete document.documentElement.dataset.cvrBulkBar;
    }
    window.dispatchEvent(new Event("cvr-bulk-bar-change"));
    return () => {
      delete document.documentElement.dataset.cvrBulkBar;
      window.dispatchEvent(new Event("cvr-bulk-bar-change"));
    };
  }, [selectedIds.size]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pagedRows = React.useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const highlightKeywords = React.useMemo(
    () => getActiveHighlightKeywords(criteria, quickQuery),
    [criteria, quickQuery]
  );

  const rowHighlightKeywords = React.useMemo(
    () =>
      quickQuery
        .trim()
        .split(/\s+/)
        .filter((s) => s.length >= 2),
    [quickQuery]
  );

  const starredCandidates = React.useMemo(
    () =>
      allScored.filter((c) => c.shortlisted || c.stage === "shortlisted"),
    [allScored]
  );

  const selectedCandidates = React.useMemo(
    () => allScored.filter((c) => selectedIds.has(c.id)),
    [allScored, selectedIds]
  );

  const allSelectedShortlisted =
    selectedCandidates.length > 0 &&
    selectedCandidates.every((c) => c.shortlisted);
  const allSelectedShortlistStage =
    selectedCandidates.length > 0 &&
    selectedCandidates.every((c) => c.stage === "shortlisted");
  const allSelectedInterview =
    selectedCandidates.length > 0 &&
    selectedCandidates.every((c) => c.stage === "interview");
  const allSelectedInPool =
    selectedCandidates.length > 0 &&
    selectedCandidates.every((c) => c.talent_pool);
  const allSelectedRejected =
    selectedCandidates.length > 0 &&
    selectedCandidates.every((c) => c.stage === "rejected");

  const activeCriteriaChips = React.useMemo(() => {
    const chips: string[] = [];
    if (criteria.min_education_level !== "Semua") {
      chips.push(`Min. ${criteria.min_education_level}`);
    }
    if (criteria.location_keywords.length > 0) {
      chips.push(
        criteria.location_keywords.length === 1
          ? criteria.location_keywords[0]
          : `${criteria.location_keywords.length} Lokasi`
      );
    }
    if (criteria.skill_keywords.length > 0) {
      chips.push(`${criteria.skill_keywords.length} Skill`);
    }
    if (criteria.edu_keywords.length > 0) {
      chips.push(`${criteria.edu_keywords.length} Jurusan`);
    }
    if (criteria.work_keywords.length > 0) {
      chips.push(`${criteria.work_keywords.length} Jabatan`);
    }
    if (criteria.min_exp_years > 0) {
      chips.push(`Min. ${criteria.min_exp_years} thn`);
    }
    if (criteria.max_salary_rp > 0) {
      chips.push(
        `Gaji <= Rp ${(criteria.max_salary_rp / 1e6).toFixed(1)} Jt`
      );
    }
    return chips;
  }, [criteria]);

  const activeCandidate = React.useMemo(
    () => allScored.find((c) => c.id === activeCandidateId) || null,
    [allScored, activeCandidateId]
  );

  function handlePatchLocalCandidate(
    id: string,
    patch: {
      nama?: string;
      stage?: CandidateStage;
      phone?: string;
      talent_pool?: boolean;
      talent_tags?: string[];
      whatsapp_invited_at?: string;
      interview_questions?: InterviewQuestionItem[];
      cv_file_path?: string | null;
      pendidikan?: string;
      pengalaman_kerja?: string;
      pengalaman_raw?: string;
      pengalaman_tahun?: number;
      skills_list?: string[];
      skill_kriteria?: string;
      tentang_saya?: string;
      lokasi?: string;
      email?: string;
      ai_summary?: string;
      sertifikat?: string;
      organisasi?: string;
      tabel_pengalaman?: string;
      tabel_pendidikan?: string;
      preferensi_kerja?: string;
      informasi_tambahan?: string;
    }
  ) {
    setCandidates((list) =>
      list.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }

  async function handleToggleShortlist(id: string, nextVal: boolean) {
    const prev = candidates;
    const target = prev.find((c) => c.id === id);
    const actionKey = `${id}:shortlisted`;
    let nextStage: CandidateStage | undefined;

    if (nextVal && target && (target.stage === "new" || target.stage === "rejected")) {
      setPrevStageByActionKey((map) => ({
        ...map,
        [actionKey]: {
          stage: target.stage,
          shortlisted: target.shortlisted,
        },
      }));
      nextStage = "shortlisted";
    } else if (!nextVal && target?.stage === "shortlisted") {
      const saved = prevStageByActionKey[actionKey];
      nextStage =
        saved && saved.stage !== "shortlisted" ? saved.stage : "new";
      setPrevStageByActionKey((map) => {
        const next = { ...map };
        delete next[actionKey];
        return next;
      });
    }

    setCandidates((list) =>
      list.map((c) =>
        c.id === id
          ? {
              ...c,
              shortlisted: nextVal,
              ...(nextStage ? { stage: nextStage } : {}),
            }
          : c
      )
    );
    try {
      const res = await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shortlisted: nextVal,
          ...(nextStage ? { stage: nextStage } : {}),
        }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
      if (nextVal) {
        showToast("Ditambahkan ke Shortlist.", "success");
      } else if (nextStage && nextStage !== "new") {
        showToast(
          `Dihapus dari Shortlist, kembali ke ${STAGE_META[nextStage].label}.`,
          "success"
        );
      } else {
        showToast("Dihapus dari Shortlist.", "success");
      }
    } catch {
      setCandidates(prev);
      showToast("Gagal memperbarui shortlist.", "error");
    }
  }

  async function handleChangeStage(
    id: string,
    stage: CandidateStage,
    options?: { shortlisted?: boolean; toastMessage?: string }
  ) {
    const prev = candidates;
    const nextShortlisted: boolean | undefined =
      options?.shortlisted !== undefined
        ? options.shortlisted
        : stage === "shortlisted"
          ? true
          : stage === "rejected"
            ? false
            : undefined;
    setCandidates((list) =>
      list.map((c) =>
        c.id === id
          ? {
              ...c,
              stage,
              ...(nextShortlisted !== undefined
                ? { shortlisted: nextShortlisted }
                : {}),
            }
          : c
      )
    );
    try {
      const res = await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage,
          ...(nextShortlisted !== undefined
            ? { shortlisted: nextShortlisted }
            : {}),
        }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
      if (options?.toastMessage) {
        showToast(options.toastMessage, "success");
      } else if (stage === "interview" && activeCandidateId !== id) {
        showToast(
          "Tahap diubah ke Interview. Atur tanggal & jam di menu Jadwal Interview.",
          "success"
        );
      } else {
        showToast("Tahap kandidat diperbarui.", "success");
      }
    } catch {
      setCandidates(prev);
      showToast("Gagal memperbarui tahap kandidat.", "error");
    }
  }

  async function handleToggleRowStage(
    candidate: ScoredCandidate,
    targetStage: "interview" | "rejected"
  ) {
    const actionKey = `${candidate.id}:${targetStage}`;
    if (candidate.stage === targetStage) {
      const saved = prevStageByActionKey[actionKey];
      const restoreStage: CandidateStage =
        saved && saved.stage !== targetStage ? saved.stage : "new";
      const restoreShortlisted =
        saved && saved.stage !== targetStage ? saved.shortlisted : undefined;
      setPrevStageByActionKey((prev) => {
        const next = { ...prev };
        delete next[actionKey];
        return next;
      });
      const toastMessage =
        targetStage === "rejected"
          ? `Penolakan dibatalkan, kembali ke ${STAGE_META[restoreStage].label}.`
          : `Tahap Interview dibatalkan, kembali ke ${STAGE_META[restoreStage].label}.`;
      await handleChangeStage(candidate.id, restoreStage, {
        shortlisted: restoreShortlisted,
        toastMessage,
      });
      return;
    }

    setPrevStageByActionKey((prev) => ({
      ...prev,
      [actionKey]: {
        stage: candidate.stage,
        shortlisted: candidate.shortlisted,
      },
    }));
    await handleChangeStage(candidate.id, targetStage);
  }

  async function handleConfirmDeleteSingle() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletingTarget(true);
    try {
      const res = await fetch(`/api/candidates/${target.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal menghapus pelamar.", "error");
        return;
      }
      setCandidates((list) => list.filter((c) => c.id !== target.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
      if (activeCandidateId === target.id) {
        setActiveCandidateId(null);
      }
      setDeleteTarget(null);
      router.refresh();
      showToast(`Pelamar "${target.nama}" dihapus permanen.`, "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setDeletingTarget(false);
    }
  }

  async function patchJobIntakeControl(params: {
    intakePatch: {
      paused?: boolean;
      closes_at?: string;
      max_applicants?: number;
    };
    successMessage: string;
    closeModal?: boolean;
  }) {
    setUpdatingJobStatus(true);
    try {
      const res = await fetch(`/api/jobs/${jobState.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intake_settings: params.intakePatch,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error || "Gagal memperbarui status penerimaan QR.",
          "error"
        );
        return;
      }
      if (data.job) {
        setJobState(data.job as JobRecord);
      }
      if (params.closeModal) {
        setQrControlOpen(false);
      }
      router.refresh();
      showToast(params.successMessage, "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setUpdatingJobStatus(false);
    }
  }

  function handleOpenQrControlOrResume() {
    if (jobIntakeStatus.accepting) {
      setQrControlOpen(true);
      return;
    }
    if (jobIntakeStatus.reason === "paused") {
      void patchJobIntakeControl({
        intakePatch: { paused: false },
        successMessage: "Penerimaan QR dibuka kembali dan siap menerima CV.",
      });
      return;
    }
    setQrControlOpen(true);
  }

  async function handleUpdateCurrentJobStatus(
    nextStatus: "active" | "closed",
    archiveShortlisted = false
  ) {
    setUpdatingJobStatus(true);
    try {
      const res = await fetch(`/api/jobs/${jobState.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          archive_shortlisted_to_pool: archiveShortlisted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error || "Gagal memperbarui status lowongan.",
          "error"
        );
        return;
      }
      if (data.job) {
        setJobState(data.job as JobRecord);
      }
      setCloseJobModalOpen(false);
      router.refresh();
      showToast(
        nextStatus === "closed"
          ? `Lowongan "${jobState.title}" ditutup. Pelamar lama tetap tersimpan untuk disaring.`
          : `Lowongan "${jobState.title}" dibuka kembali.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setUpdatingJobStatus(false);
    }
  }

  async function handleDeleteCurrentJob() {
    setDeletingJob(true);
    try {
      const res = await fetch(`/api/jobs/${job.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menghapus lowongan.", "error");
        return;
      }
      showToast(`Lowongan "${job.title}" dihapus permanen.`, "success");
      setConfirmDeleteJob(false);
      router.push("/jobs");
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setDeletingJob(false);
    }
  }

  async function handleToggleTalentPool(id: string, nextVal: boolean) {
    const prev = candidates;
    setCandidates((list) =>
      list.map((c) => (c.id === id ? { ...c, talent_pool: nextVal } : c))
    );
    try {
      const res = await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ talent_pool: nextVal }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
      showToast(
        nextVal ? "Disimpan ke Talent Pool." : "Dikeluarkan dari Talent Pool.",
        "success"
      );
    } catch {
      setCandidates(prev);
      showToast("Gagal memperbarui Talent Pool.", "error");
    }
  }

  async function runBulkAction(
    targetIds: string[],
    payload: {
      stage?: CandidateStage;
      shortlisted?: boolean;
      talent_pool?: boolean;
    },
    successMsg?: string
  ) {
    if (targetIds.length === 0) return;
    setBulkBusy(true);
    const idSet = new Set(targetIds);
    try {
      const res = await fetch("/api/candidates/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: targetIds, action: "update", ...payload }),
      });
      if (!res.ok) {
        const d = await res.json();
        showToast(d.error || "Gagal menjalankan aksi massal.", "error");
        return;
      }
      setCandidates((list) =>
        list.map((c) => (idSet.has(c.id) ? { ...c, ...payload } : c))
      );
      setSelectedIds(new Set());
      setConfirmRejectLow(false);
      router.refresh();
      showToast(
        successMsg || `${targetIds.length} kandidat diperbarui.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  async function runBulkDelete(targetIds: string[]) {
    if (targetIds.length === 0) return;
    setBulkBusy(true);
    const idSet = new Set(targetIds);
    try {
      const res = await fetch("/api/candidates/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: targetIds, action: "delete" }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "Gagal menghapus pelamar terpilih.", "error");
        return;
      }
      setCandidates((list) => list.filter((c) => !idSet.has(c.id)));
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
      if (activeCandidateId && idSet.has(activeCandidateId)) {
        setActiveCandidateId(null);
      }
      router.refresh();
      showToast(`${targetIds.length} pelamar dihapus permanen.`, "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  const saveCriteriaNow = React.useCallback(
    async (targetCriteria: ScreeningCriteria) => {
      const serialized = JSON.stringify(targetCriteria);
      if (serialized === lastSavedCriteriaRef.current) return;
      setCriteriaSaveStatus("saving");
      try {
        const res = await fetch(`/api/jobs/${job.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ criteria: targetCriteria }),
        });
        if (!res.ok) {
          setCriteriaSaveStatus("error");
          return;
        }
        lastSavedCriteriaRef.current = serialized;
        setCriteriaSaveStatus("saved");
      } catch {
        setCriteriaSaveStatus("error");
      }
    },
    [job.id]
  );

  React.useEffect(() => {
    const serialized = JSON.stringify(criteria);
    if (serialized === lastSavedCriteriaRef.current) return;
    const timer = window.setTimeout(() => {
      void saveCriteriaNow(criteria);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [criteria, saveCriteriaNow]);

  async function handleGenerateShareLink() {
    setGeneratingShare(true);
    setShareUrl("");
    try {
      const res = await fetch(`/api/jobs/${job.id}/share-shortlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expires_days: shareDays,
          candidate_ids: starredCandidates.map((c) => c.id),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        showToast(data.error || "Gagal membuat tautan review.", "error");
        return;
      }
      setShareUrl(`${window.location.origin}/share/${data.token}`);
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setGeneratingShare(false);
    }
  }

  async function handleExportExcel(rows: ScoredCandidate[]) {
    if (rows.length === 0) {
      showToast("Tidak ada data kandidat untuk diexport.", "info");
      return;
    }
    setExporting(true);
    try {
      const res = await fetch("/api/export/excel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobTitle: job.title, candidates: rows }),
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `CV_Reviewer_${job.slug}_${rows.length}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("File Excel berhasil diunduh.", "success");
    } catch {
      showToast("Gagal membuat file Excel.", "error");
    } finally {
      setExporting(false);
    }
  }

  function handlePrintShortlist() {
    if (starredCandidates.length === 0) {
      showToast("Belum ada kandidat Shortlist untuk dicetak.", "info");
      return;
    }
    const ok = openShortlistPrintWindow({
      companyName: waSettings.company_name,
      jobTitle: job.title,
      jobLocation: job.location,
      items: starredCandidates.map((c) => ({
        nama: c.nama,
        score: c.score,
        stageLabel: STAGE_META[c.stage]?.label || c.stage,
        platformLabel: PLATFORM_META[c.source_platform]?.label || c.source_platform,
        lokasi: c.lokasi || "",
        pengalaman: c.pengalaman_raw || (c.pengalaman_tahun ? `${c.pengalaman_tahun} thn` : ""),
        pendidikan: extractCleanEducation(c) || c.pendidikan || c.tabel_pendidikan || "",
        gaji: c.gaji_raw || "",
        phone: c.phone || "",
        summary: c.ai_summary || "",
        highlights: c.reasons
          .filter((r) => r.passed)
          .slice(0, 5)
          .map((r) => r.text.replace(/^\[[^\]]+\]\s*/, "")),
      })),
    });
    if (!ok) {
      showToast(
        "Popup cetak diblokir browser. Izinkan popup lalu coba lagi.",
        "info"
      );
    }
  }

  async function handleConfirmBulkReject() {
    const targetIds = Array.from(selectedIds);
    if (targetIds.length === 0) return;
    const reasonParts = [
      bulkRejectReason.trim(),
      bulkRejectExtra.trim(),
    ].filter(Boolean);
    const noteText =
      reasonParts.length > 0 ? `[Alasan Ditolak] ${reasonParts.join(" · ")}` : "";

    await runBulkAction(targetIds, {
      stage: "rejected",
      shortlisted: false,
      ...(bulkRejectPool ? { talent_pool: true } : {}),
    });

    if (noteText) {
      await Promise.all(
        targetIds.map((id) =>
          fetch(`/api/candidates/${id}/notes`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note: noteText }),
          }).catch(() => null)
        )
      );
    }

    setBulkRejectOpen(false);
    setBulkRejectReason("");
    setBulkRejectExtra("");
    setBulkRejectPool(false);
  }

  const startIdx = filtered.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(filtered.length, page * pageSize);

  function applyDateFilterPreset(
    nextPreset: DateFilterPreset,
    nextSince = ""
  ) {
    setDateFilter(nextPreset);
    setCustomSinceDate(nextSince);
    if (nextPreset !== "all" && criteriaFitMode !== "all") {
      const nowMs = Date.now();
      const opts = {
        nowMs,
        latestBatchCutoffMs: latestBatch.cutoffMs,
        customSinceDate: nextSince,
      };
      let baseMatchCount = 0;
      for (const c of baseFiltered) {
        if (matchesIntakeDateFilter(getCandidateArrivalMs(c), nextPreset, opts)) {
          baseMatchCount += 1;
        }
      }
      let scoreMatchCount = 0;
      for (const c of criteriaFiltered) {
        if (matchesIntakeDateFilter(getCandidateArrivalMs(c), nextPreset, opts)) {
          scoreMatchCount += 1;
        }
      }
      if (baseMatchCount > 0 && scoreMatchCount === 0) {
        setCriteriaFitMode("all");
        showToast(
          `Menampilkan ${baseMatchCount} pelamar pada rentang waktu ini (filter skor diubah ke Semua).`,
          "info"
        );
      }
    }
  }

  function handleCandidatesAdded() {
    preIntakeIdsRef.current = new Set(candidates.map((c) => c.id));
    pendingIntakeRefreshRef.current = true;
    router.refresh();
  }

  function resetAllFilters() {
    setStagePreset("all");
    setPlatformFilter("all");
    setCampusFilter("all");
    setCityFilter("all");
    setDateFilter("all");
    setCustomSinceDate("");
    setSalaryFilter("all");
    setSkillFilter("all");
    setRedFlagFilter("all");
    setOnlyMustPass(false);
    setOnlyWithCv(false);
    setOnlyWithPhone(false);
    setOnlyUninvitedWa(false);
    setQuickQuery("");
  }

  async function handleAutoSuggestCriteria() {
    if (autoSuggestingCriteria) return;
    setAutoSuggestingCriteria(true);
    try {
      const res = await fetch(`/api/jobs/${job.id}/suggest-criteria`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.criteria) {
        showToast(
          data?.error || "Gagal membuat syarat penilaian otomatis.",
          "error"
        );
        return;
      }
      setCriteria((prev) => ({
        ...prev,
        ...data.criteria,
      }));
      setShowCriteria(true);
      showToast(
        "Syarat penilaian awal otomatis diterapkan dan langsung tersimpan.",
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setAutoSuggestingCriteria(false);
    }
  }

  return (
    <div className="w-full space-y-3.5 pb-24 lg:pb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <Link
            href="/jobs"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Daftar Lowongan</span>
          </Link>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
                {jobState.title}
              </h1>
              <button
                type="button"
                onClick={() => setEditJobOpen(true)}
                title="Edit nama & info lowongan"
                aria-label="Edit nama & info lowongan"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              {jobState.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{jobState.location}</span>
                </span>
              ) : null}
              <span>·</span>
              <span className="font-mono-num text-zinc-700 font-medium">
                {candidates.length} pelamar
              </span>
              {jobState.status !== "active" && (
                <JobStatusBadge status={jobState.status} />
              )}
              {jobState.status === "active" && (
                <button
                  type="button"
                  disabled={updatingJobStatus}
                  onClick={handleOpenQrControlOrResume}
                  title={
                    jobIntakeStatus.accepting
                      ? "Tutup penerimaan CV baru via QR atau atur batas tanggal dan kuota"
                      : "Buka kembali penerimaan CV melalui QR"
                  }
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold cursor-pointer transition ${
                    !jobIntakeStatus.accepting
                      ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  <CalendarClock className="h-3 w-3" />
                  <span>
                    {!jobIntakeStatus.accepting
                      ? jobIntakeStatus.badgeLabel
                      : jobIntakeStatus.deadlineLabel
                        ? `QR Aktif · Batas ${jobIntakeStatus.deadlineLabel}`
                        : jobIntakeSettings.max_applicants > 0
                          ? `QR Aktif · ${candidates.length}/${jobIntakeSettings.max_applicants}`
                          : "QR Aktif"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <Button
            variant={showCriteria ? "primary" : "secondary"}
            size="sm"
            className="w-full sm:w-auto justify-center"
            title={
              activeCriteriaChips.length > 0
                ? activeCriteriaChips.join(" · ")
                : "Atur syarat penyaringan pelamar"
            }
            onClick={() => {
              setShowCriteria((v) => {
                const next = !v;
                if (next) setFiltersOpen(false);
                return next;
              });
            }}
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>
              Syarat Loker
              {activeCriteriaChips.length > 0
                ? ` (${activeCriteriaChips.length})`
                : ""}
            </span>
            {activeMaxPoints > 0 ? (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  showCriteria ? "bg-emerald-400" : "bg-emerald-500"
                }`}
              />
            ) : null}
          </Button>

          {candidates.length > 0 && (
            <Button
              variant="primary"
              size="sm"
              className="w-full sm:w-auto justify-center"
              onClick={() => setIntakeModalOpen(true)}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR &amp; Tambah CV</span>
            </Button>
          )}

          <div className="relative w-full sm:w-auto" ref={actionsRef}>
            <Button
              variant="secondary"
              size="sm"
              className={`w-full sm:w-auto justify-center ${
                actionsOpen ? "border-zinc-900 ring-2 ring-zinc-900/10" : ""
              }`}
              onClick={() => setActionsOpen((v) => !v)}
            >
              <span>Aksi</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  actionsOpen ? "rotate-180 text-zinc-900" : "text-zinc-500"
                }`}
                strokeWidth={1.75}
              />
            </Button>

            {actionsOpen && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg z-40 text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActionsOpen(false);
                    setEditJobOpen(true);
                  }}
                  className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5 text-zinc-500" strokeWidth={1.75} />
                  <span>Edit Info Lowongan</span>
                </button>

                {jobState.status === "active" && (
                  <button
                    type="button"
                    disabled={updatingJobStatus}
                    onClick={() => {
                      setActionsOpen(false);
                      void handleOpenQrControlOrResume();
                    }}
                    className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                  >
                    {jobIntakeStatus.accepting ? (
                      <>
                        <Lock className="h-3.5 w-3.5 text-zinc-500" strokeWidth={1.75} />
                        <span>Tutup QR &amp; Atur Batas</span>
                      </>
                    ) : (
                      <>
                        <LockOpen className="h-3.5 w-3.5 text-emerald-600" strokeWidth={1.75} />
                        <span className="text-emerald-700 font-medium">
                          Buka Kembali Loker QR
                        </span>
                      </>
                    )}
                  </button>
                )}

                {starredCandidates.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareSource("shortlist");
                        setCompareOpen(true);
                        setActionsOpen(false);
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-amber-800 hover:bg-amber-50 transition cursor-pointer"
                    >
                      <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400" />
                      <span>
                        Bandingkan Shortlist ({starredCandidates.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShareUrl("");
                        setCopiedShare(false);
                        setShareModalOpen(true);
                        setActionsOpen(false);
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5 text-zinc-500" />
                      <span>Bagikan Shortlist ke Manager</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        handlePrintShortlist();
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5 text-zinc-500" />
                      <span>Cetak / PDF Shortlist</span>
                    </button>
                  </>
                )}

                {candidates.length > 0 && (
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => {
                      setActionsOpen(false);
                      void handleExportExcel(filtered);
                    }}
                    className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5 text-zinc-500" />
                    <span>
                      {exporting ? "Menyiapkan Excel..." : "Export Excel"}
                    </span>
                  </button>
                )}

                {tierCounts.unrejectedLowIds.length > 0 && (
                  <>
                    <div className="my-1 border-t border-zinc-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmRejectLow(true);
                        setActionsOpen(false);
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>
                        Tolak Skor &lt; 50% ({tierCounts.unrejectedLowIds.length})
                      </span>
                    </button>
                  </>
                )}

                {jobState.status === "active" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      setArchivePoolOnClose(true);
                      setCloseJobModalOpen(true);
                    }}
                    className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Tutup Lowongan (Terisi)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={updatingJobStatus}
                    onClick={() => {
                      setActionsOpen(false);
                      void handleUpdateCurrentJobStatus("active", false);
                    }}
                    className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-zinc-500" />
                    <span>Buka Kembali Lowongan</span>
                  </button>
                )}

                {isAdmin && (
                  <>
                    {candidates.length > 0 && (
                      <div className="my-1 border-t border-zinc-100" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteJob(true);
                        setActionsOpen(false);
                      }}
                      className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Lowongan Permanen</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {jobState.status === "active" && !jobIntakeStatus.accepting && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="h-3.5 w-3.5 text-amber-700 shrink-0" />
            <span>
              <strong>{jobIntakeStatus.badgeLabel}:</strong>{" "}
              {jobIntakeStatus.reason === "deadline_passed"
                ? `Batas penerimaan (${jobIntakeStatus.deadlineLongLabel}) telah berakhir.`
                : jobIntakeStatus.reason === "quota_reached"
                  ? `Kuota maksimal (${jobIntakeSettings.max_applicants} CV) sudah terpenuhi.`
                  : "QR dan link tidak menerima CV baru."}{" "}
              Pelamar yang sudah masuk tetap bisa Anda saring di sini.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setQrControlOpen(true)}
            >
              Atur Jadwal QR
            </Button>
            {jobIntakeStatus.reason === "paused" && (
              <Button
                variant="primary"
                size="sm"
                loading={updatingJobStatus}
                onClick={() =>
                  void patchJobIntakeControl({
                    intakePatch: { paused: false },
                    successMessage:
                      "Penerimaan QR dibuka kembali dan siap menerima CV.",
                  })
                }
              >
                <LockOpen className="h-3.5 w-3.5" />
                <span>Buka QR</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {showCriteria && (
        <CriteriaPanel
          criteria={criteria}
          onChange={setCriteria}
          activeMaxPoints={activeMaxPoints}
          saveStatus={criteriaSaveStatus}
          onRetrySave={() => void saveCriteriaNow(criteria)}
          onClose={() => setShowCriteria(false)}
          jobId={job.id}
          hasJobDescription={Boolean(job.description?.trim())}
          onNotify={showToast}
        />
      )}

      {candidates.length > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white">
          <div
            className={`px-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 ${
              displayMode !== "focus" ? "border-b border-zinc-200" : ""
            }`}
          >
            <div className="flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar min-w-0 flex-1">
              {(
                [
                  ["all", "Semua", stageCounts.all],
                  ["new", "Baru Masuk", stageCounts.new],
                  ["shortlisted", "Shortlist", stageCounts.shortlisted],
                  ["interview", "Interview", stageCounts.interview],
                  ["offer", "Offer", stageCounts.offer],
                  ["rejected", "Ditolak", stageCounts.rejected],
                  ...(stageCounts.talentPool > 0
                    ? ([["talent_pool", "Talent Pool", stageCounts.talentPool]] as const)
                    : []),
                ] as const
              ).map(([key, label, count]) => {
                const active = stagePreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStagePreset(key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs border-b-2 transition cursor-pointer whitespace-nowrap ${
                      active
                        ? "border-zinc-900 text-zinc-950 font-semibold"
                        : "border-transparent text-zinc-500 hover:text-zinc-900 font-medium"
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`font-mono-num text-[11px] ${
                        active ? "text-zinc-700" : "text-zinc-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 my-1.5 self-start lg:self-auto">
              {activeMaxPoints > 0 ? (
                <ScoreFilterPopover
                  mode={criteriaFitMode}
                  minScore={minScoreThreshold}
                  totalCount={baseFiltered.length}
                  ge75Count={scorePresetCounts.ge75}
                  strictCount={perfect100Count}
                  currentCount={scorePresetCounts.current}
                  onSelectAll={() => setCriteriaFitMode("all")}
                  onSelectStrict={() => setCriteriaFitMode("strict")}
                  onSelectMin={(score) => {
                    setMinScoreThreshold(score);
                    setCriteriaFitMode("min");
                  }}
                />
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setShowCriteria(true);
                    setFiltersOpen(false);
                  }}
                >
                  Atur Syarat Skor
                </Button>
              )}

              <div className="inline-flex rounded-lg bg-zinc-100 border border-zinc-200 p-0.5 shrink-0">
                {(
                  [
                    ["list", "Daftar", LayoutList],
                    ["focus", "Fokus", Zap],
                  ] as const
                ).map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDisplayMode(mode)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                      displayMode === mode
                        ? "bg-white text-zinc-900 shadow-2xs font-semibold"
                        : "text-zinc-600 hover:text-zinc-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {displayMode !== "focus" && (
            <>
              <div className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
                  <Input
                    compact
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder="Cari nama, kampus, skill..."
                    className={quickQuery ? "pl-8 pr-7" : "pl-8"}
                  />
                  {quickQuery && (
                    <button
                      type="button"
                      aria-label="Hapus pencarian"
                      onClick={() => setQuickQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded text-zinc-400 hover:text-zinc-900 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {latestBatch.hasDistinctBatch &&
                (dateFilterCounts.latest > 0 || dateFilter === "latest") ? (
                  <button
                    type="button"
                    title={
                      latestBatch.cutoffMs
                        ? `Masuk sejak ${formatBatchTimestamp(latestBatch.cutoffMs)}`
                        : undefined
                    }
                    onClick={() => {
                      applyDateFilterPreset(
                        dateFilter === "latest" ? "all" : "latest"
                      );
                    }}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer ${
                      dateFilter === "latest"
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>Batch Terbaru</span>
                    <span className="font-mono-num text-[11px] opacity-80">
                      ({dateFilterCounts.latest})
                    </span>
                  </button>
                ) : (
                  (dateFilterCounts.today > 0 || dateFilter === "today") && (
                    <button
                      type="button"
                      onClick={() => {
                        applyDateFilterPreset(
                          dateFilter === "today" ? "all" : "today"
                        );
                      }}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer ${
                        dateFilter === "today"
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300"
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Hari Ini</span>
                      <span className="font-mono-num text-[11px] opacity-80">
                        ({dateFilterCounts.today})
                      </span>
                    </button>
                  )
                )}

                <Button
                  variant={
                    filtersOpen || activeFilterCount > 0
                      ? "primary"
                      : "secondary"
                  }
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    setFiltersOpen((v) => {
                      const next = !v;
                      if (next) setShowCriteria(false);
                      return next;
                    });
                  }}
                >
                  <Filter className="h-3.5 w-3.5" />
                  <span>
                    Filter
                    {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                  </span>
                </Button>
              </div>

              {recentAddedNotice && (
                <div className="border-t border-emerald-200 bg-emerald-50/70 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>
                      <strong>{recentAddedNotice.count} pelamar baru</strong>{" "}
                      berhasil masuk ke lowongan ini.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setStagePreset("all");
                        setSortBy("score");
                        applyDateFilterPreset("since", recentAddedNotice.sinceIso);
                        setRecentAddedNotice(null);
                      }}
                    >
                      <span>Screening Yang Baru Masuk</span>
                    </Button>
                    <button
                      type="button"
                      aria-label="Tutup pemberitahuan"
                      onClick={() => setRecentAddedNotice(null)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

          {stagePreset === "shortlisted" && starredCandidates.length > 0 && (
            <div className="border-t border-amber-200/80 bg-amber-50/70 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs last:rounded-b-xl">
              <div className="flex items-center gap-2 text-amber-950">
                <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                <span>
                  <strong>{starredCandidates.length} kandidat Shortlist</strong>{" "}
                  siap dibandingkan atau dibagikan ke Manager.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCompareSource("shortlist");
                    setCompareOpen(true);
                  }}
                >
                  <Columns3 className="h-3.5 w-3.5" />
                  <span>Bandingkan</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setShareUrl("");
                    setCopiedShare(false);
                    setShareModalOpen(true);
                  }}
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Bagikan ke Manager</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handlePrintShortlist}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak / PDF</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setBatchWaSource("shortlist");
                    setBatchWaOpen(true);
                  }}
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Undang WA</span>
                </Button>
              </div>
            </div>
          )}

          {confirmRejectLow && tierCounts.unrejectedLowIds.length > 0 && (
            <div className="border-t border-rose-200 bg-rose-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 last:rounded-b-xl">
              <span>
                Tolak{" "}
                <strong>{tierCounts.unrejectedLowIds.length} pelamar</strong>{" "}
                dengan skor di bawah 50%?
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={bulkBusy}
                  onClick={() => setConfirmRejectLow(false)}
                >
                  Batal
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  loading={bulkBusy}
                  onClick={() =>
                    void runBulkAction(
                      tierCounts.unrejectedLowIds,
                      { stage: "rejected", shortlisted: false },
                      `${tierCounts.unrejectedLowIds.length} pelamar berskor < 50% dipindahkan ke Ditolak.`
                    )
                  }
                >
                  Ya, Tolak Semua
                </Button>
              </div>
            </div>
          )}

          {filtersOpen && (
            <div className="border-t border-zinc-200 bg-zinc-50/70 p-3.5 sm:p-4 space-y-3.5 last:rounded-b-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-200/80">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-900">
                    Filter Pelamar
                  </span>
                  <span className="text-[11px] text-zinc-500 font-mono-num">
                    Menampilkan {filtered.length} dari {candidates.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {activeFilterCount > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={resetAllFilters}
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset Filter</span>
                    </Button>
                  )}
                  <button
                    type="button"
                    aria-label="Tutup panel filter"
                    onClick={() => setFiltersOpen(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Waktu Masuk
                  </span>
                  {dateFilter !== "all" &&
                  criteriaFitMode !== "all" &&
                  activeDateBaseCount > activeDateScoreCount ? (
                    <span className="text-[11px] text-amber-800 font-medium">
                      Lolos filter skor: {activeDateScoreCount} dari{" "}
                      {activeDateBaseCount} ·{" "}
                      <button
                        type="button"
                        onClick={() => setCriteriaFitMode("all")}
                        className="underline font-semibold text-zinc-900 hover:text-zinc-700 cursor-pointer"
                      >
                        Tampilkan semua skor
                      </button>
                    </span>
                  ) : (
                    dateFilter !== "all" &&
                    sortBy === "score" && (
                      <span className="text-[11px] text-emerald-700 font-medium">
                        Urutan tetap memakai skor tertinggi
                      </span>
                    )
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyDateFilterPreset("all")}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                      dateFilter === "all"
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300"
                    }`}
                  >
                    <span>Semua</span>
                  </button>

                  {latestBatch.hasDistinctBatch && (
                    <button
                      type="button"
                      title={
                        latestBatch.cutoffMs
                          ? `Masuk sejak ${formatBatchTimestamp(latestBatch.cutoffMs)}`
                          : undefined
                      }
                      onClick={() => applyDateFilterPreset("latest")}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                        dateFilter === "latest"
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300"
                      }`}
                    >
                      <span>Batch Terbaru</span>
                      <span className="font-mono-num text-[11px] opacity-80">
                        ({dateFilterCounts.latest})
                      </span>
                    </button>
                  )}

                  {(
                    [
                      ["today", "Hari Ini", dateFilterCounts.today],
                      ["3d", "3 Hari", dateFilterCounts.d3],
                      ["7d", "7 Hari", dateFilterCounts.d7],
                    ] as const
                  ).map(([preset, label, count]) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyDateFilterPreset(preset)}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                        dateFilter === preset
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300"
                      }`}
                    >
                      <span>{label}</span>
                      <span className="font-mono-num text-[11px] opacity-80">
                        ({count})
                      </span>
                    </button>
                  ))}

                  <div className="flex items-center gap-1.5 sm:ml-auto w-full sm:w-auto pt-1 sm:pt-0">
                    <label
                      htmlFor="filter-since-date"
                      className="text-[11px] font-medium text-zinc-500 shrink-0"
                    >
                      Masuk sejak
                    </label>
                    <div className="w-full sm:w-[144px]">
                      <Input
                        id="filter-since-date"
                        compact
                        type="date"
                        value={
                          dateFilter === "since"
                            ? customSinceDate.slice(0, 10)
                            : ""
                        }
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v) {
                            applyDateFilterPreset("since", v);
                          } else {
                            applyDateFilterPreset("all");
                          }
                        }}
                        className={
                          dateFilter === "since"
                            ? "border-zinc-900 font-medium"
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className={attributeGridClass}>
                {availablePlatforms.length > 1 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-zinc-500">
                      Sumber
                    </span>
                    <Select
                      compact
                      aria-label="Filter sumber"
                      value={platformFilter}
                      onChange={(e) => setPlatformFilter(e.target.value)}
                      className={
                        platformFilter !== "all"
                          ? "border-zinc-900 bg-zinc-50 font-medium"
                          : undefined
                      }
                    >
                      <option value="all">Semua sumber</option>
                      {availablePlatforms.map((plat) => (
                        <option key={plat} value={plat}>
                          {PLATFORM_META[plat]?.label || plat}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}

                {detectedCities.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-zinc-500">
                      Domisili
                    </span>
                    <Select
                      compact
                      aria-label="Filter domisili kota"
                      value={cityFilter}
                      onChange={(e) => setCityFilter(e.target.value)}
                      className={
                        cityFilter !== "all"
                          ? "border-zinc-900 bg-zinc-50 font-medium"
                          : undefined
                      }
                    >
                      <option value="all">Semua kota</option>
                      {detectedCities.map((city) => (
                        <option key={city.name} value={city.name}>
                          {city.name} ({city.count})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}

                {detectedCampuses.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-zinc-500">
                      Kampus
                    </span>
                    <Select
                      compact
                      aria-label="Filter kampus"
                      value={campusFilter}
                      onChange={(e) => setCampusFilter(e.target.value)}
                      className={
                        campusFilter !== "all"
                          ? "border-zinc-900 bg-zinc-50 font-medium"
                          : undefined
                      }
                    >
                      <option value="all">Semua kampus</option>
                      {detectedCampuses.map((camp) => (
                        <option key={camp.name} value={camp.name}>
                          {camp.name} ({camp.count})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}

                <div className="space-y-1">
                  <span className="block text-[11px] font-medium text-zinc-500">
                    Rentang Gaji
                  </span>
                  <Select
                    compact
                    aria-label="Filter rentang gaji"
                    value={salaryFilter}
                    onChange={(e) =>
                      setSalaryFilter(
                        e.target.value as
                          | "all"
                          | "in_budget"
                          | "le_4m"
                          | "le_5m"
                          | "le_7m"
                          | "le_10m"
                          | "gt_10m"
                          | "unspecified"
                      )
                    }
                    className={
                      salaryFilter !== "all"
                        ? "border-zinc-900 bg-zinc-50 font-medium"
                        : undefined
                    }
                  >
                    <option value="all">Semua gaji</option>
                    {criteria.max_salary_rp > 0 && (
                      <option value="in_budget">
                        Sesuai Budget Loker (≤ Rp{" "}
                        {(criteria.max_salary_rp / 1_000_000).toLocaleString(
                          "id-ID",
                          { maximumFractionDigits: 1 }
                        )}{" "}
                        Jt · {inBudgetCount})
                      </option>
                    )}
                    <option value="le_4m">Gaji ≤ Rp 4 Jt</option>
                    <option value="le_5m">Gaji ≤ Rp 5 Jt</option>
                    <option value="le_7m">Gaji ≤ Rp 7 Jt</option>
                    <option value="le_10m">Gaji ≤ Rp 10 Jt</option>
                    <option value="gt_10m">Gaji &gt; Rp 10 Jt</option>
                    <option value="unspecified">Gaji belum diisi</option>
                  </Select>
                </div>

                {detectedSkills.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-zinc-500">
                      Skill
                    </span>
                    <Select
                      compact
                      aria-label="Filter kata kunci skill"
                      value={skillFilter}
                      onChange={(e) => setSkillFilter(e.target.value)}
                      className={
                        skillFilter !== "all"
                          ? "border-zinc-900 bg-zinc-50 font-medium"
                          : undefined
                      }
                    >
                      <option value="all">Semua skill</option>
                      {detectedSkills.map((sk) => (
                        <option key={sk.name} value={sk.name}>
                          {sk.name} ({sk.count})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-zinc-200/80 space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Kelengkapan &amp; Kondisi
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {withCvCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnlyWithCv((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer min-h-[34px] ${
                        onlyWithCv
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>Ada File CV</span>
                      <span className="font-mono-num text-[11px] opacity-75">
                        ({withCvCount})
                      </span>
                    </button>
                  )}
                  {withPhoneCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnlyWithPhone((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer min-h-[34px] ${
                        onlyWithPhone
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      <MessageCircle
                        className={`h-3.5 w-3.5 ${
                          onlyWithPhone ? "text-emerald-300" : "text-emerald-600"
                        }`}
                      />
                      <span>Punya No. WA</span>
                      <span className="font-mono-num text-[11px] opacity-75">
                        ({withPhoneCount})
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOnlyUninvitedWa((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer min-h-[34px] ${
                      onlyUninvitedWa
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                    }`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Belum Dihubungi WA</span>
                    <span className="font-mono-num text-[11px] opacity-75">
                      ({uninvitedWaCount})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRedFlagFilter((v) => (v === "clean" ? "all" : "clean"))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer min-h-[34px] ${
                      redFlagFilter === "clean"
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Tanpa Red Flag</span>
                    <span className="font-mono-num text-[11px] opacity-75">
                      ({redFlagCounts.clean})
                    </span>
                  </button>
                  {redFlagCounts.flagged > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setRedFlagFilter((v) =>
                          v === "flagged" ? "all" : "flagged"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer min-h-[34px] ${
                        redFlagFilter === "flagged"
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Ada Red Flag</span>
                      <span className="font-mono-num text-[11px] opacity-75">
                        ({redFlagCounts.flagged})
                      </span>
                    </button>
                  )}
                  {hasRequiredCriteria && (
                    <button
                      type="button"
                      onClick={() => setOnlyMustPass((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer min-h-[34px] ${
                        onlyMustPass
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      <span>Lolos Syarat Wajib</span>
                      <span className="font-mono-num text-[11px] opacity-75">
                        ({mustPassCount})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {!filtersOpen && activeFilterCount > 0 && (
            <div className="border-t border-zinc-100 bg-zinc-50/40 px-3.5 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px] last:rounded-b-xl">
              {dateFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter("all");
                    setCustomSinceDate("");
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>
                    {dateFilter === "latest"
                      ? "Batch Terbaru"
                      : dateFilter === "since"
                        ? `Masuk sejak ${formatSinceDateLabel(customSinceDate)}`
                        : dateFilter === "today"
                          ? "Masuk Hari Ini"
                          : dateFilter === "3d"
                            ? "3 Hari Terakhir"
                            : "7 Hari Terakhir"}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {cityFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setCityFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Kota: {cityFilter}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {redFlagFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setRedFlagFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>
                    {redFlagFilter === "clean"
                      ? "Tanpa Red Flag"
                      : "Ada Red Flag"}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {onlyMustPass && (
                <button
                  type="button"
                  onClick={() => setOnlyMustPass(false)}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Lolos Syarat Wajib</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {platformFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setPlatformFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>
                    Sumber:{" "}
                    {PLATFORM_META[platformFilter as PlatformSource]?.label ||
                      platformFilter}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {campusFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setCampusFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Kampus: {campusFilter}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {salaryFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setSalaryFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>
                    {salaryFilter === "in_budget"
                      ? "Sesuai Budget Loker"
                      : `Gaji: ${
                          salaryFilter === "le_4m"
                            ? "≤ 4 Jt"
                            : salaryFilter === "le_5m"
                              ? "≤ 5 Jt"
                              : salaryFilter === "le_7m"
                                ? "≤ 7 Jt"
                                : salaryFilter === "le_10m"
                                  ? "≤ 10 Jt"
                                  : salaryFilter === "gt_10m"
                                    ? "> 10 Jt"
                                    : "Belum diisi"
                        }`}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {skillFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setSkillFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Skill: {skillFilter}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {onlyWithCv && (
                <button
                  type="button"
                  onClick={() => setOnlyWithCv(false)}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Ada File CV</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {onlyWithPhone && (
                <button
                  type="button"
                  onClick={() => setOnlyWithPhone(false)}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Punya No. WA</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {onlyUninvitedWa && (
                <button
                  type="button"
                  onClick={() => setOnlyUninvitedWa(false)}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Belum Dihubungi WA</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={resetAllFilters}
                className="ml-auto text-zinc-500 hover:text-zinc-900 font-medium cursor-pointer"
              >
                Reset semua
              </button>
            </div>
          )}
            </>
          )}
        </section>
      )}

      {activeMaxPoints === 0 && !showCriteria && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-amber-900">
              Syarat penilaian loker belum diatur
            </div>
            <p className="text-amber-800/90">
              Pelamar saat ini tampil Belum dinilai. Buat syarat awal otomatis
              atau atur manual agar skor kecocokan langsung dihitung.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              loading={autoSuggestingCriteria}
              onClick={() => void handleAutoSuggestCriteria()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Buat Syarat Otomatis</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowCriteria(true)}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Atur Manual</span>
            </Button>
          </div>
        </div>
      )}

      {candidates.length === 0 ? (
        <div className="space-y-4">
          <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Masukkan Pelamar ke &ldquo;{job.title}&rdquo;
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Pilih cara termudah untuk mulai mengisi kandidat tanpa perlu
                berpindah halaman.
              </p>
            </div>
            <JobIntakePanel
              job={{
                id: jobState.id,
                slug: jobState.slug,
                title: jobState.title,
                public_apply_code: jobState.public_apply_code,
                status: jobState.status,
                criteria: jobState.criteria,
                screening_questions: jobState.screening_questions,
              }}
              applicantCount={candidates.length}
              timezone={waSettings.timezone}
              onJobUpdated={(updated) => setJobState(updated)}
              onCandidatesAdded={handleCandidatesAdded}
            />
          </section>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="Tidak ada pelamar yang sesuai filter"
          description="Coba ubah filter skor, tahap, atau kosongkan kata kunci pencarian."
          actions={
            <>
              {criteriaFitMode !== "all" && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setCriteriaFitMode("all")}
                >
                  Tampilkan Semua Pelamar ({allScored.length})
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={resetAllFilters}
              >
                Reset Filter Tampilan
              </Button>
            </>
          }
        />
      ) : displayMode === "focus" ? (
        <SpeedReviewView
          candidates={filtered}
          jobTitle={job.title}
          highlightKeywords={highlightKeywords}
          waSettings={waSettings}
          onToggleShortlist={handleToggleShortlist}
          onChangeStage={handleChangeStage}
          onToggleTalentPool={handleToggleTalentPool}
          onOpenFullDrawer={(id) => setActiveCandidateId(id)}
          onUpdateCandidate={handlePatchLocalCandidate}
          onRequestDelete={
            isAdmin ? (candidate) => setDeleteTarget(candidate) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="px-3.5 sm:px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-600">
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-zinc-700 whitespace-nowrap">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua di halaman ini"
                    checked={
                      pagedRows.length > 0 &&
                      pagedRows.every((r) => selectedIds.has(r.id))
                    }
                    onChange={(e) => {
                      const next = new Set(selectedIds);
                      if (e.target.checked) {
                        pagedRows.forEach((r) => next.add(r.id));
                      } else {
                        pagedRows.forEach((r) => next.delete(r.id));
                      }
                      setSelectedIds(next);
                    }}
                    className="rounded accent-zinc-900"
                  />
                  <span>Pilih halaman ini</span>
                </label>
                <span className="hidden sm:inline text-zinc-400">·</span>
                <span className="whitespace-nowrap">
                  <span className="hidden sm:inline">Menampilkan </span>
                  <strong className="font-mono-num text-zinc-900">
                    {startIdx} sampai {endIdx}
                  </strong>{" "}
                  dari{" "}
                  <strong className="font-mono-num text-zinc-900">
                    {filtered.length}
                  </strong>
                  <span className="hidden sm:inline"> kandidat</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-44">
                  <Select
                    compact
                    aria-label="Urutkan pelamar"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as
                          | "score"
                          | "newest"
                          | "exp"
                          | "salary"
                          | "active"
                      )
                    }
                  >
                    <option value="score">Urutkan: Skor Tertinggi</option>
                    <option value="newest">Urutkan: Terbaru Melamar</option>
                    <option value="exp">Urutkan: Pengalaman Terlama</option>
                    <option value="salary">Urutkan: Gaji Terendah</option>
                    <option value="active">Urutkan: Paling Aktif</option>
                  </Select>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-500">Per halaman:</span>
                  {([20, 50, 100] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPageSize(sz)}
                      className={`px-2 py-0.5 rounded font-mono-num transition cursor-pointer ${
                        pageSize === sz
                          ? "bg-zinc-900 text-white font-semibold"
                          : "bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="divide-y divide-zinc-200">
              {pagedRows.map((c, idx) => {
                const globalIdx = (page - 1) * pageSize + idx + 1;
                const roleSummary = extractCleanRole(c);
                const eduSummary = extractCleanEducation(c);
                const metaLine = buildCandidateMetaLine(c);
                const fitSummary = formatFitSummary(c.reasons);

                const rawSkills = c.skills_list?.length
                  ? c.skills_list
                  : c.skill_kriteria
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean);
                const shownSkills = [...rawSkills]
                  .sort((a, b) => {
                    const aMatch = highlightKeywords.some((kw) =>
                      matchKeywordInText(a, kw)
                    )
                      ? 1
                      : 0;
                    const bMatch = highlightKeywords.some((kw) =>
                      matchKeywordInText(b, kw)
                    )
                      ? 1
                      : 0;
                    return bMatch - aMatch;
                  })
                  .slice(0, 2);

                const scoreBadgeCls =
                  activeMaxPoints === 0
                    ? "bg-zinc-100 text-zinc-600 border-zinc-200"
                    : c.score >= 70
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : c.score >= 50
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-rose-50 text-rose-700 border-rose-200";

                const prevShortlistEntry =
                  prevStageByActionKey[`${c.id}:shortlisted`];
                const shortlistRestoreLabel =
                  prevShortlistEntry &&
                  prevShortlistEntry.stage !== "shortlisted"
                    ? STAGE_META[prevShortlistEntry.stage].label
                    : STAGE_META.new.label;
                const shortlistTitle = c.shortlisted
                  ? c.stage === "shortlisted"
                    ? `Batalkan Shortlist (kembali ke ${shortlistRestoreLabel})`
                    : "Hapus dari Shortlist"
                  : "Shortlist: tandai calon kuat untuk posisi ini";

                const prevInterviewEntry =
                  prevStageByActionKey[`${c.id}:interview`];
                const interviewRestoreLabel =
                  prevInterviewEntry &&
                  prevInterviewEntry.stage !== "interview"
                    ? STAGE_META[prevInterviewEntry.stage].label
                    : STAGE_META.new.label;
                const interviewTitle =
                  c.stage === "interview"
                    ? `Batalkan Interview (kembali ke ${interviewRestoreLabel})`
                    : "Tandai Interview";

                const prevRejectEntry = prevStageByActionKey[`${c.id}:rejected`];
                const rejectRestoreLabel =
                  prevRejectEntry && prevRejectEntry.stage !== "rejected"
                    ? STAGE_META[prevRejectEntry.stage].label
                    : STAGE_META.new.label;
                const rejectTitle =
                  c.stage === "rejected"
                    ? `Batalkan penolakan (kembali ke ${rejectRestoreLabel})`
                    : "Tolak kandidat";

                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setDrawerTabOverride("profile");
                      setActiveCandidateId(c.id);
                    }}
                    className="px-4 py-3.5 hover:bg-zinc-50/90 transition cursor-pointer group flex flex-col sm:flex-row sm:items-center gap-3"
                  >
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${c.nama}`}
                        checked={selectedIds.has(c.id)}
                        onChange={(e) => {
                          const next = new Set(selectedIds);
                          if (e.target.checked) next.add(c.id);
                          else next.delete(c.id);
                          setSelectedIds(next);
                        }}
                        className="rounded accent-zinc-900"
                      />
                      <span className="font-mono-num text-xs font-medium text-zinc-400 w-7 text-right">
                        #{globalIdx}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleShortlist(c.id, !c.shortlisted)
                        }
                        title={shortlistTitle}
                        aria-label={
                          c.shortlisted
                            ? "Hapus shortlist"
                            : "Tandai shortlist"
                        }
                        className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-amber-50 cursor-pointer"
                      >
                        <Star
                          className={`h-4 w-4 transition ${
                            c.shortlisted
                              ? "text-amber-500 fill-amber-400"
                              : "text-zinc-300 hover:text-amber-400"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-900 group-hover:underline truncate max-w-full">
                          {c.nama}
                        </span>
                        {c.stage !== "new" && <StagePill stage={c.stage} />}
                        {c.cv_file_path ? (
                          <span
                            title="Ada lampiran CV PDF/DOCX"
                            className="text-zinc-400 shrink-0"
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                          </span>
                        ) : null}
                        {c.whatsapp_invited_at ? (
                          <span
                            title={`Sudah dikirim WhatsApp pada ${new Date(
                              c.whatsapp_invited_at
                            ).toLocaleDateString("id-ID")}`}
                            className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700"
                          >
                            <MessageCircle className="h-2.5 w-2.5" />
                            <span>Sudah WA</span>
                          </span>
                        ) : null}
                        {(crossJobByHash[c.dedup_hash] || []).length > 0 ? (
                          <span
                            title={(crossJobByHash[c.dedup_hash] || [])
                              .map((h) => `${h.jobTitle} (${h.stage})`)
                              .join(", ")}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                          >
                            <History className="h-2.5 w-2.5" />
                            <span>
                              Pernah melamar:{" "}
                              {crossJobByHash[c.dedup_hash][0].jobTitle}
                              {crossJobByHash[c.dedup_hash].length > 1
                                ? ` +${crossJobByHash[c.dedup_hash].length - 1}`
                                : ""}
                            </span>
                          </span>
                        ) : null}
                        {c.talent_pool ? (
                          <span
                            title="Masuk Talent Pool"
                            className="text-zinc-500 shrink-0"
                          >
                            <Bookmark className="h-3.5 w-3.5" />
                          </span>
                        ) : null}
                        {c.knockoutFailed ? (
                          <span
                            title={`Syarat wajib belum terpenuhi: ${(c.failedRequiredLabels || []).join(", ")}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-rose-100 text-rose-800 border border-rose-200"
                          >
                            Kurang Syarat Wajib
                          </span>
                        ) : null}
                        {Boolean(c.cv_file_path) &&
                        ((c.ai_summary || "").includes("scan gambar") ||
                          (!c.pengalaman_kerja &&
                            !c.pendidikan &&
                            !c.email &&
                            !c.phone)) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawerTabOverride("cv");
                              setActiveCandidateId(c.id);
                            }}
                            title="Teks CV minim atau scan gambar, klik untuk cek CV dan lengkapi data"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                          >
                            Perlu cek CV
                          </button>
                        ) : !c.phone?.trim() ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawerTabOverride("cv");
                              setActiveCandidateId(c.id);
                            }}
                            title="Nomor WhatsApp belum terbaca otomatis, klik untuk cek CV dan isi nomor"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                          >
                            No. WA belum terbaca
                          </button>
                        ) : null}
                        {isCandidateBlacklisted(c.talent_tags) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-300">
                            Blacklist
                          </span>
                        )}
                        {c.redFlags.length > 0 && (
                          <span
                            title={c.redFlags.map((rf) => rf.detail).join(" · ")}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                            <span>
                              {c.redFlags[0].label}
                              {c.redFlags.length > 1
                                ? ` +${c.redFlags.length - 1}`
                                : ""}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-zinc-600 truncate">
                        <HighlightText
                          text={`${roleSummary} · ${eduSummary}`}
                          keywords={rowHighlightKeywords}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500">
                        {metaLine ? (
                          <span>
                            <HighlightText
                              text={metaLine}
                              keywords={rowHighlightKeywords}
                            />
                          </span>
                        ) : null}
                        {isExternalJobPortal(c.source_platform) ? (
                          <span>
                            ·{" "}
                            {PLATFORM_META[c.source_platform]?.label ||
                              c.source_platform}
                            {(c.secondary_sources || []).length > 0
                              ? ` +${c.secondary_sources.length}`
                              : ""}
                          </span>
                        ) : null}
                        {shownSkills.map((skill, sIdx) => (
                          <span
                            key={`${skill}-${sIdx}`}
                            className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[11px]"
                          >
                            {skill}
                          </span>
                        ))}
                        <span
                          className={`inline-flex items-center gap-1 ${
                            fitSummary.allMatched
                              ? "text-emerald-700 font-medium"
                              : "text-zinc-500"
                          }`}
                        >
                          {fitSummary.allMatched ? (
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                          ) : null}
                          <span>{fitSummary.text}</span>
                        </span>
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span
                        className={`text-xs px-2.5 py-1 rounded-md border ${
                          activeMaxPoints === 0
                            ? "font-medium"
                            : "font-mono-num font-bold"
                        } ${scoreBadgeCls}`}
                      >
                        {activeMaxPoints === 0 ? "Belum dinilai" : `${c.score}%`}
                      </span>
                      <div className="flex items-center gap-1">
                        {normalizePhone(c.phone).length >= 9 ? (
                          <a
                            href={buildWhatsAppUrl(
                              normalizePhone(c.phone),
                              `Halo ${c.nama}, kami dari tim HR ${waSettings.company_name} terkait lamaran Anda untuk posisi ${job.title}.`,
                              "app"
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Chat WhatsApp ${c.nama} (${c.phone})`}
                            aria-label={`Chat WhatsApp ${c.nama}`}
                            className="h-10 w-10 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md transition text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleRowStage(c, "interview")
                          }
                          title={interviewTitle}
                          aria-label={
                            c.stage === "interview"
                              ? `Batalkan Interview ${c.nama}`
                              : `Tandai Interview ${c.nama}`
                          }
                          className={`h-10 w-10 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer ${
                            c.stage === "interview"
                              ? "bg-sky-50 text-sky-700 hover:bg-sky-100"
                              : "text-zinc-500 sm:text-zinc-400 sm:opacity-65 sm:group-hover:opacity-100 hover:bg-sky-50 hover:text-sky-700"
                          }`}
                        >
                          <Calendar className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleRowStage(c, "rejected")}
                          title={rejectTitle}
                          aria-label={
                            c.stage === "rejected"
                              ? `Batalkan penolakan ${c.nama}`
                              : `Tolak ${c.nama}`
                          }
                          className={`h-10 w-10 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer ${
                            c.stage === "rejected"
                              ? "bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "text-zinc-500 sm:text-zinc-400 sm:opacity-65 sm:group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                          }`}
                        >
                          <XCircle className="h-4 w-4" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            title="Hapus pelamar"
                            aria-label={`Hapus ${c.nama}`}
                            className="h-10 w-10 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer text-zinc-500 sm:text-zinc-400 sm:opacity-65 sm:group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Buka detail ${c.nama}`}
                          onClick={() => {
                            setDrawerTabOverride("profile");
                            setActiveCandidateId(c.id);
                          }}
                          className="h-10 w-10 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={filtered.length}
            itemLabel="pelamar"
            onPageChange={setPage}
          />
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 rounded-xl bg-zinc-900 text-white shadow-xl px-3 py-2 flex flex-nowrap items-center gap-1.5 text-xs w-max max-w-[96vw] overflow-x-auto no-scrollbar">
          {confirmBulkDelete ? (
            <>
              <span className="font-semibold text-rose-300 whitespace-nowrap shrink-0">
                Hapus permanen {selectedIds.size} pelamar?
              </span>
              <Button
                variant="destructive"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                loading={bulkBusy}
                onClick={() => void runBulkDelete(Array.from(selectedIds))}
              >
                Ya, Hapus
              </Button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setConfirmBulkDelete(false)}
                className="px-2 py-1 text-zinc-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                Batal
              </button>
            </>
          ) : (
            <>
              <span className="font-semibold pr-1 whitespace-nowrap shrink-0">
                {selectedIds.size} dipilih
              </span>
              <Button
                variant={allSelectedShortlisted ? "secondary" : "accent-star"}
                size="sm"
                className="shrink-0 whitespace-nowrap"
                loading={bulkBusy}
                onClick={() =>
                  void (allSelectedShortlisted
                    ? runBulkAction(
                        Array.from(selectedIds),
                        {
                          shortlisted: false,
                          ...(allSelectedShortlistStage
                            ? { stage: "new" }
                            : {}),
                        },
                        `${selectedIds.size} kandidat dihapus dari Shortlist.`
                      )
                    : runBulkAction(Array.from(selectedIds), {
                        shortlisted: true,
                        stage: "shortlisted",
                      }))
                }
              >
                {allSelectedShortlisted ? "Batal Shortlist" : "Shortlist"}
              </Button>
              {selectedIds.size >= 2 && selectedIds.size <= 6 && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  disabled={bulkBusy}
                  onClick={() => {
                    setCompareSource("selected");
                    setCompareOpen(true);
                  }}
                >
                  <Columns3 className="h-3.5 w-3.5" />
                  <span>Bandingkan</span>
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                loading={bulkBusy}
                onClick={() =>
                  void (allSelectedInterview
                    ? runBulkAction(
                        Array.from(selectedIds),
                        { stage: "new" },
                        `Tahap Interview dibatalkan untuk ${selectedIds.size} kandidat.`
                      )
                    : runBulkAction(Array.from(selectedIds), {
                        stage: "interview",
                      }))
                }
              >
                {allSelectedInterview ? "Batal Interview" : "Interview"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                disabled={bulkBusy}
                onClick={() => {
                  setBatchWaSource("selected");
                  setBatchWaOpen(true);
                }}
              >
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                <span>Undang WA</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                loading={bulkBusy}
                onClick={() =>
                  void (allSelectedInPool
                    ? runBulkAction(
                        Array.from(selectedIds),
                        { talent_pool: false },
                        `${selectedIds.size} kandidat dikeluarkan dari Talent Pool.`
                      )
                    : runBulkAction(Array.from(selectedIds), {
                        talent_pool: true,
                      }))
                }
              >
                {allSelectedInPool ? "Hapus Pool" : "Talent Pool"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                loading={bulkBusy}
                onClick={() => {
                  if (allSelectedRejected) {
                    void runBulkAction(
                      Array.from(selectedIds),
                      { stage: "new" },
                      `Penolakan dibatalkan untuk ${selectedIds.size} kandidat.`
                    );
                    return;
                  }
                  setBulkRejectReason("");
                  setBulkRejectExtra("");
                  setBulkRejectPool(false);
                  setBulkRejectOpen(true);
                }}
              >
                {allSelectedRejected ? "Batal Tolak" : "Tolak"}
              </Button>
              {isAdmin && (
                <Button
                  variant="destructive"
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  disabled={bulkBusy}
                  onClick={() => setConfirmBulkDelete(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus</span>
                </Button>
              )}
              <span
                className="h-4 w-px bg-zinc-700 shrink-0 mx-0.5"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="px-2 py-1 text-zinc-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                Batal
              </button>
            </>
          )}
        </div>
      )}

      <CandidateDrawer
        candidate={activeCandidate}
        jobTitle={job.title}
        initialTab={drawerTabOverride}
        isAdmin={isAdmin}
        waSettings={waSettings}
        allJobs={allJobs}
        onClose={() => setActiveCandidateId(null)}
        highlightKeywords={highlightKeywords}
        onToggleShortlist={handleToggleShortlist}
        onChangeStage={handleChangeStage}
        onUpdateCandidate={handlePatchLocalCandidate}
        onMovedJob={(movedId, targetTitle) => {
          setCandidates((prev) => prev.filter((c) => c.id !== movedId));
          setActiveCandidateId(null);
          router.refresh();
          showToast(`Pelamar dipindahkan ke lowongan ${targetTitle}.`, "success");
        }}
        onDeleted={(deletedId) => {
          setCandidates((prev) => prev.filter((c) => c.id !== deletedId));
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(deletedId);
            return next;
          });
          setActiveCandidateId(null);
          router.refresh();
        }}
      />

      <CompareModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        candidates={
          compareSource === "selected" ? selectedCandidates : starredCandidates
        }
        titlePrefix={
          compareSource === "selected"
            ? "Perbandingan Kandidat Terpilih"
            : "Perbandingan Kandidat Shortlist"
        }
        highlightKeywords={highlightKeywords}
        onToggleShortlist={handleToggleShortlist}
        onRemoveCandidate={
          compareSource === "selected"
            ? (id) =>
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  next.delete(id);
                  return next;
                })
            : undefined
        }
        onChangeStage={handleChangeStage}
        onExportStarred={() =>
          handleExportExcel(
            compareSource === "selected"
              ? selectedCandidates
              : starredCandidates
          )
        }
        onPrintShortlist={
          compareSource === "shortlist" ? handlePrintShortlist : undefined
        }
      />

      <Modal
        open={bulkRejectOpen}
        onClose={() => {
          if (!bulkBusy) setBulkRejectOpen(false);
        }}
        title={`Tolak ${selectedIds.size} Pelamar`}
        subtitle="Pilih alasan penolakan (opsional) agar riwayat penolakan tercatat rapi untuk tim HR."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={bulkBusy}
              onClick={() => setBulkRejectOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              loading={bulkBusy}
              onClick={handleConfirmBulkReject}
            >
              Konfirmasi Tolak
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {REJECT_REASONS.map((reason) => {
              const active = bulkRejectReason === reason;
              return (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setBulkRejectReason(active ? "" : reason)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    active
                      ? "bg-zinc-900 text-white border-zinc-900"
                      : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                  }`}
                >
                  {reason}
                </button>
              );
            })}
          </div>
          <Input
            compact
            value={bulkRejectExtra}
            onChange={(e) => setBulkRejectExtra(e.target.value)}
            placeholder="Catatan tambahan singkat (opsional)..."
          />
          <label className="flex items-center gap-2 text-zinc-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={bulkRejectPool}
              onChange={(e) => setBulkRejectPool(e.target.checked)}
              className="rounded accent-zinc-900"
            />
            <span>Simpan juga ke Talent Pool sebagai cadangan</span>
          </label>
        </div>
      </Modal>

      <BatchWaModal
        open={batchWaOpen}
        onClose={() => setBatchWaOpen(false)}
        candidates={
          batchWaSource === "shortlist"
            ? starredCandidates
            : filtered.filter((c) => selectedIds.has(c.id))
        }
        jobTitle={job.title}
        waSettings={waSettings}
        onUpdateCandidate={handlePatchLocalCandidate}
      />

      <Modal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title="Bagikan Daftar Shortlist ke Manager"
        subtitle={`Kirim tautan aman berisi ${starredCandidates.length} kandidat Shortlist agar Manager bisa memberi keputusan & catatan langsung tanpa login.`}
        footer={
          <Button variant="secondary" onClick={() => setShareModalOpen(false)}>
            Tutup
          </Button>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-medium text-zinc-700 block">
              Masa Berlaku Tautan
            </label>
            <div className="flex flex-wrap gap-2">
              {([3, 7, 14] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    setShareDays(days);
                    setShareUrl("");
                  }}
                  className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer transition ${
                    shareDays === days
                      ? "bg-zinc-900 text-white border-zinc-900"
                      : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                  }`}
                >
                  {days} Hari
                </button>
              ))}
            </div>
          </div>

          <Button
            variant="primary"
            size="md"
            loading={generatingShare}
            onClick={handleGenerateShareLink}
          >
            <Share2 className="h-4 w-4" />
            <span>Buat Tautan Review ({starredCandidates.length} Kandidat)</span>
          </Button>

          {shareUrl ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 space-y-2.5">
              <div className="font-semibold text-emerald-900">
                Tautan siap dibagikan ke User / Manager:
              </div>
              <div className="flex items-center gap-2">
                <Input
                  compact
                  readOnly
                  value={shareUrl}
                  className="font-mono-num bg-white"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(shareUrl);
                    setCopiedShare(true);
                    showToast("Tautan shortlist disalin.", "success");
                  }}
                >
                  {copiedShare ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedShare ? "Tersalin" : "Salin"}</span>
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={shareUrl} target="_blank" rel="noopener noreferrer">
                  <Button variant="secondary" size="sm">
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Pratinjau Halaman Manager</span>
                  </Button>
                </a>
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                    `Halo Bapak/Ibu, berikut daftar kandidat Shortlist untuk posisi ${job.title} (${starredCandidates.length} kandidat): ${shareUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button variant="secondary" size="sm">
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Kirim via WhatsApp</span>
                  </Button>
                </a>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deletingTarget) setDeleteTarget(null);
        }}
        maxWidthClass="max-w-md"
        title="Hapus Pelamar Permanen"
        subtitle="Data profil, catatan, dan lampiran CV akan ikut terhapus."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deletingTarget}
              onClick={() => setDeleteTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              loading={deletingTarget}
              onClick={() => void handleConfirmDeleteSingle()}
            >
              Ya, Hapus Permanen
            </Button>
          </>
        }
      >
        <p className="text-xs text-zinc-700 leading-relaxed">
          Hapus permanen data milik{" "}
          <strong className="text-zinc-950">{deleteTarget?.nama}</strong> dari
          lowongan ini? Tindakan ini tidak dapat dibatalkan.
        </p>
      </Modal>

      <Modal
        open={confirmDeleteJob}
        onClose={() => {
          if (!deletingJob) setConfirmDeleteJob(false);
        }}
        title="Hapus Lowongan Permanen"
        subtitle={`Seluruh data pelamar dan file CV pada lowongan "${job.title}" akan dihapus permanen.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deletingJob}
              onClick={() => setConfirmDeleteJob(false)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              loading={deletingJob}
              onClick={handleDeleteCurrentJob}
            >
              Ya, Hapus Permanen
            </Button>
          </>
        }
      >
        <p className="text-xs text-zinc-700 leading-relaxed">
          Aksi ini tidak dapat dibatalkan dan hanya tersedia untuk{" "}
          <strong>HR Admin</strong>. Jika posisi hanya sudah terisi, tutup
          lowongan melalui menu <strong>Aksi</strong> dengan tombol{" "}
          <strong>Tutup Lowongan (Terisi)</strong>.
        </p>
      </Modal>

      <Modal
        open={qrControlOpen}
        onClose={() => {
          if (!updatingJobStatus) setQrControlOpen(false);
        }}
        maxWidthClass="max-w-md"
        title={
          jobIntakeStatus.accepting
            ? "Tutup Penerimaan QR"
            : "Kelola Penerimaan QR"
        }
        subtitle="Atur kapan QR berhenti menerima CV baru tanpa mengganggu penyaringan kandidat yang sudah masuk."
        footer={
          <Button
            variant="secondary"
            disabled={updatingJobStatus}
            onClick={() => setQrControlOpen(false)}
          >
            Batal
          </Button>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 space-y-2.5">
            <p className="text-zinc-600 leading-relaxed">
              Saat QR ditutup, pelamar yang memindai QR akan melihat keterangan
              bahwa lowongan sudah ditutup, sementara pelamar lama tetap aman di
              kotak lowongan ini.
            </p>
            {jobIntakeStatus.accepting ? (
              <Button
                variant="primary"
                size="md"
                className="w-full justify-center"
                loading={updatingJobStatus}
                onClick={() =>
                  void patchJobIntakeControl({
                    intakePatch: { paused: true },
                    successMessage:
                      "Penerimaan QR ditutup. Pelamar yang sudah masuk tetap bisa disaring.",
                    closeModal: true,
                  })
                }
              >
                <Lock className="h-4 w-4" />
                <span>Tutup QR Sekarang</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                className="w-full justify-center"
                loading={updatingJobStatus}
                onClick={() =>
                  void patchJobIntakeControl({
                    intakePatch: {
                      paused: false,
                      closes_at:
                        jobIntakeStatus.reason === "deadline_passed"
                          ? ""
                          : jobIntakeSettings.closes_at,
                      max_applicants:
                        jobIntakeStatus.reason === "quota_reached"
                          ? 0
                          : jobIntakeSettings.max_applicants,
                    },
                    successMessage:
                      "Penerimaan QR dibuka kembali dan siap menerima CV.",
                    closeModal: true,
                  })
                }
              >
                <LockOpen className="h-4 w-4" />
                <span>Buka QR Sekarang</span>
              </Button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsedMax = qrDraftMaxApplicants.trim()
                ? Math.max(0, parseInt(qrDraftMaxApplicants.trim(), 10) || 0)
                : 0;
              void patchJobIntakeControl({
                intakePatch: {
                  paused: false,
                  closes_at: qrDraftClosesAt.trim(),
                  max_applicants: parsedMax,
                },
                successMessage: "Jadwal batas QR berhasil disimpan.",
                closeModal: true,
              });
            }}
            className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-3"
          >
            <div className="font-semibold text-zinc-900">
              Jadwalkan Tutup Otomatis (Opsional)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="quick-qr-closes-at"
                  className="text-[11px] font-medium text-zinc-600 block"
                >
                  Tutup pada tanggal
                </label>
                <Input
                  id="quick-qr-closes-at"
                  compact
                  type="date"
                  value={qrDraftClosesAt}
                  onChange={(e) => setQrDraftClosesAt(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="quick-qr-max"
                  className="text-[11px] font-medium text-zinc-600 block"
                >
                  Batas kuota CV
                </label>
                <Input
                  id="quick-qr-max"
                  compact
                  type="number"
                  min={0}
                  max={100000}
                  placeholder="0 = tanpa batas"
                  value={qrDraftMaxApplicants}
                  onChange={(e) => setQrDraftMaxApplicants(e.target.value)}
                />
              </div>
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              className="w-full justify-center"
              loading={updatingJobStatus}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Simpan Jadwal Tutup</span>
            </Button>
          </form>
        </div>
      </Modal>

      <Modal
        open={closeJobModalOpen}
        onClose={() => {
          if (!updatingJobStatus) setCloseJobModalOpen(false);
        }}
        title="Tutup Lowongan (Sudah Terisi)"
        subtitle={`Lowongan "${jobState.title}" tidak lagi menerima pelamar baru melalui link maupun QR.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={updatingJobStatus}
              onClick={() => setCloseJobModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={updatingJobStatus}
              onClick={() =>
                void handleUpdateCurrentJobStatus("closed", archivePoolOnClose)
              }
            >
              Tutup Lowongan
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-zinc-700 leading-relaxed">
          <p>
            Link &amp; QR yang sudah tersebar akan menampilkan keterangan bahwa
            lowongan sudah ditutup, namun seluruh pelamar yang sudah masuk tetap
            dapat disaring dari kotak lowongan ini.
          </p>
          <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={archivePoolOnClose}
              onChange={(e) => setArchivePoolOnClose(e.target.checked)}
              className="mt-0.5 rounded accent-zinc-900"
            />
            <span>
              <strong>
                Simpan kandidat Shortlist &amp; Interview ke Talent Pool
              </strong>{" "}
              sebagai cadangan bila suatu saat posisi serupa dibuka lagi.
            </span>
          </label>
        </div>
      </Modal>

      <Modal
        open={intakeModalOpen}
        onClose={() => setIntakeModalOpen(false)}
        maxWidthClass="max-w-3xl"
        title={`QR & Tambah CV: ${jobState.title}`}
        subtitle="Atur batas QR, bagikan Link & QR Drop CV, ganti QR pada poster, unggah CV langsung, atau tarik dari Glints & JobStreet."
        footer={
          <Button variant="secondary" onClick={() => setIntakeModalOpen(false)}>
            Tutup
          </Button>
        }
      >
        <JobIntakePanel
          job={{
            id: jobState.id,
            slug: jobState.slug,
            title: jobState.title,
            public_apply_code: jobState.public_apply_code,
            status: jobState.status,
            criteria: jobState.criteria,
            screening_questions: jobState.screening_questions,
          }}
          applicantCount={candidates.length}
          timezone={waSettings.timezone}
          onJobUpdated={(updated) => setJobState(updated)}
          onCandidatesAdded={handleCandidatesAdded}
        />
      </Modal>

      <JobFormModal
        open={editJobOpen}
        onClose={() => setEditJobOpen(false)}
        editingJob={jobState}
        isAdmin={isAdmin}
        onSaved={(updated) => {
          setJobState(updated);
          router.refresh();
        }}
        onDeleted={() => {
          router.push("/jobs");
          router.refresh();
        }}
      />
    </div>
  );
}
