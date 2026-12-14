"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Files,
  Lock,
  LockOpen,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import type { IntakeTab } from "@/components/import/JobIntakePanel";
import { JobFormModal } from "@/components/jobs/JobFormModal";

const JobIntakePanel = dynamic(
  () =>
    import("@/components/import/JobIntakePanel").then(
      (m) => m.JobIntakePanel
    ),
  { ssr: false }
);
import {
  JobStatusBadge,
  PlatformBadge,
  ScorePill,
  StagePill,
} from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  LinkPendingSpinner,
  useNavigationProgress,
} from "@/components/layout/NavigationProgress";
import { buildPublicApplyPath } from "@/lib/apply-link";
import {
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
  formatRelativeAppliedTime,
} from "@/lib/job-intake";
import { normalizePhone } from "@/lib/normalize";
import type {
  CandidateStage,
  JobRecord,
  PlatformSource,
} from "@/lib/types";
import {
  buildWhatsAppUrl,
  DEFAULT_WA_SETTINGS,
  renderWaTemplate,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

export interface JobCardStats {
  total: number;
  newCount: number;
  shortlisted: number;
  interviewCount: number;
  highMatch: number;
  todayCount?: number;
  lastAppliedAt?: string | null;
  byPlatform: Partial<Record<PlatformSource, number>>;
}

export interface TodayInterviewPreview {
  candidateId: string;
  candidateName: string;
  phone: string;
  jobTitle: string;
  jobSlug: string;
  date: string;
  time: string;
  location: string;
  dayType?: "today" | "tomorrow";
}

export interface TopCandidatePreview {
  id: string;
  nama: string;
  jobTitle: string;
  jobSlug: string;
  score: number;
  unscored?: boolean;
  stage: CandidateStage;
  source_platform: PlatformSource;
  pendidikan: string;
  pengalaman_raw: string;
  lokasi: string;
  shortlisted: boolean;
}

export function JobsBoardClient({
  initialJobs,
  statsByJob,
  topCandidates,
  todayInterviews = [],
  waSettings = DEFAULT_WA_SETTINGS,
  isAdmin = false,
}: {
  initialJobs: JobRecord[];
  statsByJob: Record<string, JobCardStats>;
  topCandidates: TopCandidatePreview[];
  todayInterviews?: TodayInterviewPreview[];
  waSettings?: WorkspaceWaSettings;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { startNavigation } = useNavigationProgress();
  const [jobs, setJobs] = React.useState<JobRecord[]>(initialJobs);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>(() =>
    initialJobs.some((j) => j.status === "active") ? "active" : "all"
  );
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingJob, setEditingJob] = React.useState<JobRecord | null>(null);
  const [duplicateJob, setDuplicateJob] = React.useState<JobRecord | null>(null);
  const [copiedJobId, setCopiedJobId] = React.useState<string | null>(null);
  const [closingJob, setClosingJob] = React.useState<JobRecord | null>(null);
  const [archivePool, setArchivePool] = React.useState(true);
  const [statusBusy, setStatusBusy] = React.useState(false);
  const [deletingJob, setDeletingJob] = React.useState<JobRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = React.useState(false);
  const [intakeJob, setIntakeJob] = React.useState<JobRecord | null>(null);
  const [intakeInitialTab, setIntakeInitialTab] =
    React.useState<IntakeTab>("link");
  const [openMenuJobId, setOpenMenuJobId] = React.useState<string | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setJobs(initialJobs);
  }, [initialJobs]);

  React.useEffect(() => {
    if (!openMenuJobId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuJobId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuJobId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuJobId]);

  const filteredJobs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (statusFilter !== "all" && job.status !== statusFilter) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.department.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q)
      );
    });
  }, [jobs, search, statusFilter]);

  const activeJobsCount = jobs.filter((j) => j.status === "active").length;
  const totalNewReview = Object.values(statsByJob).reduce(
    (acc, s) => acc + s.newCount,
    0
  );
  const totalHighMatch = Object.values(statsByJob).reduce(
    (acc, s) => acc + s.highMatch,
    0
  );
  const totalShortlisted = Object.values(statsByJob).reduce(
    (acc, s) => acc + s.shortlisted,
    0
  );

  const shortlistJobs = jobs.filter(
    (j) => (statsByJob[j.id]?.shortlisted || 0) > 0
  );
  const newJobs = jobs.filter((j) => (statsByJob[j.id]?.newCount || 0) > 0);
  const matchJobs = jobs.filter((j) => (statsByJob[j.id]?.highMatch || 0) > 0);

  const shortlistKpiHref =
    shortlistJobs.length === 1
      ? `/jobs/${shortlistJobs[0].slug}?stage=shortlisted&fit=all`
      : shortlistJobs.length > 1
        ? "/candidates?shortlisted=1"
        : null;
  const newKpiHref =
    newJobs.length === 1
      ? `/jobs/${newJobs[0].slug}?stage=new&fit=all`
      : newJobs.length > 1
        ? "/candidates?stage=new"
        : null;
  const strongThreshold = waSettings.score_thresholds.strong;
  const topMatchJob = [...matchJobs].sort(
    (a, b) => (statsByJob[b.id]?.highMatch || 0) - (statsByJob[a.id]?.highMatch || 0)
  )[0];
  const matchKpiHref = topMatchJob
    ? `/jobs/${topMatchJob.slug}?min=${strongThreshold}`
    : null;

  async function copyApplyLink(targetJob: JobRecord) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}${buildPublicApplyPath(targetJob.public_apply_code || "")}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedJobId(targetJob.id);
      showToast("Link Drop CV lowongan disalin ke clipboard.", "success");
      setTimeout(() => setCopiedJobId(null), 2000);
    } catch {
      showToast(url, "info");
    }
  }

  async function handleUpdateJobStatus(
    targetJob: JobRecord,
    nextStatus: "active" | "closed",
    archiveShortlisted: boolean
  ) {
    setStatusBusy(true);
    try {
      const res = await fetch(`/api/jobs/${targetJob.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          archive_shortlisted_to_pool: archiveShortlisted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal memperbarui status lowongan.", "error");
        return;
      }
      setJobs((prev) =>
        prev.map((j) => (j.id === targetJob.id ? data.job : j))
      );
      setClosingJob(null);
      router.refresh();
      showToast(
        nextStatus === "closed"
          ? `Lowongan "${targetJob.title}" ditandai terisi dan ditutup.`
          : `Lowongan "${targetJob.title}" dibuka kembali.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleToggleQrPause(targetJob: JobRecord) {
    const currentIntake = extractJobIntakeSettings(targetJob.criteria);
    const nextPaused = !currentIntake.paused;
    setStatusBusy(true);
    try {
      const res = await fetch(`/api/jobs/${targetJob.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intake_settings: { paused: nextPaused },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error || "Gagal memperbarui penerimaan QR lowongan.",
          "error"
        );
        return;
      }
      if (data.job) {
        setJobs((prev) =>
          prev.map((j) => (j.id === targetJob.id ? data.job : j))
        );
      }
      router.refresh();
      showToast(
        nextPaused
          ? `Penerimaan QR "${targetJob.title}" ditutup sementara. Pelamar yang sudah masuk tetap bisa disaring.`
          : `Penerimaan QR "${targetJob.title}" dibuka kembali.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleConfirmDeleteJob() {
    if (!deletingJob) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(`/api/jobs/${deletingJob.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menghapus lowongan.", "error");
        return;
      }
      setJobs((prev) => prev.filter((j) => j.id !== deletingJob.id));
      showToast(
        `Lowongan "${deletingJob.title}" dihapus permanen.`,
        "success"
      );
      setDeletingJob(null);
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setDeletingBusy(false);
    }
  }

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
            Lowongan Kerja
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Kelola lowongan aktif, tutup posisi yang sudah terisi, atau klik
            Lihat Pelamar untuk menyaring CV.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center justify-end gap-2 w-full sm:w-auto shrink-0">
          <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/karir`;
                try {
                  await navigator.clipboard.writeText(url);
                  showToast("Tautan Portal Karier (/karir) berhasil disalin.", "success");
                } catch {
                  showToast(url, "info");
                }
              }}
              className="min-h-[40px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
              title="Salin tautan daftar lowongan publik untuk bio Instagram atau web"
            >
              <Copy className="h-3.5 w-3.5 text-zinc-500" strokeWidth={1.75} />
              <span>Portal Karier</span>
            </button>
            <Link
              href="/karir"
              target="_blank"
              rel="noreferrer"
              aria-label="Buka Portal Karier di tab baru"
              title="Buka Portal Karier"
              className="min-h-[40px] px-2.5 inline-flex items-center justify-center border-l border-zinc-200 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-50 transition"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>

          <Button
            variant="primary"
            size="md"
            className="w-full sm:w-auto justify-center min-h-[40px]"
            onClick={() => {
              setEditingJob(null);
              setDuplicateJob(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>Buat Lowongan</span>
          </Button>
        </div>
      </div>

      <section className="rounded-xl border border-zinc-200 bg-zinc-200 grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
        <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="text-xs font-medium text-zinc-500">
            Lowongan Aktif
          </div>
          <div className="font-mono-num text-2xl font-bold text-zinc-900 mt-1">
            {activeJobsCount}
          </div>
        </div>
        {newKpiHref ? (
          <Link
            href={newKpiHref}
            className="bg-white px-4 py-3.5 sm:px-5 sm:py-4 hover:bg-zinc-100/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 transition-colors duration-150 group block"
          >
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Perlu Ditinjau</span>
              <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 group-hover:bg-zinc-900 group-hover:text-white transition-colors">
                <span>Buka</span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="font-mono-num text-2xl font-bold text-zinc-900 mt-1">
              {totalNewReview}
            </div>
          </Link>
        ) : (
          <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
            <div className="text-xs font-medium text-zinc-500">
              Perlu Ditinjau
            </div>
            <div className="font-mono-num text-2xl font-bold text-zinc-900 mt-1">
              {totalNewReview}
            </div>
          </div>
        )}
        {matchKpiHref ? (
          <Link
            href={matchKpiHref}
            className="bg-white px-4 py-3.5 sm:px-5 sm:py-4 hover:bg-emerald-50/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 transition-colors duration-150 group block"
          >
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Skor Cocok ≥ {strongThreshold}%</span>
              <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 group-hover:bg-emerald-700 group-hover:text-white transition-colors">
                <span>Buka</span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
              {totalHighMatch}
            </div>
          </Link>
        ) : (
          <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
            <div className="text-xs font-medium text-zinc-500">
              Skor Cocok ≥ {strongThreshold}%
            </div>
            <div className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
              {totalHighMatch}
            </div>
          </div>
        )}
        {shortlistKpiHref ? (
          <Link
            href={shortlistKpiHref}
            className="bg-white px-4 py-3.5 sm:px-5 sm:py-4 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 transition-colors duration-150 group block"
          >
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
              <span>Ditandai Shortlist</span>
              <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 group-hover:bg-amber-600 group-hover:text-white transition-colors">
                <span>Buka</span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
              {totalShortlisted}
            </div>
          </Link>
        ) : (
          <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
            <div className="text-xs font-medium text-zinc-500">
              Ditandai Shortlist
            </div>
            <div className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
              {totalShortlisted}
            </div>
          </div>
        )}
      </section>

      {todayInterviews.length > 0 && (() => {
        const hasToday = todayInterviews.some(
          (item) => (item.dayType || "today") === "today"
        );
        const hasTomorrow = todayInterviews.some(
          (item) => item.dayType === "tomorrow"
        );
        const cardTitle =
          hasToday && hasTomorrow
            ? `Interview Hari Ini & Besok · H-1 (${todayInterviews.length})`
            : hasToday
              ? `Interview Hari Ini (${todayInterviews.length})`
              : `Pengingat Interview Besok · H-1 (${todayInterviews.length})`;
        return (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-200 bg-zinc-50/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-zinc-700" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold text-zinc-900">
                {cardTitle}
              </h2>
              <span className="text-[11px] font-medium text-zinc-500">
                · {waSettings.timezone}
              </span>
            </div>
            <Link
              href="/interviews"
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950"
            >
              <span>Lihat Semua Jadwal</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-zinc-200">
            {todayInterviews.map((item) => {
              const isTomorrow = item.dayType === "tomorrow";
              const cleanedPhone = normalizePhone(item.phone);
              const reminderHref =
                cleanedPhone.length >= 9
                  ? buildWhatsAppUrl(
                      cleanedPhone,
                      renderWaTemplate(waSettings, "reminder", {
                        nama: item.candidateName,
                        posisi: item.jobTitle,
                        dateStr: item.date,
                        timeStr: item.time,
                        locationStr: item.location,
                      }),
                      "app"
                    )
                  : null;
              return (
                <div
                  key={item.candidateId}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/60 transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900">
                        {item.candidateName}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          isTomorrow
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : "bg-emerald-50 border-emerald-200 text-emerald-700"
                        }`}
                      >
                        {isTomorrow ? "Besok (H-1)" : "Hari Ini"}
                      </span>
                      <span className="rounded-full bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                        {item.jobTitle}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                      <span className="inline-flex items-center gap-1 font-mono-num text-zinc-800 font-medium">
                        <Clock className="h-3.5 w-3.5 text-zinc-400" />
                        <span>
                          {item.time} {waSettings.timezone}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 truncate max-w-xs">
                        <MapPin className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        <span className="truncate">{item.location}</span>
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {reminderHref ? (
                      <a
                        href={reminderHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Pengingat WA</span>
                      </a>
                    ) : null}
                    <Link
                      href={`/jobs/${item.jobSlug}?candidate=${item.candidateId}&tab=interview`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      <span>Buka Profil</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        );
      })()}

      <section className="rounded-xl border border-zinc-200 bg-white">
        <div className="px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70 rounded-t-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="text-sm font-semibold text-zinc-900">
            Daftar Posisi Lowongan ({filteredJobs.length})
          </h2>

          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-lg bg-zinc-200/70 p-0.5 text-xs font-medium">
              {(
                [
                  ["active", "Aktif"],
                  ["closed", "Ditutup"],
                  ["draft", "Draft"],
                  ["all", "Semua"],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2 py-1.5 sm:px-2.5 rounded-md transition cursor-pointer text-center ${
                    statusFilter === st
                      ? "bg-white text-zinc-900 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-2.5 pointer-events-none" />
              <Input
                compact
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari posisi atau kota..."
                className="pl-9 h-9 bg-white"
              />
            </div>
          </div>
        </div>

        {filteredJobs.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Briefcase className="h-5 w-5" />}
              title="Belum ada lowongan yang cocok"
              description="Buat lowongan baru seperti Finance, Admin, atau Marketing untuk mulai menampung pelamar."
              actions={
                <Button
                  onClick={() => {
                    setEditingJob(null);
                    setDuplicateJob(null);
                    setModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Buat Lowongan</span>
                </Button>
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {filteredJobs.map((job) => {
              const stats = statsByJob[job.id] || {
                total: 0,
                newCount: 0,
                shortlisted: 0,
                interviewCount: 0,
                highMatch: 0,
                todayCount: 0,
                lastAppliedAt: null,
                byPlatform: {},
              };
              const intakeSettings = extractJobIntakeSettings(job.criteria);
              const intakeStatus = evaluateJobIntakeStatus({
                jobStatus: job.status,
                intakeSettings,
                applicantCount: stats.total,
                timezone: waSettings.timezone,
              });
              const lastAppliedLabel = formatRelativeAppliedTime(
                stats.lastAppliedAt
              );

              return (
                <div
                  key={job.id}
                  className="p-4 sm:px-5 hover:bg-zinc-50/70 transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/jobs/${job.slug}`}
                        onNavigate={() => startNavigation(`/jobs/${job.slug}`)}
                        className="text-base font-semibold text-zinc-900 hover:underline truncate"
                      >
                        {job.title}
                      </Link>
                      <JobStatusBadge status={job.status} />
                      {job.status === "active" && !intakeStatus.accepting ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Lock className="h-3 w-3" />
                          <span>{intakeStatus.badgeLabel}</span>
                        </span>
                      ) : job.status === "active" &&
                        intakeStatus.deadlineLabel ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                          <CalendarClock className="h-3 w-3 text-zinc-400" />
                          <span>Batas {intakeStatus.deadlineLabel}</span>
                        </span>
                      ) : null}
                      {(stats.todayCount || 0) > 0 && (
                        <span className="font-mono-num inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          +{stats.todayCount} hari ini
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                      {job.department ? <span>{job.department}</span> : null}
                      {job.location ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {job.location}
                        </span>
                      ) : null}
                      {lastAppliedLabel ? (
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          <Clock className="h-3 w-3" />
                          <span>Masuk terakhir: {lastAppliedLabel}</span>
                        </span>
                      ) : null}
                    </div>
                    {Object.keys(stats.byPlatform || {}).length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {Object.entries(stats.byPlatform)
                          .sort((a, b) => b[1] - a[1])
                          .slice(0, 4)
                          .map(([plat, count]) => (
                            <PlatformBadge
                              key={plat}
                              platform={plat as PlatformSource}
                              count={count}
                            />
                          ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="w-full lg:w-auto flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5 shrink-0">
                    <div className="w-full lg:w-auto grid grid-cols-4 gap-1 sm:gap-2 text-center border-y lg:border-y-0 lg:border-r border-zinc-200 py-2.5 lg:py-0 lg:pr-4">
                      <Link
                        href={`/jobs/${job.slug}?fit=all`}
                        onNavigate={() => startNavigation(`/jobs/${job.slug}`)}
                        className="rounded-lg px-2 py-1 hover:bg-zinc-100 transition"
                        title="Lihat semua pelamar di posisi ini"
                      >
                        <div className="font-mono-num text-sm font-bold text-zinc-900">
                          {stats.total}
                        </div>
                        <div className="text-[11px] text-zinc-500">Pelamar</div>
                      </Link>
                      <Link
                        href={`/jobs/${job.slug}?stage=new&fit=all`}
                        onNavigate={() => startNavigation(`/jobs/${job.slug}`)}
                        className="rounded-lg px-2 py-1 hover:bg-zinc-100 transition"
                        title="Lihat pelamar yang perlu ditinjau"
                      >
                        <div className="font-mono-num text-sm font-bold text-zinc-900">
                          {stats.newCount}
                        </div>
                        <div className="text-[11px] text-zinc-500">Baru</div>
                      </Link>
                      <Link
                        href={`/jobs/${job.slug}?min=${strongThreshold}`}
                        onNavigate={() => startNavigation(`/jobs/${job.slug}`)}
                        className="rounded-lg px-2 py-1 hover:bg-emerald-50 transition"
                        title="Lihat pelamar lolos kriteria"
                      >
                        <div className="font-mono-num text-sm font-bold text-emerald-700">
                          {stats.highMatch}
                        </div>
                        <div className="text-[11px] text-zinc-500">Cocok</div>
                      </Link>
                      <Link
                        href={`/jobs/${job.slug}?stage=shortlisted&fit=all`}
                        onNavigate={() => startNavigation(`/jobs/${job.slug}`)}
                        className="rounded-lg px-2 py-1 hover:bg-amber-50 transition"
                        title="Langsung buka daftar Shortlist"
                      >
                        <div className="font-mono-num text-sm font-bold text-amber-700">
                          {stats.shortlisted}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Shortlist
                        </div>
                      </Link>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-w-[126px] justify-center"
                        onClick={() => {
                          setIntakeInitialTab("link");
                          setIntakeJob(job);
                        }}
                        title="Bagikan link & QR Drop CV, ganti QR poster, atau unggah CV"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Tambah &amp; Bagikan</span>
                      </Button>
                      <Link
                        href={`/jobs/${job.slug}`}
                        onNavigate={() => startNavigation(`/jobs/${job.slug}`)}
                        className={buttonClasses({
                          variant: "primary",
                          size: "sm",
                          className: "flex-1 sm:flex-initial",
                        })}
                      >
                        <span>Lihat Pelamar</span>
                        <LinkPendingSpinner className="h-3.5 w-3.5 animate-spin shrink-0" />
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <div
                        className="relative"
                        ref={openMenuJobId === job.id ? menuRef : null}
                      >
                        <Button
                          variant="secondary"
                          size="icon"
                          className={`h-8 w-8 ${
                            openMenuJobId === job.id
                              ? "border-zinc-900 ring-2 ring-zinc-900/10"
                              : ""
                          }`}
                          aria-label={`Menu lowongan ${job.title}`}
                          aria-expanded={openMenuJobId === job.id}
                          onClick={() =>
                            setOpenMenuJobId((cur) =>
                              cur === job.id ? null : job.id
                            )
                          }
                        >
                          <MoreHorizontal className="h-4 w-4 text-zinc-600" />
                        </Button>
                        {openMenuJobId === job.id && (
                          <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg z-40 text-xs space-y-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuJobId(null);
                                void copyApplyLink(job);
                              }}
                              className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                            >
                              {copiedJobId === job.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5 text-zinc-500" />
                              )}
                              <span>
                                {copiedJobId === job.id
                                  ? "Link Tersalin"
                                  : "Salin Link Drop CV"}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuJobId(null);
                                setIntakeInitialTab("files");
                                setIntakeJob(job);
                              }}
                              className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                            >
                              <Upload className="h-3.5 w-3.5 text-zinc-500" />
                              <span>Upload CV Manual</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuJobId(null);
                                setDuplicateJob(null);
                                setEditingJob(job);
                                setModalOpen(true);
                              }}
                              className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5 text-zinc-500" />
                              <span>Edit Info Lowongan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuJobId(null);
                                setEditingJob(null);
                                setDuplicateJob(job);
                                setModalOpen(true);
                              }}
                              className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
                            >
                              <Files className="h-3.5 w-3.5 text-zinc-500" />
                              <span>Duplikat Lowongan</span>
                            </button>
                            {job.status === "active" && (
                              <button
                                type="button"
                                disabled={statusBusy}
                                onClick={() => {
                                  setOpenMenuJobId(null);
                                  void handleToggleQrPause(job);
                                }}
                                className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-amber-800 hover:bg-amber-50 transition cursor-pointer disabled:opacity-50"
                              >
                                {intakeSettings.paused ? (
                                  <LockOpen className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5 text-zinc-600" />
                                )}
                                <span>
                                  {intakeSettings.paused
                                    ? "Buka QR"
                                    : "Tutup QR"}
                                </span>
                              </button>
                            )}
                            {job.status === "active" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuJobId(null);
                                  setClosingJob(job);
                                  setArchivePool(true);
                                }}
                                className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Tutup Lowongan (Terisi)</span>
                              </button>
                            )}
                            {job.status === "closed" && (
                              <button
                                type="button"
                                disabled={statusBusy}
                                onClick={() => {
                                  setOpenMenuJobId(null);
                                  void handleUpdateJobStatus(
                                    job,
                                    "active",
                                    false
                                  );
                                }}
                                className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5 text-zinc-500" />
                                <span>Buka Kembali</span>
                              </button>
                            )}
                            {isAdmin && (
                              <>
                                <div className="my-1 border-t border-zinc-100" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuJobId(null);
                                    setDeletingJob(job);
                                  }}
                                  className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Hapus Permanen</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {topCandidates.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Kandidat Terbaik Siap Ditinjau
              </h2>
              <p className="text-xs text-zinc-500">
                5 pelamar dengan skor kecocokan tertinggi dari seluruh lowongan
                aktif.
              </p>
            </div>
            <Link
              href="/candidates"
              className={buttonClasses({ variant: "ghost", size: "sm" })}
            >
              <span>Lihat Semua Kandidat</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="md:hidden divide-y divide-zinc-200">
              {topCandidates.map((cand) => (
                <div key={cand.id} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                        {cand.shortlisted ? (
                          <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                        ) : null}
                        <span className="truncate">{cand.nama}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                          {cand.jobTitle}
                        </span>
                        <StagePill stage={cand.stage} />
                        <PlatformBadge platform={cand.source_platform} />
                      </div>
                    </div>
                    <ScorePill
                      score={cand.score}
                      unscored={cand.unscored}
                      thresholds={waSettings.score_thresholds}
                    />
                  </div>
                  <div className="text-[11px] text-zinc-600 space-y-0.5">
                    <div className="truncate font-medium text-zinc-800">
                      {cand.pendidikan || "Pendidikan belum diisi"}
                    </div>
                    <div className="truncate text-zinc-500">
                      {cand.pengalaman_raw || "Pengalaman belum diisi"} ·{" "}
                      {cand.lokasi || "Lokasi belum diisi"}
                    </div>
                  </div>
                  <Link
                    href={`/jobs/${cand.jobSlug}?candidate=${cand.id}`}
                    className={buttonClasses({
                      variant: "secondary",
                      size: "sm",
                      className: "w-full",
                    })}
                  >
                    <span>Buka Profil</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2.5 px-4">Kandidat</th>
                    <th className="py-2.5 px-4">Lowongan</th>
                    <th className="py-2.5 px-4">Skor</th>
                    <th className="py-2.5 px-4">Pendidikan & Pengalaman</th>
                    <th className="py-2.5 px-4">Tahap</th>
                    <th className="py-2.5 px-4 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {topCandidates.map((cand) => (
                    <tr
                      key={cand.id}
                      className="hover:bg-zinc-50/80 transition"
                    >
                      <td className="py-3 px-4 space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                          {cand.shortlisted ? (
                            <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                          ) : null}
                          <span>{cand.nama}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                          <PlatformBadge platform={cand.source_platform} />
                          <span className="truncate max-w-[180px]">
                            {cand.lokasi || "Lokasi tidak diisi"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium text-zinc-800 whitespace-nowrap">
                        {cand.jobTitle}
                      </td>
                      <td className="py-3 px-4">
                        <ScorePill
                          score={cand.score}
                          unscored={cand.unscored}
                          thresholds={waSettings.score_thresholds}
                        />
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="truncate font-medium text-zinc-800">
                          {cand.pendidikan || "Belum diisi"}
                        </div>
                        <div className="truncate text-[11px] text-zinc-500">
                          {cand.pengalaman_raw || "Belum ada rincian"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StagePill stage={cand.stage} />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Link
                          href={`/jobs/${cand.jobSlug}?candidate=${cand.id}`}
                          className={buttonClasses({
                            variant: "secondary",
                            size: "sm",
                          })}
                        >
                          <span>Buka Profil</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <JobFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setDuplicateJob(null);
        }}
        editingJob={editingJob}
        duplicateFromJob={duplicateJob}
        copyableJobs={jobs.map((j) => ({
          id: j.id,
          title: j.title,
        }))}
        isAdmin={isAdmin}
        defaultCityPlaceholder={waSettings.default_city}
        onSaved={(saved, isEdit) => {
          if (isEdit) {
            setJobs((prev) => prev.map((j) => (j.id === saved.id ? saved : j)));
          } else {
            setJobs((prev) => [saved, ...prev]);
            setIntakeInitialTab("link");
            setIntakeJob(saved);
          }
          router.refresh();
        }}
        onDeleted={(deletedId) => {
          setJobs((prev) => prev.filter((j) => j.id !== deletedId));
          router.refresh();
        }}
      />

      <Modal
        open={Boolean(closingJob)}
        onClose={() => setClosingJob(null)}
        title="Tandai Lowongan Sudah Terisi"
        subtitle={
          closingJob
            ? `Lowongan "${closingJob.title}" akan ditutup agar tidak lagi muncul sebagai lowongan aktif.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={statusBusy}
              onClick={() => setClosingJob(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={statusBusy}
              onClick={() => {
                if (closingJob) {
                  void handleUpdateJobStatus(closingJob, "closed", archivePool);
                }
              }}
            >
              Tutup Lowongan
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-zinc-700 leading-relaxed">
          <p>
            Link formulir lamaran publik akan menampilkan keterangan bahwa
            lowongan sudah ditutup, namun seluruh data pelamar dan catatan HR
            tetap tersimpan aman.
          </p>
          <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={archivePool}
              onChange={(e) => setArchivePool(e.target.checked)}
              className="mt-0.5 rounded accent-zinc-900"
            />
            <span>
              <strong>Simpan kandidat Shortlist &amp; Interview ke Talent Pool</strong>{" "}
              sebagai cadangan bila suatu saat posisi serupa dibuka lagi.
            </span>
          </label>
        </div>
      </Modal>

      <Modal
        open={Boolean(deletingJob)}
        onClose={() => {
          if (!deletingBusy) setDeletingJob(null);
        }}
        title="Hapus Lowongan Permanen"
        subtitle={
          deletingJob
            ? `Lowongan "${deletingJob.title}" beserta seluruh pelamar dan file CV terkait akan dihapus permanen.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deletingBusy}
              onClick={() => setDeletingJob(null)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              loading={deletingBusy}
              onClick={handleConfirmDeleteJob}
            >
              Ya, Hapus Permanen
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-zinc-700 leading-relaxed">
          <p>
            Aksi ini tidak dapat dibatalkan dan hanya tersedia untuk{" "}
            <strong>HR Admin</strong>.
          </p>
          <p className="text-zinc-500">
            Jika posisi hanya sudah terisi dan Anda ingin menyimpan riwayat
            pelamarnya, tutup lowongan dengan tombol{" "}
            <strong>Tutup Lowongan (Terisi)</strong>.
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(intakeJob)}
        onClose={() => setIntakeJob(null)}
        maxWidthClass="max-w-3xl"
        title={
          intakeJob
            ? `Tambah & Bagikan Lowongan: ${intakeJob.title}`
            : "Tambah & Bagikan Lowongan"
        }
        subtitle="Salin link Drop CV, unduh Kartu QR, ganti QR di poster loker, atau unggah CV langsung."
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
            {intakeJob ? (
              <Link
                href={`/jobs/${intakeJob.slug}`}
                onClick={() => setIntakeJob(null)}
                className={buttonClasses({ variant: "primary", size: "sm" })}
              >
                <span>Buka Daftar Pelamar</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIntakeJob(null)}
            >
              Tutup
            </Button>
          </div>
        }
      >
        {intakeJob ? (
          <JobIntakePanel
            key={`${intakeJob.id}-${intakeInitialTab}`}
            job={{
              id: intakeJob.id,
              slug: intakeJob.slug,
              title: intakeJob.title,
              public_apply_code: intakeJob.public_apply_code,
              status: intakeJob.status,
              criteria: intakeJob.criteria,
              screening_questions: intakeJob.screening_questions,
            }}
            applicantCount={statsByJob[intakeJob.id]?.total || 0}
            timezone={waSettings.timezone}
            questionTemplates={waSettings.screening_question_templates}
            onJobUpdated={(updated) => {
              setJobs((prev) =>
                prev.map((j) => (j.id === updated.id ? updated : j))
              );
              setIntakeJob(updated);
            }}
            initialTab={intakeInitialTab}
            onCandidatesAdded={() => router.refresh()}
          />
        ) : null}
      </Modal>
    </div>
  );
}
