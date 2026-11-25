"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

function getPageNumbers(
  current: number,
  total: number
): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  itemLabel,
  scrollToTop = true,
  className,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  totalItems?: number;
  itemLabel?: string;
  scrollToTop?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = React.useState(String(page));

  React.useEffect(() => {
    setDraft(String(page));
  }, [page]);

  if (totalPages <= 1) return null;

  function goToPage(target: number) {
    const clamped = Math.min(totalPages, Math.max(1, target));
    if (clamped !== page) {
      onPageChange(clamped);
      if (scrollToTop && typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
    setDraft(String(clamped));
  }

  function commitDraft(raw: string) {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDraft(String(page));
      return;
    }
    goToPage(parsed);
  }

  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-zinc-200 bg-white px-3.5 sm:px-4 py-2.5 text-xs",
        className
      )}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commitDraft(draft);
        }}
        className="flex flex-wrap items-center justify-between sm:justify-start gap-1.5 text-zinc-500"
      >
        <div className="flex items-center gap-1.5">
          <span>Halaman</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Masukkan nomor halaman"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={() => commitDraft(draft)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(String(page));
                e.currentTarget.blur();
              }
            }}
            className="h-8 w-14 rounded-lg border border-zinc-300 bg-white px-2 text-center font-mono-num text-xs font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
          />
          <span>
            dari{" "}
            <strong className="font-mono-num text-zinc-900">
              {totalPages}
            </strong>
          </span>
        </div>
        {totalItems !== undefined && (
          <span className="text-zinc-400">
            · {totalItems}
            {itemLabel ? ` ${itemLabel}` : ""}
          </span>
        )}
      </form>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-1">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => goToPage(page - 1)}
          className="w-full sm:w-auto"
        >
          Sebelumnya
        </Button>

        {getPageNumbers(page, totalPages).map((item, idx) =>
          item === "ellipsis" ? (
            <span
              key={`e-${idx}`}
              className="hidden sm:inline px-1.5 text-zinc-400 font-mono-num"
            >
              ...
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => goToPage(item)}
              className={`hidden sm:inline-flex items-center justify-center h-8 min-w-8 px-2 rounded-lg font-mono-num text-xs transition cursor-pointer ${
                page === item
                  ? "bg-zinc-900 text-white font-semibold"
                  : "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100"
              }`}
            >
              {item}
            </button>
          )
        )}

        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => goToPage(page + 1)}
          className="w-full sm:w-auto"
        >
          Berikutnya
        </Button>
      </div>
    </div>
  );
}
