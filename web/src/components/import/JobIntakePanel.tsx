"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Link2,
  Loader2,
  Puzzle,
  QrCode,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import QRCode from "qrcode";
import { ExtensionConnectCard } from "@/components/extension/ExtensionConnectCard";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { buildPublicApplyPath } from "@/lib/apply-link";
import { renderLabeledQrCardDataUrl } from "@/lib/poster-qr";
import type { JobRecord, PlatformSource } from "@/lib/types";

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
  if (raw === "json" || raw === "extension") return "extension";
  if (raw === "link") return "link";
  return "files";
}

export function JobIntakePanel({
  job,
  initialTab,
  onCandidatesAdded,
  showOpenJobCta = false,
}: {
  job: Pick<JobRecord, "id" | "slug" | "title" | "public_apply_code">;
  initialTab?: string;
  onCandidatesAdded?: () => void;
  showOpenJobCta?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tab, setTab] = React.useState<IntakeTab>(() =>
    resolveIntakeTab(initialTab)
  );
  const [sourcePlatform, setSourcePlatform] =
    React.useState<PlatformSource>("linkedin");
  const [queue, setQueue] = React.useState<QueueItem[]>([]);
  const [running, setRunning] = React.useState(false);

  const [jsonPlatform, setJsonPlatform] =
    React.useState<PlatformSource>("glints");
  const [jsonUploading, setJsonUploading] = React.useState(false);

  const [linkSource, setLinkSource] = React.useState("apply_link");
  const [qrDataUrl, setQrDataUrl] = React.useState("");
  const [downloadingCard, setDownloadingCard] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [copiedCaption, setCopiedCaption] = React.useState(false);
  const [origin, setOrigin] = React.useState("");

  React.useEffect(() => {
    setTab(resolveIntakeTab(initialTab));
  }, [initialTab]);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const doneCount = queue.filter((q) => q.status === "done").length;
  const errorCount = queue.filter((q) => q.status === "error").length;

  const publicApplyCode = job.public_apply_code || "";
  const applyPath = buildPublicApplyPath(publicApplyCode, linkSource);
  const applyUrl = origin ? `${origin}${applyPath}` : applyPath;

  const sampleCaption = `Dibutuhkan posisi ${job.title}. Cukup unggah CV (PDF/DOCX) Anda langsung melalui tautan berikut:\n${applyUrl}`;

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
      form.append("source_platform", sourcePlatform);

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
    const srcSuffix = linkSource !== "apply_link" ? `-${linkSource}` : "";
    a.download = `qr-lamaran-${publicApplyCode || "cv"}${srcSuffix}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("QR Code polos berhasil diunduh.", "success");
  }

  async function handleDownloadQrCard() {
    if (!applyUrl.startsWith("http")) return;
    setDownloadingCard(true);
    try {
      const sourceLabel =
        linkSource === "linkedin"
          ? "LinkedIn"
          : linkSource === "facebook"
            ? "Facebook"
            : linkSource === "whatsapp"
              ? "WhatsApp"
              : undefined;
      const dataUrl = await renderLabeledQrCardDataUrl({
        applyUrl,
        jobTitle: job.title,
        sourceLabel,
        companyName: "MegaPonsel",
      });
      if (!dataUrl) {
        showToast("Gagal membuat Kartu QR.", "error");
        return;
      }
      const a = document.createElement("a");
      a.href = dataUrl;
      const srcSuffix = linkSource !== "apply_link" ? `-${linkSource}` : "";
      a.download = `kartu-qr-${publicApplyCode || "cv"}${srcSuffix}.png`;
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

  return (
    <div className="space-y-4">
      <div className="border-b border-zinc-200 grid grid-cols-3 sm:flex gap-1">
        {(
          [
            ["files", "Upload CV", "Upload PDF / DOCX", Upload],
            ["link", "Link & QR", "Link & QR Drop CV", Link2],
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-zinc-600">
              File CV yang diunggah otomatis masuk ke{" "}
              <strong className="text-zinc-900">{job.title}</strong>.
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[220px]">
              <span className="text-xs font-medium text-zinc-500 shrink-0">
                Asal CV:
              </span>
              <Select
                compact
                aria-label="Asal sumber pelamar"
                value={sourcePlatform}
                onChange={(e) =>
                  setSourcePlatform(e.target.value as PlatformSource)
                }
              >
                <option value="linkedin">LinkedIn DM</option>
                <option value="facebook">Facebook Messenger</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email HR</option>
                <option value="manual_upload">Upload Manual</option>
              </Select>
            </div>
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
              Tarik &amp; lepas file CV (PDF / DOCX) ke sini
            </div>
            <div className="text-xs text-zinc-500 mt-1">
              atau klik untuk memilih hingga 50 file sekaligus (maks. 10 MB per
              file)
            </div>
            <input
              type="file"
              multiple
              disabled={running}
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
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
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-zinc-900">
              Bagikan Link &amp; QR Drop CV (Tautan Acak Aman)
            </h2>
            <p className="text-xs text-zinc-500">
              URL memakai kode acak tanpa nama lowongan agar pelamar hanya bisa
              mengirim CV tanpa menebak posisi lain. Tautan pada tombol Salin
              Link, daftar Lowongan, dan QR Code kini selalu konsisten dan cukup
              unggah CV (PDF atau DOCX) saja.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-8 space-y-3.5">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["apply_link", "Umum"],
                    ["linkedin", "LinkedIn"],
                    ["facebook", "Facebook"],
                    ["whatsapp", "WhatsApp"],
                  ] as const
                ).map(([srcKey, srcLabel]) => (
                  <button
                    key={srcKey}
                    type="button"
                    onClick={() => setLinkSource(srcKey)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                      linkSource === srcKey
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                    }`}
                  >
                    Sumber: {srcLabel}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Input
                  readOnly
                  value={applyUrl}
                  aria-label="URL Drop CV lamaran"
                  className="font-mono-num text-xs bg-zinc-50"
                />
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                  <Button variant="primary" size="md" onClick={copyApplyLink}>
                    {copiedLink ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span>{copiedLink ? "Tersalin" : "Salin Link"}</span>
                  </Button>
                  <Link href={applyPath} target="_blank">
                    <Button variant="secondary" size="md" title="Buka Halaman">
                      <ExternalLink className="h-4 w-4" />
                      <span>Buka</span>
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-2">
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
                    <span>Salin Teks</span>
                  </Button>
                </div>
                <pre className="whitespace-pre-wrap text-xs text-zinc-700 font-sans">
                  {sampleCaption}
                </pre>
              </div>
            </div>

            <div className="md:col-span-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 flex flex-col items-center text-center gap-3">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                  <QrCode className="h-3.5 w-3.5 text-zinc-700" />
                  <span>QR Code Drop CV</span>
                </div>
                <div className="text-[11px] text-zinc-500">
                  {linkSource === "linkedin"
                    ? "LinkedIn"
                    : linkSource === "facebook"
                      ? "Facebook"
                      : linkSource === "whatsapp"
                        ? "WhatsApp"
                        : "Umum"}{" "}
                  · Drop CV
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-2.5 flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code ${job.title}`}
                    className="w-40 h-40 rounded"
                  />
                ) : (
                  <div className="w-40 h-40 flex items-center justify-center text-[11px] text-zinc-400">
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
            linkSource={linkSource}
          />

          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Pelamar yang masuk melalui tautan atau QR ini otomatis tercatat di{" "}
            <strong className="text-zinc-800">{job.title}</strong> lengkap
            dengan sumbernya dan langsung dinilai oleh mesin screening.
          </p>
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
