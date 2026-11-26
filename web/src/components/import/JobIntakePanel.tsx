"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  Puzzle,
  QrCode,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import QRCode from "qrcode";
import { ExtensionConnectCard } from "@/components/extension/ExtensionConnectCard";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { buildPublicApplyPath } from "@/lib/apply-link";
import {
  APPLY_FIELD_META,
  APPLY_FIELD_ORDER,
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
  type JobIntakePatch,
  normalizeApplyFields,
  normalizeScreeningQuestions,
  SCREENING_QUESTION_TEMPLATES,
  summarizeApplyFormConfig,
} from "@/lib/job-intake";
import { renderLabeledQrCardDataUrl } from "@/lib/poster-qr";
import type {
  ApplyFieldKey,
  ApplyFieldsSettings,
  JobIntakeSettings,
  JobRecord,
  JobStatus,
  PlatformSource,
  ScreeningQuestion,
} from "@/lib/types";
import type { TimezoneCode } from "@/lib/wa-templates";

const PosterQrReplacer = dynamic(
  () =>
    import("@/components/import/PosterQrReplacer").then(
      (m) => m.PosterQrReplacer
    ),
  { ssr: false }
);

const MAX_HR_CV_BYTES = 10 * 1024 * 1024;

function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

interface QueueItem {
  id: string;
  file: File;
  status: "waiting" | "uploading" | "done" | "error";
  message: string;
}

export type IntakeTab = "files" | "extension" | "link";

export function resolveIntakeTab(raw?: string): IntakeTab {
  if (raw === "files" || raw === "upload") return "files";
  if (raw === "json" || raw === "extension") return "extension";
  return "link";
}

