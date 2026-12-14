"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Eye,
  History,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";
import { PlatformBadge, ScorePill, StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { HighlightText } from "@/components/ui/HighlightText";
import { isCandidateBlacklisted, isCandidateReviewed } from "@/lib/blacklist";
import { STAGE_META } from "@/lib/constants";
import { registerEscapeHandler } from "@/lib/escape-stack";
import {
  buildCandidateMetaLine,
  extractCleanEducation,
  extractCleanRole,
} from "@/lib/format";
import { matchKeywordInText } from "@/lib/scoring";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";

interface PriorityAlertBadge {
  key: string;
  label: string;
  title?: string;
  className: string;
  onClick?: (e: React.MouseEvent) => void;
}

function formatFitSummary(
  reasons: ScoredCandidate["reasons"]
): { allMatched: boolean; text: string } {
  if (reasons.length === 0) {
    return { allMatched: true, text: "Belum ada syarat" };
  }
  const passedCount = reasons.filter((r) => r.passed).length;
  return {
    allMatched: passedCount === reasons.length,
    text: `${passedCount}/${reasons.length} syarat`,
  };
}

function getOrderedSkills(
  c: ScoredCandidate,
  highlightKeywords: string[],
  limit: number
): { items: string[]; remaining: number } {
  const rawSkills = c.skills_list?.length
    ? c.skills_list
    : c.skill_kriteria
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const sorted = [...rawSkills].sort((a, b) => {
    const aMatch = highlightKeywords.some((kw) => matchKeywordInText(a, kw))
      ? 1
      : 0;
    const bMatch = highlightKeywords.some((kw) => matchKeywordInText(b, kw))
      ? 1
      : 0;
    return bMatch - aMatch;
  });
  return {
    items: sorted.slice(0, limit),
    remaining: Math.max(0, sorted.length - limit),
  };
}

export function CandidateTableView({
  rows,
  startRank,
  activeMaxPoints,
  highlightKeywords,
  rowHighlightKeywords,
  crossJobByHash,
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
  highlightKeywords: string[];
  rowHighlightKeywords: string[];
  crossJobByHash: Record<
    string,
    Array<{ jobTitle: string; stage: CandidateStage }>
  >;
  selectedIds: Set<string>;
  isAdmin: boolean;
  shortcutsDisabled: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onToggleSelect: (id: string, checked: boolean) => void;
  onToggleSelectAllPage: (checked: boolean) => void;
  onOpenCandidate: (id: string, tab?: "profile" | "cv") => void;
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
          onOpenCandidate(focused.id, "profile");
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

  function buildPriorityAlerts(c: ScoredCandidate): PriorityAlertBadge[] {
    const alerts: PriorityAlertBadge[] = [];
    if (isCandidateBlacklisted(c.talent_tags)) {
      alerts.push({
        key: "blacklist",
        label: "Blacklist",
        className:
          "bg-rose-100 text-rose-800 border-rose-300 font-semibold",
      });
    }
    if (c.redFlags.length > 0) {
      alerts.push({
        key: "redflag",
        label:
          c.redFlags[0].label +
          (c.redFlags.length > 1 ? ` +${c.redFlags.length - 1}` : ""),
        title: c.redFlags.map((rf) => rf.detail).join(" · "),
        className: "bg-rose-50 text-rose-700 border-rose-200 font-medium",
      });
    }
    const crossJobs = crossJobByHash[c.dedup_hash] || [];
    if (crossJobs.length > 0) {
      alerts.push({
        key: "crossjob",
        label:
          `Pernah melamar: ${crossJobs[0].jobTitle}` +
          (crossJobs.length > 1 ? ` +${crossJobs.length - 1}` : ""),
        title: crossJobs
          .map((h) => `${h.jobTitle} (${STAGE_META[h.stage]?.label || h.stage})`)
          .join(", "),
        className: "bg-amber-50 text-amber-800 border-amber-200 font-medium",
      });
    }
    const needsManualCv =
      Boolean(c.cv_file_path) &&
      ((c.ai_summary || "").includes("scan gambar") ||
        (!c.pengalaman_kerja && !c.pendidikan && !c.email && !c.phone));
    if (needsManualCv) {
      alerts.push({
        key: "checkcv",
        label: "Perlu cek CV",
        title:
          "Teks CV minim atau scan gambar, klik untuk cek CV dan lengkapi data",
        className:
          "bg-amber-50 text-amber-800 border-amber-200 font-medium hover:bg-amber-100 cursor-pointer",
        onClick: (e) => {
          e.stopPropagation();
          onOpenCandidate(c.id, "cv");
        },
      });
    } else if (!c.phone?.trim()) {
      alerts.push({
        key: "nophone",
        label: "No. WA belum terbaca",
        title:
          "Nomor WhatsApp belum terbaca otomatis, klik untuk cek CV dan isi nomor",
        className:
          "bg-amber-50 text-amber-800 border-amber-200 font-medium hover:bg-amber-100 cursor-pointer",
        onClick: (e) => {
          e.stopPropagation();
          onOpenCandidate(c.id, c.cv_file_path ? "cv" : "profile");
        },
      });
    }
    return alerts.slice(0, 3);
  }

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
              <th className="py-2.5 px-3 w-32">Skor &amp; Stage</th>
              <th className="py-2.5 px-3 min-w-[230px]">Kandidat &amp; Sumber</th>
              <th className="py-2.5 px-3 min-w-[210px]">
                Pendidikan &amp; Pengalaman
              </th>
              <th className="py-2.5 px-3 min-w-[200px]">Skill &amp; Evaluasi</th>
              <th className="py-2.5 pl-3 pr-4 w-24 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 text-xs bg-white">
            {rows.map((c, idx) => {
              const globalRank = startRank + idx;
              const roleSummary = extractCleanRole(c);
              const eduSummary = extractCleanEducation(c);
              const metaLine = buildCandidateMetaLine(c);
              const fitSummary = formatFitSummary(c.reasons);
              const skills = getOrderedSkills(c, highlightKeywords, 4);
              const alerts = buildPriorityAlerts(c);
              const unread =
                c.stage === "new" && !isCandidateReviewed(c.talent_tags);
              const isFocused = idx === focusedIndex;
              const openMenuUpward = idx >= rows.length - 2 && rows.length > 3;

              return (
                <tr
                  key={c.id}
                  onClick={() => {
                    setFocusedIndex(idx);
                    onOpenCandidate(c.id, "profile");
                  }}
                  className={`group cursor-pointer transition-colors ${
                    isFocused
                      ? "bg-zinc-50 ring-1 ring-inset ring-zinc-900/20"
                      : "hover:bg-zinc-50/90"
                  }`}
                >
                  <td
                    className="py-3 pl-4 pr-2 align-top"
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

                  <td className="py-3 px-3 align-top">
                    <div className="flex flex-col items-start gap-1.5">
                      <ScorePill
                        score={c.score}
                        unscored={activeMaxPoints === 0}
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
                      {c.stage !== "new" ? <StagePill stage={c.stage} /> : null}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top max-w-[280px]">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {unread ? (
                          <span
                            title="Belum dibaca"
                            aria-label="Belum dibaca"
                            className="h-2 w-2 rounded-full bg-sky-500 shrink-0"
                          />
                        ) : null}
                        <span className="text-[13px] font-semibold text-zinc-900 group-hover:underline truncate">
                          {c.nama}
                        </span>
                        {c.cv_file_path ? (
                          <span
                            title="Ada lampiran berkas CV"
                            className="text-zinc-500 shrink-0"
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                          </span>
                        ) : null}
                        {c.talent_pool ? (
                          <span
                            title="Tersimpan di Talent Pool"
                            className="text-zinc-500 shrink-0"
                          >
                            <Bookmark className="h-3.5 w-3.5" />
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <PlatformBadge
                          platform={c.source_platform}
                          secondaryCount={(c.secondary_sources || []).length}
                        />
                        {c.whatsapp_invited_at ? (
                          <span
                            title={`Sudah dikirim WhatsApp pada ${new Date(
                              c.whatsapp_invited_at
                            ).toLocaleDateString("id-ID")}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700 whitespace-nowrap"
                          >
                            <MessageCircle className="h-2.5 w-2.5" />
                            <span>Sudah WA</span>
                          </span>
                        ) : null}
                      </div>

                      {alerts.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {alerts.map((al) =>
                            al.onClick ? (
                              <button
                                key={al.key}
                                type="button"
                                onClick={al.onClick}
                                title={al.title}
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] ${al.className}`}
                              >
                                {al.key === "crossjob" ? (
                                  <History className="h-2.5 w-2.5 shrink-0" />
                                ) : null}
                                <span className="truncate max-w-[180px]">
                                  {al.label}
                                </span>
                              </button>
                            ) : (
                              <span
                                key={al.key}
                                title={al.title}
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] ${al.className}`}
                              >
                                {al.key === "redflag" ? (
                                  <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                ) : al.key === "crossjob" ? (
                                  <History className="h-2.5 w-2.5 shrink-0" />
                                ) : null}
                                <span className="truncate max-w-[180px]">
                                  {al.label}
                                </span>
                              </span>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top max-w-[260px]">
                    <div className="space-y-1">
                      <div className="font-medium text-zinc-900 line-clamp-1">
                        <HighlightText
                          text={roleSummary}
                          keywords={rowHighlightKeywords}
                        />
                      </div>
                      <div className="text-zinc-600 line-clamp-1">
                        <HighlightText
                          text={eduSummary}
                          keywords={rowHighlightKeywords}
                        />
                      </div>
                      {metaLine ? (
                        <div className="text-[11px] text-zinc-500 line-clamp-1">
                          <HighlightText
                            text={metaLine}
                            keywords={rowHighlightKeywords}
                          />
                        </div>
                      ) : null}
                    </div>
                  </td>

                  <td className="py-3 px-3 align-top max-w-[240px]">
                    <div className="space-y-1.5">
                      {skills.items.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {skills.items.map((skill, sIdx) => (
                            <span
                              key={`${skill}-${sIdx}`}
                              className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[11px] max-w-[140px] truncate"
                            >
                              {skill}
                            </span>
                          ))}
                          {skills.remaining > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-zinc-50 border border-zinc-200 text-zinc-500 text-[10px] font-mono-num">
                              +{skills.remaining}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            fitSummary.allMatched
                              ? "text-emerald-700 font-medium"
                              : "text-zinc-500"
                          }`}
                        >
                          {fitSummary.allMatched ? (
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                          ) : null}
                          <span>{fitSummary.text}</span>
                        </span>
                        {c.gaji_raw ? (
                          <span className="font-mono-num text-zinc-500">
                            · {c.gaji_raw}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </td>

                  <td
                    className="py-3 pl-3 pr-4 align-top text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(c.id, "profile")}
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
          const roleSummary = extractCleanRole(c);
          const eduSummary = extractCleanEducation(c);
          const metaLine = buildCandidateMetaLine(c);
          const fitSummary = formatFitSummary(c.reasons);
          const skills = getOrderedSkills(c, highlightKeywords, 3);
          const alerts = buildPriorityAlerts(c);
          const unread =
            c.stage === "new" && !isCandidateReviewed(c.talent_tags);

          return (
            <div
              key={c.id}
              onClick={() => onOpenCandidate(c.id, "profile")}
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
                    onClick={() => onOpenCandidate(c.id, "profile")}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-num text-xs text-zinc-500 shrink-0">
                        #{globalRank}
                      </span>
                      {unread ? (
                        <span
                          title="Belum dibaca"
                          aria-label="Belum dibaca"
                          className="h-2 w-2 rounded-full bg-sky-500 shrink-0"
                        />
                      ) : null}
                      <span className="text-sm font-semibold text-zinc-900 truncate">
                        {c.nama}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <PlatformBadge
                        platform={c.source_platform}
                        secondaryCount={(c.secondary_sources || []).length}
                      />
                      {c.stage !== "new" ? <StagePill stage={c.stage} /> : null}
                      {c.knockoutFailed ? (
                        <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                          Gagal Wajib
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="shrink-0">
                  <ScorePill
                    score={c.score}
                    unscored={activeMaxPoints === 0}
                  />
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="font-medium text-zinc-800 line-clamp-1">
                  <HighlightText
                    text={roleSummary}
                    keywords={rowHighlightKeywords}
                  />
                </div>
                <div className="text-zinc-600 line-clamp-1">
                  <HighlightText
                    text={eduSummary}
                    keywords={rowHighlightKeywords}
                  />
                </div>
                {metaLine ? (
                  <div className="text-[11px] text-zinc-500">
                    <HighlightText
                      text={metaLine}
                      keywords={rowHighlightKeywords}
                    />
                  </div>
                ) : null}
              </div>

              {alerts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {alerts.map((al) =>
                    al.onClick ? (
                      <button
                        key={al.key}
                        type="button"
                        onClick={al.onClick}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] ${al.className}`}
                      >
                        <span>{al.label}</span>
                      </button>
                    ) : (
                      <span
                        key={al.key}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] ${al.className}`}
                      >
                        <span>{al.label}</span>
                      </span>
                    )
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {skills.items.map((skill, sIdx) => (
                  <span
                    key={`${skill}-${sIdx}`}
                    className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700"
                  >
                    {skill}
                  </span>
                ))}
                <span
                  className={`inline-flex items-center gap-1 ${
                    fitSummary.allMatched
                      ? "text-emerald-700 font-medium"
                      : "text-zinc-500"
                  }`}
                >
                  {fitSummary.text}
                </span>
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
                  onClick={() => onOpenCandidate(c.id, "profile")}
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
