"use client";

import * as React from "react";
import { Star, Tag, UserCheck } from "lucide-react";
import { PlatformBadge, ScorePill } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import { isCandidateBlacklisted } from "@/lib/blacklist";
import type { CandidateStage, ScoredCandidate } from "@/lib/types";

const KANBAN_STAGES: Array<{
  key: CandidateStage;
  label: string;
  dotClass: string;
}> = [
  { key: "new", label: "Baru", dotClass: "bg-zinc-500" },
  { key: "shortlisted", label: "Shortlist", dotClass: "bg-amber-500" },
  { key: "interview", label: "Interview", dotClass: "bg-sky-600" },
  { key: "offer", label: "Offering", dotClass: "bg-emerald-600" },
  { key: "rejected", label: "Ditolak", dotClass: "bg-rose-500" },
];

export function KanbanBoardView({
  candidates,
  onOpenCandidate,
  onChangeStage,
  onToggleShortlist,
  crossJobByHash = {},
}: {
  candidates: ScoredCandidate[];
  onOpenCandidate: (id: string) => void;
  onChangeStage: (id: string, stage: CandidateStage) => void;
  onToggleShortlist: (id: string, next: boolean) => void;
  crossJobByHash?: Record<
    string,
    Array<{ jobTitle: string; stage: CandidateStage }>
  >;
}) {
  const [mobileStage, setMobileStage] = React.useState<CandidateStage>("new");
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  const [dragOverStage, setDragOverStage] =
    React.useState<CandidateStage | null>(null);

  const grouped = React.useMemo(() => {
    const map: Record<CandidateStage, ScoredCandidate[]> = {
      new: [],
      shortlisted: [],
      interview: [],
      offer: [],
      rejected: [],
    };
    for (const cand of candidates) {
      const st = cand.stage as CandidateStage;
      if (map[st]) map[st].push(cand);
      else map.new.push(cand);
    }
    return map;
  }, [candidates]);

  function renderCard(cand: ScoredCandidate, isMobile = false) {
    const blacklisted = isCandidateBlacklisted(cand.talent_tags);
    const unscored = cand.maxPoints === 0;
    const otherApps = cand.dedup_hash
      ? crossJobByHash[cand.dedup_hash] || []
      : [];

    return (
      <div
        key={cand.id}
        draggable={!isMobile}
        onDragStart={() => setDraggedId(cand.id)}
        onDragEnd={() => {
          setDraggedId(null);
          setDragOverStage(null);
        }}
        className={`rounded-xl border bg-white p-3 space-y-2.5 transition ${
          blacklisted
            ? "border-rose-200 bg-rose-50/30"
            : "border-zinc-200 hover:border-zinc-300"
        } ${draggedId === cand.id ? "opacity-50" : ""}`}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenCandidate(cand.id)}
            className="text-left min-w-0 flex-1 cursor-pointer group"
          >
            <div className="text-xs font-semibold text-zinc-950 group-hover:underline truncate">
              {cand.nama}
            </div>
            <div className="text-[11px] text-zinc-500 truncate mt-0.5">
              {cand.lokasi || cand.pendidikan || "Profil CV"}
            </div>
          </button>

          <button
            type="button"
            aria-label={cand.shortlisted ? "Hapus shortlist" : "Tandai shortlist"}
            onClick={() => onToggleShortlist(cand.id, !cand.shortlisted)}
            className="p-1.5 -mr-1 rounded-md hover:bg-zinc-100 text-zinc-400 cursor-pointer shrink-0"
          >
            <Star
              className={`h-3.5 w-3.5 ${
                cand.shortlisted
                  ? "text-amber-500 fill-amber-400"
                  : "text-zinc-400"
              }`}
              strokeWidth={1.75}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!unscored && (
            <ScorePill score={cand.score} />
          )}
          <PlatformBadge platform={cand.source_platform} />
          {blacklisted && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 border border-rose-200 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
              Blacklist
            </span>
          )}
          {cand.talent_pool && (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
              <Tag className="h-2.5 w-2.5" strokeWidth={1.75} />
              <span>Pool</span>
            </span>
          )}
          {otherApps.length > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-700">
              <UserCheck className="h-2.5 w-2.5" strokeWidth={1.75} />
              <span>+{otherApps.length} loker</span>
            </span>
          )}
        </div>

        <div className="pt-1 border-t border-zinc-100">
          <Select
            compact={!isMobile}
            aria-label={`Tahap ${cand.nama}`}
            value={cand.stage}
            onChange={(e) =>
              onChangeStage(cand.id, e.target.value as CandidateStage)
            }
          >
            {KANBAN_STAGES.map((st) => (
              <option key={st.key} value={st.key}>
                Tahap: {st.label}
              </option>
            ))}
          </Select>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="md:hidden space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {KANBAN_STAGES.map((st) => {
            const count = grouped[st.key].length;
            const active = mobileStage === st.key;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setMobileStage(st.key)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                  active
                    ? "bg-zinc-900 border-zinc-900 text-white"
                    : "bg-white border-zinc-200 text-zinc-700"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${st.dotClass}`} />
                <span>{st.label}</span>
                <span className="font-mono-num text-[11px] opacity-80">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {grouped[mobileStage].length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 bg-white p-6 text-center text-xs text-zinc-500">
              Belum ada pelamar di tahap ini.
            </div>
          ) : (
            grouped[mobileStage].map((cand) => renderCard(cand, true))
          )}
        </div>
      </div>

      <div className="hidden md:grid md:grid-cols-5 gap-3 items-start">
        {KANBAN_STAGES.map((st) => {
          const items = grouped[st.key];
          const isDropTarget = dragOverStage === st.key;
          return (
            <div
              key={st.key}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverStage !== st.key) setDragOverStage(st.key);
              }}
              onDragLeave={() => {
                if (dragOverStage === st.key) setDragOverStage(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverStage(null);
                if (draggedId) {
                  onChangeStage(draggedId, st.key);
                  setDraggedId(null);
                }
              }}
              className={`rounded-xl border p-2.5 space-y-2.5 min-h-[420px] transition ${
                isDropTarget
                  ? "border-zinc-900 bg-zinc-100/90"
                  : "border-zinc-200 bg-zinc-50/70"
              }`}
            >
              <div className="flex items-center justify-between px-1 py-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                  <span className={`h-2 w-2 rounded-full ${st.dotClass}`} />
                  <span>{st.label}</span>
                </div>
                <span className="font-mono-num rounded-md bg-white border border-zinc-200 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-700">
                  {items.length}
                </span>
              </div>

              <div className="space-y-2">
                {items.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-zinc-200 bg-white/60 px-3 py-6 text-center text-[11px] text-zinc-400">
                    Tarik kartu pelamar ke sini
                  </div>
                ) : (
                  items.map((cand) => renderCard(cand, false))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
