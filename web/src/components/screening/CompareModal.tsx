"use client";

import * as React from "react";
import { Download, MapPin, Printer, X } from "lucide-react";
import { PlatformBadge, ScorePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { HighlightText } from "@/components/ui/HighlightText";
import { Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";

export function CompareModal({
  open,
  onClose,
  candidates,
  highlightKeywords,
  titlePrefix = "Perbandingan Kandidat Shortlist",
  onToggleShortlist,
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
  onToggleShortlist: (id: string, next: boolean) => Promise<void>;
  onRemoveCandidate?: (id: string) => void;
  onChangeStage: (id: string, stage: CandidateStage) => Promise<void>;
  onExportStarred: () => Promise<void>;
  onPrintShortlist?: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${titlePrefix} (${candidates.length})`}
      subtitle="Bandingkan kualifikasi kandidat terbaik secara berdampingan sebelum mengundang interview."
      maxWidthClass="max-w-7xl"
      headerActions={
        candidates.length > 0 ? (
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
      {candidates.length === 0 ? (
        <div className="py-12 text-center text-xs text-zinc-500">
          Belum ada kandidat yang ditandai bintang shortlist.
        </div>
      ) : (
        <>
          {candidates.length > 1 ? (
            <p className="sm:hidden text-[11px] text-zinc-500 mb-2">
              Geser ke samping untuk membandingkan {candidates.length} kandidat.
            </p>
          ) : null}
          <div className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory custom-scroll pb-2 min-h-[55vh] sm:min-h-[65vh]">
            {candidates.map((c, idx) => (
              <div
                key={c.id}
                className="w-[82vw] max-w-[320px] sm:w-[320px] shrink-0 snap-start rounded-xl border border-zinc-200 bg-zinc-50 flex flex-col overflow-hidden"
              >
              <div className="p-3.5 bg-white border-b border-zinc-200 space-y-2 shrink-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-zinc-900 truncate">
                      #{idx + 1} {c.nama}
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{c.lokasi || "Tidak diisi"}</span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label="Keluarkan dari perbandingan"
                    onClick={() =>
                      onRemoveCandidate
                        ? onRemoveCandidate(c.id)
                        : void onToggleShortlist(c.id, false)
                    }
                  >
                    <X className="h-3.5 w-3.5 text-rose-600" />
                  </Button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <PlatformBadge
                    platform={c.source_platform}
                    secondaryCount={(c.secondary_sources || []).length}
                  />
                  <ScorePill score={c.score} />
                </div>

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

              <div className="p-3 space-y-2.5 overflow-y-auto custom-scroll flex-1 text-xs">
                <div className="rounded-lg border border-zinc-200 bg-white p-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase text-zinc-400">
                    Ringkasan
                  </div>
                  <div>
                    Gaji:{" "}
                    <span className="font-mono-num font-semibold">
                      {c.gaji_raw || "Tidak diisi"}
                    </span>
                  </div>
                  <div>
                    Pengalaman:{" "}
                    <span className="font-semibold">
                      {c.pengalaman_raw || `${c.pengalaman_tahun} thn`}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-white p-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase text-zinc-400">
                    Pendidikan
                  </div>
                  <div className="whitespace-pre-line text-zinc-800">
                    <HighlightText
                      text={c.pendidikan || c.tabel_pendidikan}
                      keywords={highlightKeywords}
                    />
                  </div>
                </div>

                {c.informasi_tambahan ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5 space-y-1">
                    <div className="text-[10px] font-semibold uppercase text-emerald-800">
                      Jawaban HRD
                    </div>
                    <div className="whitespace-pre-line text-zinc-800">
                      <HighlightText
                        text={c.informasi_tambahan}
                        keywords={highlightKeywords}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="rounded-lg border border-zinc-200 bg-white p-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase text-zinc-400">
                    Pengalaman Kerja
                  </div>
                  <div className="whitespace-pre-line text-zinc-700 leading-relaxed">
                    <HighlightText
                      text={c.pengalaman_kerja || c.tabel_pengalaman}
                      keywords={highlightKeywords}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
          </div>
        </>
      )}
    </Modal>
  );
}
