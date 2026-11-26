"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileText,
  MessageCircle,
  RotateCcw,
  Search,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";
import { CriteriaEvaluationCard } from "@/components/screening/CriteriaEvaluationCard";
import { ProfileSectionsView } from "@/components/screening/ProfileSectionsView";
import { PlatformBadge, ScorePill, StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { isExternalJobPortal } from "@/lib/constants";
import { buildCandidateMetaLine } from "@/lib/format";
import { normalizePhone } from "@/lib/normalize";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";
import {
  buildWhatsAppUrl,
  DEFAULT_WA_SETTINGS,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

interface LastActionSnapshot {
  candidateId: string;
  nama: string;
  prevStage: CandidateStage;
  prevShortlisted: boolean;
  prevTalentPool: boolean;
  label: string;
}

const STAGE_DOT_CLASS: Record<CandidateStage, string> = {
  new: "bg-zinc-400",
  shortlisted: "bg-amber-500",
  interview: "bg-sky-500",
  offer: "bg-emerald-500",
  rejected: "bg-rose-500",
};

const RAIL_BATCH = 30;

const STAGE_LABEL: Record<CandidateStage, string> = {
  new: "Baru Masuk",
  shortlisted: "Shortlist",
  interview: "Interview",
  offer: "Offer",
  rejected: "Ditolak",
};

export function SpeedReviewView({
  candidates,
  jobTitle,
  highlightKeywords,
  waSettings = DEFAULT_WA_SETTINGS,
  onToggleShortlist,
  onChangeStage,
  onToggleTalentPool,
  onOpenFullDrawer,
  onUpdateCandidate,
  onRequestDelete,
}: {
  candidates: ScoredCandidate[];
  jobTitle: string;
  highlightKeywords: string[];
  waSettings?: WorkspaceWaSettings;
  onToggleShortlist: (id: string, next: boolean) => Promise<void>;
  onChangeStage: (
    id: string,
    stage: CandidateStage,
    options?: { shortlisted?: boolean; toastMessage?: string }
  ) => Promise<void>;
  onToggleTalentPool: (id: string, next: boolean) => Promise<void>;
  onOpenFullDrawer: (id: string) => void;
  onUpdateCandidate?: (
    id: string,
    patch: {
      tentang_saya?: string;
      pengalaman_kerja?: string;
      tabel_pengalaman?: string;
      pendidikan?: string;
      tabel_pendidikan?: string;
      sertifikat?: string;
      organisasi?: string;
      preferensi_kerja?: string;
      informasi_tambahan?: string;
      ai_summary?: string;
    }
  ) => void;
  onRequestDelete?: (candidate: ScoredCandidate) => void;
}) {
  const { showToast } = useToast();
  const [autoAdvance, setAutoAdvance] = React.useState(true);
  const [queueSearch, setQueueSearch] = React.useState("");
  const [mobileQueueOpen, setMobileQueueOpen] = React.useState(false);
  const [railVisibleCount, setRailVisibleCount] = React.useState(RAIL_BATCH);
  const [selectedId, setSelectedId] = React.useState<string | null>(
    candidates[0]?.id || null
  );
  const [cvUrl, setCvUrl] = React.useState<string | null>(null);
  const [cvIsImage, setCvIsImage] = React.useState(false);
  const [translatingProfile, setTranslatingProfile] = React.useState(false);
  const [lastAction, setLastAction] = React.useState<LastActionSnapshot | null>(
    null
  );
  const [reviewView, setReviewView] = React.useState<"split" | "profile" | "cv">(
    "split"
  );
  const railScrollRef = React.useRef<HTMLDivElement | null>(null);
  const activeRailItemRef = React.useRef<HTMLButtonElement | null>(null);
  const prevStateByActionKeyRef = React.useRef<
    Map<string, { stage: CandidateStage; shortlisted: boolean }>
  >(new Map());

  const queue = React.useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (!q) return true;
      return (
        c.nama.toLowerCase().includes(q) ||
        (c.lokasi || "").toLowerCase().includes(q)
      );
    });
  }, [candidates, queueSearch]);

  const lastActiveIndexRef = React.useRef(0);

  const activeIndex = React.useMemo(
    () => queue.findIndex((c) => c.id === selectedId),
    [queue, selectedId]
  );

  React.useEffect(() => {
    if (activeIndex >= 0) {
      lastActiveIndexRef.current = activeIndex;
    }
  }, [activeIndex]);

  React.useEffect(() => {
    if (
      queue.length > 0 &&
      (!selectedId || !queue.some((c) => c.id === selectedId))
    ) {
      const nextIdx = Math.min(lastActiveIndexRef.current, queue.length - 1);
      setSelectedId(queue[nextIdx].id);
    }
  }, [queue, selectedId]);

  const active =
    activeIndex >= 0 ? queue[activeIndex] : queue[0] || null;

  React.useEffect(() => {
    if (activeIndex >= railVisibleCount) {
      setRailVisibleCount(
        Math.ceil((activeIndex + 1) / RAIL_BATCH) * RAIL_BATCH
      );
    }
  }, [activeIndex, railVisibleCount]);

  React.useEffect(() => {
    const container = railScrollRef.current;
    const item = activeRailItemRef.current;
    if (!container || !item) return;
    const containerRect = container.getBoundingClientRect();
    if (containerRect.height <= 0) return;
    const itemRect = item.getBoundingClientRect();
    if (itemRect.bottom > containerRect.bottom - 8) {
      container.scrollBy({
        top: itemRect.bottom - containerRect.bottom + 8,
        behavior: "smooth",
      });
    } else if (itemRect.top < containerRect.top + 8) {
      container.scrollBy({
        top: itemRect.top - containerRect.top - 8,
        behavior: "smooth",
      });
    }
  }, [active?.id, railVisibleCount]);

  React.useEffect(() => {
    setCvUrl(null);
    setCvIsImage(false);
    if (!active?.cv_file_path) return;
    fetch(`/api/candidates/${active.id}/cv-url`)
      .then((r) => r.json())
      .then((d) => {
        if ((d.isPdf || d.isImage) && d.url) {
          setCvUrl(d.url);
          setCvIsImage(Boolean(d.isImage));
        }
      })
      .catch(() => {});
  }, [active?.id, active?.cv_file_path]);

  async function handleTranslateProfile() {
    if (!active || !onUpdateCandidate) return;
    setTranslatingProfile(true);
    try {
      const res = await fetch(`/api/candidates/${active.id}/translate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menerjemahkan profil.", "error");
        return;
      }
      if (data.patch) {
        onUpdateCandidate(active.id, data.patch);
      }
      showToast(
        "Teks profil kandidat berhasil diterjemahkan ke Bahasa Indonesia.",
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setTranslatingProfile(false);
    }
  }

  const decide = React.useCallback(
    async (
      action: "shortlist" | "interview" | "offer" | "reject" | "talent_pool"
    ) => {
      if (!active) return;

      const idx = queue.findIndex((c) => c.id === active.id);
      const nextCand =
        queue[idx + 1] || queue[idx - 1] || null;

      let label = "";
      let revertedToPrev = false;
      if (action === "shortlist") {
        const nextVal = !active.shortlisted;
        if (!nextVal) revertedToPrev = true;
        label = nextVal ? "Shortlist" : "Batal Shortlist";
        setLastAction({
          candidateId: active.id,
          nama: active.nama,
          prevStage: active.stage,
          prevShortlisted: active.shortlisted,
          prevTalentPool: Boolean(active.talent_pool),
          label,
        });
        await onToggleShortlist(active.id, nextVal);
      } else if (
        action === "interview" ||
        action === "offer" ||
        action === "reject"
      ) {
        const targetStage: CandidateStage =
          action === "reject" ? "rejected" : action;
        const actionKey = `${active.id}:${targetStage}`;
        if (active.stage === targetStage) {
          const prev = prevStateByActionKeyRef.current.get(actionKey);
          const restoreStage: CandidateStage =
            prev && prev.stage !== targetStage ? prev.stage : "new";
          const restoreShortlisted =
            prev && prev.stage !== targetStage ? prev.shortlisted : undefined;
          prevStateByActionKeyRef.current.delete(actionKey);
          revertedToPrev = true;
          label = `Kembali ke ${STAGE_LABEL[restoreStage]}`;
          setLastAction({
            candidateId: active.id,
            nama: active.nama,
            prevStage: active.stage,
            prevShortlisted: active.shortlisted,
            prevTalentPool: Boolean(active.talent_pool),
            label,
          });
          await onChangeStage(active.id, restoreStage, {
            shortlisted: restoreShortlisted,
            toastMessage: `${STAGE_LABEL[targetStage]} dibatalkan, kembali ke ${STAGE_LABEL[restoreStage]}.`,
          });
        } else {
          prevStateByActionKeyRef.current.set(actionKey, {
            stage: active.stage,
            shortlisted: active.shortlisted,
          });
          label = STAGE_LABEL[targetStage];
          setLastAction({
            candidateId: active.id,
            nama: active.nama,
            prevStage: active.stage,
            prevShortlisted: active.shortlisted,
            prevTalentPool: Boolean(active.talent_pool),
            label,
          });
          await onChangeStage(active.id, targetStage);
        }
      } else if (action === "talent_pool") {
        const nextVal = !active.talent_pool;
        if (!nextVal) revertedToPrev = true;
        label = nextVal ? "Simpan Talent Pool" : "Hapus Talent Pool";
        setLastAction({
          candidateId: active.id,
          nama: active.nama,
          prevStage: active.stage,
          prevShortlisted: active.shortlisted,
          prevTalentPool: Boolean(active.talent_pool),
          label,
        });
        await onToggleTalentPool(active.id, nextVal);
      }

      if (
        autoAdvance &&
        !revertedToPrev &&
        nextCand &&
        nextCand.id !== active.id
      ) {
        setSelectedId(nextCand.id);
      }
    },
    [
      active,
      queue,
      autoAdvance,
      onToggleShortlist,
      onChangeStage,
      onToggleTalentPool,
    ]
  );

  async function handleUndo() {
    if (!lastAction) return;
    const snap = lastAction;
    setLastAction(null);
    setSelectedId(snap.candidateId);
    const current = candidates.find((c) => c.id === snap.candidateId);
    if (
      !current ||
      current.stage !== snap.prevStage ||
      current.shortlisted !== snap.prevShortlisted
    ) {
      await onChangeStage(snap.candidateId, snap.prevStage, {
        shortlisted: snap.prevShortlisted,
        toastMessage: `Aksi dibatalkan, kembali ke ${STAGE_LABEL[snap.prevStage]}.`,
      });
    }
    if (!current || Boolean(current.talent_pool) !== snap.prevTalentPool) {
      await onToggleTalentPool(snap.candidateId, snap.prevTalentPool);
    }
  }

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      ) {
        return;
      }
      if (!active || queue.length === 0) return;

      const idx = queue.findIndex((c) => c.id === active.id);
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        const next = queue[Math.min(queue.length - 1, idx + 1)];
        if (next) setSelectedId(next.id);
      } else if (e.key === "ArrowUp" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        const prev = queue[Math.max(0, idx - 1)];
        if (prev) setSelectedId(prev.id);
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void decide("shortlist");
      } else if (e.key.toLowerCase() === "i") {
        e.preventDefault();
        void decide("interview");
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        void decide("reject");
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        void decide("talent_pool");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, queue, decide]);

  const visibleRail = queue.slice(0, railVisibleCount);
  const railRemaining = Math.max(0, queue.length - visibleRail.length);

  if (!active) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center">
        <div className="text-sm font-semibold text-zinc-900">
          Tidak ada kandidat di antrean
        </div>
      </div>
    );
  }

  const normalizedPhone = normalizePhone(active.phone);
  const waHref = normalizedPhone
    ? buildWhatsAppUrl(
        normalizedPhone,
        `Halo ${active.nama}, kami dari ${waSettings.company_name} ingin mengundang Anda ke tahap interview untuk posisi ${jobTitle}. Apakah Anda bersedia?`,
        "app"
      )
    : null;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-num font-semibold text-zinc-900">
            Kandidat #{Math.max(1, activeIndex + 1)} dari {queue.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Kandidat sebelumnya"
              disabled={activeIndex <= 0}
              onClick={() => {
                const prev = queue[Math.max(0, activeIndex - 1)];
                if (prev) setSelectedId(prev.id);
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Kandidat berikutnya"
              disabled={activeIndex >= queue.length - 1}
              onClick={() => {
                const next = queue[Math.min(queue.length - 1, activeIndex + 1)];
                if (next) setSelectedId(next.id);
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setAutoAdvance((v) => !v)}
            className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition cursor-pointer ${
              autoAdvance
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-zinc-50 text-zinc-600 border-zinc-200"
            }`}
          >
            Otomatis Lanjut: {autoAdvance ? "Aktif" : "Mati"}
          </button>
        </div>

        <div className="hidden md:flex items-center gap-1.5 text-[11px] text-zinc-500">
          <kbd className="rounded bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 font-mono-num">
            ↑↓
          </kbd>
          <span>Pindah</span>
          <kbd className="rounded bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 font-mono-num ml-1">
            S
          </kbd>
          <span>Shortlist</span>
          <kbd className="rounded bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 font-mono-num ml-1">
            I
          </kbd>
          <span>Interview</span>
          <kbd className="rounded bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 font-mono-num ml-1">
            R
          </kbd>
          <span>Tolak</span>
          <kbd className="rounded bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 font-mono-num ml-1">
            T
          </kbd>
          <span>Pool</span>
        </div>
      </div>

      {lastAction && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-100 px-4 py-2 flex items-center justify-between gap-2 text-xs text-zinc-800">
          <span>
            Keputusan tersimpan: <strong>{lastAction.nama}</strong> (
            {lastAction.label})
          </span>
          <Button variant="secondary" size="sm" onClick={handleUndo}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Urungkan</span>
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <aside className="lg:col-span-3 lg:sticky lg:top-4 rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="p-2.5 border-b border-zinc-200 bg-zinc-50 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <Input
                compact
                value={queueSearch}
                onChange={(e) => {
                  setQueueSearch(e.target.value);
                  if (e.target.value.trim()) setMobileQueueOpen(true);
                }}
                placeholder="Cari di antrean..."
                className="pl-8"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileQueueOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 h-8 text-[11px] font-medium text-zinc-700 shrink-0 cursor-pointer"
            >
              <span>Antrean ({queue.length})</span>
              {mobileQueueOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div
            ref={railScrollRef}
            className={`${
              mobileQueueOpen ? "block max-h-64 overflow-y-auto" : "hidden"
            } lg:block divide-y divide-zinc-100 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-y-auto custom-scroll`}
          >
            {visibleRail.map((c, idx) => {
              const isSelected = c.id === active.id;
              return (
                <button
                  key={c.id}
                  ref={isSelected ? activeRailItemRef : null}
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    setMobileQueueOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                    isSelected
                      ? "bg-zinc-100 border-l-3 border-l-zinc-900 font-semibold text-zinc-950"
                      : "hover:bg-zinc-50 text-zinc-700"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-[11px] text-zinc-400 w-5 shrink-0">
                      {idx + 1}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        STAGE_DOT_CLASS[c.stage] || "bg-zinc-400"
                      }`}
                    />
                    <span className="truncate">{c.nama}</span>
                    {c.shortlisted ? (
                      <Star className="h-3 w-3 text-amber-500 fill-amber-400 shrink-0" />
                    ) : null}
                  </div>
                  <span
                    className={`font-mono-num text-[11px] shrink-0 ${
                      c.maxPoints === 0
                        ? "font-medium text-zinc-500"
                        : "font-bold text-zinc-700"
                    }`}
                  >
                    {c.maxPoints === 0 ? "Belum" : `${c.score}%`}
                  </span>
                </button>
              );
            })}
            {railRemaining > 0 && (
              <div className="p-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => setRailVisibleCount((n) => n + RAIL_BATCH)}
                >
                  Muat {Math.min(RAIL_BATCH, railRemaining)} lagi (sisa{" "}
                  {railRemaining})
                </Button>
              </div>
            )}
          </div>
        </aside>

        <section className="lg:col-span-9 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-zinc-200">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-zinc-900">
                  {active.nama}
                </h2>
                {isExternalJobPortal(active.source_platform) ? (
                  <PlatformBadge
                    platform={active.source_platform}
                    secondaryCount={(active.secondary_sources || []).length}
                  />
                ) : null}
                <StagePill stage={active.stage} />
              </div>
              <div className="text-xs text-zinc-500">
                {buildCandidateMetaLine(active) || "Lokasi & gaji belum diisi"}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ScorePill score={active.score} unscored={active.maxPoints === 0} />
              {waHref && (
                <a href={waHref} target="_blank" rel="noopener noreferrer">
                  <Button variant="secondary" size="sm">
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Undang WA</span>
                  </Button>
                </a>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenFullDrawer(active.id)}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Detail &amp; Catatan</span>
              </Button>
            </div>
          </div>

          <div className="sticky top-14 lg:top-0 z-20 -mx-4 sm:-mx-5 px-4 sm:px-5 py-2.5 bg-white border-b border-zinc-200 shadow-2xs flex flex-wrap items-center gap-2">
            <button
              type="button"
              title={
                active.shortlisted
                  ? "Klik atau tekan S untuk membatalkan Shortlist"
                  : "Tandai Shortlist (atau tekan tombol S)"
              }
              onClick={() => void decide("shortlist")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs transition cursor-pointer ${
                active.shortlisted
                  ? "bg-amber-50 border-amber-300 text-amber-900 font-semibold shadow-2xs"
                  : "bg-white border-zinc-200 text-zinc-700 font-medium hover:border-amber-300 hover:bg-amber-50/50 hover:text-amber-900"
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 ${
                  active.shortlisted
                    ? "text-amber-500 fill-amber-400"
                    : "text-amber-500"
                }`}
              />
              <span>
                {active.shortlisted ? "Shortlisted" : "Shortlist"}
              </span>
            </button>

            <button
              type="button"
              title={
                active.stage === "interview"
                  ? "Klik atau tekan I untuk kembali ke tahap sebelumnya"
                  : "Pindah ke Interview (atau tekan tombol I)"
              }
              onClick={() => void decide("interview")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs transition cursor-pointer ${
                active.stage === "interview"
                  ? "bg-sky-50 border-sky-300 text-sky-900 font-semibold shadow-2xs"
                  : "bg-white border-zinc-200 text-zinc-700 font-medium hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-900"
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5 text-sky-600" />
              <span>Interview</span>
            </button>

            <button
              type="button"
              title={
                active.stage === "offer"
                  ? "Klik lagi untuk kembali ke tahap sebelumnya"
                  : "Pindah ke Offer"
              }
              onClick={() => void decide("offer")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs transition cursor-pointer ${
                active.stage === "offer"
                  ? "bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold shadow-2xs"
                  : "bg-white border-zinc-200 text-zinc-700 font-medium hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-900"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>Offer</span>
            </button>

            <button
              type="button"
              title={
                active.stage === "rejected"
                  ? "Klik atau tekan R untuk kembali ke tahap sebelumnya"
                  : "Tolak kandidat (atau tekan tombol R)"
              }
              onClick={() => void decide("reject")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs transition cursor-pointer ${
                active.stage === "rejected"
                  ? "bg-rose-50 border-rose-300 text-rose-800 font-semibold shadow-2xs"
                  : "bg-white border-zinc-200 text-zinc-700 font-medium hover:border-rose-300 hover:bg-rose-50/50 hover:text-rose-800"
              }`}
            >
              <XCircle
                className={`h-3.5 w-3.5 ${
                  active.stage === "rejected"
                    ? "text-rose-600"
                    : "text-rose-500"
                }`}
              />
              <span>Tolak</span>
            </button>

            <button
              type="button"
              title={
                active.talent_pool
                  ? "Klik atau tekan T untuk keluar dari Talent Pool"
                  : "Simpan sebagai cadangan untuk lowongan lain (atau tekan tombol T)"
              }
              onClick={() => void decide("talent_pool")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs transition cursor-pointer ${
                active.talent_pool
                  ? "bg-zinc-900 border-zinc-900 text-white font-semibold shadow-2xs"
                  : "bg-white border-zinc-200 text-zinc-700 font-medium hover:border-zinc-400 hover:bg-zinc-100/70 hover:text-zinc-900"
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${
                  active.talent_pool
                    ? "text-white fill-white"
                    : "text-zinc-500"
                }`}
              />
              <span>Talent Pool</span>
            </button>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {cvUrl ? (
                <div className="inline-flex rounded-lg bg-zinc-100 border border-zinc-200 p-0.5">
                  {(
                    [
                      ["split", "Berdampingan", "hidden xl:inline-flex"],
                      ["profile", "Profil", "inline-flex"],
                      ["cv", cvIsImage ? "Foto CV" : "PDF", "inline-flex"],
                    ] as const
                  ).map(([mode, label, visCls]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setReviewView(mode)}
                      className={`${visCls} items-center px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                        reviewView === mode
                          ? "bg-white text-zinc-900 shadow-2xs font-semibold"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}

              {onRequestDelete ? (
                <button
                  type="button"
                  title="Hapus pelamar permanen"
                  aria-label={`Hapus ${active.nama}`}
                  onClick={() => onRequestDelete(active)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-transparent text-xs font-medium text-zinc-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus</span>
                </button>
              ) : null}
            </div>
          </div>

          {(() => {
            const isScanOrUnparsed =
              Boolean(active.cv_file_path) &&
              ((active.ai_summary || "").includes("scan gambar") ||
                (!active.pengalaman_kerja &&
                  !active.pendidikan &&
                  !active.email));

            const detailsBlock = (
              <div className="space-y-4">
                {active.redFlags.length > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 flex flex-wrap gap-2 text-xs text-rose-800">
                    {active.redFlags.map((rf) => (
                      <span
                        key={rf.code}
                        className="inline-flex items-center gap-1 font-medium"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>
                          {rf.label}: {rf.detail}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {isScanOrUnparsed && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                    <span>
                      Teks CV ini minim atau berupa scan gambar. Periksa file
                      PDF atau jalankan baca ulang AI di Detail.
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenFullDrawer(active.id)}
                    >
                      Buka Detail &amp; Baca Ulang
                    </Button>
                  </div>
                )}

                <CriteriaEvaluationCard reasons={active.reasons} columns={2} />

                {active.ai_summary ? (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
                      Ringkasan Otomatis CV
                    </div>
                    <p className="text-xs text-zinc-800 leading-relaxed">
                      {active.ai_summary}
                    </p>
                  </div>
                ) : null}

                <ProfileSectionsView
                  candidate={active}
                  highlightKeywords={highlightKeywords}
                  onTranslateProfile={
                    onUpdateCandidate ? handleTranslateProfile : undefined
                  }
                  translatingProfile={translatingProfile}
                />
              </div>
            );

            if (cvUrl && reviewView === "split") {
              return (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                  <div className="xl:col-span-6 space-y-2 xl:sticky xl:top-16">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-700">
                        {cvIsImage
                          ? "Lampiran Dokumen CV (Foto)"
                          : "Lampiran Dokumen CV (PDF)"}
                      </span>
                      <a
                        href={cvUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-900 font-medium"
                      >
                        <span>Buka di tab baru</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    {cvIsImage ? (
                      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 flex justify-center">
                        <img
                          src={cvUrl}
                          alt={`CV ${active.nama}`}
                          className="max-w-full max-h-[60vh] xl:max-h-[calc(100vh-8.5rem)] object-contain rounded"
                        />
                      </div>
                    ) : (
                      <iframe
                        src={`${cvUrl}#navpanes=0&view=FitH`}
                        title={`PDF ${active.nama}`}
                        className="w-full h-[60vh] xl:h-[calc(100vh-8.5rem)] rounded-lg border border-zinc-200 bg-zinc-50"
                      />
                    )}
                  </div>
                  <div className="xl:col-span-6">{detailsBlock}</div>
                </div>
              );
            }

            if (cvUrl && reviewView === "cv") {
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-700">
                      {cvIsImage
                        ? "Lampiran Dokumen CV (Foto)"
                        : "Lampiran Dokumen CV (PDF)"}
                    </span>
                    <a
                      href={cvUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-900 font-medium"
                    >
                      <span>Buka di tab baru</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  {cvIsImage ? (
                    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 flex justify-center">
                      <img
                        src={cvUrl}
                        alt={`CV ${active.nama}`}
                        className="max-w-full max-h-[76vh] object-contain rounded"
                      />
                    </div>
                  ) : (
                    <iframe
                      src={`${cvUrl}#navpanes=0&view=FitH`}
                      title={`PDF ${active.nama}`}
                      className="w-full h-[76vh] rounded-lg border border-zinc-200 bg-zinc-50"
                    />
                  )}
                </div>
              );
            }

            return detailsBlock;
          })()}
        </section>
      </div>
    </div>
  );
}
