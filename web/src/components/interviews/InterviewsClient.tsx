"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Download,
  MapPin,
  MessageCircle,
  Pencil,
  XCircle,
} from "lucide-react";
import { PlatformBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { APP_BRAND } from "@/lib/app-config";
import { cn } from "@/lib/cn";
import { isExternalJobPortal } from "@/lib/constants";
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  formatInterviewCancelledNote,
  formatInterviewConfirmationNote,
  formatInterviewScheduleNote,
  type InterviewConfirmationStatus,
} from "@/lib/interview-schedule";
import { normalizePhone } from "@/lib/normalize";
import type { PlatformSource } from "@/lib/types";
import {
  buildWhatsAppUrl,
  DEFAULT_WA_SETTINGS,
  renderWaTemplate,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

export interface ScheduledInterviewItem {
  id: string;
  candidateId: string;
  candidateName: string;
  phone: string;
  email: string;
  sourcePlatform: PlatformSource;
  jobId: string;
  jobTitle: string;
  jobSlug: string;
  date: string;
  time: string;
  location: string;
  slotKey: string;
  whatsappInvitedAt: string | null;
  confirmationStatus?: InterviewConfirmationStatus;
}

export interface UnscheduledInterviewCandidate {
  id: string;
  nama: string;
  phone: string;
  email: string;
  sourcePlatform: PlatformSource;
  jobId: string;
  jobTitle: string;
  jobSlug: string;
  whatsappInvitedAt: string | null;
}

interface ScheduleTarget {
  candidateId: string;
  candidateName: string;
  phone: string;
  email: string;
  sourcePlatform: PlatformSource;
  jobId: string;
  jobTitle: string;
  jobSlug: string;
  whatsappInvitedAt: string | null;
}

function downloadIcsFile(
  item: ScheduledInterviewItem,
  waSettings: WorkspaceWaSettings
) {
  const ics = buildIcsContent({
    candidateName: item.candidateName,
    jobTitle: item.jobTitle,
    date: item.date,
    time: item.time,
    location: item.location,
    phone: item.phone,
    email: item.email,
    timezone: waSettings.timezone,
    durationMinutes: waSettings.default_interview_duration_minutes,
    appName: waSettings.app_name,
    calendarDomain: APP_BRAND.calendarDomain,
  });
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `interview-${item.candidateName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}-${item.date}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatReadableDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getTomorrowYmd(): string {
  const next = new Date(Date.now() + 86_400_000);
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, "0");
  const d = String(next.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function InterviewsClient({
  scheduled,
  unscheduled,
  waSettings = DEFAULT_WA_SETTINGS,
}: {
  scheduled: ScheduledInterviewItem[];
  unscheduled: UnscheduledInterviewCandidate[];
  waSettings?: WorkspaceWaSettings;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [scheduledList, setScheduledList] =
    React.useState<ScheduledInterviewItem[]>(scheduled);
  const [unscheduledList, setUnscheduledList] =
    React.useState<UnscheduledInterviewCandidate[]>(unscheduled);
  const [showPast, setShowPast] = React.useState(false);

  const defaultTime = waSettings.default_interview_time || "10:00";
  const [scheduleTarget, setScheduleTarget] =
    React.useState<ScheduleTarget | null>(null);
  const [schedDate, setSchedDate] = React.useState("");
  const [schedTime, setSchedTime] = React.useState(defaultTime);
  const [schedLocation, setSchedLocation] = React.useState(
    waSettings.default_location
  );
  const [savingSched, setSavingSched] = React.useState(false);

  const [cancelTarget, setCancelTarget] =
    React.useState<ScheduledInterviewItem | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [cancelMode, setCancelMode] = React.useState<
    "keep_interview" | "revert_shortlist"
  >("revert_shortlist");
  const [cancellingSched, setCancellingSched] = React.useState(false);
  const [updatingConfirmId, setUpdatingConfirmId] = React.useState<string | null>(
    null
  );
  const [batchReminderOpen, setBatchReminderOpen] = React.useState(false);
  const [remindedIds, setRemindedIds] = React.useState<Set<string>>(
    () => new Set()
  );

  React.useEffect(() => {
    setScheduledList(scheduled);
  }, [scheduled]);

  React.useEffect(() => {
    setUnscheduledList(unscheduled);
  }, [unscheduled]);

  const today = React.useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const conflictKeys = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of scheduledList) {
      if (s.date >= today) {
        counts.set(s.slotKey, (counts.get(s.slotKey) || 0) + 1);
      }
    }
    const conflicted = new Set<string>();
    for (const [k, count] of counts.entries()) {
      if (count > 1) conflicted.add(k);
    }
    return conflicted;
  }, [scheduledList, today]);

  const upcoming = React.useMemo(
    () =>
      scheduledList
        .filter((s) => s.date >= today)
        .sort((a, b) => a.slotKey.localeCompare(b.slotKey)),
    [scheduledList, today]
  );

  const tomorrow = React.useMemo(() => getTomorrowYmd(), []);
  const tomorrowItems = React.useMemo(
    () => upcoming.filter((s) => s.date === tomorrow),
    [upcoming, tomorrow]
  );

  const past = React.useMemo(
    () =>
      scheduledList
        .filter((s) => s.date < today)
        .sort((a, b) => b.slotKey.localeCompare(a.slotKey)),
    [scheduledList, today]
  );

  const conflictingWithDraft = React.useMemo(() => {
    if (!scheduleTarget || !schedDate || !schedTime) return [];
    const draftKey = `${schedDate}|${schedTime}`;
    return scheduledList.filter(
      (s) =>
        s.candidateId !== scheduleTarget.candidateId &&
        s.slotKey === draftKey
    );
  }, [scheduleTarget, schedDate, schedTime, scheduledList]);

  function openScheduleModal(
    target: ScheduleTarget,
    existing?: { date: string; time: string; location: string }
  ) {
    setScheduleTarget(target);
    setSchedDate(existing?.date || getTomorrowYmd());
    setSchedTime(existing?.time || defaultTime);
    setSchedLocation(existing?.location || waSettings.default_location);
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!scheduleTarget || !schedDate || !schedTime) {
      showToast("Isi tanggal dan jam interview terlebih dahulu.", "error");
      return;
    }

    setSavingSched(true);
    try {
      const noteText = formatInterviewScheduleNote(
        schedDate,
        schedTime,
        schedLocation
      );
      const res = await fetch(
        `/api/candidates/${scheduleTarget.candidateId}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: noteText }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.note) {
        showToast(data.error || "Gagal menyimpan jadwal interview.", "error");
        return;
      }

      const nextItem: ScheduledInterviewItem = {
        id: String(data.note.id),
        candidateId: scheduleTarget.candidateId,
        candidateName: scheduleTarget.candidateName,
        phone: scheduleTarget.phone,
        email: scheduleTarget.email,
        sourcePlatform: scheduleTarget.sourcePlatform,
        jobId: scheduleTarget.jobId,
        jobTitle: scheduleTarget.jobTitle,
        jobSlug: scheduleTarget.jobSlug,
        date: schedDate,
        time: schedTime,
        location: schedLocation.trim() || "Google Meet / Kantor",
        slotKey: `${schedDate}|${schedTime}`,
        whatsappInvitedAt: scheduleTarget.whatsappInvitedAt,
      };

      setScheduledList((prev) => [
        nextItem,
        ...prev.filter((s) => s.candidateId !== scheduleTarget.candidateId),
      ]);
      setUnscheduledList((prev) =>
        prev.filter((c) => c.id !== scheduleTarget.candidateId)
      );
      showToast(
        `Jadwal interview ${scheduleTarget.candidateName} berhasil disimpan.`,
        "success"
      );
      setScheduleTarget(null);
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingSched(false);
    }
  }

  async function handleConfirmCancelSchedule() {
    if (!cancelTarget) return;
    setCancellingSched(true);
    try {
      const noteText = formatInterviewCancelledNote(cancelReason);
      const res = await fetch(
        `/api/candidates/${cancelTarget.candidateId}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: noteText }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(
          data.error || "Gagal membatalkan jadwal interview.",
          "error"
        );
        return;
      }

      if (cancelMode === "revert_shortlist") {
        const patchRes = await fetch(
          `/api/candidates/${cancelTarget.candidateId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stage: "shortlisted", shortlisted: true }),
          }
        );
        if (!patchRes.ok) {
          showToast(
            "Jadwal dibatalkan, namun gagal mengembalikan ke tahap Shortlist.",
            "error"
          );
        }
      }

      setScheduledList((prev) =>
        prev.filter((s) => s.candidateId !== cancelTarget.candidateId)
      );

      if (cancelMode === "keep_interview") {
        setUnscheduledList((prev) => {
          if (prev.some((c) => c.id === cancelTarget.candidateId)) return prev;
          return [
            {
              id: cancelTarget.candidateId,
              nama: cancelTarget.candidateName,
              phone: cancelTarget.phone,
              email: cancelTarget.email,
              sourcePlatform: cancelTarget.sourcePlatform,
              jobId: cancelTarget.jobId,
              jobTitle: cancelTarget.jobTitle,
              jobSlug: cancelTarget.jobSlug,
              whatsappInvitedAt: cancelTarget.whatsappInvitedAt,
            },
            ...prev,
          ];
        });
      }

      showToast(
        `Jadwal interview ${cancelTarget.candidateName} dibatalkan.`,
        "success"
      );
      setCancelTarget(null);
      setCancelReason("");
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setCancellingSched(false);
    }
  }

  async function handleUpdateConfirmation(
    item: ScheduledInterviewItem,
    nextStatus: Exclude<InterviewConfirmationStatus, "pending">
  ) {
    if (updatingConfirmId) return;
    const prevList = scheduledList;
    setUpdatingConfirmId(item.candidateId);
    setScheduledList((list) =>
      list.map((row) =>
        row.candidateId === item.candidateId
          ? { ...row, confirmationStatus: nextStatus }
          : row
      )
    );
    try {
      const res = await fetch(`/api/candidates/${item.candidateId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: formatInterviewConfirmationNote(nextStatus),
        }),
      });
      if (!res.ok) throw new Error();
      const label =
        nextStatus === "confirmed"
          ? "Konfirmasi Hadir"
          : nextStatus === "reschedule"
            ? "Minta Reschedule"
            : "Tidak Hadir";
      showToast(
        `Status kehadiran ${item.candidateName}: ${label}.`,
        "success"
      );
      router.refresh();
    } catch {
      setScheduledList(prevList);
      showToast("Gagal memperbarui status kehadiran.", "error");
    } finally {
      setUpdatingConfirmId(null);
    }
  }

  const confirmedCount = React.useMemo(
    () => upcoming.filter((s) => s.confirmationStatus === "confirmed").length,
    [upcoming]
  );

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
            Jadwal Interview
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Pantau jadwal interview seluruh lowongan dalam satu agenda, deteksi
            jam bentrok, dan ekspor langsung ke Google Calendar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num text-zinc-600">
          <span className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5">
            Mendatang: <strong className="text-zinc-900">{upcoming.length}</strong>
          </span>
          {upcoming.length > 0 && (
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-800">
              Terkonfirmasi Hadir: <strong>{confirmedCount}</strong>
            </span>
          )}
          {conflictKeys.size > 0 && (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-800 font-semibold">
              {conflictKeys.size} slot bentrok
            </span>
          )}
        </div>
      </div>

      {upcoming.length === 0 &&
      unscheduledList.length === 0 &&
      past.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title="Belum ada jadwal interview"
          description="Buka profil pelamar lalu pilih tab Interview & WA untuk mencatat tanggal wawancara atau mengirim undangan WhatsApp."
          actions={
            <Link href="/jobs">
              <Button variant="primary" size="sm">
                Lihat Daftar Lowongan
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900">
                Agenda Mendatang &amp; Hari Ini ({upcoming.length})
              </h2>
              {tomorrowItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 font-medium">
                    Besok (H-1) ada {tomorrowItems.length} interview
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setBatchReminderOpen(true)}
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Kirim Pengingat WA Besok</span>
                  </Button>
                </div>
              )}
            </div>

            {upcoming.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-500">
                Belum ada jadwal interview yang tercatat untuk hari ini maupun
                ke depan.
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200">
                {upcoming.map((item) => {
                  const hasConflict = conflictKeys.has(item.slotKey);
                  const cleanPhone = normalizePhone(item.phone);
                  const waHref =
                    cleanPhone.length >= 9
                      ? buildWhatsAppUrl(
                          cleanPhone,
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
                  const gcalHref = buildGoogleCalendarUrl({
                    candidateName: item.candidateName,
                    jobTitle: item.jobTitle,
                    date: item.date,
                    time: item.time,
                    location: item.location,
                    phone: cleanPhone,
                    email: item.email,
                    timezone: waSettings.timezone,
                    durationMinutes: waSettings.default_interview_duration_minutes,
                  });

                  return (
                    <div
                      key={item.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-900">
                            {item.candidateName}
                          </span>
                          <span className="rounded-md bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                            {item.jobTitle}
                          </span>
                          {isExternalJobPortal(item.sourcePlatform) ? (
                            <PlatformBadge platform={item.sourcePlatform} />
                          ) : null}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              item.confirmationStatus === "confirmed"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                : item.confirmationStatus === "reschedule"
                                  ? "bg-amber-50 border-amber-200 text-amber-800"
                                  : item.confirmationStatus === "no_show"
                                    ? "bg-rose-50 border-rose-200 text-rose-700"
                                    : "bg-zinc-100 border-zinc-200 text-zinc-600"
                            }`}
                          >
                            {item.confirmationStatus === "confirmed"
                              ? "Konfirmasi Hadir"
                              : item.confirmationStatus === "reschedule"
                                ? "Minta Reschedule"
                                : item.confirmationStatus === "no_show"
                                  ? "Tidak Hadir"
                                  : "Menunggu Konfirmasi"}
                          </span>
                          {hasConflict && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              <AlertTriangle className="h-3 w-3" />
                              <span>Jam Bentrok</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600">
                          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800">
                            <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                            <span>
                              {item.date === today
                                ? "Hari Ini"
                                : item.date === tomorrow
                                  ? "Besok (H-1)"
                                  : formatReadableDate(item.date)}
                            </span>
                            {(item.date === today || item.date === tomorrow) && (
                              <span
                                className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  item.date === today
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                    : "bg-amber-50 border-amber-200 text-amber-800"
                                }`}
                              >
                                {item.date === today ? "Hari Ini" : "H-1"}
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Clock className="h-3.5 w-3.5 text-zinc-500" />
                            <span>
                              {item.time} {waSettings.timezone}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-zinc-500" />
                            <span>{item.location}</span>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                          <span className="text-zinc-500 mr-0.5">
                            Kehadiran:
                          </span>
                          {(
                            [
                              ["confirmed", "Hadir"],
                              ["reschedule", "Reschedule"],
                              ["no_show", "Tidak Hadir"],
                            ] as const
                          ).map(([statusKey, statusLabel]) => {
                            const active =
                              item.confirmationStatus === statusKey;
                            const activeCls =
                              statusKey === "confirmed"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : statusKey === "reschedule"
                                  ? "bg-amber-500 text-white border-amber-500"
                                  : "bg-rose-600 text-white border-rose-600";
                            return (
                              <button
                                key={statusKey}
                                type="button"
                                disabled={
                                  updatingConfirmId === item.candidateId
                                }
                                onClick={() =>
                                  void handleUpdateConfirmation(item, statusKey)
                                }
                                className={`rounded-md border px-2 py-0.5 font-medium transition cursor-pointer disabled:opacity-50 ${
                                  active
                                    ? activeCls
                                    : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100"
                                }`}
                              >
                                {statusLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openScheduleModal(item, item)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Ubah Jam</span>
                        </Button>
                        <Button
                          variant="destructive-outline"
                          size="sm"
                          onClick={() => {
                            setCancelTarget(item);
                            setCancelReason("");
                            setCancelMode("revert_shortlist");
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Batalkan</span>
                        </Button>
                        <a
                          href={gcalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button variant="secondary" size="sm">
                            <CalendarPlus className="h-3.5 w-3.5" />
                            <span>Google Calendar</span>
                          </Button>
                        </a>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            downloadIcsFile(item, waSettings)
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>.ics</span>
                        </Button>
                        {waHref ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button variant="secondary" size="sm">
                              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                              <span>WA</span>
                            </Button>
                          </a>
                        ) : null}
                        <Link
                          href={`/jobs/${item.jobSlug}?candidate=${item.candidateId}&tab=interview`}
                        >
                          <Button variant="primary" size="sm">
                            <span>Buka Profil</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {unscheduledList.length > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">
                  Tahap Interview · Belum Ada Tanggal ({unscheduledList.length})
                </h2>
                <p className="text-xs text-zinc-500">
                  Kandidat ini sudah berada di tahap Interview namun tanggal dan
                  jam wawancaranya belum diatur.
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200">
                {unscheduledList.map((cand) => (
                  <div
                    key={cand.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-semibold text-zinc-900">
                        {cand.nama}
                      </span>
                      <span className="rounded-md bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] text-zinc-700">
                        {cand.jobTitle}
                      </span>
                      {isExternalJobPortal(cand.sourcePlatform) ? (
                        <PlatformBadge platform={cand.sourcePlatform} />
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          openScheduleModal({
                            candidateId: cand.id,
                            candidateName: cand.nama,
                            phone: cand.phone,
                            email: cand.email,
                            sourcePlatform: cand.sourcePlatform,
                            jobId: cand.jobId,
                            jobTitle: cand.jobTitle,
                            jobSlug: cand.jobSlug,
                            whatsappInvitedAt: cand.whatsappInvitedAt,
                          })
                        }
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>Atur Jadwal</span>
                      </Button>
                      <Link
                        href={`/jobs/${cand.jobSlug}?candidate=${cand.id}&tab=interview`}
                      >
                        <Button variant="secondary" size="sm">
                          <span>Buka Profil</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {past.length > 0 && (
            <section className="space-y-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowPast((v) => !v)}
                className="text-zinc-600 hover:text-zinc-900"
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150",
                    showPast && "rotate-180"
                  )}
                />
                <span>
                  {showPast
                    ? `Sembunyikan Riwayat Selesai (${past.length})`
                    : `Lihat Riwayat Interview Sebelumnya (${past.length})`}
                </span>
              </Button>
              {showPast && (
                <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200">
                  {past.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-zinc-900">
                          {item.candidateName}
                        </span>
                        <span>· {item.jobTitle}</span>
                        <span>
                          · {formatReadableDate(item.date)} ({item.time}{" "}
                          {waSettings.timezone})
                        </span>
                      </div>
                      <Link
                        href={`/jobs/${item.jobSlug}?candidate=${item.candidateId}`}
                      >
                        <Button variant="ghost" size="sm">
                          <span>Buka Profil</span>
                        </Button>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => {
          if (!savingSched) setScheduleTarget(null);
        }}
        title={
          scheduleTarget
            ? `Atur Jadwal Interview: ${scheduleTarget.candidateName}`
            : "Atur Jadwal Interview"
        }
        subtitle={
          scheduleTarget
            ? `Posisi ${scheduleTarget.jobTitle} · Jadwal otomatis muncul di Agenda dan deteksi bentrok.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingSched}
              onClick={() => setScheduleTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={savingSched}
              onClick={() => {
                const form = document.getElementById(
                  "schedule-interview-modal-form"
                ) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
            >
              Simpan Jadwal
            </Button>
          </>
        }
      >
        <form
          id="schedule-interview-modal-form"
          onSubmit={handleSaveSchedule}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Tanggal Interview *
              </label>
              <Input
                required
                type="date"
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Jam ({waSettings.timezone}) *
              </label>
              <Input
                required
                type="time"
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Lokasi / Link Meet
            </label>
            <Input
              value={schedLocation}
              onChange={(e) => setSchedLocation(e.target.value)}
              placeholder={waSettings.default_location}
            />
          </div>

          {conflictingWithDraft.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-start gap-2 text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <div className="font-semibold">Perhatian: Jam Bentrok</div>
                <div>
                  Slot {schedDate} pukul {schedTime} {waSettings.timezone} sudah
                  terisi oleh{" "}
                  <strong>
                    {conflictingWithDraft
                      .map((c) => c.candidateName)
                      .join(", ")}
                  </strong>
                  .
                </div>
              </div>
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancellingSched) setCancelTarget(null);
        }}
        title={
          cancelTarget
            ? `Batalkan Jadwal Interview: ${cancelTarget.candidateName}`
            : "Batalkan Jadwal Interview"
        }
        subtitle={
          cancelTarget
            ? `Slot ${formatReadableDate(cancelTarget.date)} pukul ${cancelTarget.time} ${waSettings.timezone} · ${cancelTarget.jobTitle}`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={cancellingSched}
              onClick={() => setCancelTarget(null)}
            >
              Kembali
            </Button>
            <Button
              variant="destructive"
              loading={cancellingSched}
              onClick={() => void handleConfirmCancelSchedule()}
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Ya, Batalkan Jadwal</span>
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700">
              Alasan pembatalan (opsional)
            </label>
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Misal: Kandidat berhalangan, reschedule minggu depan"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-700">
              Status tahap kandidat setelah dibatalkan
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setCancelMode("revert_shortlist")}
                className={cn(
                  "w-full text-left rounded-lg border p-3 transition cursor-pointer",
                  cancelMode === "revert_shortlist"
                    ? "border-zinc-900 bg-zinc-50"
                    : "border-zinc-200 bg-white hover:bg-zinc-50"
                )}
              >
                <div className="font-semibold text-zinc-900">
                  Batalkan &amp; kembalikan ke tahap Shortlist
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  Kandidat keluar dari daftar Interview dan kembali ke Shortlist.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCancelMode("keep_interview")}
                className={cn(
                  "w-full text-left rounded-lg border p-3 transition cursor-pointer",
                  cancelMode === "keep_interview"
                    ? "border-zinc-900 bg-zinc-50"
                    : "border-zinc-200 bg-white hover:bg-zinc-50"
                )}
              >
                <div className="font-semibold text-zinc-900">
                  Hapus tanggal saja (tetap di tahap Interview)
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  Kandidat masuk ke daftar Belum Ada Tanggal agar mudah
                  dijadwalkan ulang.
                </div>
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={batchReminderOpen}
        onClose={() => setBatchReminderOpen(false)}
        title={`Pengingat WA Interview Besok (${tomorrowItems.length})`}
        subtitle={`Kirim pesan pengingat H-1 untuk jadwal tanggal ${formatReadableDate(tomorrow)}.`}
        footer={
          <Button variant="secondary" onClick={() => setBatchReminderOpen(false)}>
            Tutup
          </Button>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600">
            WhatsApp membuka satu chat per kandidat. Klik <strong>Buka WA</strong> lalu kirim pesan pada tiap chat.
          </div>
          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            {tomorrowItems.map((item) => {
              const cleanPhone = normalizePhone(item.phone);
              const waHref =
                cleanPhone.length >= 9
                  ? buildWhatsAppUrl(
                      cleanPhone,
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
              const isSent = remindedIds.has(item.candidateId);
              return (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-zinc-900 truncate">
                      {item.candidateName}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      {item.jobTitle} · {item.time} {waSettings.timezone} ·{" "}
                      {item.location}
                    </div>
                  </div>
                  {waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        setRemindedIds((prev) => {
                          const next = new Set(prev);
                          next.add(item.candidateId);
                          return next;
                        })
                      }
                      className="shrink-0"
                    >
                      <Button
                        variant={isSent ? "secondary" : "primary"}
                        size="sm"
                      >
                        {isSent ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Terbuka</span>
                          </>
                        ) : (
                          <>
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Buka WA</span>
                          </>
                        )}
                      </Button>
                    </a>
                  ) : (
                    <span className="text-[11px] text-zinc-400 shrink-0">
                      Nomor tidak valid
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}
