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

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  tabsBar,
  widthClass = "max-w-2xl",
  bodyClassName,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headerExtra?: React.ReactNode;
  tabsBar?: React.ReactNode;
  widthClass?: string;
  bodyClassName?: string;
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
      className="fixed inset-0 z-50 flex justify-end bg-zinc-900/45 backdrop-blur-[1px] overscroll-contain ui-backdrop-enter"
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
          "bg-white h-[100dvh] w-full shadow-xl border-l border-zinc-200 flex flex-col overflow-hidden focus:outline-none ui-drawer-enter",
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
            <div id={titleId} className="text-base font-bold text-zinc-900">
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
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>

        {tabsBar ? (
          <div className="px-3.5 sm:px-5 border-b border-zinc-200 bg-white shrink-0">
            {tabsBar}
          </div>
        ) : null}

        <div
          className={cn(
            "flex-1 overflow-y-auto custom-scroll overscroll-contain p-4 sm:p-5 bg-zinc-50/70",
            bodyClassName
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
