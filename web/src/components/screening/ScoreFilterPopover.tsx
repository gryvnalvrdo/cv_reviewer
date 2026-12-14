"use client";

import * as React from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";
import { registerEscapeHandler } from "@/lib/escape-stack";

export function ScoreFilterPopover({
  mode,
  minScore,
  strongThreshold = 75,
  totalCount,
  ge75Count,
  strictCount,
  currentCount,
  onSelectAll,
  onSelectStrict,
  onSelectMin,
}: {
  mode: "min" | "strict" | "all";
  minScore: number;
  strongThreshold?: number;
  totalCount: number;
  ge75Count: number;
  strictCount: number;
  currentCount: number;
  onSelectAll: () => void;
  onSelectStrict: () => void;
  onSelectMin: (score: number) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const effectiveNumericValue =
    mode === "strict" ? 100 : mode === "all" ? 0 : minScore;
  const [draft, setDraft] = React.useState(String(effectiveNumericValue));

  React.useEffect(() => {
    setDraft(String(effectiveNumericValue));
  }, [effectiveNumericValue]);

  React.useEffect(() => {
    if (!open) return;
    const unsubEscape = registerEscapeHandler(() => setOpen(false));
    function onDocMouseDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      unsubEscape();
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [open]);

  function applyNumericScore(rawValue: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(rawValue)));
    if (clamped <= 0) {
      onSelectAll();
      return;
    }
    if (clamped >= 100) {
      onSelectStrict();
      return;
    }
    onSelectMin(clamped);
  }

  function handleDraftChange(e: React.ChangeEvent<HTMLInputElement>) {
    const cleaned = e.target.value.replace(/[^0-9]/g, "");
    setDraft(cleaned);
    if (cleaned === "") {
      onSelectAll();
      return;
    }
    const parsed = Number.parseInt(cleaned, 10);
    if (Number.isFinite(parsed)) {
      applyNumericScore(parsed);
    }
  }

  function commitDraftAndClose() {
    const parsed = draft === "" ? 0 : Number.parseInt(draft, 10);
    if (Number.isFinite(parsed)) {
      applyNumericScore(parsed);
      setDraft(String(Math.max(0, Math.min(100, Math.round(parsed)))));
    }
    setOpen(false);
  }

  const triggerLabel =
    mode === "strict"
      ? "Skor 100%"
      : mode === "min" && minScore > 0
        ? `Skor ≥ ${minScore}%`
        : "Semua Skor";

  const shownCount =
    mode === "all"
      ? totalCount
      : mode === "strict"
        ? strictCount
        : currentCount;

  const isFiltered = mode !== "all" && (mode === "strict" || minScore > 0);
  const sliderValue =
    mode === "strict" ? 100 : mode === "all" ? 0 : Math.min(100, minScore);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-2 h-8 rounded-lg border bg-white px-2.5 text-xs font-medium text-zinc-900 transition cursor-pointer whitespace-nowrap",
          open
            ? "border-zinc-900 ring-2 ring-zinc-900/10"
            : "border-zinc-300 hover:bg-zinc-50"
        )}
      >
        <span className="relative inline-flex items-center">
          <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500" />
          {isFiltered ? (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 ml-1" />
          ) : null}
        </span>
        <span>{triggerLabel}</span>
        <span className="font-mono-num text-[11px] font-medium bg-zinc-100 text-zinc-700 rounded px-1.5 py-0.5">
          {shownCount}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 transition-transform duration-150",
            open ? "rotate-180 text-zinc-900" : "text-zinc-500"
          )}
          strokeWidth={1.75}
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Filter Skor Minimal"
          className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 bg-white shadow-lg p-3.5 z-40 space-y-3.5 origin-top-left sm:origin-top-right ui-popover-enter"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Filter Skor Minimal
            </span>
            {isFiltered ? (
              <button
                type="button"
                onClick={() => {
                  onSelectAll();
                  setOpen(false);
                }}
                className="text-[11px] font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
              >
                Tampilkan semua
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onSelectMin(strongThreshold);
                setOpen(false);
              }}
              className={cn(
                "rounded-lg border px-3 py-2 text-left transition cursor-pointer",
                mode === "min" && minScore === strongThreshold
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-zinc-50/70 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-100/70"
              )}
            >
              <div className="font-mono-num text-xs font-bold">
                ≥ {strongThreshold}%
              </div>
              <div
                className={cn(
                  "text-[11px] font-mono-num mt-0.5",
                  mode === "min" && minScore === strongThreshold
                    ? "text-zinc-300"
                    : "text-zinc-500"
                )}
              >
                {ge75Count} pelamar
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectStrict();
                setOpen(false);
              }}
              className={cn(
                "rounded-lg border px-3 py-2 text-left transition cursor-pointer",
                mode === "strict"
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-zinc-50/70 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-100/70"
              )}
            >
              <div className="font-mono-num text-xs font-bold">100%</div>
              <div
                className={cn(
                  "text-[11px] font-mono-num mt-0.5",
                  mode === "strict" ? "text-zinc-300" : "text-zinc-500"
                )}
              >
                {strictCount} pelamar
              </div>
            </button>
          </div>

          <div className="border-t border-zinc-100 pt-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700">
                Atur sendiri
              </span>
              <div className="inline-flex items-center rounded-lg border border-zinc-300 bg-white px-2 h-8 focus-within:border-zinc-900 focus-within:ring-2 focus-within:ring-zinc-900/10">
                <span className="text-xs text-zinc-400 mr-1">≥</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={3}
                  aria-label="Batas skor minimal custom"
                  value={draft}
                  onChange={handleDraftChange}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitDraftAndClose();
                    }
                  }}
                  className="w-8 text-right font-mono-num text-xs font-semibold text-zinc-950 bg-transparent focus:outline-none"
                />
                <span className="text-xs text-zinc-500 ml-0.5">%</span>
              </div>
            </div>

            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={sliderValue}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(val)) {
                    setDraft(String(val));
                    applyNumericScore(val);
                  }
                }}
                aria-label="Geser batas skor minimal"
                className="score-slider w-full cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] font-mono-num text-zinc-500">
                <span>0% (Semua)</span>
                <span>50%</span>
                <span>100%</span>
              </div>
            </div>

            <div className="text-[11px] text-zinc-500 flex items-center justify-between pt-0.5">
              <span>Menampilkan</span>
              <span>
                <strong className="font-mono-num text-zinc-900">
                  {shownCount}
                </strong>{" "}
                dari {totalCount} pelamar
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
