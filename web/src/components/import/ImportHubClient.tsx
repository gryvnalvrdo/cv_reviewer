"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileJson,
  Loader2,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import { ExtensionConnectCard } from "@/components/extension/ExtensionConnectCard";
import { Button } from "@/components/ui/Button";
import { GuideDropdown } from "@/components/ui/GuideDropdown";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { JobRecord, PlatformSource } from "@/lib/types";

interface QueueItem {
  id: string;
  file: File;
  status: "waiting" | "uploading" | "done" | "error";
  message: string;
}

type ImportTab = "files" | "extension" | "link";

function resolveTab(raw?: string): ImportTab {
  if (raw === "json" || raw === "extension") return "extension";
  if (raw === "link") return "link";
  return "files";
}

export function ImportHubClient({
  jobs,
  initialJobId,
  initialTab,
}: {
  jobs: Pick<JobRecord, "id" | "slug" | "title">[];
  initialJobId?: string;
  initialTab?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tab, setTab] = React.useState<ImportTab>(() => resolveTab(initialTab));
  const [selectedJobId, setSelectedJobId] = React.useState(
    initialJobId && jobs.some((j) => j.id === initialJobId)
      ? initialJobId
      : jobs[0]?.id || ""
  );

  React.useEffect(() => {
    setTab(resolveTab(initialTab));
  }, [initialTab]);

  React.useEffect(() => {
    if (initialJobId && jobs.some((j) => j.id === initialJobId)) {
      setSelectedJobId(initialJobId);
    }
  }, [initialJobId, jobs]);
  const [sourcePlatform, setSourcePlatform] =
    React.useState<PlatformSource>("linkedin");
  const [queue, setQueue] = React.useState<QueueItem[]>([]);
  const [running, setRunning] = React.useState(false);

  const [jsonPlatform, setJsonPlatform] =
    React.useState<PlatformSource>("glints");
  const [jsonUploading, setJsonUploading] = React.useState(false);

  const [linkSource, setLinkSource] = React.useState("facebook");
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [copiedCaption, setCopiedCaption] = React.useState(false);
  const [origin, setOrigin] = React.useState("");

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const selectedJob = jobs.find((j) => j.id === selectedJobId);
  const doneCount = queue.filter((q) => q.status === "done").length;
  const errorCount = queue.filter((q) => q.status === "error").length;

  const applyUrl = selectedJob
    ? `${origin}/apply/${selectedJob.slug}?src=${encodeURIComponent(linkSource)}`
    : "";

  const sampleCaption = `Dibutuhkan posisi ${
    selectedJob?.title || "Staff"
  }. Kirim lamaran & CV resmi Anda langsung melalui formulir berikut:\n${
    applyUrl || "https://DOMAIN-WEB-ANDA/apply/lowongan?src=facebook"
  }`;

  async function uploadItems(itemsToProcess: QueueItem[]) {
    if (!selectedJobId || itemsToProcess.length === 0) return;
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
      form.append("job_id", selectedJobId);
      form.append("source_platform", sourcePlatform);

      try {
        const res = await fetch("/api/candidates/parse-cv", {
          method: "POST",
          body: form,
        });
        const data = await res.json();
        if (!res.ok) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: "error",
                    message: data.error || "Gagal memproses file",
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
                    message: `${data.candidateName} (${
                      data.merged ? "Duplikat digabungkan" : "Masuk ke lowongan"
                    }${data.usedAi ? " · AI" : ""})`,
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
      showToast(
        `${successCount} CV berhasil masuk ke ${selectedJob?.title || "lowongan"}.`,
        "success"
      );
    } else {
      showToast("Upload selesai namun ada file yang gagal diproses.", "error");
    }
  }

  function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    if (!selectedJobId) {
      showToast("Pilih lowongan tujuan terlebih dahulu.", "error");
      return;
    }
    const availableSlots = Math.max(0, 50 - queue.length);
    const incoming = Array.from(fileList).slice(0, availableSlots);
    if (incoming.length === 0) {
      showToast("Antrean maksimal 50 file. Bersihkan daftar terlebih dahulu.", "info");
      return;
    }

    const next: QueueItem[] = incoming.map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      status: "waiting",
      message: "Menunggu antrean",
    }));

    setQueue((prev) => [...prev, ...next]);
    void uploadItems(next);
  }

  function retryFailed() {
    const failed = queue.filter((q) => q.status === "error");
    if (failed.length > 0 && !running) {
      void uploadItems(failed);
    }
  }

  async function handleJsonFile(file: File | undefined) {
    if (!file || !selectedJobId) return;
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
          job_id: selectedJobId,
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
    if (!applyUrl) return;
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopiedLink(true);
      showToast("Link formulir lamaran disalin ke clipboard.", "success");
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

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
            Tambah Pelamar
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Masukkan pelamar ke lowongan pilihan Anda melalui file CV, ekstensi
            Glints/JobStreet, atau Link Form publik.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto shrink-0">
          <div className="w-full sm:min-w-[210px] sm:w-auto">
            <Select
              compact
              aria-label="Lowongan tujuan"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  Tujuan: {j.title}
                </option>
              ))}
            </Select>
          </div>
          {selectedJob ? (
            <Link href={`/jobs/${selectedJob.slug}`} className="w-full sm:w-auto">
              <Button variant="secondary" size="sm" className="w-full sm:w-auto">
                <span>Lihat Pelamar</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          ) : null}
        </div>
      </div>

      <div className="border-b border-zinc-200 grid grid-cols-3 sm:flex gap-1">
        {(
          [
            ["files", "Upload CV", "Upload PDF / DOCX"],
            ["extension", "Glints / JobSt", "Glints & JobStreet"],
            ["link", "Link Form", "Link Form Medsos"],
          ] as const
        ).map(([key, mobileLabel, desktopLabel]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-1.5 sm:px-3.5 py-2.5 text-[11px] sm:text-xs text-center transition cursor-pointer border-b-2 -mb-px whitespace-nowrap ${
              tab === key
                ? "border-zinc-900 text-zinc-950 font-semibold"
                : "border-transparent text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <span className="sm:hidden">{mobileLabel}</span>
            <span className="hidden sm:inline">{desktopLabel}</span>
          </button>
        ))}
      </div>

      {tab === "files" && (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-zinc-600">
              File CV yang ditarik langsung diproses dan masuk ke{" "}
              <strong className="text-zinc-900">
                {selectedJob?.title || "lowongan terpilih"}
              </strong>
              .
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
            className="block rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-500 hover:bg-zinc-100/60 transition p-6 sm:p-10 text-center cursor-pointer"
          >
            <Upload className="h-8 w-8 mx-auto text-zinc-700 mb-2" />
            <div className="text-sm font-semibold text-zinc-900">
              Tarik &amp; lepas file CV (PDF / DOCX) ke sini untuk langsung
              disimpan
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
                    ? `Sedang memproses ke ${selectedJob?.title || "lowongan"}...`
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

              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white max-h-80 overflow-y-auto custom-scroll">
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

              {doneCount > 0 && selectedJob && !running && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-emerald-900">
                    {doneCount} CV siap direview di lowongan{" "}
                    <strong>{selectedJob.title}</strong>.
                  </span>
                  <Link href={`/jobs/${selectedJob.slug}`}>
                    <Button variant="primary" size="sm">
                      <span>Buka {selectedJob.title}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          )}

          <GuideDropdown title="Panduan Upload CV PDF / DOCX">
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>
                Pilih <strong>Lowongan Tujuan</strong> di pojok kanan atas dan{" "}
                <strong>Asal CV</strong> (LinkedIn DM, Facebook Messenger,
                WhatsApp, Email, atau Upload Manual).
              </li>
              <li>
                Seret hingga 50 file PDF/DOCX sekaligus. Sistem membaca bagian
                Summary, Education, Experience, dan Skills baik bahasa
                Indonesia maupun Inggris.
              </li>
              <li>
                Pelamar dengan email atau nomor telepon yang sama otomatis
                digabungkan agar tidak ganda di dalam lowongan.
              </li>
            </ol>
          </GuideDropdown>
        </div>
      )}

      {tab === "extension" && (
        <div className="space-y-4">
          <ExtensionConnectCard showGuideLink showSettingsLink={false} />

          <div className="rounded-xl border border-zinc-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
                <FileJson className="h-4 w-4 text-zinc-700" />
                <span>Import File Cadangan JSON</span>
              </div>
              <p className="text-xs text-zinc-500">
                Punya file <code className="font-mono-num">candidates.json</code>{" "}
                hasil scraping lama? Unggah ke{" "}
                <strong>{selectedJob?.title || "lowongan terpilih"}</strong>{" "}
                tanpa duplikat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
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
        </div>
      )}

      {tab === "link" && (
        <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-zinc-900">
              Bagikan Link Formulir Lamaran Publik
            </h2>
            <p className="text-xs text-zinc-500">
              Pelamar dari Facebook, LinkedIn, atau WhatsApp akan membuka link
              ini, mengisi biodata + pertanyaan screening di web ini, lalu
              mengunggah CV PDF mereka sendiri.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["facebook", "Facebook"],
                ["linkedin", "LinkedIn"],
                ["whatsapp", "WhatsApp"],
                ["apply_link", "Umum"],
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
              aria-label="URL formulir lamaran"
              className="font-mono-num text-xs bg-zinc-50"
            />
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
              <Button
                variant="primary"
                size="md"
                onClick={copyApplyLink}
                disabled={!selectedJob}
              >
                {copiedLink ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copiedLink ? "Tersalin" : "Salin Link"}</span>
              </Button>
              {selectedJob ? (
                <Link href={`/apply/${selectedJob.slug}`} target="_blank">
                  <Button variant="secondary" size="md" title="Buka Form">
                    <ExternalLink className="h-4 w-4" />
                    <span>Buka</span>
                  </Button>
                </Link>
              ) : null}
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

          <GuideDropdown title="Panduan Link Form vs CV lewat DM / Chat">
            <div className="space-y-2">
              <p>
                <strong>Opsi A (Paling Rapi):</strong> Tempel link formulir di
                postingan Facebook, LinkedIn, atau broadcast WhatsApp. Pelamar
                mengisi biodata, menjawab pertanyaan screening, dan mengunggah
                CV PDF sendiri langsung ke lowongan{" "}
                <strong>{selectedJob?.title || "tujuan"}</strong>.
              </p>
              <p>
                <strong>Opsi B (CV via DM / Chat):</strong> Jika pelamar
                terlanjur mengirim file CV melalui Messenger, LinkedIn DM, atau
                WhatsApp, unduh filenya lalu seret ke tab{" "}
                <strong>Upload PDF / DOCX</strong> di halaman ini.
              </p>
            </div>
          </GuideDropdown>
        </div>
      )}
    </div>
  );
}
