"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Ban,
  Bookmark,
  Calendar,
  CalendarPlus,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderInput,
  History,
  Mail,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { CriteriaEvaluationCard } from "@/components/screening/CriteriaEvaluationCard";
import { ProfileSectionsView } from "@/components/screening/ProfileSectionsView";
import { StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  formatFileSizeMb,
  APP_BRAND,
  UPLOAD_LIMITS,
} from "@/lib/app-config";
import { PLATFORM_META } from "@/lib/constants";
import {
  getVisibleTalentTags,
  isCandidateBlacklisted,
  parseBlacklistNote,
} from "@/lib/blacklist";
import { registerEscapeHandler } from "@/lib/escape-stack";
import {
  isSuspiciousCandidateName,
} from "@/lib/format";
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  formatInterviewCancelledNote,
  formatInterviewScheduleNote,
  isInterviewCancelledNote,
  parseInterviewScheduleNote,
} from "@/lib/interview-schedule";
import { normalizePhone } from "@/lib/normalize";
import { untangleCandidateSections } from "@/lib/profile-sections";
import type {
  CandidateNote,
  CandidateStage,
  CrossJobHistoryItem,
  InterviewScorecard,
  ScoredCandidate,
} from "@/lib/types";
import {
  buildWhatsAppUrl,
  DEFAULT_WA_SETTINGS,
  renderWaTemplate,
  type WaLaunchMode,
  type WaTemplateKey,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

type DrawerTab = "profile" | "cv" | "interview" | "notes";

export function CandidateDrawer({
  candidate,
  jobTitle,
  initialTab = "profile",
  isAdmin = false,
  waSettings = DEFAULT_WA_SETTINGS,
  allJobs = [],
  onClose,
  highlightKeywords,
  onToggleShortlist,
  onChangeStage,
  onUpdateCandidate,
  onMovedJob,
  onDeleted,
}: {
  candidate: ScoredCandidate | null;
  jobTitle: string;
  initialTab?: DrawerTab;
  isAdmin?: boolean;
  waSettings?: WorkspaceWaSettings;
  allJobs?: Array<{ id: string; slug: string; title: string; status: string }>;
  onClose: () => void;
  highlightKeywords: string[];
  onToggleShortlist: (id: string, next: boolean) => Promise<void>;
  onChangeStage: (id: string, stage: CandidateStage) => Promise<void>;
  onUpdateCandidate: (
    id: string,
    patch: {
      nama?: string;
      stage?: CandidateStage;
      phone?: string;
      gaji_raw?: string;
      gaji_rp?: number;
      talent_pool?: boolean;
      talent_tags?: string[];
      whatsapp_invited_at?: string;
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
  ) => void;
  onMovedJob?: (candidateId: string, targetJobTitle: string) => void;
  onDeleted?: (candidateId: string) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tab, setTab] = React.useState<DrawerTab>(initialTab);
  const [promptScheduleBanner, setPromptScheduleBanner] = React.useState(false);
  const [notes, setNotes] = React.useState<CandidateNote[]>([]);
  const [loadingNotes, setLoadingNotes] = React.useState(false);
  const [newNote, setNewNote] = React.useState("");
  const [savingNote, setSavingNote] = React.useState(false);

  const [cvUrl, setCvUrl] = React.useState<string | null>(null);
  const [cvIsPdf, setCvIsPdf] = React.useState(true);
  const [cvIsImage, setCvIsImage] = React.useState(false);
  const [loadingCv, setLoadingCv] = React.useState(false);

  const [history, setHistory] = React.useState<CrossJobHistoryItem[]>([]);

  const [phoneDraft, setPhoneDraft] = React.useState("");
  const [savingPhone, setSavingPhone] = React.useState(false);

  const defaultInterviewTime = waSettings.default_interview_time || "10:00";
  const [waTemplate, setWaTemplate] = React.useState<WaTemplateKey>("interview");
  const [waMode, setWaMode] = React.useState<WaLaunchMode>("app");
  const [interviewDate, setInterviewDate] = React.useState("");
  const [interviewTime, setInterviewTime] = React.useState(defaultInterviewTime);
  const [interviewLocation, setInterviewLocation] = React.useState(
    waSettings.default_location
  );
  const [waMessage, setWaMessage] = React.useState("");
  const [sendingWa, setSendingWa] = React.useState(false);
  const [savingSchedule, setSavingSchedule] = React.useState(false);
  const [hasSavedSchedule, setHasSavedSchedule] = React.useState(false);
  const [cancelScheduleOpen, setCancelScheduleOpen] = React.useState(false);
  const [cancelScheduleReason, setCancelScheduleReason] = React.useState("");
  const [cancellingSchedule, setCancellingSchedule] = React.useState(false);
  const [lastWaUrl, setLastWaUrl] = React.useState<string | null>(null);
  const [waPopupBlocked, setWaPopupBlocked] = React.useState(false);

  const [scorecards, setScorecards] = React.useState<InterviewScorecard[]>([]);
  const [scoreNeedsMigration, setScoreNeedsMigration] = React.useState(false);
  const [commScore, setCommScore] = React.useState(4);
  const [techScore, setTechScore] = React.useState(4);
  const [attScore, setAttScore] = React.useState(4);
  const [cultScore, setCultScore] = React.useState(4);
  const [recValue, setRecValue] = React.useState<"hire" | "hold" | "no">("hold");
  const [scoreNotes, setScoreNotes] = React.useState("");
  const [savingScorecard, setSavingScorecard] = React.useState(false);

  const [tagDraft, setTagDraft] = React.useState("");
  const [quickNameDraft, setQuickNameDraft] = React.useState("");
  const [savingQuickCvInfo, setSavingQuickCvInfo] = React.useState(false);
  const [moveJobId, setMoveJobId] = React.useState("");
  const [movingJob, setMovingJob] = React.useState(false);
  const [uploadingCv, setUploadingCv] = React.useState(false);
  const [reparsingCv, setReparsingCv] = React.useState(false);
  const [editingProfile, setEditingProfile] = React.useState(false);
  const [savingProfileEdit, setSavingProfileEdit] = React.useState(false);
  const [editNama, setEditNama] = React.useState("");
  const [editLokasi, setEditLokasi] = React.useState("");
  const [editGaji, setEditGaji] = React.useState("");
  const [editSkills, setEditSkills] = React.useState("");
  const [editAbout, setEditAbout] = React.useState("");
  const [editExp, setEditExp] = React.useState("");
  const [editExpYears, setEditExpYears] = React.useState("");
  const [editEdu, setEditEdu] = React.useState("");
  const [editCert, setEditCert] = React.useState("");
  const [editOrg, setEditOrg] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [editingPhone, setEditingPhone] = React.useState(false);
  const [moveJobPanelOpen, setMoveJobPanelOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deletingCandidate, setDeletingCandidate] = React.useState(false);
  const [rejectPromptOpen, setRejectPromptOpen] = React.useState(false);
  const [rejectReason, setRejectReason] = React.useState("");
  const [rejectExtra, setRejectExtra] = React.useState("");
  const [rejectAddPool, setRejectAddPool] = React.useState(false);
  const [savingRejectReason, setSavingRejectReason] = React.useState(false);
  const [blacklistOpen, setBlacklistOpen] = React.useState(false);
  const [blacklistReason, setBlacklistReason] = React.useState("");
  const [savingBlacklist, setSavingBlacklist] = React.useState(false);
  const cvInputRef = React.useRef<HTMLInputElement | null>(null);
  const moreMenuRef = React.useRef<HTMLDivElement | null>(null);
  const loadedCvForIdRef = React.useRef<string | null>(null);
  const loadedScorecardForIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!moreMenuOpen) return;
    const unsubEscape = registerEscapeHandler(() => setMoreMenuOpen(false));
    function onDocMouseDown(e: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      unsubEscape();
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [moreMenuOpen]);

  React.useEffect(() => {
    if (!candidate) return;
    loadedCvForIdRef.current = null;
    loadedScorecardForIdRef.current = null;
    setTab(initialTab);
    setPromptScheduleBanner(false);
    setRejectPromptOpen(false);
    setRejectReason("");
    setRejectExtra("");
    setRejectAddPool(Boolean(candidate.talent_pool));
    setBlacklistOpen(false);
    setBlacklistReason("");
    setMoreMenuOpen(false);
    setEditingPhone(false);
    setMoveJobPanelOpen(false);
    setEditingProfile(false);
    setConfirmDelete(false);
    setNotes([]);
    setHistory([]);
    setScorecards([]);
    setScoreNeedsMigration(false);
    setCvUrl(null);
    setCvIsPdf(false);
    setCvIsImage(false);
    setLoadingCv(false);
    setNewNote("");
    setQuickNameDraft(candidate.nama || "");
    setPhoneDraft(candidate.phone || "");
    setWaTemplate("interview");
    setLastWaUrl(null);
    setWaPopupBlocked(false);
    setInterviewDate("");
    setHasSavedSchedule(false);
    setCancelScheduleOpen(false);
    setCancelScheduleReason("");
    setInterviewTime(defaultInterviewTime);
    setInterviewLocation(waSettings.default_location);
    setWaMessage(
      renderWaTemplate(waSettings, "interview", {
        nama: candidate.nama,
        posisi: jobTitle,
        dateStr: "",
        timeStr: defaultInterviewTime,
        locationStr: waSettings.default_location,
      })
    );

    setLoadingNotes(true);
    fetch(`/api/candidates/${candidate.id}/notes`)
      .then((r) => r.json())
      .then((d) => {
        const fetchedNotes: CandidateNote[] = d.notes || [];
        setNotes(fetchedNotes);
        for (const item of fetchedNotes) {
          const rawNote = String(item.note || "");
          if (isInterviewCancelledNote(rawNote)) {
            setHasSavedSchedule(false);
            break;
          }
          const parsed = parseInterviewScheduleNote(
            rawNote,
            waSettings.timezone
          );
          if (parsed) {
            setHasSavedSchedule(true);
            setInterviewDate(parsed.date);
            setInterviewTime(parsed.time);
            setInterviewLocation(parsed.location);
            setWaMessage(
              renderWaTemplate(waSettings, "interview", {
                nama: candidate.nama,
                posisi: jobTitle,
                dateStr: parsed.date,
                timeStr: parsed.time,
                locationStr: parsed.location,
              })
            );
            break;
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingNotes(false));

    fetch(`/api/candidates/${candidate.id}/history`)
      .then((r) => r.json())
      .then((d) => setHistory(d.history || []))
      .catch(() => {});
  }, [candidate?.id]);

  React.useEffect(() => {
    if (!candidate) return;
    if (
      tab === "cv" &&
      candidate.cv_file_path &&
      loadedCvForIdRef.current !== candidate.id
    ) {
      loadedCvForIdRef.current = candidate.id;
      setLoadingCv(true);
      fetch(`/api/candidates/${candidate.id}/cv-url`)
        .then((r) => r.json())
        .then((d) => {
          setCvUrl(d.url || null);
          setCvIsPdf(Boolean(d.isPdf));
          setCvIsImage(Boolean(d.isImage));
        })
        .catch(() => {
          loadedCvForIdRef.current = null;
        })
        .finally(() => setLoadingCv(false));
    }
    if (
      tab === "interview" &&
      loadedScorecardForIdRef.current !== candidate.id
    ) {
      loadedScorecardForIdRef.current = candidate.id;
      fetch(`/api/candidates/${candidate.id}/scorecard`)
        .then((r) => r.json())
        .then((d) => {
          setScorecards(d.scorecards || []);
          setScoreNeedsMigration(Boolean(d.needsMigration));
        })
        .catch(() => {
          loadedScorecardForIdRef.current = null;
        });
    }
  }, [tab, candidate?.id, candidate?.cv_file_path]);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, candidate?.id]);

  if (!candidate) return null;

  async function savePhone() {
    if (!candidate) return;
    const cleaned = normalizePhone(phoneDraft);
    if (cleaned.length < 9) {
      showToast("Masukkan nomor WhatsApp yang valid.", "error");
      return;
    }
    setSavingPhone(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleaned }),
      });
      if (!res.ok) throw new Error();
      setPhoneDraft(cleaned);
      setEditingPhone(false);
      onUpdateCandidate(candidate.id, { phone: cleaned });
      showToast("Nomor WhatsApp tersimpan.", "success");
    } catch {
      showToast("Gagal menyimpan nomor WhatsApp.", "error");
    } finally {
      setSavingPhone(false);
    }
  }

  async function handleSaveQuickCvInfo(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate) return;
    const trimmedName = quickNameDraft.trim();
    const cleanedPhone = phoneDraft.trim() ? normalizePhone(phoneDraft) : "";
    if (!trimmedName || trimmedName.length < 2) {
      showToast("Nama lengkap minimal 2 karakter.", "error");
      return;
    }
    if (phoneDraft.trim() && cleanedPhone.length < 9) {
      showToast("Masukkan nomor WhatsApp yang valid.", "error");
      return;
    }

    const body: { nama: string; phone?: string } = { nama: trimmedName };
    if (cleanedPhone) body.phone = cleanedPhone;

    setSavingQuickCvInfo(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      setPhoneDraft(cleanedPhone);
      onUpdateCandidate(candidate.id, body);
      showToast("Nama & nomor WA pelamar berhasil diperbarui.", "success");
    } catch {
      showToast("Gagal memperbarui data pelamar.", "error");
    } finally {
      setSavingQuickCvInfo(false);
    }
  }

  async function toggleTalentPool() {
    if (!candidate) return;
    const next = !candidate.talent_pool;
    onUpdateCandidate(candidate.id, { talent_pool: next });
    const res = await fetch(`/api/candidates/${candidate.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ talent_pool: next }),
    });
    if (!res.ok) {
      onUpdateCandidate(candidate.id, { talent_pool: !next });
      showToast(
        "Gagal memperbarui Talent Pool. Silakan coba lagi.",
        "error"
      );
      return;
    }
    showToast(
      next ? "Disimpan ke Talent Pool cadangan." : "Dikeluarkan dari Talent Pool.",
      "success"
    );
  }

  async function handleToggleBlacklist(nextBlacklisted: boolean, reasonText = "") {
    if (!candidate) return;
    setSavingBlacklist(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}/blacklist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blacklisted: nextBlacklisted,
          reason: reasonText,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        talent_tags?: string[];
        updatedCount?: number;
      };
      if (!res.ok) {
        showToast(json.error || "Gagal memperbarui status blacklist.", "error");
        return;
      }
      if (Array.isArray(json.talent_tags)) {
        onUpdateCandidate(candidate.id, { talent_tags: json.talent_tags });
      }
      setBlacklistOpen(false);
      setBlacklistReason("");
      showToast(
        nextBlacklisted
          ? `Ditandai Blacklist lintas lowongan (${json.updatedCount || 1} entri).`
          : "Status Blacklist dicabut.",
        nextBlacklisted ? "info" : "success"
      );
      if (notes.length > 0) {
        fetch(`/api/candidates/${candidate.id}/notes`)
          .then((r) => r.json())
          .then((d) => setNotes(d.notes || []))
          .catch(() => null);
      }
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingBlacklist(false);
    }
  }

  async function addTalentTag() {
    if (!candidate || !tagDraft.trim()) return;
    const current = candidate.talent_tags || [];
    const tag = tagDraft.trim();
    if (current.includes(tag)) {
      setTagDraft("");
      return;
    }
    const next = [...current, tag];
    setTagDraft("");
    onUpdateCandidate(candidate.id, { talent_tags: next, talent_pool: true });
    await fetch(`/api/candidates/${candidate.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ talent_tags: next, talent_pool: true }),
    });
  }

  async function saveScheduleToNotes() {
    if (!candidate) return;
    if (!interviewDate) {
      showToast("Pilih tanggal interview terlebih dahulu.", "error");
      return;
    }
    setSavingSchedule(true);
    try {
      const noteText = formatInterviewScheduleNote(
        interviewDate,
        interviewTime,
        interviewLocation
      );
      const res = await fetch(`/api/candidates/${candidate.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: noteText }),
      });
      const data = await res.json();
      if (res.ok && data.note) {
        setNotes((prev) => [data.note, ...prev]);
        setHasSavedSchedule(true);
        setCancelScheduleOpen(false);
        if (candidate.stage !== "interview") {
          await onChangeStage(candidate.id, "interview");
        }
        setPromptScheduleBanner(false);
        router.refresh();
        showToast(
          "Jadwal interview tersimpan & masuk ke Agenda Interview.",
          "success"
        );
      } else {
        showToast(data.error || "Gagal menyimpan jadwal.", "error");
      }
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleCancelSchedule(revertToShortlist: boolean) {
    if (!candidate) return;
    setCancellingSchedule(true);
    try {
      const noteText = formatInterviewCancelledNote(cancelScheduleReason);
      const res = await fetch(`/api/candidates/${candidate.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: noteText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.note) {
        showToast(data.error || "Gagal membatalkan jadwal.", "error");
        return;
      }
      setNotes((prev) => [data.note, ...prev]);
      setHasSavedSchedule(false);
      setInterviewDate("");
      setCancelScheduleOpen(false);
      setCancelScheduleReason("");
      if (revertToShortlist) {
        if (!candidate.shortlisted) {
          await onToggleShortlist(candidate.id, true);
        }
        await onChangeStage(candidate.id, "shortlisted");
      }
      router.refresh();
      showToast(
        revertToShortlist
          ? "Jadwal dibatalkan & kandidat dikembalikan ke Shortlist."
          : "Jadwal interview dihapus dari agenda.",
        "success"
      );
    } finally {
      setCancellingSchedule(false);
    }
  }

  async function handleSendWaInvite() {
    if (!candidate) return;
    const cleaned = normalizePhone(phoneDraft || candidate.phone);
    if (cleaned.length < 9) {
      showToast("Isi nomor WhatsApp kandidat terlebih dahulu.", "error");
      return;
    }

    const waUrl = buildWhatsAppUrl(cleaned, waMessage, waMode);
    const popup = window.open(waUrl, "_blank");
    if (popup) {
      popup.opener = null;
    }
    const blocked = !popup;
    setLastWaUrl(waUrl);
    setWaPopupBlocked(blocked);

    setSendingWa(true);
    try {
      const invitedAt = new Date().toISOString();
      const targetStage: CandidateStage | undefined =
        waTemplate === "interview" || waTemplate === "test"
          ? "interview"
          : waTemplate === "reject"
            ? "rejected"
            : undefined;
      const patchBody: Record<string, unknown> = {
        phone: cleaned,
        whatsapp_invited_at: invitedAt,
      };
      if (targetStage) patchBody.stage = targetStage;
      if (waTemplate === "reject") patchBody.talent_pool = true;

      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });
      if (res.ok) {
        setPhoneDraft(cleaned);
        onUpdateCandidate(candidate.id, {
          phone: cleaned,
          whatsapp_invited_at: invitedAt,
          ...(targetStage ? { stage: targetStage } : {}),
          ...(waTemplate === "reject" ? { talent_pool: true } : {}),
        });
      }
      if (interviewDate && (waTemplate === "interview" || waTemplate === "test")) {
        const noteText = formatInterviewScheduleNote(
          interviewDate,
          interviewTime,
          interviewLocation
        );
        const noteRes = await fetch(`/api/candidates/${candidate.id}/notes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: noteText }),
        });
        const noteData = await noteRes.json().catch(() => null);
        if (noteRes.ok && noteData?.note) {
          setNotes((prev) => [noteData.note, ...prev]);
          setHasSavedSchedule(true);
          setCancelScheduleOpen(false);
        }
      }
      if (blocked) {
        showToast(
          "Popup WhatsApp diblokir browser. Klik tautan Buka WhatsApp di bawah.",
          "info"
        );
      } else if (!res.ok) {
        showToast(
          "WhatsApp dibuka, tetapi status kandidat gagal diperbarui di server.",
          "error"
        );
      } else {
        showToast(
          targetStage === "rejected"
            ? "WhatsApp dibuka dengan pesan terisi & kandidat ditolak ke Talent Pool."
            : targetStage === "interview"
              ? "WhatsApp dibuka dengan pesan terisi & tahap dipindahkan ke Interview."
              : "WhatsApp dibuka dengan pesan terisi & status pengiriman tercatat.",
          "success"
        );
      }
    } finally {
      setSendingWa(false);
    }
  }

  async function handleSaveScorecard(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate) return;
    setSavingScorecard(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}/scorecard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          communication: commScore,
          technical: techScore,
          attitude: attScore,
          culture_fit: cultScore,
          recommendation: recValue,
          notes: scoreNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error || "Gagal menyimpan penilaian interview.",
          "error"
        );
        return;
      }
      setScorecards((prev) => [
        data.scorecard,
        ...prev.filter((s) => s.reviewer_id !== data.scorecard.reviewer_id),
      ]);
      showToast("Penilaian interview tersimpan.", "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingScorecard(false);
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate || !newNote.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: newNote.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan catatan.", "error");
        return;
      }
      setNotes((prev) => [data.note, ...prev]);
      setNewNote("");
      showToast("Catatan HR tersimpan.", "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingNote(false);
    }
  }

  async function copyText(val: string, label: string) {
    try {
      await navigator.clipboard.writeText(val);
      showToast(`${label} disalin.`, "success");
    } catch {
      showToast(val, "info");
    }
  }

  const avgScorecard =
    scorecards.length > 0
      ? (
          scorecards.reduce(
            (sum, s) =>
              sum +
              (s.communication + s.technical + s.attitude + s.culture_fit) / 4,
            0
          ) / scorecards.length
        ).toFixed(1)
      : null;

  const transferableJobs = allJobs.filter(
    (j) => j.id !== candidate.job_id && j.status !== "closed"
  );

  async function handleMoveCandidateJob() {
    if (!candidate || !moveJobId) return;
    const target = transferableJobs.find((j) => j.id === moveJobId);
    setMovingJob(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: moveJobId }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal memindahkan pelamar.", "error");
        return;
      }
      setMoveJobId("");
      onMovedJob?.(candidate.id, target?.title || "lowongan lain");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setMovingJob(false);
    }
  }

  async function handleAttachCvFile(file: File | undefined) {
    if (!candidate || !file) return;
    if (file.size === 0) {
      showToast("File CV kosong. Silakan pilih file lain.", "error");
      return;
    }
    if (file.size > UPLOAD_LIMITS.cvAttachMaxBytes) {
      showToast(
        `Ukuran file "${file.name}" (${formatFileSizeMb(file.size)}) sudah melebihi batas maksimal ${UPLOAD_LIMITS.cvAttachMaxMb} MB.`,
        "error"
      );
      return;
    }
    setUploadingCv(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/candidates/${candidate.id}/cv-upload`, {
        method: "POST",
        body: form,
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        url?: string;
        isPdf?: boolean;
        isImage?: boolean;
        cv_file_path?: string;
      } | null = null;
      try {
        data = rawText
          ? (JSON.parse(rawText) as {
              error?: string;
              url?: string;
              isPdf?: boolean;
              isImage?: boolean;
              cv_file_path?: string;
            })
          : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        showToast(
          res.status === 413
            ? "Ukuran file CV sudah melebihi batas maksimal upload server. Silakan kompres file CV terlebih dahulu."
            : data?.error || "Gagal mengunggah berkas CV.",
          "error"
        );
        return;
      }
      setCvUrl(data?.url || null);
      setCvIsPdf(Boolean(data?.isPdf));
      setCvIsImage(Boolean(data?.isImage));
      if (data?.cv_file_path) {
        onUpdateCandidate(candidate.id, { cv_file_path: data.cv_file_path });
      }
      showToast("File CV berhasil dilampirkan ke profil pelamar.", "success");
    } catch {
      showToast("Gagal mengunggah file CV.", "error");
    } finally {
      setUploadingCv(false);
    }
  }

  async function handleReparseCv() {
    if (!candidate) return;
    setReparsingCv(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}/reparse-cv`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal membaca ulang CV.", "error");
        return;
      }
      if (data.patch) {
        onUpdateCandidate(candidate.id, data.patch);
      }
      showToast(
        "Profil, pendidikan, dan skill berhasil dibaca ulang dari CV.",
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setReparsingCv(false);
    }
  }

  async function handleSaveRejectReason() {
    if (!candidate) return;
    const parts = [rejectReason.trim(), rejectExtra.trim()].filter(Boolean);
    if (parts.length === 0) {
      showToast("Pilih atau tulis alasan penolakan terlebih dahulu.", "error");
      return;
    }
    const noteText = `[Alasan Ditolak] ${parts.join(" · ")}`;
    setSavingRejectReason(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: noteText }),
      });
      const data = await res.json();
      if (!res.ok || !data.note) {
        showToast(data.error || "Gagal menyimpan alasan penolakan.", "error");
        return;
      }
      setNotes((prev) => [data.note, ...prev]);

      if (rejectAddPool && !candidate.talent_pool) {
        const poolRes = await fetch(`/api/candidates/${candidate.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ talent_pool: true }),
        });
        if (poolRes.ok) {
          onUpdateCandidate(candidate.id, { talent_pool: true });
        }
      }

      setRejectPromptOpen(false);
      showToast(
        rejectAddPool
          ? "Alasan penolakan dicatat & kandidat disimpan ke Talent Pool."
          : "Alasan penolakan dicatat di tab Catatan.",
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingRejectReason(false);
    }
  }

  function openProfileEditor() {
    if (!candidate) return;
    setEditNama(candidate.nama || "");
    setEditEmail(candidate.email || "");
    setEditLokasi(candidate.lokasi || "");
    setEditGaji(candidate.gaji_raw || "");
    setEditSkills(
      (candidate.skills_list?.length
        ? candidate.skills_list
        : (candidate.skill_kriteria || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
      ).join(", ")
    );
    setEditAbout(candidate.tentang_saya || "");
    setEditExp(candidate.pengalaman_kerja || candidate.tabel_pengalaman || "");
    setEditExpYears(
      candidate.pengalaman_tahun && candidate.pengalaman_tahun > 0
        ? String(candidate.pengalaman_tahun)
        : "0"
    );
    setEditEdu(candidate.pendidikan || candidate.tabel_pendidikan || "");
    setEditCert(candidate.sertifikat || "");
    setEditOrg(candidate.organisasi || "");
    setEditingProfile(true);
  }

  type EditableSectionKey =
    | "about"
    | "exp"
    | "edu"
    | "cert"
    | "org";

  function moveSectionDraft(from: EditableSectionKey, to: EditableSectionKey) {
    if (from === to) return;
    const getters: Record<EditableSectionKey, string> = {
      about: editAbout,
      exp: editExp,
      edu: editEdu,
      cert: editCert,
      org: editOrg,
    };
    const setters: Record<EditableSectionKey, (val: string) => void> = {
      about: setEditAbout,
      exp: setEditExp,
      edu: setEditEdu,
      cert: setEditCert,
      org: setEditOrg,
    };
    const labels: Record<EditableSectionKey, string> = {
      about: "Tentang Saya",
      exp: "Pengalaman Kerja",
      edu: "Pendidikan",
      cert: "Sertifikat",
      org: "Organisasi",
    };
    const sourceText = getters[from].trim();
    if (!sourceText) return;
    const targetText = getters[to].trim();
    const merged = targetText ? `${targetText}\n\n${sourceText}` : sourceText;
    setters[to](merged);
    setters[from]("");
    showToast(`Isi dipindahkan ke ${labels[to]}. Klik Simpan Perubahan untuk menerapkan.`, "info");
  }

  function applyAutoUntangleDraft() {
    if (!candidate) return;
    const result = untangleCandidateSections({
      pendidikan: editEdu,
      tabel_pendidikan: candidate.tabel_pendidikan,
      pengalaman_kerja: editExp,
      tabel_pengalaman: "",
      sertifikat: editCert,
      organisasi: editOrg,
      tentang_saya: editAbout,
      profil_lengkap_raw: candidate.profil_lengkap_raw,
    });
    setEditEdu(result.education);
    setEditExp(result.experience);
    setEditCert(result.certificates);
    setEditOrg(result.organizations);
    setEditAbout(result.about);
    if (result.extraSkills.length > 0) {
      const currentSkills = editSkills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const sk of result.extraSkills) {
        if (!currentSkills.some((c) => c.toLowerCase() === sk.toLowerCase())) {
          currentSkills.push(sk);
        }
      }
      setEditSkills(currentSkills.join(", "));
    }
    showToast(
      result.wasUntangled
        ? "Bagian yang tertukar berhasil dirapikan. Klik Simpan Perubahan."
        : "Susunan bagian profil sudah rapi.",
      result.wasUntangled ? "success" : "info"
    );
  }

  async function handleSaveProfileEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate) return;
    const cleanName = editNama.trim();
    if (cleanName.length < 2) {
      showToast("Nama lengkap minimal 2 karakter.", "error");
      return;
    }
    const parsedYears = Number.parseFloat(editExpYears || "0");
    if (!Number.isFinite(parsedYears) || parsedYears < 0 || parsedYears > 60) {
      showToast("Total pengalaman harus antara 0 sampai 60 tahun.", "error");
      return;
    }
    const cleanEmail = editEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      showToast("Format email tidak valid.", "error");
      return;
    }
    const parsedSkills = editSkills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingProfileEdit(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: cleanName,
          email: cleanEmail,
          lokasi: editLokasi.trim(),
          gaji_raw: editGaji.trim(),
          skills_list: parsedSkills,
          tentang_saya: editAbout.trim(),
          pengalaman_kerja: editExp.trim(),
          pendidikan: editEdu.trim(),
          sertifikat: editCert.trim(),
          organisasi: editOrg.trim(),
          pengalaman_tahun: Math.round(parsedYears * 10) / 10,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan perubahan profil.", "error");
        return;
      }
      if (data.candidate) {
        onUpdateCandidate(candidate.id, {
          nama: data.candidate.nama,
          email: data.candidate.email,
          lokasi: data.candidate.lokasi,
          gaji_raw: data.candidate.gaji_raw,
          gaji_rp: data.candidate.gaji_rp,
          skills_list: data.candidate.skills_list,
          skill_kriteria: data.candidate.skill_kriteria,
          tentang_saya: data.candidate.tentang_saya,
          pengalaman_kerja: data.candidate.pengalaman_kerja,
          tabel_pengalaman: data.candidate.tabel_pengalaman,
          pengalaman_raw: data.candidate.pengalaman_raw,
          pengalaman_tahun: data.candidate.pengalaman_tahun,
          pendidikan: data.candidate.pendidikan,
          tabel_pendidikan: data.candidate.tabel_pendidikan,
          sertifikat: data.candidate.sertifikat,
          organisasi: data.candidate.organisasi,
        });
      }
      setEditingProfile(false);
      showToast(
        "Profil kandidat diperbarui dan skor dihitung ulang.",
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingProfileEdit(false);
    }
  }

  async function handleDeleteCandidate() {
    if (!candidate) return;
    setDeletingCandidate(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menghapus pelamar.", "error");
        return;
      }
      showToast(`Pelamar "${candidate.nama}" dihapus permanen.`, "success");
      onDeleted?.(candidate.id);
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setDeletingCandidate(false);
    }
  }

  const strongThreshold = waSettings.score_thresholds.strong;
  const mediumThreshold = waSettings.score_thresholds.medium;

  const drawerScoreCls =
    candidate.maxPoints === 0
      ? "bg-zinc-100 text-zinc-600 border-zinc-200"
      : candidate.score >= strongThreshold
        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
        : candidate.score >= mediumThreshold
          ? "bg-amber-50 text-amber-800 border-amber-200"
          : "bg-rose-50 text-rose-700 border-rose-200";

  const drawerMetaItems = [
    PLATFORM_META[candidate.source_platform]?.label ||
      candidate.source_platform,
    candidate.tanggal_melamar ? `Melamar ${candidate.tanggal_melamar}` : "",
    candidate.talent_pool ? "Tersimpan di Talent Pool" : "",
  ].filter(Boolean);

  return (
    <Drawer
      open={Boolean(candidate)}
      onClose={onClose}
      widthClass="max-w-2xl"
      title={
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate">{candidate.nama}</span>
          <span
            className={`text-xs px-2 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
              candidate.maxPoints === 0
                ? "font-medium"
                : "font-mono-num font-bold"
            } ${drawerScoreCls}`}
          >
            {candidate.maxPoints === 0
              ? "Belum dinilai"
              : `${candidate.score}%`}
          </span>
        </div>
      }
      subtitle={
        drawerMetaItems.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
            <span>{drawerMetaItems.join(" · ")}</span>
          </div>
        ) : undefined
      }
      headerExtra={
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40">
            <Select
              compact
              aria-label="Ubah stage kandidat"
              value={candidate.stage}
              onChange={(e) => {
                const nextStage = e.target.value as CandidateStage;
                void onChangeStage(candidate.id, nextStage);
                if (nextStage === "interview") {
                  setTab("interview");
                  setPromptScheduleBanner(true);
                  setRejectPromptOpen(false);
                } else if (nextStage === "rejected") {
                  setRejectReason("");
                  setRejectExtra("");
                  setRejectAddPool(Boolean(candidate.talent_pool));
                  setRejectPromptOpen(true);
                } else {
                  setRejectPromptOpen(false);
                }
              }}
            >
              <option value="new">Baru Masuk</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="interview">Interview</option>
              <option value="offer">Offer</option>
              <option value="rejected">Ditolak</option>
            </Select>
          </div>
          <Button
            variant={candidate.shortlisted ? "accent-star" : "secondary"}
            size="sm"
            title="Tandai kandidat unggulan untuk lowongan ini"
            onClick={() =>
              onToggleShortlist(candidate.id, !candidate.shortlisted)
            }
          >
            <Star
              className={`h-3.5 w-3.5 ${
                candidate.shortlisted
                  ? "text-amber-500 fill-amber-400"
                  : "text-zinc-400"
              }`}
            />
            <span>Shortlist</span>
          </Button>
          <div className="relative" ref={moreMenuRef}>
            <Button
              variant="secondary"
              size="sm"
              aria-label="Menu aksi lainnya"
              aria-expanded={moreMenuOpen}
              aria-haspopup="menu"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
            >
              <span>Lainnya</span>
            </Button>
            {moreMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg z-30 text-xs space-y-0.5 ui-popover-enter"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setTab("profile");
                    openProfileEditor();
                  }}
                  className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5 text-zinc-500" />
                  <span>Edit &amp; Rapikan Profil</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void toggleTalentPool();
                  }}
                  className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                >
                  <Bookmark className="h-3.5 w-3.5 text-zinc-500" />
                  <span>
                    {candidate.talent_pool
                      ? "Keluarkan dari Talent Pool"
                      : "Simpan ke Talent Pool"}
                  </span>
                </button>
                {transferableJobs.length > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setTab("profile");
                      setMoveJobPanelOpen(true);
                    }}
                    className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                  >
                    <FolderInput className="h-3.5 w-3.5 text-zinc-500" />
                    <span>Pindahkan ke Lowongan Lain</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    if (isCandidateBlacklisted(candidate.talent_tags)) {
                      void handleToggleBlacklist(false);
                    } else {
                      setTab("profile");
                      setBlacklistOpen(true);
                    }
                  }}
                  className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                >
                  <Ban className="h-3.5 w-3.5 text-rose-600" />
                  <span>
                    {isCandidateBlacklisted(candidate.talent_tags)
                      ? "Cabut Status Blacklist"
                      : "Tandai Blacklist"}
                  </span>
                </button>
                {isAdmin && (
                  <>
                    <div className="my-1 border-t border-zinc-100" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setTab("profile");
                        setConfirmDelete(true);
                      }}
                      className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Pelamar</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      }
      tabsBar={
        <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-0.5 sm:gap-1">
          {(
            [
              ["profile", "Profil", "Profil"],
              ["cv", "CV", "Dokumen CV"],
              ["interview", "Interview", "Interview & WA"],
              ["notes", `Catatan (${notes.length})`, `Catatan (${notes.length})`],
            ] as const
          ).map(([k, mobileLbl, desktopLbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-1 sm:px-3 py-2 text-[11px] sm:text-xs text-center transition cursor-pointer border-b-2 -mb-px whitespace-nowrap ${
                tab === k
                  ? "border-zinc-900 text-zinc-950 font-semibold"
                  : "border-transparent text-zinc-500 hover:text-zinc-900"
              }`}
            >
              <span className="sm:hidden">{mobileLbl}</span>
              <span className="hidden sm:inline">{desktopLbl}</span>
            </button>
          ))}
        </div>
      }
    >
      <div className="space-y-4">
        {isCandidateBlacklisted(candidate.talent_tags) && (() => {
          const latestBlNote = notes
            .map((n) => parseBlacklistNote(n.note))
            .find((txt): txt is string => Boolean(txt));
          return (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
              <div className="flex items-start gap-2 min-w-0">
                <Ban className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">
                    Peringatan Blacklist Lintas Lowongan
                  </span>
                  {latestBlNote ? (
                    <span className="block text-[11px] text-rose-800 mt-0.5">
                      Alasan: {latestBlNote}
                    </span>
                  ) : null}
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={savingBlacklist}
                onClick={() => void handleToggleBlacklist(false)}
              >
                Cabut Blacklist
              </Button>
            </div>
          );
        })()}

        {blacklistOpen && !isCandidateBlacklisted(candidate.talent_tags) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleToggleBlacklist(true, blacklistReason);
            }}
            className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2.5 text-xs"
          >
            <div className="font-semibold text-rose-950">
              Tandai Blacklist / Jangan Dipanggil Ulang
            </div>
            <Input
              compact
              value={blacklistReason}
              onChange={(e) => setBlacklistReason(e.target.value)}
              placeholder="Contoh: Mangkir interview 2x tanpa kabar / perilaku tidak sesuai"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setBlacklistOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive-outline"
                size="sm"
                loading={savingBlacklist}
              >
                Simpan Blacklist Lintas Lowongan
              </Button>
            </div>
          </form>
        )}

        {rejectPromptOpen && candidate.stage === "rejected" && (() => {
          const cleanRejectPhone = normalizePhone(candidate.phone);
          const rejectWaHref =
            cleanRejectPhone.length >= 9
              ? buildWhatsAppUrl(
                  cleanRejectPhone,
                  renderWaTemplate(waSettings, "reject", {
                    nama: candidate.nama,
                    posisi: jobTitle,
                  }),
                  waMode
                )
              : null;
          return (
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-rose-900">
                Catat Alasan Penolakan (Opsional)
              </span>
              <button
                type="button"
                onClick={() => setRejectPromptOpen(false)}
                className="text-[11px] text-rose-700 hover:underline cursor-pointer"
              >
                Lewati
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {waSettings.reject_reasons.map((reason) => {
                const active = rejectReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setRejectReason(active ? "" : reason)}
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
              value={rejectExtra}
              onChange={(e) => setRejectExtra(e.target.value)}
              placeholder="Catatan tambahan singkat (opsional)..."
              className="bg-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex items-center gap-2 text-[11px] text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rejectAddPool}
                  onChange={(e) => setRejectAddPool(e.target.checked)}
                  className="rounded accent-zinc-900"
                />
                <span>Simpan juga ke Talent Pool sebagai cadangan</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {rejectWaHref ? (
                  <a
                    href={rejectWaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="secondary" size="sm">
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Kirim WA Penolakan</span>
                    </Button>
                  </a>
                ) : null}
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingRejectReason}
                  onClick={handleSaveRejectReason}
                >
                  Simpan Alasan
                </Button>
              </div>
            </div>
          </div>
          );
        })()}

        {history.length > 0 && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 space-y-1.5 text-xs text-zinc-900">
            <div className="flex items-center gap-1.5 font-semibold">
              <History className="h-4 w-4 text-zinc-700 shrink-0" />
              <span>
                Riwayat Lintas Lowongan: Pernah melamar di {history.length}{" "}
                posisi lain
              </span>
            </div>
            <div className="space-y-1">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white border border-zinc-200 px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <Link
                      href={`/jobs/${h.job_slug}`}
                      className="font-semibold text-zinc-900 hover:underline"
                    >
                      {h.job_title}
                    </Link>{" "}
                    <span className="text-zinc-500">
                      ({h.tanggal_melamar})
                    </span>
                    {h.latest_note ? (
                      <div className="text-zinc-600 mt-0.5">
                        Catatan: {h.latest_note}
                      </div>
                    ) : null}
                  </div>
                  <StagePill stage={h.stage} />
                </div>
              ))}
            </div>
          </div>
        )}

        {(candidate.secondary_sources || []).length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
            <History className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Kandidat ini mengirimkan lamaran lebih dari sekali pada lowongan
              ini. Data terbaru telah digabungkan otomatis.
            </span>
          </div>
        )}

        {tab === "profile" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden text-xs">
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  {candidate.email ? (
                    <button
                      type="button"
                      onClick={() => copyText(candidate.email, "Email")}
                      className="inline-flex items-center gap-1.5 text-zinc-700 hover:text-zinc-950 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate">{candidate.email}</span>
                      <Copy className="h-3 w-3 text-zinc-400 shrink-0" />
                    </button>
                  ) : null}
                  {candidate.phone ? (
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(candidate.phone, "No. WhatsApp")}
                        className="inline-flex items-center gap-1.5 text-zinc-700 hover:text-zinc-950 cursor-pointer"
                      >
                        <Phone className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        <span className="font-mono-num">{candidate.phone}</span>
                        <Copy className="h-3 w-3 text-zinc-400 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPhone((v) => !v)}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900 hover:underline cursor-pointer"
                      >
                        {editingPhone ? "Tutup" : "Ubah"}
                      </button>
                    </div>
                  ) : null}
                  {!candidate.email && !candidate.phone ? (
                    <span className="text-zinc-500">
                      Kontak belum tersedia di profil ini
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {candidate.phone ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setTab("interview")}
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Undang WA</span>
                    </Button>
                  ) : null}
                  {candidate.cv_file_path ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setTab("cv")}
                    >
                      <FileText className="h-3.5 w-3.5 text-zinc-600" />
                      <span>Lihat CV</span>
                    </Button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      editingProfile
                        ? setEditingProfile(false)
                        : openProfileEditor()
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 h-8 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{editingProfile ? "Tutup Edit" : "Edit Profil"}</span>
                  </button>
                </div>
              </div>

              {(isSuspiciousCandidateName(candidate.nama) ||
                !candidate.phone?.trim() ||
                editingPhone ||
                candidate.talent_pool ||
                getVisibleTalentTags(candidate.talent_tags).length > 0 ||
                (moveJobPanelOpen && transferableJobs.length > 0)) && (
                <div className="px-4 py-2.5 border-t border-zinc-100 bg-zinc-50/50 space-y-2.5">
                  {isSuspiciousCandidateName(candidate.nama) && (
                    <form
                      onSubmit={handleSaveQuickCvInfo}
                      className="flex items-center gap-2"
                    >
                      <Input
                        compact
                        value={quickNameDraft}
                        onChange={(e) => setQuickNameDraft(e.target.value)}
                        placeholder="Koreksi nama lengkap sesuai CV..."
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        loading={savingQuickCvInfo}
                      >
                        Simpan Nama
                      </Button>
                    </form>
                  )}

                  {(!candidate.phone?.trim() || editingPhone) && (
                    <div className="flex items-center gap-2">
                      <Input
                        compact
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder="Isi / tempel No. WhatsApp (contoh: 081234567890)"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={savingPhone}
                        onClick={savePhone}
                      >
                        Simpan WA
                      </Button>
                    </div>
                  )}

                  {(candidate.talent_pool ||
                    getVisibleTalentTags(candidate.talent_tags).length > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-zinc-500">
                        Tag Talent Pool:
                      </span>
                      {getVisibleTalentTags(candidate.talent_tags).map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-[11px] text-zinc-800"
                        >
                          {t}
                        </span>
                      ))}
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={tagDraft}
                          onChange={(e) => setTagDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addTalentTag();
                            }
                          }}
                          placeholder="Tambah tag + Enter"
                          className="h-6 rounded-md border border-zinc-300 bg-white px-2 text-[11px] w-32"
                        />
                      </div>
                    </div>
                  )}

                  {moveJobPanelOpen && transferableJobs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-zinc-600 font-medium shrink-0">
                        Pindahkan ke lowongan lain:
                      </span>
                      <div className="flex-1 min-w-[170px]">
                        <Select
                          compact
                          aria-label="Pilih lowongan tujuan"
                          value={moveJobId}
                          onChange={(e) => setMoveJobId(e.target.value)}
                        >
                          <option value="">Pilih posisi tujuan...</option>
                          {transferableJobs.map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.title}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!moveJobId}
                        loading={movingJob}
                        onClick={handleMoveCandidateJob}
                      >
                        Pindahkan
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={movingJob}
                        onClick={() => setMoveJobPanelOpen(false)}
                      >
                        Batal
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {candidate.ai_summary ? (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
                  Ringkasan Otomatis CV
                </div>
                <p className="text-xs text-zinc-800 leading-relaxed">
                  {candidate.ai_summary}
                </p>
              </div>
            ) : null}

            <CriteriaEvaluationCard reasons={candidate.reasons} columns={1} />

            {editingProfile && (
              <form
                onSubmit={handleSaveProfileEdit}
                className="rounded-xl border border-zinc-300 bg-white overflow-hidden"
              >
                <div className="px-4 py-2.5 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                    <Pencil className="h-3.5 w-3.5 text-zinc-700" />
                    <span>Edit &amp; Pindahkan Bagian Profil</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={applyAutoUntangleDraft}
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Rapikan Otomatis</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const prevEdu = editEdu;
                        setEditEdu(editExp);
                        setEditExp(prevEdu);
                        showToast(
                          "Isi Pendidikan dan Pengalaman ditukar. Klik Simpan Perubahan.",
                          "info"
                        );
                      }}
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      <span>Tukar Pendidikan &amp; Pengalaman</span>
                    </Button>
                  </div>
                </div>

                <div className="p-4 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Nama Lengkap
                      </span>
                      <Input
                        compact
                        value={editNama}
                        onChange={(e) => setEditNama(e.target.value)}
                        placeholder="Nama lengkap kandidat"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Email Kandidat
                      </span>
                      <Input
                        compact
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="nama@email.com"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Domisili
                      </span>
                      <Input
                        compact
                        value={editLokasi}
                        onChange={(e) => setEditLokasi(e.target.value)}
                        placeholder="Contoh: Makassar"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Ekspektasi Gaji
                      </span>
                      <Input
                        compact
                        value={editGaji}
                        onChange={(e) => setEditGaji(e.target.value)}
                        placeholder="Contoh: Rp 4.500.000"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Total Pengalaman (tahun)
                      </span>
                      <Input
                        compact
                        type="number"
                        step="0.1"
                        min="0"
                        max="60"
                        value={editExpYears}
                        onChange={(e) => setEditExpYears(e.target.value)}
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Skill (pisahkan dengan koma)
                      </span>
                      <Input
                        compact
                        value={editSkills}
                        onChange={(e) => setEditSkills(e.target.value)}
                        placeholder="Excel, Accurate, Pajak"
                      />
                    </label>
                  </div>

                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold text-zinc-700">
                      Tentang Saya
                    </span>
                    <Textarea
                      rows={3}
                      value={editAbout}
                      onChange={(e) => setEditAbout(e.target.value)}
                      placeholder="Ringkasan profil diri kandidat..."
                      className="text-xs"
                    />
                  </label>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Pengalaman Kerja
                      </span>
                      {editExp.trim() ? (
                        <select
                          aria-label="Pindahkan isi pengalaman kerja ke bagian lain"
                          value=""
                          onChange={(e) => {
                            const target = e.target.value as EditableSectionKey;
                            if (target) moveSectionDraft("exp", target);
                          }}
                          className="h-6 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] text-zinc-600 cursor-pointer"
                        >
                          <option value="">Pindahkan isi ke...</option>
                          <option value="edu">Pendidikan</option>
                          <option value="cert">Sertifikat &amp; Pelatihan</option>
                          <option value="org">Organisasi &amp; Relawan</option>
                          <option value="about">Tentang Saya</option>
                        </select>
                      ) : null}
                    </div>
                    <Textarea
                      rows={5}
                      value={editExp}
                      onChange={(e) => setEditExp(e.target.value)}
                      placeholder="Jabatan, periode, nama perusahaan, dan tanggung jawab..."
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-700">
                        Pendidikan
                      </span>
                      {editEdu.trim() ? (
                        <select
                          aria-label="Pindahkan isi pendidikan ke bagian lain"
                          value=""
                          onChange={(e) => {
                            const target = e.target.value as EditableSectionKey;
                            if (target) moveSectionDraft("edu", target);
                          }}
                          className="h-6 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] text-zinc-600 cursor-pointer"
                        >
                          <option value="">Pindahkan isi ke...</option>
                          <option value="exp">Pengalaman Kerja</option>
                          <option value="cert">Sertifikat &amp; Pelatihan</option>
                          <option value="org">Organisasi &amp; Relawan</option>
                          <option value="about">Tentang Saya</option>
                        </select>
                      ) : null}
                    </div>
                    <Textarea
                      rows={4}
                      value={editEdu}
                      onChange={(e) => setEditEdu(e.target.value)}
                      placeholder="Sekolah/kampus, jurusan, periode, dan IPK..."
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-700">
                          Sertifikat &amp; Pelatihan
                        </span>
                        {editCert.trim() ? (
                          <select
                            aria-label="Pindahkan isi sertifikat ke bagian lain"
                            value=""
                            onChange={(e) => {
                              const target = e.target.value as EditableSectionKey;
                              if (target) moveSectionDraft("cert", target);
                            }}
                            className="h-6 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] text-zinc-600 cursor-pointer"
                          >
                            <option value="">Pindahkan ke...</option>
                            <option value="exp">Pengalaman</option>
                            <option value="edu">Pendidikan</option>
                            <option value="org">Organisasi</option>
                          </select>
                        ) : null}
                      </div>
                      <Textarea
                        rows={3}
                        value={editCert}
                        onChange={(e) => setEditCert(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-700">
                          Organisasi &amp; Relawan
                        </span>
                        {editOrg.trim() ? (
                          <select
                            aria-label="Pindahkan isi organisasi ke bagian lain"
                            value=""
                            onChange={(e) => {
                              const target = e.target.value as EditableSectionKey;
                              if (target) moveSectionDraft("org", target);
                            }}
                            className="h-6 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] text-zinc-600 cursor-pointer"
                          >
                            <option value="">Pindahkan ke...</option>
                            <option value="exp">Pengalaman</option>
                            <option value="edu">Pendidikan</option>
                            <option value="cert">Sertifikat</option>
                          </select>
                        ) : null}
                      </div>
                      <Textarea
                        rows={3}
                        value={editOrg}
                        onChange={(e) => setEditOrg(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={savingProfileEdit}
                      onClick={() => setEditingProfile(false)}
                    >
                      Batal
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={savingProfileEdit}
                    >
                      Simpan Perubahan
                    </Button>
                  </div>
                </div>
              </form>
            )}

            <ProfileSectionsView
              candidate={candidate}
              highlightKeywords={highlightKeywords}
              onReparseCv={handleReparseCv}
              reparsingCv={reparsingCv}
              onOpenCvTab={() => setTab("cv")}
            />

            {isAdmin && confirmDelete && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs">
                <div className="space-y-2 text-rose-900">
                  <div>
                    Hapus permanen data dan file CV{" "}
                    <strong>{candidate.nama}</strong>?
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={deletingCandidate}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Batal
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      loading={deletingCandidate}
                      onClick={handleDeleteCandidate}
                    >
                      Ya, Hapus
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "cv" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
            <input
              ref={cvInputRef}
              type="file"
              accept=".pdf,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void handleAttachCvFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {loadingCv ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Skeleton className="h-4 w-44" />
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-8 w-24 rounded-lg" />
                    <Skeleton className="h-8 w-24 rounded-lg" />
                  </div>
                </div>
                <Skeleton className="h-[520px] w-full rounded-lg" />
              </div>
            ) : cvUrl ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-600">
                    Pratinjau Dokumen CV
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={reparsingCv}
                      onClick={handleReparseCv}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Baca Ulang CV</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={uploadingCv}
                      onClick={() => cvInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Ganti File CV</span>
                    </Button>
                    <a href={cvUrl} target="_blank" rel="noreferrer">
                      <Button variant="secondary" size="sm">
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Buka Tab Baru</span>
                      </Button>
                    </a>
                    <a href={cvUrl} download>
                      <Button variant="primary" size="sm">
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </Button>
                    </a>
                  </div>
                </div>
                {(!candidate.phone?.trim() ||
                  (candidate.ai_summary || "").includes("scan gambar") ||
                  isSuspiciousCandidateName(candidate.nama)) && (
                  <form
                    onSubmit={handleSaveQuickCvInfo}
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2"
                  >
                    <div className="text-xs font-semibold text-amber-900">
                      Lengkapi Nama &amp; No. WA langsung dari CV di bawah
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                      <Input
                        compact
                        value={quickNameDraft}
                        onChange={(e) => setQuickNameDraft(e.target.value)}
                        placeholder="Nama lengkap sesuai CV"
                      />
                      <Input
                        compact
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder="No. WhatsApp (08xx / 628xx)"
                        className="font-mono-num"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        loading={savingQuickCvInfo}
                      >
                        Simpan
                      </Button>
                    </div>
                  </form>
                )}

                <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>
                    Dokumen CV siap dilihat langsung di bawah ini.
                  </span>
                </div>

                {cvIsPdf ? (
                  <iframe
                    src={`${cvUrl}#navpanes=0&view=FitH`}
                    title={`CV ${candidate.nama}`}
                    className="w-full h-[76vh] rounded-lg border border-zinc-200 bg-zinc-100"
                  />
                ) : cvIsImage ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 flex justify-center">
                    <img
                      src={cvUrl}
                      alt={`CV ${candidate.nama}`}
                      className="max-w-full max-h-[76vh] object-contain rounded"
                    />
                  </div>
                ) : (
                  <div className="py-10 text-center text-xs text-zinc-500 space-y-2">
                    <FileText className="h-8 w-8 mx-auto text-zinc-400" />
                    <p>
                      File berformat DOCX. Klik tombol Download di atas untuk
                      membuka dokumen asli.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-xs text-zinc-500 space-y-3">
                <FileText className="h-8 w-8 mx-auto text-zinc-300" />
                <p>
                  Kandidat ini berasal dari profil{" "}
                  {PLATFORM_META[candidate.source_platform]?.label} tanpa
                  lampiran file PDF.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={uploadingCv}
                  onClick={() => cvInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Lampirkan CV (PDF / DOCX / Foto)</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === "interview" && (
          <div className="space-y-4">
            {(promptScheduleBanner ||
              (candidate.stage === "interview" && !interviewDate)) && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700 flex items-start gap-2">
                <Calendar className="h-4 w-4 text-zinc-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-zinc-900">
                    Kandidat berada di tahap Interview.
                  </span>{" "}
                  Isi <strong>Tanggal</strong> &amp; <strong>Jam</strong> di
                  bawah lalu klik <strong>Simpan Jadwal</strong> (atau langsung{" "}
                  <strong>Buka WA</strong>) agar tercatat di menu Jadwal
                  Interview.
                </div>
              </div>
            )}
            <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  <span>1 Klik Undang Interview via WhatsApp</span>
                </div>
                <div className="flex items-center gap-2">
                  {candidate.whatsapp_invited_at ? (
                    <span className="text-[11px] text-emerald-700 font-medium">
                      Pernah diundang{" "}
                      {new Date(candidate.whatsapp_invited_at).toLocaleDateString(
                        "id-ID"
                      )}
                    </span>
                  ) : null}
                  <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 text-[11px] font-medium">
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
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["interview", "Undangan Interview"],
                    ["test", "Tes Praktik"],
                    ["reminder", "Pengingat Jadwal"],
                    ["reject", "Belum Lolos"],
                  ] as const
                ).map(([tplKey, tplLabel]) => (
                  <button
                    key={tplKey}
                    type="button"
                    onClick={() => {
                      setWaTemplate(tplKey);
                      setWaMessage(
                        renderWaTemplate(waSettings, tplKey, {
                          nama: candidate.nama,
                          posisi: jobTitle,
                          dateStr: interviewDate,
                          timeStr: interviewTime,
                          locationStr: interviewLocation,
                        })
                      );
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                      waTemplate === tplKey
                        ? "bg-zinc-900 text-white border-zinc-900"
                        : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                    }`}
                  >
                    {tplLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-600">
                    No. WhatsApp Kandidat
                  </label>
                  <Input
                    compact
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    placeholder="0812xxxxxxxx"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-600">
                    Tanggal Interview
                  </label>
                  <Input
                    compact
                    type="date"
                    value={interviewDate}
                    onChange={(e) => {
                      setInterviewDate(e.target.value);
                      setWaMessage(
                        renderWaTemplate(waSettings, waTemplate, {
                          nama: candidate.nama,
                          posisi: jobTitle,
                          dateStr: e.target.value,
                          timeStr: interviewTime,
                          locationStr: interviewLocation,
                        })
                      );
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-600">
                    Jam ({waSettings.timezone})
                  </label>
                  <Input
                    compact
                    type="time"
                    value={interviewTime}
                    onChange={(e) => {
                      setInterviewTime(e.target.value);
                      setWaMessage(
                        renderWaTemplate(waSettings, waTemplate, {
                          nama: candidate.nama,
                          posisi: jobTitle,
                          dateStr: interviewDate,
                          timeStr: e.target.value,
                          locationStr: interviewLocation,
                        })
                      );
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-600">
                    Lokasi / Link Meet
                  </label>
                  <Input
                    compact
                    value={interviewLocation}
                    onChange={(e) => {
                      setInterviewLocation(e.target.value);
                      setWaMessage(
                        renderWaTemplate(waSettings, waTemplate, {
                          nama: candidate.nama,
                          posisi: jobTitle,
                          dateStr: interviewDate,
                          timeStr: interviewTime,
                          locationStr: e.target.value,
                        })
                      );
                    }}
                    placeholder={waSettings.default_location}
                  />
                </div>
              </div>

              <Textarea
                rows={3}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
              />

              <p className="text-[11px] text-zinc-500">
                WhatsApp akan terbuka dengan pesan terisi otomatis. Tekan Kirim
                atau Enter di WhatsApp untuk mengirim ke kandidat.
              </p>

              {waPopupBlocked && lastWaUrl ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                  <span>
                    Browser memblokir jendela baru otomatis. Buka langsung lewat
                    tautan di samping:
                  </span>
                  <a
                    href={lastWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="primary" size="sm">
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka WhatsApp Sekarang</span>
                    </Button>
                  </a>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={savingSchedule}
                    onClick={saveScheduleToNotes}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Simpan Jadwal</span>
                  </Button>
                  {hasSavedSchedule ? (
                    <Button
                      variant="destructive-outline"
                      size="sm"
                      disabled={savingSchedule || cancellingSchedule}
                      onClick={() => setCancelScheduleOpen((v) => !v)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Batalkan Jadwal</span>
                    </Button>
                  ) : null}
                  {interviewDate ? (
                    <>
                      <a
                        href={buildGoogleCalendarUrl({
                          candidateName: candidate.nama,
                          jobTitle,
                          date: interviewDate,
                          time: interviewTime,
                          location: interviewLocation,
                          phone: normalizePhone(phoneDraft || candidate.phone),
                          email: candidate.email,
                          timezone: waSettings.timezone,
                          durationMinutes: waSettings.default_interview_duration_minutes,
                        })}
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
                        onClick={() => {
                          const ics = buildIcsContent({
                            candidateName: candidate.nama,
                            jobTitle,
                            date: interviewDate,
                            time: interviewTime,
                            location: interviewLocation,
                            phone: normalizePhone(phoneDraft || candidate.phone),
                            email: candidate.email,
                            timezone: waSettings.timezone,
                            durationMinutes: waSettings.default_interview_duration_minutes,
                            appName: waSettings.app_name,
                            calendarDomain: APP_BRAND.calendarDomain,
                          });
                          const blob = new Blob([ics], {
                            type: "text/calendar;charset=utf-8",
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `interview-${candidate.nama
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, "-")}-${interviewDate}.ics`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>.ics</span>
                      </Button>
                    </>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!waMessage.trim()}
                    onClick={() => void copyText(waMessage, "Pesan WhatsApp")}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin Pesan</span>
                  </Button>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  loading={sendingWa}
                  onClick={handleSendWaInvite}
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>
                    {waTemplate === "reject"
                      ? "Buka WA & Tolak"
                      : waTemplate === "reminder"
                        ? "Buka Pengingat WA"
                        : "Buka WA & Pindah ke Interview"}
                  </span>
                </Button>
              </div>

              {cancelScheduleOpen ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 space-y-2.5 text-xs">
                  <div className="font-semibold text-rose-900">
                    Batalkan jadwal interview kandidat ini?
                  </div>
                  <Input
                    compact
                    value={cancelScheduleReason}
                    onChange={(e) => setCancelScheduleReason(e.target.value)}
                    placeholder="Alasan pembatalan (opsional, misal: reschedule minggu depan)"
                    className="bg-white"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="destructive"
                      size="sm"
                      loading={cancellingSchedule}
                      onClick={() => void handleCancelSchedule(true)}
                    >
                      Kembalikan ke Shortlist
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={cancellingSchedule}
                      onClick={() => void handleCancelSchedule(false)}
                    >
                      Hapus Tanggal Saja
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={cancellingSchedule}
                      onClick={() => setCancelScheduleOpen(false)}
                    >
                      Tutup
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <form
              onSubmit={handleSaveScorecard}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-zinc-900">
                  Penilaian Interview (Skala 1 sampai 5)
                </div>
                {avgScorecard ? (
                  <span className="font-mono-num text-xs font-bold text-zinc-900 bg-zinc-100 border border-zinc-200 px-2 py-0.5 rounded-full">
                    Rata-rata: {avgScorecard} / 5
                  </span>
                ) : null}
              </div>

              {scoreNeedsMigration ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Fitur penilaian interview belum aktif pada sistem ini.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    {(
                      [
                        [
                          waSettings.scorecard_labels.communication,
                          commScore,
                          setCommScore,
                        ],
                        [
                          waSettings.scorecard_labels.technical,
                          techScore,
                          setTechScore,
                        ],
                        [
                          waSettings.scorecard_labels.attitude,
                          attScore,
                          setAttScore,
                        ],
                        [
                          waSettings.scorecard_labels.culture_fit,
                          cultScore,
                          setCultScore,
                        ],
                      ] as const
                    ).map(([lbl, val, setter]) => (
                      <div key={lbl} className="space-y-1">
                        <label className="text-[11px] font-medium text-zinc-600 block">
                          {lbl}
                        </label>
                        <Select
                          compact
                          value={val}
                          onChange={(e) => setter(Number(e.target.value))}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n} / 5
                            </option>
                          ))}
                        </Select>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-start">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-zinc-600 block">
                        Rekomendasi Akhir
                      </label>
                      <Select
                        compact
                        value={recValue}
                        onChange={(e) =>
                          setRecValue(e.target.value as "hire" | "hold" | "no")
                        }
                      >
                        <option value="hire">Lanjut Rekrut (Hire)</option>
                        <option value="hold">Pertimbangkan (Hold)</option>
                        <option value="no">Tidak Lanjut (No)</option>
                      </Select>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[11px] font-medium text-zinc-600 block">
                        Ringkasan Hasil Interview
                      </label>
                      <Input
                        compact
                        value={scoreNotes}
                        onChange={(e) => setScoreNotes(e.target.value)}
                        placeholder="Kelebihan, kekurangan, dan kesepakatan gaji..."
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      loading={savingScorecard}
                    >
                      Simpan Penilaian
                    </Button>
                  </div>

                  {scorecards.length > 0 && (
                    <div className="pt-2 border-t border-zinc-100 space-y-2">
                      {scorecards.map((sc) => (
                        <div
                          key={sc.id}
                          className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-zinc-900">
                              {sc.reviewer?.full_name || "Penilai"}
                            </span>
                            <span className="font-mono-num text-[11px] text-zinc-800 font-semibold">
                              {waSettings.scorecard_labels.communication.slice(0, 3)}{" "}
                              {sc.communication} ·{" "}
                              {waSettings.scorecard_labels.technical.slice(0, 3)}{" "}
                              {sc.technical} ·{" "}
                              {waSettings.scorecard_labels.attitude.slice(0, 3)}{" "}
                              {sc.attitude} ·{" "}
                              {waSettings.scorecard_labels.culture_fit.slice(0, 3)}{" "}
                              {sc.culture_fit} ({sc.recommendation.toUpperCase()})
                            </span>
                          </div>
                          {sc.notes ? (
                            <p className="text-[11px] text-zinc-600">
                              {sc.notes}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </form>
          </div>
        )}

        {tab === "notes" && (
          <div className="space-y-4">
            <form
              onSubmit={handleAddNote}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5"
            >
              <label className="text-xs font-semibold text-zinc-800 block">
                Tambah Catatan Kolaboratif HR / User
              </label>
              <Textarea
                rows={3}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Contoh: Pengalaman Accurate bagus, lanjut jadwalkan interview minggu ini..."
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  loading={savingNote}
                  disabled={!newNote.trim()}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Kirim Catatan</span>
                </Button>
              </div>
            </form>

            {loadingNotes ? (
              <div className="space-y-2.5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                    <Skeleton className="h-3.5 w-full" />
                    <Skeleton className="h-3.5 w-3/4" />
                  </div>
                ))}
              </div>
            ) : notes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white py-8 text-center text-xs text-zinc-500">
                <MessageSquare className="h-6 w-6 mx-auto text-zinc-300 mb-2" />
                Belum ada catatan tim untuk kandidat ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-zinc-900">
                        {n.author?.full_name || "Anggota HR"}
                      </span>
                      <span className="font-mono-num text-zinc-400">
                        {new Date(n.created_at).toLocaleString("id-ID", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-700 whitespace-pre-line leading-relaxed">
                      {n.note}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
