"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  getFocusableElements,
  registerEscapeHandler,
  trapDialogTabKey,
} from "@/lib/escape-stack";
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
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = getFocusableElements(panel);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    });

    const unsubEscape = registerEscapeHandler(() => onCloseRef.current());
    const onKeyDown = (e: KeyboardEvent) => {
      trapDialogTabKey(e, panelRef.current);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      unsubEscape();
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      if (prevFocus && typeof prevFocus.focus === "function") {
        prevFocus.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-900/50 backdrop-blur-[1px] p-0 sm:p-4 overscroll-contain ui-backdrop-enter"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          "bg-white rounded-t-2xl sm:rounded-xl border border-zinc-200 shadow-xl w-full max-h-[90dvh] flex flex-col overflow-hidden focus:outline-none ui-modal-enter",
          maxWidthClass
        )}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 flex items-start sm:items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h3
              id={titleId}
              className="text-sm font-semibold text-zinc-900 leading-snug"
            >
              {title}
            </h3>
            {subtitle ? (
              <p className="text-xs text-zinc-500 mt-0.5 leading-snug">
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
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto custom-scroll overscroll-contain flex-1">
          {children}
        </div>

        {footer ? (
          <div className="px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 bg-zinc-50 border-t border-zinc-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
