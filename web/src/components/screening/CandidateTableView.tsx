"use client";

import * as React from "react";
import {
  Calendar,
  ChevronRight,
  Eye,
  MoreHorizontal,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";
import { ScorePill, StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { HighlightText } from "@/components/ui/HighlightText";
import { PLATFORM_META } from "@/lib/constants";
import { registerEscapeHandler } from "@/lib/escape-stack";
import { extractLatestEducationSummary } from "@/lib/profile-sections";
import type { ScoredCandidate } from "@/lib/types";
import type { ScoreThresholds } from "@/lib/wa-templates";

function formatPlatformSourceLine(c: ScoredCandidate): string {
  const label = (PLATFORM_META[c.source_platform] || PLATFORM_META.manual_upload)
    .label;
  const secondaryCount = (c.secondary_sources || []).length;
  return secondaryCount > 0 ? `${label} +${secondaryCount}` : label;
}

export function CandidateTableView({
  rows,
  startRank,
  activeMaxPoints,
  scoreThresholds,
  rowHighlightKeywords,
  selectedIds,
  isAdmin,
  shortcutsDisabled,
  searchInputRef,
  onToggleSelect,
  onToggleSelectAllPage,
  onOpenCandidate,
  onToggleShortlist,
  onToggleRowStage,
  onRequestDelete,
}: {
  rows: ScoredCandidate[];
  startRank: number;
  activeMaxPoints: number;
  scoreThresholds?: ScoreThresholds;
  rowHighlightKeywords: string[];
  selectedIds: Set<string>;
  isAdmin: boolean;
  shortcutsDisabled: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onToggleSelect: (id: string, checked: boolean) => void;
  onToggleSelectAllPage: (checked: boolean) => void;
  onOpenCandidate: (id: string) => void;
  onToggleShortlist: (id: string, next: boolean) => Promise<void>;
  onToggleRowStage: (
    candidate: ScoredCandidate,
    target: "interview" | "rejected"
  ) => Promise<void>;
  onRequestDelete?: (candidate: ScoredCandidate) => void;
}) {
  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = React.useState<number>(-1);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setFocusedIndex(-1);
    setOpenMenuId(null);
  }, [rows]);

  React.useEffect(() => {
    if (!openMenuId) return;
    const unsubEscape = registerEscapeHandler(() => setOpenMenuId(null));
    function onDocMouseDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      unsubEscape();
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [openMenuId]);

  React.useEffect(() => {
    if (shortcutsDisabled) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable ||
          target.closest(
            '[role="combobox"], [role="listbox"], [role="dialog"]'
          )
        ) {
          return;
        }
      }

      if (e.key === "/") {
        if (searchInputRef?.current) {
          e.preventDefault();
          searchInputRef.current.focus();
        }
        return;
      }

      if (rows.length === 0) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIndex((prev) =>
          prev < rows.length - 1 ? prev + 1 : rows.length - 1
        );
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIndex((prev) => (prev > 0 ? prev - 1 : 0));
      } else if (e.key === "Enter" && focusedIndex >= 0) {
        const focused = rows[focusedIndex];
        if (focused) {
          e.preventDefault();
          onOpenCandidate(focused.id);
        }
      } else if (e.key === " " && focusedIndex >= 0) {
        const focused = rows[focusedIndex];
        if (focused) {
          e.preventDefault();
          onToggleSelect(focused.id, !selectedIds.has(focused.id));
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    shortcutsDisabled,
    rows,
    focusedIndex,
    selectedIds,
    searchInputRef,
    onOpenCandidate,
    onToggleSelect,
  ]);

  const allSelectedOnPage =
    rows.length > 0 && rows.every((r) => selectedIds.has(r.id));

  return (
    <>
      <div className="hidden lg:block overflow-x-auto custom-scroll">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="py-2.5 pl-4 pr-2 w-24">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua di halaman ini"
                    checked={allSelectedOnPage}
                    onChange={(e) => onToggleSelectAllPage(e.target.checked)}
                    className="rounded accent-zinc-900 cursor-pointer"
                  />
                  <span>Rank &amp; ★</span>
                </div>
              </th>
              <th className="py-2.5 px-3 w-36">Skor &amp; Stage</th>
              <th className="py-2.5 px-3 w-[26%] min-w-[210px]">Kandidat</th>
              <th className="py-2.5 px-3">Pendidikan</th>
              <th className="py-2.5 pl-3 pr-4 w-24 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 text-xs bg-white">
            {rows.map((c, idx) => {
              const globalRank = startRank + idx;
              const edu = extractLatestEducationSummary(c);
              const platformText = formatPlatformSourceLine(c);
              const showStageBadge =
                c.stage !== "new" && c.stage !== "shortlisted";
              const isFocused = idx === focusedIndex;
              const openMenuUpward = idx >= rows.length - 2 && rows.length > 3;

              return (
                <tr
                  key={c.id}
                  onClick={() => {
                    setFocusedIndex(idx);
                    onOpenCandidate(c.id);
                  }}
                  className={`group cursor-pointer transition-colors ${
                    isFocused
                      ? "bg-zinc-50 ring-1 ring-inset ring-zinc-900/20"
                      : "hover:bg-zinc-50/90"
                  }`}
                >
                  <td
                    className="py-2.5 pl-4 pr-2 align-top"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${c.nama}`}
                        checked={selectedIds.has(c.id)}
                        onChange={(e) => onToggleSelect(c.id, e.target.checked)}
                        className="rounded accent-zinc-900 cursor-pointer"
                      />
                      <span className="font-mono-num text-[11px] font-medium text-zinc-500 w-7 text-right">
                        #{globalRank}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void onToggleShortlist(c.id, !c.shortlisted)
                        }
                        title={
                          c.shortlisted
                            ? "Hapus dari Shortlist"
                            : "Tandai Shortlist"
                        }
                        aria-label={
                          c.shortlisted
                            ? `Hapus shortlist ${c.nama}`
                            : `Tandai shortlist ${c.nama}`
                        }
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-amber-50 cursor-pointer shrink-0"
                      >
                        <Star
                          className={`h-4 w-4 transition-colors ${
                            c.shortlisted
                              ? "text-amber-500 fill-amber-400"
                              : "text-zinc-300 group-hover:text-zinc-400 hover:text-amber-400"
                          }`}
                        />
                      </button>
                    </div>
                  </td>

                  <td className="py-2.5 px-3 align-top">
                    <div className="flex flex-col items-start gap-1">
                      <ScorePill
                        score={c.score}
                        unscored={activeMaxPoints === 0}
                        thresholds={scoreThresholds}
                      />
                      {c.knockoutFailed ? (
                        <span
                          title={`Syarat wajib belum terpenuhi: ${(
                            c.failedRequiredLabels || []
                          ).join(", ")}`}
                          className="inline-flex items-center rounded-md border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 whitespace-nowrap"
                        >
                          Gagal Wajib
                        </span>
                      ) : null}
                      {showStageBadge ? <StagePill stage={c.stage} /> : null}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 align-top">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[13px] font-semibold text-zinc-900 group-hover:underline break-words">
                        <HighlightText
                          text={c.nama}
                          keywords={rowHighlightKeywords}
                        />
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {platformText}
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-3 align-top">
                    {edu.primary ? (
                      <div className="space-y-0.5">
                        <div className="font-medium text-zinc-900 leading-snug break-words">
                          <HighlightText
                            text={edu.primary}
                            keywords={rowHighlightKeywords}
                          />
                        </div>
                        {edu.secondary ? (
                          <div className="text-[11px] text-zinc-500 leading-snug break-words">
                            <HighlightText
                              text={edu.secondary}
                              keywords={rowHighlightKeywords}
                            />
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-zinc-400">
                        Pendidikan belum diisi
                      </span>
                    )}
                  </td>

                  <td
                    className="py-2.5 pl-3 pr-4 align-top text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(c.id)}
                        title="Lihat detail"
                        aria-label={`Lihat detail ${c.nama}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/25 focus-visible:ring-offset-1 cursor-pointer"
                      >
                        <Eye className="h-4 w-4" />
                      </button>

                      <div
                        className="relative"
                        ref={openMenuId === c.id ? menuRef : undefined}
                      >
                        <button
                          type="button"
                          aria-label={`Aksi lain untuk ${c.nama}`}
                          aria-expanded={openMenuId === c.id}
                          aria-haspopup="menu"
                          onClick={() =>
                            setOpenMenuId((prev) =>
                              prev === c.id ? null : c.id
                            )
                          }
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/25 focus-visible:ring-offset-1 cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {openMenuId === c.id && (
                          <div
                            role="menu"
                            className={`absolute right-0 w-48 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg z-30 text-xs space-y-0.5 text-left ui-popover-enter ${
                              openMenuUpward
                                ? "bottom-full mb-1"
                                : "top-full mt-1"
                            }`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onToggleRowStage(c, "interview");
                              }}
                              className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                            >
                              <Calendar className="h-3.5 w-3.5 text-sky-600" />
                              <span>
                                {c.stage === "interview"
                                  ? "Batalkan Interview"
                                  : "Pindah ke Interview"}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onToggleRowStage(c, "rejected");
                              }}
                              className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5 text-rose-600" />
                              <span>
                                {c.stage === "rejected"
                                  ? "Batalkan Penolakan"
                                  : "Tolak Kandidat"}
                              </span>
                            </button>
                            {isAdmin && onRequestDelete ? (
                              <>
                                <div className="my-1 border-t border-zinc-100" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onRequestDelete(c);
                                  }}
                                  className="w-full rounded-lg px-2.5 py-2 flex items-center gap-2 text-rose-700 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Hapus Pelamar</span>
                                </button>
                              </>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="lg:hidden divide-y divide-zinc-200">
        {rows.map((c, idx) => {
          const globalRank = startRank + idx;
          const edu = extractLatestEducationSummary(c);
          const platformText = formatPlatformSourceLine(c);
          const showStageBadge =
            c.stage !== "new" && c.stage !== "shortlisted";

          return (
            <div
              key={c.id}
              onClick={() => onOpenCandidate(c.id)}
              className="p-4 space-y-3 bg-white active:bg-zinc-50/80 transition cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div
                  className="flex items-start gap-2.5 min-w-0 flex-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${c.nama}`}
                    checked={selectedIds.has(c.id)}
                    onChange={(e) => onToggleSelect(c.id, e.target.checked)}
                    className="mt-1 h-4 w-4 rounded accent-zinc-900 shrink-0 cursor-pointer"
                  />
                  <div
                    className="min-w-0 flex-1 cursor-pointer"
                    onClick={() => onOpenCandidate(c.id)}
                  >
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="font-mono-num text-xs text-zinc-500 shrink-0">
                        #{globalRank}
                      </span>
                      <span className="text-sm font-semibold text-zinc-900 break-words">
                        <HighlightText
                          text={c.nama}
                          keywords={rowHighlightKeywords}
                        />
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-zinc-500">
                      <span>{platformText}</span>
                      {showStageBadge ? <StagePill stage={c.stage} /> : null}
                      {c.knockoutFailed ? (
                        <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                          Gagal Wajib
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <ScorePill
                    score={c.score}
                    unscored={activeMaxPoints === 0}
                    thresholds={scoreThresholds}
                  />
                </div>
              </div>

              <div className="text-xs space-y-0.5">
                {edu.primary ? (
                  <>
                    <div className="font-medium text-zinc-900 leading-snug break-words">
                      <HighlightText
                        text={edu.primary}
                        keywords={rowHighlightKeywords}
                      />
                    </div>
                    {edu.secondary ? (
                      <div className="text-[11px] text-zinc-500 leading-snug break-words">
                        <HighlightText
                          text={edu.secondary}
                          keywords={rowHighlightKeywords}
                        />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="text-zinc-400">Pendidikan belum diisi</div>
                )}
              </div>

              <div
                className="flex items-center gap-2 pt-2 border-t border-zinc-100"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => void onToggleShortlist(c.id, !c.shortlisted)}
                  aria-label={
                    c.shortlisted
                      ? `Hapus shortlist ${c.nama}`
                      : `Tandai shortlist ${c.nama}`
                  }
                  className="h-11 w-11 inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white hover:bg-amber-50 cursor-pointer shrink-0"
                >
                  <Star
                    className={`h-4 w-4 ${
                      c.shortlisted
                        ? "text-amber-500 fill-amber-400"
                        : "text-zinc-400"
                    }`}
                  />
                </button>

                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1 min-h-[44px] justify-center"
                  onClick={() => onOpenCandidate(c.id)}
                >
                  <span>Lihat Profil &amp; CV</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
