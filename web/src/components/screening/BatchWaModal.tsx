"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  MessageCircle,
  SkipForward,
} from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { formatInterviewScheduleNote } from "@/lib/interview-schedule";
import { normalizePhone } from "@/lib/normalize";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";
import {
  buildWhatsAppUrl,
  DEFAULT_WA_SETTINGS,
  renderWaTemplate,
  type WaLaunchMode,
  type WaTemplateKey,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

type QueueItemStatus = "pending" | "sent" | "skipped";

function computeSlotTime(
  baseTime: string,
  index: number,
  intervalMinutes: number
): string {
  const m = baseTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return baseTime || "10:00";
  const baseMinutes = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  const total = (baseMinutes + index * intervalMinutes) % (24 * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function BatchWaModal({
  open,
  onClose,
  candidates,
  jobTitle,
  waSettings = DEFAULT_WA_SETTINGS,
  onUpdateCandidate,
}: {
  open: boolean;
  onClose: () => void;
  candidates: ScoredCandidate[];
  jobTitle: string;
  waSettings?: WorkspaceWaSettings;
  onUpdateCandidate: (
    id: string,
    patch: {
      stage?: CandidateStage;
      phone?: string;
      talent_pool?: boolean;
      whatsapp_invited_at?: string;
    }
  ) => void;
}) {
  const { showToast } = useToast();
  const defaultStartTime = waSettings.default_interview_time || "10:00";
  const [templateKey, setTemplateKey] =
    React.useState<WaTemplateKey>("interview");
  const [waMode, setWaMode] = React.useState<WaLaunchMode>("app");
  const [interviewDate, setInterviewDate] = React.useState("");
  const [startTime, setStartTime] = React.useState(defaultStartTime);
  const [slotInterval, setSlotInterval] = React.useState(30);
  const [locationText, setLocationText] = React.useState(
    waSettings.default_location
  );

  const wasOpenRef = React.useRef(false);
  const [queueCandidates, setQueueCandidates] = React.useState<ScoredCandidate[]>(
    []
  );
  const [addToPoolOnReject, setAddToPoolOnReject] = React.useState(false);

  const [statuses, setStatuses] = React.useState<
    Record<string, QueueItemStatus>
  >({});
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [phoneDraft, setPhoneDraft] = React.useState("");
  const [messageDraft, setMessageDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [queueOpen, setQueueOpen] = React.useState(false);
  const [fallbackWa, setFallbackWa] = React.useState<{
    name: string;
    url: string;
  } | null>(null);

  React.useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    const snapshot = [...candidates];
    setQueueCandidates(snapshot);
    const init: Record<string, QueueItemStatus> = {};
    for (const c of snapshot) {
      init[c.id] = "pending";
    }
    setStatuses(init);
    setActiveIndex(0);
    setTemplateKey("interview");
    setStartTime(defaultStartTime);
    setLocationText(waSettings.default_location);
    setAddToPoolOnReject(false);
    setQueueOpen(false);
    setFallbackWa(null);
  }, [open, candidates, waSettings.default_location, defaultStartTime]);

  const activeCandidate = queueCandidates[activeIndex] || null;
  const activeSlotTime = React.useMemo(
    () => computeSlotTime(startTime, activeIndex, slotInterval),
    [startTime, activeIndex, slotInterval]
  );

  React.useEffect(() => {
    if (!open || !activeCandidate) return;
    setPhoneDraft(activeCandidate.phone || "");
    setMessageDraft(
      renderWaTemplate(waSettings, templateKey, {
        nama: activeCandidate.nama,
        posisi: jobTitle,
        dateStr: interviewDate,
        timeStr: activeSlotTime,
        locationStr: locationText,
      })
    );
  }, [
    open,
    activeCandidate,
    templateKey,
    interviewDate,
    activeSlotTime,
    locationText,
    jobTitle,
    waSettings,
  ]);

  const sentCount = Object.values(statuses).filter((s) => s === "sent").length;
  const skippedCount = Object.values(statuses).filter(
    (s) => s === "skipped"
  ).length;

  function moveToNextPending(
    fromIndex: number,
    nextMap: Record<string, QueueItemStatus>
  ) {
    for (let i = fromIndex + 1; i < queueCandidates.length; i++) {
      if (nextMap[queueCandidates[i].id] === "pending") {
        setActiveIndex(i);
        return;
      }
    }
    for (let i = 0; i < fromIndex; i++) {
      if (nextMap[queueCandidates[i].id] === "pending") {
        setActiveIndex(i);
        return;
      }
    }
  }

  async function handleSendCurrent() {
    if (!activeCandidate) return;
    const cleaned = normalizePhone(phoneDraft || activeCandidate.phone);
    if (cleaned.length < 9) {
      showToast(
        "Isi nomor WhatsApp pelamar ini dulu atau klik Lewati.",
        "error"
      );
      return;
    }

    const waUrl = buildWhatsAppUrl(cleaned, messageDraft, waMode);
    const popup = window.open(waUrl, "_blank");
    if (popup) {
      popup.opener = null;
      setFallbackWa(null);
    } else {
      setFallbackWa({ name: activeCandidate.nama, url: waUrl });
    }

    setBusy(true);
    try {
      const invitedAt = new Date().toISOString();
      const targetStage: CandidateStage | undefined =
        templateKey === "interview" || templateKey === "test"
          ? "interview"
          : templateKey === "reject"
            ? "rejected"
            : undefined;
      const patchBody: Record<string, unknown> = {
        phone: cleaned,
        whatsapp_invited_at: invitedAt,
      };
      if (targetStage) patchBody.stage = targetStage;
      if (templateKey === "reject" && addToPoolOnReject) {
        patchBody.talent_pool = true;
      }

      const res = await fetch(`/api/candidates/${activeCandidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });

      if (res.ok) {
        setQueueCandidates((prev) =>
          prev.map((item) =>
            item.id === activeCandidate.id
              ? {
                  ...item,
                  phone: cleaned,
                  whatsapp_invited_at: invitedAt,
                  ...(targetStage ? { stage: targetStage } : {}),
                  ...(templateKey === "reject" && addToPoolOnReject
                    ? { talent_pool: true }
                    : {}),
                }
              : item
          )
        );
        onUpdateCandidate(activeCandidate.id, {
          phone: cleaned,
          whatsapp_invited_at: invitedAt,
          ...(targetStage ? { stage: targetStage } : {}),
          ...(templateKey === "reject" && addToPoolOnReject
            ? { talent_pool: true }
            : {}),
        });
      }

      if (
        interviewDate &&
        (templateKey === "interview" || templateKey === "test")
      ) {
        const noteText = formatInterviewScheduleNote(
          interviewDate,
          activeSlotTime,
          locationText
        );
        await fetch(`/api/candidates/${activeCandidate.id}/notes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: noteText }),
        }).catch(() => null);
      }

      const nextMap: Record<string, QueueItemStatus> = {
        ...statuses,
        [activeCandidate.id]: "sent",
      };
      setStatuses(nextMap);

      if (!popup) {
        showToast(
          "Popup diblokir browser. Klik tombol Buka WhatsApp Manual di dalam panel.",
          "info"
        );
      } else {
        showToast(
          `WhatsApp dibuka untuk ${activeCandidate.nama}.`,
          "success"
        );
      }
      moveToNextPending(activeIndex, nextMap);
    } finally {
      setBusy(false);
    }
  }

  function handleSkipCurrent() {
    if (!activeCandidate) return;
    const nextMap: Record<string, QueueItemStatus> = {
      ...statuses,
      [activeCandidate.id]: "skipped",
    };
    setStatuses(nextMap);
    moveToNextPending(activeIndex, nextMap);
  }

  const allDone =
    queueCandidates.length > 0 &&
    queueCandidates.every((c) => statuses[c.id] !== "pending");

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      maxWidthClass="max-w-3xl"
      title={`Antrean Undang WhatsApp Massal (${queueCandidates.length} Pelamar)`}
      subtitle={`Kirim pesan satu per satu secara aman tanpa bot · Progres: ${sentCount} terkirim, ${skippedCount} dilewati`}
      footer={
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-2 sm:inline-flex rounded-lg bg-zinc-200/70 p-0.5 text-[11px] font-medium gap-0.5 w-full sm:w-auto">
              {(
                [
                  ["interview", "Undangan Interview"],
                  ["test", "Tes Praktik"],
                  ["reminder", "Pengingat Jadwal"],
                  ["reject", "Belum Lolos"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTemplateKey(key)}
                  className={cn(
                    "px-2.5 py-1.5 sm:py-1 rounded-md transition cursor-pointer text-center",
                    templateKey === key
                      ? "bg-white text-zinc-900 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:inline-flex rounded-lg bg-zinc-200/70 p-0.5 text-[11px] font-medium w-full sm:w-auto">
              {(
                [
                  ["app", "Aplikasi WA / HP"],
                  ["web", "WhatsApp Web"],
                ] as const
              ).map(([modeKey, modeLabel]) => (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => setWaMode(modeKey)}
                  className={cn(
                    "px-2 py-1.5 sm:py-1 rounded-md transition cursor-pointer text-center",
                    waMode === modeKey
                      ? "bg-white text-zinc-900 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  {modeLabel}
                </button>
              ))}
            </div>
          </div>

          {templateKey === "reject" ? (
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={addToPoolOnReject}
                onChange={(e) => setAddToPoolOnReject(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 cursor-pointer"
              />
              <span>
                Simpan juga ke Talent Pool sebagai cadangan untuk lowongan lain
              </span>
            </label>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="batch-wa-date"
                  className="text-[11px] font-medium text-zinc-600"
                >
                  Tanggal
                </label>
                <Input
                  id="batch-wa-date"
                  compact
                  type="date"
                  value={interviewDate}
                  onChange={(e) => setInterviewDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="batch-wa-time"
                  className="text-[11px] font-medium text-zinc-600"
                >
                  Jam Mulai ({waSettings.timezone})
                </label>
                <Input
                  id="batch-wa-time"
                  compact
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="batch-wa-interval"
                  className="text-[11px] font-medium text-zinc-600"
                >
                  Jeda Tiap Kandidat
                </label>
                <Select
                  id="batch-wa-interval"
                  compact
                  value={String(slotInterval)}
                  onChange={(e) => setSlotInterval(Number(e.target.value))}
                >
                  <option value="0">Jam yang sama</option>
                  <option value="15">Geser +15 menit</option>
                  <option value="30">Geser +30 menit</option>
                  <option value="45">Geser +45 menit</option>
                  <option value="60">Geser +60 menit</option>
                </Select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="batch-wa-location"
                  className="text-[11px] font-medium text-zinc-600"
                >
                  Lokasi / Link Meet
                </label>
                <Input
                  id="batch-wa-location"
                  compact
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  placeholder={waSettings.default_location}
                />
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="order-2 lg:order-1 lg:col-span-5 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setQueueOpen((v) => !v)}
              className="lg:hidden w-full px-3.5 py-2.5 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between text-[11px] font-semibold uppercase text-zinc-600 cursor-pointer"
            >
              <span>
                Daftar Antrean ({queueCandidates.length}) · {sentCount} terkirim
              </span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-150",
                  queueOpen && "rotate-180"
                )}
              />
            </button>
            <div className="hidden lg:block px-3.5 py-2.5 border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500">
              Daftar Antrean ({queueCandidates.length})
            </div>
            <div
              className={cn(
                "max-h-60 lg:max-h-72 overflow-y-auto divide-y divide-zinc-200",
                !queueOpen && "hidden lg:block"
              )}
            >
              {queueCandidates.map((c, idx) => {
                const st = statuses[c.id] || "pending";
                const slot = computeSlotTime(startTime, idx, slotInterval);
                const missingPhone = normalizePhone(c.phone || "").length < 9;
                const active = idx === activeIndex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setQueueOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                      active ? "bg-zinc-100" : "hover:bg-zinc-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 truncate">
                        {idx + 1}. {c.nama}
                      </div>
                      <div className="text-[11px] text-zinc-500 flex items-center gap-1.5">
                        <span className="font-mono-num">
                          {slot} {waSettings.timezone}
                        </span>
                        {missingPhone ? (
                          <span className="text-amber-700 font-medium">
                            · No. WA kosong
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                        st === "sent"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : st === "skipped"
                            ? "bg-zinc-100 text-zinc-500 border-zinc-200"
                            : "bg-white text-zinc-700 border-zinc-200"
                      }`}
                    >
                      {st === "sent"
                        ? "Terkirim"
                        : st === "skipped"
                          ? "Dilewati"
                          : "Menunggu"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="order-1 lg:order-2 lg:col-span-7 rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
            {activeCandidate ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-zinc-900">
                      {activeCandidate.nama}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Pelamar {activeIndex + 1} dari {queueCandidates.length}
                      {templateKey !== "reject"
                        ? ` · Slot ${activeSlotTime} ${waSettings.timezone}`
                        : ""}
                    </div>
                  </div>
                  {allDone && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Semua antrean selesai</span>
                    </span>
                  )}
                </div>

                {fallbackWa ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-amber-900">
                      Popup diblokir untuk {fallbackWa.name}.
                    </span>
                    <a
                      href={fallbackWa.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setFallbackWa(null)}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka WhatsApp Sekarang</span>
                    </a>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <label
                    htmlFor="batch-wa-phone"
                    className="text-[11px] font-medium text-zinc-600"
                  >
                    Nomor WhatsApp Kandidat
                  </label>
                  <Input
                    id="batch-wa-phone"
                    compact
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    placeholder="Isi 0812xxxxxxxx bila masih kosong"
                  />
                  {normalizePhone(phoneDraft).length < 9 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Nomor WhatsApp belum tercatat. Isi manual di atas atau
                        klik Lewati.
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="batch-wa-message"
                    className="text-[11px] font-medium text-zinc-600"
                  >
                    Pratinjau Pesan (bisa disunting sebelum dikirim)
                  </label>
                  <Textarea
                    id="batch-wa-message"
                    rows={4}
                    value={messageDraft}
                    onChange={(e) => setMessageDraft(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!messageDraft.trim()}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(messageDraft);
                          showToast("Pesan disalin.", "success");
                        } catch {
                          showToast("Gagal menyalin pesan ke clipboard.", "error");
                        }
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={handleSkipCurrent}
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>Lewati</span>
                    </Button>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy}
                    onClick={handleSendCurrent}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Buka WA &amp; Lanjut</span>
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
}
