"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-2xl",
  headerActions,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 backdrop-blur-[1px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          "bg-white rounded-xl border border-zinc-200 shadow-xl w-full max-h-[92vh] flex flex-col overflow-hidden",
          maxWidthClass
        )}
      >
        <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-zinc-900 truncate">
              {title}
            </h3>
            {subtitle ? (
              <p className="text-xs text-zinc-500 mt-0.5 truncate">
                {subtitle}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Tutup dialog"
              title="Tutup (Esc)"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto custom-scroll flex-1">{children}</div>

        {footer ? (
          <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-200 flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
