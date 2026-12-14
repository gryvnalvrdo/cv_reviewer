"use client";

import * as React from "react";
import { AlertTriangle, Download, Printer, X } from "lucide-react";
import { PlatformBadge, ScorePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { localizeScrapedTerms } from "@/lib/format";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";
import { CriteriaEvaluationCard } from "./CriteriaEvaluationCard";
import { ProfileSectionsView } from "./ProfileSectionsView";

export function CompareModal({
  open,
  onClose,
  candidates,
  highlightKeywords,
  titlePrefix = "Perbandingan Kandidat Shortlist",
  onRemoveCandidate,
  onChangeStage,
  onExportStarred,
  onPrintShortlist,
}: {
  open: boolean;
  onClose: () => void;
  candidates: ScoredCandidate[];
  highlightKeywords: string[];
  titlePrefix?: string;
  onToggleShortlist?: (id: string, next: boolean) => Promise<void>;
  onRemoveCandidate?: (id: string) => void;
  onChangeStage: (id: string, stage: CandidateStage) => Promise<void>;
  onExportStarred: () => Promise<void>;
  onPrintShortlist?: () => void;
}) {
  const [hiddenIds, setHiddenIds] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    if (!open) {
      setHiddenIds(new Set());
    }
  }, [open]);

  const visibleCandidates = React.useMemo(
    () => candidates.filter((c) => !hiddenIds.has(c.id)),
    [candidates, hiddenIds]
  );

  const modalMaxWidth =
    visibleCandidates.length <= 1
      ? "max-w-xl"
      : visibleCandidates.length === 2
        ? "max-w-5xl"
        : "max-w-7xl";

  const isHorizontalScroll = visibleCandidates.length >= 4;

  const gridContainerClass =
    visibleCandidates.length <= 1
      ? "grid grid-cols-1 gap-4"
      : visibleCandidates.length === 2
        ? "grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch"
        : visibleCandidates.length === 3
          ? "grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch"
          : "flex items-stretch gap-4 overflow-x-auto snap-x snap-mandatory custom-scroll pb-2";

  const cardClass = cn(
    "rounded-xl border border-zinc-200 bg-zinc-50/70 flex flex-col overflow-hidden",
    isHorizontalScroll
      ? "w-[86vw] sm:w-[400px] shrink-0 snap-start h-[70dvh]"
      : visibleCandidates.length === 1
        ? "max-h-[72dvh]"
        : visibleCandidates.length === 2
          ? "md:max-h-[72dvh]"
          : "lg:max-h-[72dvh]"
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${titlePrefix} (${visibleCandidates.length})`}
      subtitle="Bandingkan kualifikasi kandidat terbaik secara berdampingan sebelum mengundang interview."
      maxWidthClass={modalMaxWidth}
      headerActions={
        visibleCandidates.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {onPrintShortlist ? (
              <Button variant="secondary" size="sm" onClick={onPrintShortlist}>
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak / PDF</span>
              </Button>
            ) : null}
            <Button variant="accent-star" size="sm" onClick={onExportStarred}>
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </Button>
          </div>
        ) : null
      }
    >
      {visibleCandidates.length === 0 ? (
        <div className="py-12 text-center text-xs text-zinc-500">
          Tidak ada kandidat di daftar perbandingan saat ini.
        </div>
      ) : (
        <>
          {isHorizontalScroll ? (
            <p className="text-[11px] text-zinc-500 mb-2">
              Geser ke samping untuk membandingkan semua {visibleCandidates.length} kandidat.
            </p>
          ) : null}
          <div className={gridContainerClass}>
            {visibleCandidates.map((c, idx) => {
              const metaLine = [
                c.usia ? `${c.usia} thn` : "",
                localizeScrapedTerms(c.gender || ""),
                c.lokasi || "",
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <div key={c.id} className={cardClass}>
                  <div className="p-3.5 bg-white border-b border-zinc-200 space-y-2.5 shrink-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="text-sm font-bold text-zinc-950 truncate">
                            #{idx + 1} {c.nama}
                          </div>
                          <ScorePill
                            score={c.score}
                            unscored={c.maxPoints === 0}
                          />
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5 truncate">
                          {metaLine || "Lokasi tidak diisi"}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label={`Keluarkan ${c.nama} dari perbandingan`}
                        title="Keluarkan dari tampilan perbandingan"
                        onClick={() => {
                          if (onRemoveCandidate) {
                            onRemoveCandidate(c.id);
                          } else {
                            setHiddenIds((prev) => new Set(prev).add(c.id));
                          }
                        }}
                      >
                        <X className="h-3.5 w-3.5 text-zinc-600" />
                      </Button>
                    </div>

                    <div className="flex items-center gap-2">
                      <PlatformBadge
                        platform={c.source_platform}
                        secondaryCount={(c.secondary_sources || []).length}
                      />
                      <div className="flex-1 min-w-0">
                        <Select
                          compact
                          value={c.stage}
                          onChange={(e) =>
                            onChangeStage(c.id, e.target.value as CandidateStage)
                          }
                        >
                          <option value="new">Baru Masuk</option>
                          <option value="shortlisted">Shortlisted</option>
                          <option value="interview">Interview</option>
                          <option value="offer">Offer</option>
                          <option value="rejected">Ditolak</option>
                        </Select>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll flex-1">
                    {c.redFlags.length > 0 ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-800 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>Indikator Red Flag Terdeteksi</span>
                        </div>
                        <div className="space-y-1">
                          {c.redFlags.map((flag) => (
                            <div
                              key={flag.code}
                              className="text-xs text-rose-900"
                            >
                              <strong>{flag.label}:</strong> {flag.detail}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {c.ai_summary ? (
                      <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
                          Ringkasan AI CV Parser
                        </div>
                        <p className="text-xs text-zinc-800 leading-relaxed">
                          {c.ai_summary}
                        </p>
                      </div>
                    ) : null}

                    <CriteriaEvaluationCard reasons={c.reasons} columns={1} />

                    <ProfileSectionsView
                      candidate={c}
                      highlightKeywords={highlightKeywords}
                      compact
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Modal>
  );
}
