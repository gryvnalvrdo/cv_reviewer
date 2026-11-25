"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  tabsBar,
  widthClass = "max-w-2xl",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headerExtra?: React.ReactNode;
  tabsBar?: React.ReactNode;
  widthClass?: string;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-zinc-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          "bg-white h-[100dvh] w-full shadow-xl border-l border-zinc-200 flex flex-col overflow-hidden",
          widthClass
        )}
      >
        <div
          className={cn(
            "px-4 sm:px-5 pt-4 bg-white flex items-start justify-between gap-3 shrink-0",
            tabsBar ? "pb-3" : "pb-4 border-b border-zinc-200"
          )}
        >
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold text-zinc-900">
              {title}
            </div>
            {subtitle ? (
              <div className="text-xs text-zinc-500 mt-1">{subtitle}</div>
            ) : null}
            {headerExtra ? <div className="mt-2.5">{headerExtra}</div> : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Tutup panel detail"
            title="Tutup (Esc)"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </div>

        {tabsBar ? (
          <div className="px-4 sm:px-5 border-b border-zinc-200 bg-white shrink-0 overflow-x-auto no-scrollbar">
            {tabsBar}
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5 bg-zinc-50/70">
          {children}
        </div>
      </div>
    </div>
  );
}
