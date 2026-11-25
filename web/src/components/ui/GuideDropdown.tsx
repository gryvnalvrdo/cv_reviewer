"use client";

import * as React from "react";
import { BookOpen, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export function GuideDropdown({
  title,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
  children,
  className,
}: {
  title: string;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (next: boolean) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  function handleToggle() {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onToggle?.(next);
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-zinc-200 bg-white overflow-hidden",
        className
      )}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={handleToggle}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 transition cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-4 w-4 text-zinc-700 shrink-0" strokeWidth={1.75} />
          <span className="text-xs font-semibold text-zinc-900 truncate">
            {title}
          </span>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-zinc-500 shrink-0 transition-transform duration-150",
            isOpen && "rotate-180"
          )}
          strokeWidth={1.75}
        />
      </button>

      {isOpen && (
        <div className="border-t border-zinc-200 bg-zinc-50/70 px-4 py-3.5 text-xs text-zinc-700 leading-relaxed space-y-2.5">
          {children}
        </div>
      )}
    </div>
  );
}
