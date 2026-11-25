"use client";

import * as React from "react";
import { AlertTriangle, ArrowRight, Star, XCircle } from "lucide-react";
import { PlatformBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { extractCleanRole } from "@/lib/format";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";

interface ColumnConfig {
  stage: CandidateStage;
  title: string;
  accentClass: string;
  nextStage?: CandidateStage;
  nextLabel?: string;
}

const COLUMNS: ColumnConfig[] = [
  {
    stage: "new",
    title: "Baru Masuk",
    accentClass: "border-t-zinc-400",
    nextStage: "shortlisted",
    nextLabel: "Shortlist",
  },
  {
    stage: "shortlisted",
    title: "Shortlisted",
    accentClass: "border-t-amber-500",
    nextStage: "interview",
    nextLabel: "Interview",
  },
  {
    stage: "interview",
    title: "Interview",
    accentClass: "border-t-sky-500",
    nextStage: "offer",
    nextLabel: "Offer",
  },
  {
    stage: "offer",
    title: "Offer",
    accentClass: "border-t-emerald-500",
  },
  {
    stage: "rejected",
    title: "Ditolak",
    accentClass: "border-t-rose-500",
    nextStage: "shortlisted",
    nextLabel: "Pulihkan",
  },
];

const INITIAL_COLUMN_LIMIT = 12;

export function KanbanPipelineView({
  candidates,
  onSelectCandidate,
  onChangeStage,
  onToggleShortlist,
}: {
  candidates: ScoredCandidate[];
  onSelectCandidate: (id: string) => void;
  onChangeStage: (id: string, stage: CandidateStage) => Promise<void>;
  onToggleShortlist: (id: string, next: boolean) => Promise<void>;
}) {
  const [limits, setLimits] = React.useState<Record<CandidateStage, number>>({
    new: INITIAL_COLUMN_LIMIT,
    shortlisted: INITIAL_COLUMN_LIMIT,
    interview: INITIAL_COLUMN_LIMIT,
    offer: INITIAL_COLUMN_LIMIT,
    rejected: INITIAL_COLUMN_LIMIT,
  });

  const grouped = React.useMemo(() => {
    const map: Record<CandidateStage, ScoredCandidate[]> = {
      new: [],
      shortlisted: [],
      interview: [],
      offer: [],
      rejected: [],
    };
    for (const c of candidates) {
      if (c.stage === "new" && c.shortlisted) {
        map.shortlisted.push(c);
      } else {
        map[c.stage]?.push(c);
      }
    }
    return map;
  }, [candidates]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-start">
      {COLUMNS.map((col) => {
        const items = grouped[col.stage] || [];
        const limit = limits[col.stage] || INITIAL_COLUMN_LIMIT;
        const visible = items.slice(0, limit);
        const remaining = Math.max(0, items.length - visible.length);

        return (
          <div
            key={col.stage}
            className={`rounded-xl border border-zinc-200 border-t-2 ${col.accentClass} bg-zinc-50/70 p-2.5 space-y-2.5`}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-zinc-900">
                {col.title}
              </span>
              <span className="font-mono-num text-[11px] font-semibold rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-zinc-600">
                {items.length}
              </span>
            </div>

            {visible.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-200 bg-white/60 py-6 px-3 text-center text-[11px] text-zinc-400">
                Belum ada kandidat
              </div>
            ) : (
              <div className="space-y-2">
                {visible.map((c) => {
                  const scoreCls =
                    c.score >= 70
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : c.score >= 50
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-rose-50 text-rose-700 border-rose-200";
                  const cityShort = (c.lokasi || "").split(",")[0].trim();

                  return (
                    <div
                      key={c.id}
                      onClick={() => onSelectCandidate(c.id)}
                      className="rounded-lg border border-zinc-200 bg-white p-3 hover:border-zinc-400 transition cursor-pointer space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-zinc-900 truncate">
                            {c.nama}
                          </div>
                          <div className="text-[11px] text-zinc-600 truncate mt-0.5">
                            {extractCleanRole(c)}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onToggleShortlist(c.id, !c.shortlisted)
                            }
                            aria-label={
                              c.shortlisted
                                ? "Hapus shortlist"
                                : "Tandai shortlist"
                            }
                            className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-amber-50 cursor-pointer"
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                c.shortlisted
                                  ? "text-amber-500 fill-amber-400"
                                  : "text-zinc-300"
                              }`}
                            />
                          </button>
                          <span
                            className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded border ${scoreCls}`}
                          >
                            {c.score}%
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 text-[11px] text-zinc-500">
                        <span className="truncate">
                          {cityShort || "Lokasi kosong"}
                        </span>
                        <PlatformBadge platform={c.source_platform} />
                      </div>

                      <div
                        className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-zinc-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="min-w-0">
                          {c.redFlags.length > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5 truncate">
                              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">
                                {c.redFlags[0].label}
                              </span>
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {col.stage !== "rejected" && (
                            <button
                              type="button"
                              onClick={() => onChangeStage(c.id, "rejected")}
                              title="Tolak kandidat"
                              aria-label={`Tolak ${c.nama}`}
                              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {col.nextStage && col.nextLabel ? (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeStage(c.id, col.nextStage!)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 hover:bg-zinc-900 hover:text-white hover:border-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-700 transition cursor-pointer"
                            >
                              <span>{col.nextLabel}</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {remaining > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      setLimits((prev) => ({
                        ...prev,
                        [col.stage]: prev[col.stage] + INITIAL_COLUMN_LIMIT,
                      }))
                    }
                  >
                    Muat {Math.min(INITIAL_COLUMN_LIMIT, remaining)} lagi (sisa{" "}
                    {remaining})
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
