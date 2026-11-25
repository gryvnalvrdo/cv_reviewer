"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  MessageCircle,
  SkipForward,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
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
  const [templateKey, setTemplateKey] =
    React.useState<WaTemplateKey>("interview");
  const [waMode, setWaMode] = React.useState<WaLaunchMode>("app");
  const [interviewDate, setInterviewDate] = React.useState("");
  const [startTime, setStartTime] = React.useState("09:00");
  const [slotInterval, setSlotInterval] = React.useState(30);
  const [locationText, setLocationText] = React.useState(
    waSettings.default_location
  );

  const [statuses, setStatuses] = React.useState<
    Record<string, QueueItemStatus>
  >({});
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [phoneDraft, setPhoneDraft] = React.useState("");
  const [messageDraft, setMessageDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const init: Record<string, QueueItemStatus> = {};
    for (const c of candidates) {
      init[c.id] = "pending";
    }
    setStatuses(init);
    setActiveIndex(0);
    setTemplateKey("interview");
    setLocationText(waSettings.default_location);
  }, [open, candidates, waSettings.default_location]);

  const activeCandidate = candidates[activeIndex] || null;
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
    for (let i = fromIndex + 1; i < candidates.length; i++) {
      if (nextMap[candidates[i].id] === "pending") {
        setActiveIndex(i);
        return;
      }
    }
    for (let i = 0; i < fromIndex; i++) {
      if (nextMap[candidates[i].id] === "pending") {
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
      if (templateKey === "reject") patchBody.talent_pool = true;

      const res = await fetch(`/api/candidates/${activeCandidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });

      if (res.ok) {
        onUpdateCandidate(activeCandidate.id, {
          phone: cleaned,
          whatsapp_invited_at: invitedAt,
          ...(targetStage ? { stage: targetStage } : {}),
          ...(templateKey === "reject" ? { talent_pool: true } : {}),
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
          "Popup diblokir browser. Izinkan popup untuk membuka tab WhatsApp otomatis.",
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
    candidates.length > 0 &&
    candidates.every((c) => statuses[c.id] !== "pending");

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      maxWidthClass="max-w-3xl"
      title={`Antrean Undang WhatsApp Massal (${candidates.length} Pelamar)`}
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
            <div className="flex flex-wrap gap-1.5">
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
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    templateKey === key
                      ? "bg-zinc-900 text-white border-zinc-900"
                      : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg bg-zinc-200/70 p-0.5 text-[11px] font-medium">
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
                  className={`px-2 py-1 rounded-md transition cursor-pointer ${
                    waMode === modeKey
                      ? "bg-white text-zinc-900 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {modeLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-600">
                Tanggal
              </label>
              <Input
                compact
                type="date"
                value={interviewDate}
                onChange={(e) => setInterviewDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-600">
                Jam Mulai ({waSettings.timezone})
              </label>
              <Input
                compact
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-600">
                Jeda Tiap Kandidat
              </label>
              <Select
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
              <label className="text-[11px] font-medium text-zinc-600">
                Lokasi / Link Meet
              </label>
              <Input
                compact
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder={waSettings.default_location}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-500">
              Daftar Antrean ({candidates.length})
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200">
              {candidates.map((c, idx) => {
                const st = statuses[c.id] || "pending";
                const slot = computeSlotTime(startTime, idx, slotInterval);
                const missingPhone = normalizePhone(c.phone || "").length < 9;
                const active = idx === activeIndex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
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

          <div className="lg:col-span-7 rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
            {activeCandidate ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-zinc-900">
                      {activeCandidate.nama}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Pelamar {activeIndex + 1} dari {candidates.length} · Slot{" "}
                      {activeSlotTime} {waSettings.timezone}
                    </div>
                  </div>
                  {allDone && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Semua antrean selesai</span>
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-600">
                    Nomor WhatsApp Kandidat
                  </label>
                  <Input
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
                  <label className="text-[11px] font-medium text-zinc-600">
                    Pratinjau Pesan (bisa disunting sebelum dikirim)
                  </label>
                  <Textarea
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
                        await navigator.clipboard.writeText(messageDraft);
                        showToast("Pesan disalin.", "success");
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
