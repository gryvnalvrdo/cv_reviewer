"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  Filter,
  History,
  LayoutList,
  ListChecks,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Printer,
  Search,
  Share2,
  Star,
  Trash2,
  UploadCloud,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { CriteriaPanel } from "@/components/screening/CriteriaPanel";
import { StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { GuideDropdown } from "@/components/ui/GuideDropdown";
import { HighlightText } from "@/components/ui/HighlightText";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import {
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
import { openShortlistPrintWindow } from "@/lib/print-shortlist";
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
  ScoredCandidate,
  ScreeningCriteria,
  ScreeningPreset,
} from "@/lib/types";
import {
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

const KanbanPipelineView = dynamic(
  () =>
    import("@/components/screening/KanbanPipelineView").then(
      (m) => m.KanbanPipelineView
    ),
  { ssr: false }
);

const BatchWaModal = dynamic(
  () =>
    import("@/components/screening/BatchWaModal").then((m) => m.BatchWaModal),
  { ssr: false }
);

type DisplayMode = "list" | "kanban" | "focus";
type CriteriaFitMode = "matched70" | "strict" | "all";
type ScoreTier = "all" | "high" | "mid" | "low";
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
  initialPresets,
  initialCandidateId = null,
  initialDrawerTab = "profile",
  isAdmin = false,
  waSettings = DEFAULT_WA_SETTINGS,
  allJobs = [],
  crossJobByHash = {},
}: {
  job: JobRecord;
  initialCandidates: CandidateRecord[];
  initialPresets: ScreeningPreset[];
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
  const [presets, setPresets] =
    React.useState<ScreeningPreset[]>(initialPresets);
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
    const m = searchParams.get("view");
    return m === "kanban" || m === "focus" ? m : "list";
  });
  const [criteriaFitMode, setCriteriaFitMode] = React.useState<CriteriaFitMode>(
    () => {
      const f = searchParams.get("fit");
      if (f === "matched70" || f === "strict" || f === "all") return f;
      const initEval = rankAndFilterCandidates(
        initialCandidates,
        mergeCriteria(job.criteria),
        { applyTopN: false }
      );
      if (initEval.activeMaxPoints > 0 && initEval.passedWeightedCount > 0) {
        return "matched70";
      }
      return "all";
    }
  );
  const [showCriteria, setShowCriteria] = React.useState(false);
  const [showQuickGuide, setShowQuickGuide] = React.useState(false);
  const [dismissedOnboarding, setDismissedOnboarding] = React.useState(false);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [actionsOpen, setActionsOpen] = React.useState(false);
  const actionsRef = React.useRef<HTMLDivElement | null>(null);
  const [scoreTier, setScoreTier] = React.useState<ScoreTier>(() => {
    const t = searchParams.get("tier");
    return t === "high" || t === "mid" || t === "low" ? t : "all";
  });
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
  const [quickCap, setQuickCap] = React.useState<0 | 10 | 25 | 50>(() => {
    const cap = Number(searchParams.get("cap") || "0");
    return cap === 10 || cap === 25 || cap === 50 ? cap : 0;
  });
  const [pageSize, setPageSize] = React.useState<20 | 50 | 100>(20);
  const [platformFilter, setPlatformFilter] = React.useState(
    () => searchParams.get("platform") || "all"
  );
  const [campusFilter, setCampusFilter] = React.useState(
    () => searchParams.get("campus") || "all"
  );
  const [onlyWithCv, setOnlyWithCv] = React.useState(
    () => searchParams.get("cv") === "1"
  );
  const [onlyInBudget, setOnlyInBudget] = React.useState(
    () => searchParams.get("budget") === "1"
  );
  const [onlyUninvitedWa, setOnlyUninvitedWa] = React.useState(
    () => searchParams.get("unwa") === "1"
  );
  const [quickQuery, setQuickQuery] = React.useState(
    () => searchParams.get("q") || ""
  );
  const [sortBy, setSortBy] = React.useState<
    "score" | "exp" | "salary" | "active"
  >(() => {
    const s = searchParams.get("sort");
    return s === "exp" || s === "salary" || s === "active" ? s : "score";
  });
  const [page, setPage] = React.useState(() => {
    const p = Number.parseInt(searchParams.get("page") || "1", 10);
    return Number.isFinite(p) && p >= 1 ? p : 1;
  });
  const hasHydratedPageRef = React.useRef(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [confirmRejectLow, setConfirmRejectLow] = React.useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = React.useState(false);
  const [bulkRejectOpen, setBulkRejectOpen] = React.useState(false);
  const [bulkRejectReason, setBulkRejectReason] = React.useState("");
  const [bulkRejectExtra, setBulkRejectExtra] = React.useState("");
  const [bulkRejectPool, setBulkRejectPool] = React.useState(false);
  const [confirmDeleteJob, setConfirmDeleteJob] = React.useState(false);
  const [deletingJob, setDeletingJob] = React.useState(false);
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
  const [shareModalOpen, setShareModalOpen] = React.useState(false);
  const [shareDays, setShareDays] = React.useState<3 | 7 | 14>(7);
  const [shareUrl, setShareUrl] = React.useState("");
  const [generatingShare, setGeneratingShare] = React.useState(false);
  const [copiedShare, setCopiedShare] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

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
    (scoreTier !== "all" ? 1 : 0) +
    (platformFilter !== "all" ? 1 : 0) +
    (campusFilter !== "all" ? 1 : 0) +
    (sortBy !== "score" ? 1 : 0) +
    (displayMode === "list" && quickCap !== 0 ? 1 : 0) +
    (onlyWithCv ? 1 : 0) +
    (onlyInBudget && criteria.max_salary_rp > 0 ? 1 : 0) +
    (onlyUninvitedWa ? 1 : 0);

  const {
    allScored,
    filtered: baseFiltered,
    activeMaxPoints,
    passedWeightedCount,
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

  const criteriaFiltered = React.useMemo(() => {
    if (activeMaxPoints > 0 && criteriaFitMode === "matched70") {
      return baseFiltered.filter((c) => c.score >= 70);
    }
    if (activeMaxPoints > 0 && criteriaFitMode === "strict") {
      return baseFiltered.filter((c) => c.allPassed);
    }
    return baseFiltered;
  }, [baseFiltered, activeMaxPoints, criteriaFitMode]);

  const tierCounts = React.useMemo(() => {
    let high = 0;
    let mid = 0;
    let low = 0;
    const unrejectedLowIds: string[] = [];
    for (const c of allScored) {
      if (c.score >= 80) high += 1;
      else if (c.score >= 50) mid += 1;
      else {
        low += 1;
        if (c.stage !== "rejected") unrejectedLowIds.push(c.id);
      }
    }
    return { high, mid, low, unrejectedLowIds };
  }, [allScored]);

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

  const withCvCount = React.useMemo(
    () => criteriaFiltered.filter((c) => Boolean(c.cv_file_path)).length,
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

  const filtered = React.useMemo(() => {
    let list =
      stagePreset === "shortlisted" ? baseFiltered : criteriaFiltered;
    if (scoreTier === "high") {
      list = list.filter((c) => c.score >= 80);
    } else if (scoreTier === "mid") {
      list = list.filter((c) => c.score >= 50 && c.score < 80);
    } else if (scoreTier === "low") {
      list = list.filter((c) => c.score < 50);
    }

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
    if (onlyInBudget && criteria.max_salary_rp > 0) {
      list = list.filter(
        (c) => Number(c.gaji_rp || 0) === 0 || Number(c.gaji_rp) <= criteria.max_salary_rp
      );
    }
    if (onlyUninvitedWa) {
      list = list.filter((c) => !c.whatsapp_invited_at);
    }
    if (campusFilter !== "all") {
      list = list.filter(
        (c) =>
          extractCampusName(c).toLowerCase() === campusFilter.toLowerCase()
      );
    }

    if (sortBy !== "score") {
      list = [...list].sort((a, b) => {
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

    const effectiveCap = quickCap > 0 ? quickCap : criteria.top_n;
    if (displayMode === "list" && effectiveCap > 0) {
      return list.slice(0, effectiveCap);
    }
    return list;
  }, [
    criteriaFiltered,
    scoreTier,
    stagePreset,
    onlyWithCv,
    onlyInBudget,
    onlyUninvitedWa,
    campusFilter,
    criteria.max_salary_rp,
    sortBy,
    quickCap,
    criteria.top_n,
    displayMode,
  ]);

  React.useEffect(() => {
    if (!hasHydratedPageRef.current) {
      hasHydratedPageRef.current = true;
      return;
    }
    setPage(1);
  }, [
    criteriaFitMode,
    platformFilter,
    campusFilter,
    onlyWithCv,
    onlyInBudget,
    onlyUninvitedWa,
    quickQuery,
    scoreTier,
    stagePreset,
    quickCap,
    pageSize,
    sortBy,
    criteria.top_n,
  ]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (activeCandidateId) params.set("candidate", activeCandidateId);
    if (displayMode !== "list") params.set("view", displayMode);
    if (criteriaFitMode !== "all") params.set("fit", criteriaFitMode);
    if (stagePreset !== "all") params.set("stage", stagePreset);
    if (scoreTier !== "all") params.set("tier", scoreTier);
    if (platformFilter !== "all") params.set("platform", platformFilter);
    if (campusFilter !== "all") params.set("campus", campusFilter);
    if (sortBy !== "score") params.set("sort", sortBy);
    if (quickCap > 0) params.set("cap", String(quickCap));
    if (onlyWithCv) params.set("cv", "1");
    if (onlyInBudget) params.set("budget", "1");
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
    stagePreset,
    scoreTier,
    platformFilter,
    campusFilter,
    sortBy,
    quickCap,
    onlyWithCv,
    onlyInBudget,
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
    if (criteria.top_n > 0) {
      chips.push(`Top ${criteria.top_n}`);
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
    }
  ) {
    setCandidates((list) =>
      list.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }

  async function handleToggleShortlist(id: string, nextVal: boolean) {
    const prev = candidates;
    const target = prev.find((c) => c.id === id);
    const nextStage: CandidateStage | undefined =
      nextVal && target?.stage === "new"
        ? "shortlisted"
        : !nextVal && target?.stage === "shortlisted"
          ? "new"
          : undefined;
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
      showToast(
        nextVal ? "Ditambahkan ke Shortlist." : "Dihapus dari Shortlist.",
        "success"
      );
    } catch {
      setCandidates(prev);
      showToast("Gagal memperbarui shortlist.", "error");
    }
  }

  async function handleChangeStage(id: string, stage: CandidateStage) {
    const prev = candidates;
    const nextShortlisted: boolean | undefined =
      stage === "shortlisted"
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
      if (stage === "interview" && activeCandidateId !== id) {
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

  async function handleSavePreset(name: string) {
    const res = await fetch("/api/presets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, criteria }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Gagal menyimpan preset.", "error");
      return;
    }
    setPresets((prev) => [
      data.preset,
      ...prev.filter((p) => p.id !== data.preset.id),
    ]);
    showToast(`Preset "${name}" tersimpan.`, "success");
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

  async function copyApplyLink() {
    const url = `${window.location.origin}/apply/${job.slug}?src=facebook`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    showToast("Link formulir lamaran disalin ke clipboard.", "success");
    setTimeout(() => setCopiedLink(false), 2000);
  }

  const startIdx = filtered.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(filtered.length, page * pageSize);

  function resetAllFilters() {
    setScoreTier("all");
    setStagePreset("all");
    setQuickCap(0);
    setPlatformFilter("all");
    setCampusFilter("all");
    setOnlyWithCv(false);
    setOnlyInBudget(false);
    setOnlyUninvitedWa(false);
    setSortBy("score");
    setQuickQuery("");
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
            <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
              {job.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              {job.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{job.location}</span>
                </span>
              ) : null}
              <span>·</span>
              <span className="font-mono-num text-zinc-700 font-medium">
                {candidates.length} pelamar
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto shrink-0">
          <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg bg-zinc-200/70 p-0.5">
            {(
              [
                ["list", "Daftar", LayoutList],
                ["kanban", "Kanban", Columns3],
                ["focus", "Fokus", Zap],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDisplayMode(mode)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                  displayMode === mode
                    ? "bg-white text-zinc-900 shadow-2xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <Button
              variant={showCriteria ? "primary" : "secondary"}
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => setShowCriteria((v) => !v)}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Syarat Loker</span>
              {activeMaxPoints > 0 ? (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    showCriteria ? "bg-emerald-400" : "bg-emerald-500"
                  }`}
                />
              ) : null}
            </Button>

            <div className="relative w-full sm:w-auto" ref={actionsRef}>
              <Button
                variant="secondary"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => setActionsOpen((v) => !v)}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
                <span>Aksi</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>

            {actionsOpen && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-zinc-200 bg-white shadow-lg py-1.5 z-40 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    void copyApplyLink();
                    setActionsOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-zinc-500" />
                  )}
                  <span>Salin Link Form (FB / LinkedIn / WA)</span>
                </button>

                <Link
                  href={`/import?job=${job.id}`}
                  onClick={() => setActionsOpen(false)}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950"
                >
                  <UploadCloud className="h-3.5 w-3.5 text-zinc-500" />
                  <span>Upload / Tambah CV</span>
                </Link>

                {starredCandidates.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareOpen(true);
                        setActionsOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-amber-800 hover:bg-amber-50 cursor-pointer"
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
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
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
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5 text-zinc-500" />
                      <span>Cetak / PDF Shortlist</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => {
                    setActionsOpen(false);
                    void handleExportExcel(filtered);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5 text-zinc-500" />
                  <span>
                    {exporting ? "Menyiapkan Excel..." : "Export Excel"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowQuickGuide((v) => !v);
                    setActionsOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5 text-zinc-500" />
                  <span>
                    {showQuickGuide ? "Tutup Panduan Singkat" : "Panduan Singkat"}
                  </span>
                </button>

                {tierCounts.unrejectedLowIds.length > 0 && (
                  <>
                    <div className="my-1 border-t border-zinc-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmRejectLow(true);
                        setActionsOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>
                        Tolak Skor &lt; 50% ({tierCounts.unrejectedLowIds.length})
                      </span>
                    </button>
                  </>
                )}

                {isAdmin && (
                  <>
                    <div className="my-1 border-t border-zinc-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteJob(true);
                        setActionsOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-rose-700 hover:bg-rose-50 cursor-pointer"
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
      </div>

      {!dismissedOnboarding &&
        (candidates.length === 0 || activeMaxPoints === 0) && (
          <section className="rounded-xl border border-zinc-200 bg-white px-4 py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-zinc-900">
                  Mulai Screening Cepat (3 Langkah)
                </h2>
                <p className="text-[11px] text-zinc-500">
                  Ikuti urutan berikut agar pelamar langsung terurut otomatis
                  berdasarkan kecocokan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDismissedOnboarding(true)}
                className="text-[11px] text-zinc-500 hover:text-zinc-900 cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setShowCriteria(true)}
                className="text-left rounded-lg border border-zinc-200 bg-zinc-50/70 hover:bg-zinc-100/70 p-3 flex items-start gap-2.5 transition cursor-pointer"
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    activeMaxPoints > 0 ? "text-emerald-600" : "text-zinc-300"
                  }`}
                />
                <div>
                  <div className="font-semibold text-zinc-900">
                    1. Isi Syarat Loker
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    {activeMaxPoints > 0
                      ? "Syarat sudah aktif dan siap menyaring CV."
                      : "Klik untuk mengisi pendidikan, domisili, dan skill wajib."}
                  </div>
                </div>
              </button>

              <Link
                href={`/import?job=${job.id}`}
                className="rounded-lg border border-zinc-200 bg-zinc-50/70 hover:bg-zinc-100/70 p-3 flex items-start gap-2.5 transition"
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    candidates.length > 0 ? "text-emerald-600" : "text-zinc-300"
                  }`}
                />
                <div>
                  <div className="font-semibold text-zinc-900">
                    2. Tarik atau Upload CV
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    {candidates.length > 0
                      ? `${candidates.length} pelamar sudah masuk ke lowongan ini.`
                      : "Ambil dari Glints/JobStreet, Link Form, atau upload file PDF."}
                  </div>
                </div>
              </Link>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 flex items-start gap-2.5">
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    starredCandidates.length > 0
                      ? "text-emerald-600"
                      : "text-zinc-300"
                  }`}
                />
                <div>
                  <div className="font-semibold text-zinc-900">
                    3. Shortlist &amp; Bagikan ke Manager
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    {starredCandidates.length > 0
                      ? `${starredCandidates.length} kandidat ditandai siap dibagikan.`
                      : "Klik ikon bintang pada pelamar terbaik lalu buka tab Shortlist."}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

      {showCriteria && (
        <CriteriaPanel
          defaultOpen
          criteria={criteria}
          onChange={setCriteria}
          activeMaxPoints={activeMaxPoints}
          presets={presets}
          saveStatus={criteriaSaveStatus}
          onRetrySave={() => void saveCriteriaNow(criteria)}
          onSavePreset={handleSavePreset}
          totalCandidates={allScored.length}
          matchedCount={passedWeightedCount}
          strictCount={perfect100Count}
        />
      )}

      {showQuickGuide && (
        <GuideDropdown
          title="Panduan Singkat Pemasukan CV & Screening Cepat"
          open={showQuickGuide}
          onToggle={setShowQuickGuide}
        >
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Tarik Pelamar:</strong> Gunakan Ekstensi Chrome untuk
              Glints/JobStreet, bagikan Link Form ke Facebook/LinkedIn/WA, atau
              seret PDF/DOCX di halaman{" "}
              <Link
                href={`/import?job=${job.id}`}
                className="underline font-medium text-zinc-900"
              >
                Tambah CV
              </Link>
              .
            </li>
            <li>
              <strong>Screening Cepat:</strong> Gunakan filter{" "}
              <strong>Kampus</strong>, <strong>Ada File CV</strong>, atau mode{" "}
              <strong>Fokus</strong> dengan shortcut keyboard{" "}
              <code className="font-mono-num">S</code> Shortlist,{" "}
              <code className="font-mono-num">I</code> Interview,{" "}
              <code className="font-mono-num">R</code> Tolak.
            </li>
            <li>
              <strong>Undangan WhatsApp:</strong> Buka profil pelamar lalu pilih
              tab <strong>Interview &amp; WA</strong> untuk template pesan
              otomatis serta pencatatan jadwal.
            </li>
          </ul>
        </GuideDropdown>
      )}

      {displayMode !== "focus" && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-zinc-200/80 bg-zinc-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs">
            {activeMaxPoints > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-zinc-500 shrink-0">
                  Saringan Skor:
                </span>
                <div className="inline-flex flex-wrap rounded-lg bg-zinc-200/70 p-0.5 gap-0.5">
                  {(
                    [
                      ["matched70", `Lolos ≥ 70% (${passedWeightedCount})`],
                      ["strict", `Cocok 100% (${perfect100Count})`],
                      ["all", `Semua Skor (${allScored.length})`],
                    ] as const
                  ).map(([fitKey, fitLabel]) => (
                    <button
                      key={fitKey}
                      type="button"
                      onClick={() => setCriteriaFitMode(fitKey)}
                      className={`whitespace-nowrap px-2.5 py-1 rounded-md text-[11px] transition cursor-pointer ${
                        criteriaFitMode === fitKey
                          ? fitKey === "all"
                            ? "bg-white text-zinc-900 font-semibold shadow-2xs"
                            : "bg-white text-emerald-700 font-semibold shadow-2xs"
                          : "text-zinc-600 font-medium hover:text-zinc-900"
                      }`}
                    >
                      {fitLabel}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                <span>
                  Belum ada kriteria aktif · menampilkan semua{" "}
                  <strong className="font-mono-num text-zinc-800">
                    {allScored.length}
                  </strong>{" "}
                  pelamar.
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCriteria(true)}
                >
                  Atur Syarat
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
              {activeMaxPoints > 0 &&
                !showCriteria &&
                activeCriteriaChips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCriteria(true)}
                    title="Ubah syarat lowongan"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 hover:bg-zinc-50 transition cursor-pointer"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span className="truncate max-w-[260px]">
                      {activeCriteriaChips.slice(0, 3).join(" · ")}
                      {activeCriteriaChips.length > 3
                        ? ` (+${activeCriteriaChips.length - 3})`
                        : ""}
                    </span>
                    <Pencil className="h-3 w-3 text-zinc-400 shrink-0" />
                  </button>
                )}

              <span className="text-[11px] text-zinc-500 font-mono-num whitespace-nowrap">
                Ditampilkan:{" "}
                <strong className="text-zinc-900">{filtered.length}</strong> /{" "}
                {allScored.length}
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ["all", `Semua Tahap (${stageCounts.all})`],
                  ["new", `Baru Masuk (${stageCounts.new})`],
                  ["shortlisted", `Shortlist (${stageCounts.shortlisted})`],
                  ["interview", `Interview (${stageCounts.interview})`],
                  ["offer", `Offer (${stageCounts.offer})`],
                  ["rejected", `Ditolak (${stageCounts.rejected})`],
                  ...(stageCounts.talentPool > 0
                    ? ([
                        [
                          "talent_pool",
                          `Talent Pool (${stageCounts.talentPool})`,
                        ],
                      ] as const)
                    : []),
                ] as const
              ).map(([key, label]) => {
                const active = stagePreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStagePreset(key)}
                    className={`px-2.5 py-1.5 text-[11px] sm:text-xs rounded-md transition cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-zinc-900 text-white font-semibold"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 w-full lg:w-auto shrink-0">
              <Button
                variant={filtersOpen || activeFilterCount > 0 ? "primary" : "secondary"}
                size="sm"
                onClick={() => setFiltersOpen((v) => !v)}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>
                  Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </span>
              </Button>
              <div className="relative flex-1 lg:w-64">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <Input
                  compact
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Cari nama, kampus, skill..."
                  className="pl-8"
                />
              </div>
            </div>
          </div>

          {stagePreset === "shortlisted" && starredCandidates.length > 0 && (
            <div className="border-t border-amber-200/80 bg-amber-50/70 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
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
                  onClick={() => setCompareOpen(true)}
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
            <div className="border-t border-rose-200 bg-rose-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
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
            <div className="border-t border-zinc-200 bg-zinc-50/60 p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <Select
                  compact
                  aria-label="Filter rentang skor"
                  value={scoreTier}
                  onChange={(e) => setScoreTier(e.target.value as ScoreTier)}
                >
                  <option value="all">Semua Skor ({allScored.length})</option>
                  <option value="high">
                    Sangat Cocok ≥ 80% ({tierCounts.high})
                  </option>
                  <option value="mid">
                    Cukup Cocok 50-79% ({tierCounts.mid})
                  </option>
                  <option value="low">
                    Kurang Cocok &lt; 50% ({tierCounts.low})
                  </option>
                </Select>

                <Select
                  compact
                  aria-label="Filter platform"
                  value={platformFilter}
                  onChange={(e) => setPlatformFilter(e.target.value)}
                >
                  <option value="all">Semua Platform</option>
                  <option value="glints">Glints</option>
                  <option value="jobstreet">JobStreet</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="facebook">Facebook</option>
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="apply_link">Apply Link</option>
                  <option value="manual_upload">Upload PDF</option>
                </Select>

                {detectedCampuses.length > 0 && (
                  <Select
                    compact
                    aria-label="Filter kampus"
                    value={campusFilter}
                    onChange={(e) => setCampusFilter(e.target.value)}
                  >
                    <option value="all">Semua Kampus</option>
                    {detectedCampuses.map((camp) => (
                      <option key={camp.name} value={camp.name}>
                        {camp.name} ({camp.count})
                      </option>
                    ))}
                  </Select>
                )}

                <Select
                  compact
                  aria-label="Urutkan pelamar"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as "score" | "exp" | "salary" | "active"
                    )
                  }
                >
                  <option value="score">Urutkan: Skor Tertinggi</option>
                  <option value="exp">Urutkan: Pengalaman Terlama</option>
                  <option value="salary">Urutkan: Gaji Terendah</option>
                  <option value="active">Urutkan: Paling Aktif</option>
                </Select>

                {displayMode === "list" && (
                  <Select
                    compact
                    aria-label="Batas jumlah tampil"
                    value={String(quickCap)}
                    onChange={(e) =>
                      setQuickCap(Number(e.target.value) as 0 | 10 | 25 | 50)
                    }
                  >
                    <option value="0">Tampil: Semua</option>
                    <option value="10">Top 10</option>
                    <option value="25">Top 25</option>
                    <option value="50">Top 50</option>
                  </Select>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  {withCvCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnlyWithCv((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition cursor-pointer ${
                        onlyWithCv
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      <Paperclip className="h-3 w-3" />
                      <span>Ada File CV ({withCvCount})</span>
                    </button>
                  )}
                  {criteria.max_salary_rp > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnlyInBudget((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition cursor-pointer ${
                        onlyInBudget
                          ? "bg-emerald-700 text-white border-emerald-700"
                          : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Sesuai Budget Gaji ({inBudgetCount})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOnlyUninvitedWa((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition cursor-pointer ${
                      onlyUninvitedWa
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                    }`}
                  >
                    <MessageCircle className="h-3 w-3" />
                    <span>Belum Dihubungi WA ({uninvitedWaCount})</span>
                  </button>
                </div>

                {activeFilterCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={resetAllFilters}
                  >
                    Reset Filter
                  </Button>
                )}
              </div>
            </div>
          )}

          {!filtersOpen && activeFilterCount > 0 && (
            <div className="border-t border-zinc-100 bg-zinc-50/40 px-3.5 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              {scoreTier !== "all" && (
                <button
                  type="button"
                  onClick={() => setScoreTier("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Skor: {scoreTier}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {platformFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setPlatformFilter("all")}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Platform: {platformFilter}</span>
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
              {onlyInBudget && criteria.max_salary_rp > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyInBudget(false)}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                >
                  <span>Sesuai Budget</span>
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
        </section>
      )}

      {candidates.length === 0 ? (
        <EmptyState
          icon={<UploadCloud className="h-6 w-6" />}
          title="Lowongan Ini Belum Ada Pelamar"
          description="Ambil pelamar dari Glints/JobStreet via Ekstensi Chrome, bagikan Link Form ke Facebook/LinkedIn, atau tarik file PDF/DOCX di Tambah CV."
          actions={
            <>
              <Link href={`/import?job=${job.id}`}>
                <Button variant="primary" size="sm">
                  Upload / Impor CV Sekarang
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showQuickGuide}
                onClick={() => setShowQuickGuide((v) => !v)}
              >
                <span>Panduan Singkat</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    showQuickGuide ? "rotate-180" : ""
                  }`}
                />
              </Button>
            </>
          }
        />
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
          onToggleShortlist={handleToggleShortlist}
          onChangeStage={handleChangeStage}
          onToggleTalentPool={handleToggleTalentPool}
          onOpenFullDrawer={(id) => setActiveCandidateId(id)}
        />
      ) : displayMode === "kanban" ? (
        <KanbanPipelineView
          candidates={filtered}
          onSelectCandidate={(id) => setActiveCandidateId(id)}
          onChangeStage={handleChangeStage}
          onToggleShortlist={handleToggleShortlist}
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
                  c.score >= 70
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : c.score >= 50
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-rose-50 text-rose-700 border-rose-200";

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
                        <span>
                          ·{" "}
                          {PLATFORM_META[c.source_platform]?.label ||
                            c.source_platform}
                          {(c.secondary_sources || []).length > 0
                            ? ` +${c.secondary_sources.length}`
                            : ""}
                        </span>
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
                      className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span
                        className={`font-mono-num text-xs font-bold px-2.5 py-1 rounded-md border ${scoreBadgeCls}`}
                      >
                        {c.score}%
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (c.stage !== "interview" && c.stage !== "offer") {
                            void handleChangeStage(c.id, "interview");
                          }
                          setDrawerTabOverride("interview");
                          setActiveCandidateId(c.id);
                        }}
                        title="Jadwalkan Interview & WA"
                        aria-label={`Jadwalkan Interview ${c.nama}`}
                        className={`h-9 w-9 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer ${
                          c.stage === "interview"
                            ? "bg-sky-50 text-sky-700"
                            : "text-zinc-500 sm:text-zinc-400 sm:opacity-65 sm:group-hover:opacity-100 hover:bg-sky-50 hover:text-sky-700"
                        }`}
                      >
                        <Calendar className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChangeStage(c.id, "rejected")}
                        title="Tolak kandidat"
                        aria-label={`Tolak ${c.nama}`}
                        className={`h-9 w-9 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md transition cursor-pointer ${
                          c.stage === "rejected"
                            ? "bg-rose-50 text-rose-700"
                            : "text-zinc-500 sm:text-zinc-400 sm:opacity-65 sm:group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                        }`}
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Buka detail ${c.nama}`}
                        onClick={() => {
                          setDrawerTabOverride("profile");
                          setActiveCandidateId(c.id);
                        }}
                        className="h-9 w-9 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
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
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 rounded-xl bg-zinc-900 text-white shadow-xl px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs w-[94vw] sm:w-auto max-w-[95vw]">
          {confirmBulkDelete ? (
            <>
              <span className="font-semibold text-rose-300">
                Hapus permanen {selectedIds.size} pelamar?
              </span>
              <Button
                variant="destructive"
                size="sm"
                loading={bulkBusy}
                onClick={() => void runBulkDelete(Array.from(selectedIds))}
              >
                Ya, Hapus
              </Button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setConfirmBulkDelete(false)}
                className="px-2 py-1 text-zinc-300 hover:text-white cursor-pointer"
              >
                Batal
              </button>
            </>
          ) : (
            <>
              <span className="font-semibold pr-1">
                {selectedIds.size} dipilih
              </span>
              <Button
                variant="accent-star"
                size="sm"
                loading={bulkBusy}
                onClick={() =>
                  void runBulkAction(Array.from(selectedIds), {
                    shortlisted: true,
                    stage: "shortlisted",
                  })
                }
              >
                Shortlist
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={bulkBusy}
                onClick={() =>
                  void runBulkAction(Array.from(selectedIds), {
                    stage: "interview",
                  })
                }
              >
                Interview
              </Button>
              <Button
                variant="secondary"
                size="sm"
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
                loading={bulkBusy}
                onClick={() =>
                  void runBulkAction(Array.from(selectedIds), {
                    talent_pool: true,
                  })
                }
              >
                Talent Pool
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={bulkBusy}
                onClick={() => {
                  setBulkRejectReason("");
                  setBulkRejectExtra("");
                  setBulkRejectPool(false);
                  setBulkRejectOpen(true);
                }}
              >
                Tolak
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={bulkBusy}
                onClick={() => setConfirmBulkDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </Button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="px-2 py-1 text-zinc-300 hover:text-white cursor-pointer"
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
        candidates={starredCandidates}
        highlightKeywords={highlightKeywords}
        onToggleShortlist={handleToggleShortlist}
        onChangeStage={handleChangeStage}
        onExportStarred={() => handleExportExcel(starredCandidates)}
        onPrintShortlist={handlePrintShortlist}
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
          lowongan melalui halaman Daftar Lowongan dengan tombol{" "}
          <strong>Tandai Terisi</strong>.
        </p>
      </Modal>
    </div>
  );
}