export function JobIntakePanel({
  job,
  applicantCount = 0,
  timezone = "WITA",
  onJobUpdated,
  initialTab,
  onCandidatesAdded,
  showOpenJobCta = false,
}: {
  job: Pick<JobRecord, "id" | "slug" | "title" | "public_apply_code"> & {
    status?: JobStatus;
    criteria?: JobRecord["criteria"];
    screening_questions?: ScreeningQuestion[];
  };
  applicantCount?: number;
  timezone?: TimezoneCode;
  onJobUpdated?: (updated: JobRecord) => void;
  initialTab?: string;
  onCandidatesAdded?: () => void;
  showOpenJobCta?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tab, setTab] = React.useState<IntakeTab>(() =>
    resolveIntakeTab(initialTab)
  );
  const [queue, setQueue] = React.useState<QueueItem[]>([]);
  const [running, setRunning] = React.useState(false);

  const [jsonPlatform, setJsonPlatform] =
    React.useState<PlatformSource>("glints");
  const [jsonUploading, setJsonUploading] = React.useState(false);

  const [qrDataUrl, setQrDataUrl] = React.useState("");
  const [downloadingCard, setDownloadingCard] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [copiedCaption, setCopiedCaption] = React.useState(false);
  const [origin, setOrigin] = React.useState("");

  const [jobStatus, setJobStatus] = React.useState<JobStatus>(
    job.status || "active"
  );
  const [savedIntake, setSavedIntake] = React.useState<JobIntakeSettings>(() =>
    extractJobIntakeSettings(job.criteria)
  );
  const [draftClosesAt, setDraftClosesAt] = React.useState(
    savedIntake.closes_at
  );
  const [draftMaxApplicants, setDraftMaxApplicants] = React.useState(
    savedIntake.max_applicants > 0 ? String(savedIntake.max_applicants) : ""
  );
  const [draftClosedMessage, setDraftClosedMessage] = React.useState(
    savedIntake.closed_message
  );
  const [draftShowOtherJobs, setDraftShowOtherJobs] = React.useState(
    savedIntake.show_other_jobs
  );
  const [savedQuestions, setSavedQuestions] = React.useState<ScreeningQuestion[]>(
    () => normalizeScreeningQuestions(job.screening_questions)
  );
  const [draftApplyFields, setDraftApplyFields] =
    React.useState<ApplyFieldsSettings>(() =>
      normalizeApplyFields(savedIntake.apply_fields)
    );
  const [draftQuestions, setDraftQuestions] = React.useState<ScreeningQuestion[]>(
    () => normalizeScreeningQuestions(job.screening_questions)
  );
  const [newQuestionText, setNewQuestionText] = React.useState("");
  const [showScheduleEditor, setShowScheduleEditor] = React.useState(false);
  const [showFormEditor, setShowFormEditor] = React.useState(false);
  const [savingIntake, setSavingIntake] = React.useState(false);

  React.useEffect(() => {
    setTab(resolveIntakeTab(initialTab));
  }, [initialTab]);

  React.useEffect(() => {
    setJobStatus(job.status || "active");
    const nextIntake = extractJobIntakeSettings(job.criteria);
    const nextQuestions = normalizeScreeningQuestions(job.screening_questions);
    setSavedIntake(nextIntake);
    setDraftClosesAt(nextIntake.closes_at);
    setDraftMaxApplicants(
      nextIntake.max_applicants > 0 ? String(nextIntake.max_applicants) : ""
    );
    setDraftClosedMessage(nextIntake.closed_message);
    setDraftShowOtherJobs(nextIntake.show_other_jobs);
    setSavedQuestions(nextQuestions);
    setDraftApplyFields(normalizeApplyFields(nextIntake.apply_fields));
    setDraftQuestions(nextQuestions);
  }, [job.id, job.status, job.criteria, job.screening_questions]);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const intakeStatus = evaluateJobIntakeStatus({
    jobStatus,
    intakeSettings: savedIntake,
    applicantCount,
    timezone,
  });

  const doneCount = queue.filter((q) => q.status === "done").length;
  const errorCount = queue.filter((q) => q.status === "error").length;

  const publicApplyCode = job.public_apply_code || "";
  const applyPath = buildPublicApplyPath(publicApplyCode);
  const applyUrl = origin ? `${origin}${applyPath}` : applyPath;

  const activeApplyKeys = APPLY_FIELD_ORDER.filter(
    (key) => savedIntake.apply_fields[key]?.enabled
  );
  const hasOnlyPhoneField =
    activeApplyKeys.length === 1 &&
    activeApplyKeys[0] === "phone" &&
    savedQuestions.length === 0;
  const hasAnyFormField = activeApplyKeys.length > 0 || savedQuestions.length > 0;
  const formConfigSummary = summarizeApplyFormConfig(
    savedIntake.apply_fields,
    savedQuestions
  );

  const sampleCaptionIntro = hasOnlyPhoneField
    ? "Cukup isi nomor WhatsApp aktif dan unggah CV (PDF/DOCX/Foto) Anda langsung melalui tautan berikut:"
    : hasAnyFormField
      ? "Lengkapi data singkat dan unggah CV (PDF/DOCX/Foto) Anda langsung melalui tautan berikut:"
      : "Cukup unggah CV (PDF/DOCX/Foto) Anda langsung melalui tautan berikut:";

  const sampleCaption = `Dibutuhkan posisi ${job.title}. ${sampleCaptionIntro}\n${applyUrl}${
    intakeStatus.deadlineLongLabel
      ? `\nBatas kirim CV: ${intakeStatus.deadlineLongLabel}`
      : ""
  }`;

  React.useEffect(() => {
    let cancelled = false;
    if (!applyUrl.startsWith("http")) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(applyUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#18181b", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [applyUrl]);

  async function patchJobIntake(payload: {
    status?: JobStatus;
    intake_settings?: JobIntakePatch;
    screening_questions?: ScreeningQuestion[];
    successMessage: string;
  }) {
    setSavingIntake(true);
    try {
      const res = await fetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(payload.status ? { status: payload.status } : {}),
          ...(payload.intake_settings
            ? { intake_settings: payload.intake_settings }
            : {}),
          ...(payload.screening_questions !== undefined
            ? { screening_questions: payload.screening_questions }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error || "Gagal memperbarui pengaturan penerimaan QR.",
          "error"
        );
        return false;
      }
      if (data.job) {
        setJobStatus(data.job.status as JobStatus);
        const updatedIntake = extractJobIntakeSettings(data.job.criteria);
        const updatedQuestions = normalizeScreeningQuestions(
          data.job.screening_questions
        );
        setSavedIntake(updatedIntake);
        setDraftClosesAt(updatedIntake.closes_at);
        setDraftMaxApplicants(
          updatedIntake.max_applicants > 0
            ? String(updatedIntake.max_applicants)
            : ""
        );
        setDraftClosedMessage(updatedIntake.closed_message);
        setDraftShowOtherJobs(updatedIntake.show_other_jobs);
        setSavedQuestions(updatedQuestions);
        setDraftApplyFields(normalizeApplyFields(updatedIntake.apply_fields));
        setDraftQuestions(updatedQuestions);
        onJobUpdated?.(data.job as JobRecord);
      }
      router.refresh();
      showToast(payload.successMessage, "success");
      return true;
    } catch {
      showToast("Gagal menghubungi server.", "error");
      return false;
    } finally {
      setSavingIntake(false);
    }
  }

  function updateDraftField(
    key: ApplyFieldKey,
    patch: { enabled?: boolean; required?: boolean }
  ) {
    setDraftApplyFields((prev) => {
      const current = prev[key];
      const nextEnabled =
        patch.enabled !== undefined ? patch.enabled : current.enabled;
      const nextRequired = nextEnabled
        ? patch.required !== undefined
          ? patch.required
          : current.required
        : false;
      return {
        ...prev,
        [key]: {
          enabled: nextEnabled,
          required: nextRequired,
        },
      };
    });
  }

  function applyQuickPreset(preset: "drop_only" | "wa_and_cv") {
    if (preset === "drop_only") {
      setDraftApplyFields({
        phone: { enabled: false, required: false },
        full_name: { enabled: false, required: false },
        location: { enabled: false, required: false },
        expected_salary: { enabled: false, required: false },
        email: { enabled: false, required: false },
      });
      setDraftQuestions([]);
      return;
    }
    setDraftApplyFields({
      phone: { enabled: true, required: true },
      full_name: { enabled: false, required: false },
      location: { enabled: false, required: false },
      expected_salary: { enabled: false, required: false },
      email: { enabled: false, required: false },
    });
    setDraftQuestions([]);
  }

  function addCustomQuestionText(rawText: string) {
    const label = rawText.trim().slice(0, 300);
    if (!label) return;
    if (
      draftQuestions.some((q) => q.label.toLowerCase() === label.toLowerCase())
    ) {
      showToast("Pertanyaan yang sama sudah ada di daftar.", "info");
      return;
    }
    if (draftQuestions.length >= 15) {
      showToast("Maksimal 15 pertanyaan tambahan per lowongan.", "info");
      return;
    }
    const id = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    setDraftQuestions((prev) => [...prev, { id, label, required: false }]);
    setNewQuestionText("");
  }

  function toggleTemplateQuestion(templateText: string) {
    const exists = draftQuestions.some(
      (q) => q.label.toLowerCase() === templateText.toLowerCase()
    );
    if (exists) {
      setDraftQuestions((prev) =>
        prev.filter((q) => q.label.toLowerCase() !== templateText.toLowerCase())
      );
      return;
    }
    addCustomQuestionText(templateText);
  }

  async function handleSaveApplyForm(e: React.FormEvent) {
    e.preventDefault();
    const cleanedQuestions = normalizeScreeningQuestions(draftQuestions);
    const ok = await patchJobIntake({
      intake_settings: {
        apply_fields: draftApplyFields,
      },
      screening_questions: cleanedQuestions,
      successMessage:
        "Formulir QR berhasil disimpan. Perubahan langsung aktif pada link & QR yang sudah dibagikan.",
    });
    if (ok) {
      setShowFormEditor(false);
    }
  }

  async function handleSaveIntakeSettings(e: React.FormEvent) {
    e.preventDefault();
    const parsedMax = draftMaxApplicants.trim()
      ? Math.max(0, parseInt(draftMaxApplicants.trim(), 10) || 0)
      : 0;
    const ok = await patchJobIntake({
      intake_settings: {
        closes_at: draftClosesAt.trim(),
        max_applicants: parsedMax,
        closed_message: draftClosedMessage.trim(),
        show_other_jobs: draftShowOtherJobs,
      },
      successMessage: "Pengaturan jadwal & kuota QR berhasil disimpan.",
    });
    if (ok) {
      setShowScheduleEditor(false);
    }
  }

  async function handleResetLimits() {
    const ok = await patchJobIntake({
      intake_settings: {
        paused: false,
        closes_at: "",
        max_applicants: 0,
      },
      successMessage: "Batas tanggal & kuota QR direset. QR kini aktif kembali.",
    });
    if (ok) {
      setShowScheduleEditor(false);
    }
  }

  async function uploadItems(itemsToProcess: QueueItem[]) {
    if (!job.id || itemsToProcess.length === 0) return;
    setRunning(true);
    let successCount = 0;

    for (const item of itemsToProcess) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, status: "uploading", message: "Mengunggah & membaca CV..." }
            : q
        )
      );

      const form = new FormData();
      form.append("file", item.file);
      form.append("job_id", job.id);
      form.append("source_platform", "manual_upload");

      try {
        const res = await fetch("/api/candidates/parse-cv", {
          method: "POST",
          body: form,
        });
        const rawText = await res.text();
        let data: {
          error?: string;
          candidateName?: string;
          merged?: boolean;
          usedAi?: boolean;
        } | null = null;
        try {
          data = rawText
            ? (JSON.parse(rawText) as {
                error?: string;
                candidateName?: string;
                merged?: boolean;
                usedAi?: boolean;
              })
            : null;
        } catch {
          data = null;
        }
        if (!res.ok) {
          const message =
            res.status === 413
              ? "Ukuran file sudah melebihi batas maksimal upload server. Silakan kompres file CV terlebih dahulu."
              : data?.error || "Gagal memproses file";
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: "error",
                    message,
                  }
                : q
            )
          );
        } else {
          successCount += 1;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: "done",
                    message: `${data?.candidateName || item.file.name} (${
                      data?.merged ? "Duplikat digabungkan" : "Masuk ke lowongan"
                    }${data?.usedAi ? " · AI" : ""})`,
                  }
                : q
            )
          );
        }
      } catch {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "error", message: "Koneksi gagal" }
              : q
          )
        );
      }
    }

    setRunning(false);
    if (successCount > 0) {
      router.refresh();
      onCandidatesAdded?.();
      showToast(
        `${successCount} CV berhasil masuk ke ${job.title}.`,
        "success"
      );
    } else {
      showToast("Upload selesai namun ada file yang gagal diproses.", "error");
    }
  }

  function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const availableSlots = Math.max(0, 50 - queue.length);
    const incoming = Array.from(fileList).slice(0, availableSlots);
    if (incoming.length === 0) {
      showToast(
        "Antrean maksimal 50 file. Bersihkan daftar terlebih dahulu.",
        "info"
      );
      return;
    }

    if (fileList.length > availableSlots) {
      showToast(
        `Jumlah file melebihi batas maksimal 50 file. Hanya ${availableSlots} file pertama yang diproses.`,
        "info"
      );
    }

    const oversized: File[] = [];
    const next: QueueItem[] = incoming.map((file) => {
      const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 6)}`;
      if (file.size === 0) {
        return {
          id,
          file,
          status: "error",
          message: "File CV kosong.",
        };
      }
      if (file.size > MAX_HR_CV_BYTES) {
        oversized.push(file);
        return {
          id,
          file,
          status: "error",
          message: `Ukuran file (${formatFileSizeMb(file.size)}) sudah melebihi batas maksimal 10 MB.`,
        };
      }
      return {
        id,
        file,
        status: "waiting",
        message: "Menunggu antrean",
      };
    });

    setQueue((prev) => [...prev, ...next]);

    if (oversized.length === 1) {
      showToast(
        `Ukuran file "${oversized[0].name}" (${formatFileSizeMb(oversized[0].size)}) sudah melebihi batas maksimal 10 MB.`,
        "error"
      );
    } else if (oversized.length > 1) {
      showToast(
        `${oversized.length} file sudah melebihi batas maksimal 10 MB dan tidak diunggah.`,
        "error"
      );
    }

    const validItems = next.filter((q) => q.status === "waiting");
    if (validItems.length > 0) {
      void uploadItems(validItems);
    }
  }

  function retryFailed() {
    if (running) return;
    const failed = queue.filter((q) => q.status === "error");
    if (failed.length === 0) return;
    const retryable = failed.filter(
      (q) => q.file.size > 0 && q.file.size <= MAX_HR_CV_BYTES
    );
    if (retryable.length > 0) {
      void uploadItems(retryable);
    } else {
      showToast(
        "File yang gagal sudah melebihi batas maksimal 10 MB atau kosong. Silakan pilih file yang lebih kecil.",
        "error"
      );
    }
  }

  async function handleJsonFile(file: File | undefined) {
    if (!file || !job.id) return;
    setJsonUploading(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const candidates = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.candidates)
          ? parsed.candidates
          : [];
      if (candidates.length === 0) {
        showToast("File JSON tidak berisi daftar kandidat.", "error");
        return;
      }

      const res = await fetch("/api/candidates/import-json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: job.id,
          source_platform: jsonPlatform,
          candidates,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal import JSON.", "error");
        return;
      }
      router.refresh();
      onCandidatesAdded?.();
      showToast(
        `${data.inserted} kandidat baru, ${data.merged} duplikat digabungkan.`,
        "success"
      );
    } catch {
      showToast("File JSON tidak valid atau gagal dibaca.", "error");
    } finally {
      setJsonUploading(false);
    }
  }

  async function copyApplyLink() {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopiedLink(true);
      showToast("Link Drop CV disalin ke clipboard.", "success");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast(applyUrl, "info");
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(sampleCaption);
      setCopiedCaption(true);
      showToast("Template caption loker disalin.", "success");
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
    }
  }

  function handleDownloadQr() {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `qr-lamaran-${publicApplyCode || "cv"}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("QR Code polos berhasil diunduh.", "success");
  }

  async function handleDownloadQrCard() {
    if (!applyUrl.startsWith("http")) return;
    setDownloadingCard(true);
    try {
      const dataUrl = await renderLabeledQrCardDataUrl({
        applyUrl,
        jobTitle: job.title,
      });
      if (!dataUrl) {
        showToast("Gagal membuat Kartu QR.", "error");
        return;
      }
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `kartu-qr-${publicApplyCode || "cv"}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast("Kartu QR siap cetak berhasil diunduh.", "success");
    } catch {
      showToast("Gagal membuat Kartu QR.", "error");
    } finally {
      setDownloadingCard(false);
    }
  }

  const statusPillClass =
    intakeStatus.tone === "success"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : intakeStatus.tone === "warning"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : intakeStatus.tone === "danger"
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-zinc-100 text-zinc-700 border-zinc-200";

  return (
    <div className="space-y-4">
      <div className="border-b border-zinc-200 grid grid-cols-3 sm:flex gap-1">
        {(
          [
            ["link", "Link & QR", "Link & QR Drop CV", Link2],
            ["files", "Upload CV", "Upload CV", Upload],
            ["extension", "Glints / JobSt", "Glints & JobStreet", Puzzle],
          ] as const
        ).map(([key, mobileLabel, desktopLabel, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3.5 py-2.5 text-[11px] sm:text-xs text-center transition cursor-pointer border-b-2 -mb-px whitespace-nowrap ${
              tab === key
                ? "border-zinc-900 text-zinc-950 font-semibold"
                : "border-transparent text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 hidden sm:block" />
            <span className="sm:hidden">{mobileLabel}</span>
            <span className="hidden sm:inline">{desktopLabel}</span>
          </button>
        ))}
      </div>

      {tab === "files" && (
        <div className="space-y-4">
          <div className="text-xs text-zinc-600">
            File CV yang diunggah otomatis masuk ke{" "}
            <strong className="text-zinc-900">{job.title}</strong> dan langsung
            dinilai oleh mesin screening.
          </div>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
            className="block rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-500 hover:bg-zinc-100/60 transition p-6 sm:p-8 text-center cursor-pointer"
          >
            <Upload className="h-7 w-7 mx-auto text-zinc-700 mb-2" />
            <div className="text-sm font-semibold text-zinc-900">
              Tarik &amp; lepas file CV (PDF, DOCX, atau Foto JPG/PNG) ke sini
            </div>
            <div className="text-xs text-zinc-500 mt-1">
              atau klik untuk memilih hingga 50 file sekaligus (maks. 10 MB per
              file)
            </div>
            <input
              type="file"
              multiple
              disabled={running}
              accept=".pdf,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
              className="hidden"
            />
          </label>

          {queue.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-700">
                  {running
                    ? `Sedang memproses ke ${job.title}...`
                    : `Hasil Upload (${doneCount} berhasil${
                        errorCount > 0 ? `, ${errorCount} gagal` : ""
                      })`}
                </span>
                <div className="flex items-center gap-2">
                  {errorCount > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={running}
                      onClick={retryFailed}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Coba Ulang</span>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={running}
                    onClick={() => setQueue([])}
                  >
                    Bersihkan
                  </Button>
                </div>
              </div>

              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white max-h-72 overflow-y-auto custom-scroll">
                {queue.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 truncate">
                        {item.file.name}
                      </div>
                      <div
                        className={`text-[11px] ${
                          item.status === "error"
                            ? "text-rose-600 font-medium"
                            : "text-zinc-500"
                        }`}
                      >
                        {(item.file.size / 1024).toFixed(0)} KB · {item.message}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {item.status === "uploading" && (
                        <Loader2 className="h-4 w-4 animate-spin text-zinc-900" />
                      )}
                      {item.status === "done" && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      )}
                      {item.status === "error" && (
                        <XCircle className="h-4 w-4 text-rose-600" />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {showOpenJobCta && doneCount > 0 && !running && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-emerald-900">
                    {doneCount} CV siap direview di lowongan{" "}
                    <strong>{job.title}</strong>.
                  </span>
                  <Link href={`/jobs/${job.slug}`}>
                    <Button variant="primary" size="sm">
                      <span>Buka {job.title}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "link" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-900">
                    Status Penerimaan QR &amp; Link
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClass}`}
                  >
                    {intakeStatus.badgeLabel}
                  </span>
                  {intakeStatus.deadlineLabel ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-700 font-medium">
                      <CalendarClock className="h-3 w-3 text-zinc-500" />
                      <span>Tutup: {intakeStatus.deadlineLabel}</span>
                    </span>
                  ) : null}
                  {savedIntake.max_applicants > 0 ? (
                    <span className="font-mono-num rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-700 font-medium">
                      Kuota: {applicantCount} / {savedIntake.max_applicants}
                    </span>
                  ) : null}
                  <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-700 font-medium">
                    Form: {formConfigSummary}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Menghentikan atau menjeda QR hanya menutup CV baru yang masuk;
                  pelamar yang sudah ada tetap dapat disaring.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {jobStatus === "active" && intakeStatus.accepting && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={savingIntake}
                    onClick={() =>
                      void patchJobIntake({
                        intake_settings: { paused: true },
                        successMessage:
                          "Penerimaan QR ditutup sementara. Pelamar yang sudah masuk tetap dapat disaring.",
                      })
                    }
                  >
                    <Lock className="h-3.5 w-3.5 text-zinc-600" />
                    <span>Tutup QR</span>
                  </Button>
                )}

                {intakeStatus.reason === "paused" && jobStatus === "active" && (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={savingIntake}
                    onClick={() =>
                      void patchJobIntake({
                        intake_settings: { paused: false },
                        successMessage:
                          "Penerimaan QR dibuka kembali dan siap menerima CV.",
                      })
                    }
                  >
                    <LockOpen className="h-3.5 w-3.5" />
                    <span>Buka QR</span>
                  </Button>
                )}

                {(jobStatus === "closed" || jobStatus === "draft") && (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={savingIntake}
                    onClick={() =>
                      void patchJobIntake({
                        status: "active",
                        intake_settings: { paused: false },
                        successMessage: `Lowongan "${job.title}" diaktifkan kembali.`,
                      })
                    }
                  >
                    <LockOpen className="h-3.5 w-3.5" />
                    <span>Aktifkan Lowongan</span>
                  </Button>
                )}

                <Button
                  variant={showFormEditor ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setShowFormEditor((v) => !v);
                    setShowScheduleEditor(false);
                  }}
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  <span>Atur Formulir QR</span>
                </Button>

                <Button
                  variant={showScheduleEditor ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setShowScheduleEditor((v) => !v);
                    setShowFormEditor(false);
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Atur Batas &amp; Kuota</span>
                </Button>
              </div>
            </div>

            {!intakeStatus.accepting && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 flex items-start gap-2 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {intakeStatus.reason === "paused"
                    ? "QR Code saat ini sedang ditutup sementara. Pelamar yang memindai QR tidak bisa mengirim CV sebelum Anda klik Buka QR."
                    : intakeStatus.reason === "deadline_passed"
                      ? `Batas tanggal penerimaan (${intakeStatus.deadlineLongLabel}) sudah lewat. Ubah atau reset tanggal agar QR dapat menerima CV lagi.`
                      : intakeStatus.reason === "quota_reached"
                        ? `Kuota maksimal (${savedIntake.max_applicants} pelamar) sudah terpenuhi. Naikkan kuota atau reset batas bila masih ingin menerima CV.`
                        : "Status lowongan saat ini tidak aktif sehingga pelamar tidak bisa mengirim CV lewat QR ini."}
                </span>
              </div>
            )}

            {showFormEditor && (
              <form
                onSubmit={handleSaveApplyForm}
                className="rounded-lg border border-zinc-200 bg-white p-4 space-y-4 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-100">
                  <div>
                    <div className="text-xs font-semibold text-zinc-900">
                      Formulir Saat Pelamar Scan QR
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Perubahan langsung berlaku pada tautan &amp; QR yang sudah
                      dibagikan tanpa perlu ganti poster.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => applyQuickPreset("drop_only")}
                    >
                      Drop CV Saja
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => applyQuickPreset("wa_and_cv")}
                    >
                      No. WA + CV
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                    Kolom Data Pelamar
                  </div>
                  <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-zinc-50/40">
                    {APPLY_FIELD_ORDER.map((fieldKey) => {
                      const meta = APPLY_FIELD_META[fieldKey];
                      const cfg = draftApplyFields[fieldKey];
                      return (
                        <div
                          key={fieldKey}
                          className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={cfg.enabled}
                              onChange={(e) =>
                                updateDraftField(fieldKey, {
                                  enabled: e.target.checked,
                                  required: e.target.checked
                                    ? cfg.required
                                    : false,
                                })
                              }
                              className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-zinc-900 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-zinc-900">
                                {meta.label}
                              </div>
                              <div className="text-[11px] text-zinc-500">
                                {meta.description}
                              </div>
                            </div>
                          </label>

                          {cfg.enabled ? (
                            <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-white p-0.5 self-start sm:self-auto shrink-0 ml-6 sm:ml-0">
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraftField(fieldKey, { required: true })
                                }
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                                  cfg.required
                                    ? "bg-zinc-900 text-white"
                                    : "text-zinc-600 hover:text-zinc-900"
                                }`}
                              >
                                Wajib
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraftField(fieldKey, { required: false })
                                }
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                                  !cfg.required
                                    ? "bg-zinc-900 text-white"
                                    : "text-zinc-600 hover:text-zinc-900"
                                }`}
                              >
                                Opsional
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-zinc-400 ml-6 sm:ml-0 shrink-0">
                              Tidak ditampilkan
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                      Pertanyaan Tambahan ({draftQuestions.length}/15)
                    </div>
                    {draftQuestions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDraftQuestions([])}
                        className="text-[11px] font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        Kosongkan semua
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] text-zinc-500">
                      Template umum (klik untuk menambah atau menghapus):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SCREENING_QUESTION_TEMPLATES.map((tpl) => {
                        const added = draftQuestions.some(
                          (q) => q.label.toLowerCase() === tpl.toLowerCase()
                        );
                        return (
                          <button
                            key={tpl}
                            type="button"
                            onClick={() => toggleTemplateQuestion(tpl)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition cursor-pointer ${
                              added
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800 font-medium"
                                : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-100"
                            }`}
                          >
                            {added ? (
                              <Check className="h-3 w-3 text-emerald-600 shrink-0" />
                            ) : (
                              <Plus className="h-3 w-3 text-zinc-500 shrink-0" />
                            )}
                            <span>{tpl}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Input
                      compact
                      value={newQuestionText}
                      onChange={(e) => setNewQuestionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomQuestionText(newQuestionText);
                        }
                      }}
                      maxLength={300}
                      placeholder="Tulis pertanyaan sendiri untuk pelamar..."
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="shrink-0"
                      disabled={!newQuestionText.trim()}
                      onClick={() => addCustomQuestionText(newQuestionText)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tambah</span>
                    </Button>
                  </div>

                  {draftQuestions.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[11px] text-zinc-500">
                      Belum ada pertanyaan tambahan. Pelamar cukup mengisi kolom
                      yang dicentang di atas lalu mengunggah file CV.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {draftQuestions.map((q, idx) => (
                        <div
                          key={q.id}
                          className="rounded-lg border border-zinc-200 bg-zinc-50/50 p-2.5 flex flex-col sm:flex-row sm:items-center gap-2"
                        >
                          <span className="font-mono-num text-[11px] font-semibold text-zinc-400 shrink-0 hidden sm:inline">
                            {idx + 1}.
                          </span>
                          <Input
                            compact
                            maxLength={300}
                            value={q.label}
                            aria-label={`Pertanyaan ${idx + 1}`}
                            onChange={(e) =>
                              setDraftQuestions((prev) =>
                                prev.map((item) =>
                                  item.id === q.id
                                    ? { ...item, label: e.target.value }
                                    : item
                                )
                              )
                            }
                          />
                          <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                            <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-white p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftQuestions((prev) =>
                                    prev.map((item) =>
                                      item.id === q.id
                                        ? { ...item, required: true }
                                        : item
                                    )
                                  )
                                }
                                className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                                  q.required
                                    ? "bg-zinc-900 text-white"
                                    : "text-zinc-600 hover:text-zinc-900"
                                }`}
                              >
                                Wajib
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftQuestions((prev) =>
                                    prev.map((item) =>
                                      item.id === q.id
                                        ? { ...item, required: false }
                                        : item
                                    )
                                  )
                                }
                                className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                                  !q.required
                                    ? "bg-zinc-900 text-white"
                                    : "text-zinc-600 hover:text-zinc-900"
                                }`}
                              >
                                Opsional
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label="Hapus pertanyaan"
                              title="Hapus pertanyaan"
                              onClick={() =>
                                setDraftQuestions((prev) =>
                                  prev.filter((item) => item.id !== q.id)
                                )
                              }
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-zinc-100">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={savingIntake}
                    onClick={() => setShowFormEditor(false)}
                  >
                    Tutup
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={savingIntake}
                  >
                    Simpan Formulir QR
                  </Button>
                </div>
              </form>
            )}

            {showScheduleEditor && (
              <form
                onSubmit={handleSaveIntakeSettings}
                className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-3 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor={`qr-closes-${job.id}`}
                      className="text-xs font-medium text-zinc-700 block"
                    >
                      Batas Tanggal Tutup Otomatis
                    </label>
                    <Input
                      id={`qr-closes-${job.id}`}
                      compact
                      type="date"
                      value={draftClosesAt}
                      onChange={(e) => setDraftClosesAt(e.target.value)}
                    />
                    <p className="text-[11px] text-zinc-500">
                      QR otomatis berhenti menerima CV setelah pukul 23:59 pada
                      tanggal ini.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`qr-quota-${job.id}`}
                      className="text-xs font-medium text-zinc-700 block"
                    >
                      Batas Kuota Pelamar
                    </label>
                    <Input
                      id={`qr-quota-${job.id}`}
                      compact
                      type="number"
                      min={0}
                      max={100000}
                      placeholder="0 = tanpa batas"
                      value={draftMaxApplicants}
                      onChange={(e) => setDraftMaxApplicants(e.target.value)}
                    />
                    <p className="text-[11px] text-zinc-500">
                      Kosongkan atau isi 0 jika tidak ada batasan jumlah CV.
                    </p>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`qr-closed-msg-${job.id}`}
                    className="text-xs font-medium text-zinc-700 block"
                  >
                    Pesan Tambahan Saat Ditutup (Opsional)
                  </label>
                  <Input
                    id={`qr-closed-msg-${job.id}`}
                    compact
                    maxLength={400}
                    value={draftClosedMessage}
                    onChange={(e) => setDraftClosedMessage(e.target.value)}
                    placeholder="Kosongkan untuk menampilkan pesan standar otomatis..."
                  />
                </div>

                <label className="flex items-start gap-2 cursor-pointer text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={draftShowOtherJobs}
                    onChange={(e) => setDraftShowOtherJobs(e.target.checked)}
                    className="mt-0.5 rounded accent-zinc-900"
                  />
                  <span>
                    Tampilkan daftar lowongan aktif lain pada halaman tutup jika
                    pelamar telat memindai QR
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-100">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={savingIntake}
                    onClick={() => void handleResetLimits()}
                  >
                    Reset Batas
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={savingIntake}
                      onClick={() => setShowScheduleEditor(false)}
                    >
                      Tutup
                    </Button>
                    <Button type="submit" variant="primary" size="sm" loading={savingIntake}>
                      Simpan Pengaturan QR
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </div>

          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-zinc-900">
              Bagikan Link &amp; QR Drop CV
            </h2>
            <p className="text-xs text-zinc-500">
              {hasOnlyPhoneField
                ? "Satu tautan acak aman dan QR Code untuk posisi ini. Pelamar diminta mengisi nomor WhatsApp aktif lalu mengunggah CV (PDF, DOCX, atau foto JPG/PNG)."
                : hasAnyFormField
                  ? "Satu tautan acak aman dan QR Code untuk posisi ini. Pelamar mengisi kolom singkat pilihan HR lalu mengunggah CV (PDF, DOCX, atau foto JPG/PNG)."
                  : "Satu tautan acak aman dan QR Code untuk posisi ini. Pelamar cukup unggah file CV (PDF, DOCX, atau foto JPG/PNG) tanpa mengisi formulir panjang."}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
            <div className="md:col-span-7 flex flex-col gap-3.5">
              <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900">
                    Tautan Drop CV
                  </span>
                  <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-medium text-zinc-600">
                    Kode Acak Aman
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Input
                    readOnly
                    value={applyUrl}
                    aria-label="URL Drop CV lamaran"
                    className="font-mono-num text-xs bg-zinc-50"
                  />
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                    <Button
                      variant="primary"
                      size="md"
                      className="w-full sm:w-auto justify-center"
                      onClick={copyApplyLink}
                    >
                      {copiedLink ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                      <span>{copiedLink ? "Tersalin" : "Salin Link"}</span>
                    </Button>
                    <Link
                      href={applyPath}
                      target="_blank"
                      className="w-full sm:w-auto"
                    >
                      <Button
                        variant="secondary"
                        size="md"
                        className="w-full sm:w-auto justify-center"
                        title="Buka Halaman"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>Buka</span>
                      </Button>
                    </Link>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Cocok dibagikan ke WhatsApp, Instagram, LinkedIn, atau bio
                  media sosial.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-800">
                      Contoh Caption Siap Pakai
                    </span>
                    <Button variant="secondary" size="sm" onClick={copyCaption}>
                      {copiedCaption ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedCaption ? "Tersalin" : "Salin Teks"}</span>
                    </Button>
                  </div>
                  <pre className="whitespace-pre-wrap text-xs text-zinc-700 font-sans leading-relaxed">
                    {sampleCaption}
                  </pre>
                </div>

                <p className="pt-2.5 border-t border-zinc-200/80 text-[11px] text-zinc-500 leading-relaxed">
                  Pelamar yang masuk melalui tautan atau QR ini otomatis
                  tercatat di{" "}
                  <strong className="text-zinc-800">{job.title}</strong> dan
                  langsung dinilai oleh mesin screening.
                </p>
              </div>
            </div>

            <div className="md:col-span-5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 flex flex-col items-center justify-between text-center gap-3.5">
              <div className="space-y-0.5 max-w-full">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                  <QrCode className="h-3.5 w-3.5 text-zinc-700" />
                  <span>QR Code Drop CV</span>
                </div>
                <div className="text-[11px] text-zinc-500 truncate max-w-full">
                  Drop CV Resmi · {job.title}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3 flex items-center justify-center shadow-2xs">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code ${job.title}`}
                    className="w-44 h-44 rounded"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-[11px] text-zinc-400">
                    Membuat QR...
                  </div>
                )}
              </div>

              <div className="w-full space-y-2">
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full justify-center"
                  disabled={!qrDataUrl}
                  loading={downloadingCard}
                  onClick={() => void handleDownloadQrCard()}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Kartu QR</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full justify-center"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadQr}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Unduh QR Polos (PNG)</span>
                </Button>
              </div>
            </div>
          </div>

          <PosterQrReplacer
            applyUrl={applyUrl}
            jobTitle={job.title}
            publicApplyCode={publicApplyCode}
          />
        </div>
      )}

      {tab === "extension" && (
        <div className="space-y-4">
          <ExtensionConnectCard showGuideLink showSettingsLink={false} />

          <details className="rounded-xl border border-zinc-200 bg-zinc-50/60 px-4 py-3 text-xs">
            <summary className="cursor-pointer font-medium text-zinc-700 flex items-center gap-2">
              <FileJson className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
              <span>Import file cadangan JSON (candidates.json)</span>
            </summary>
            <div className="mt-3 pt-3 border-t border-zinc-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">
                Unggah file <code className="font-mono-num">candidates.json</code>{" "}
                lama ke <strong>{job.title}</strong> tanpa duplikat.
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="w-32">
                  <Select
                    compact
                    aria-label="Sumber file JSON"
                    value={jsonPlatform}
                    onChange={(e) =>
                      setJsonPlatform(e.target.value as PlatformSource)
                    }
                  >
                    <option value="glints">Glints</option>
                    <option value="jobstreet">JobStreet</option>
                  </Select>
                </div>
                <label className="inline-block">
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={jsonUploading}
                    onChange={(e) => {
                      void handleJsonFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                  <span className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium cursor-pointer">
                    {jsonUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileJson className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {jsonUploading ? "Mengimpor..." : "Pilih File JSON"}
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
