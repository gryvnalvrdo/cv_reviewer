"use client";

import * as React from "react";
import { Eye, EyeOff, X } from "lucide-react";
import { cn } from "@/lib/cn";

const BASE_INPUT =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:bg-zinc-100 disabled:text-zinc-500";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  compact?: boolean;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, compact = false, error, ...props }, ref) => {
    return (
      <div className="w-full">
        <input
          ref={ref}
          className={cn(
            BASE_INPUT,
            compact ? "h-8 text-xs px-2.5" : "h-9",
            error &&
              "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20",
            className
          )}
          {...props}
        />
        {error ? (
          <p className="mt-1 text-xs text-rose-600">{error}</p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = "Input";

export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  Omit<InputProps, "type">
>(({ className, compact = false, error, ...props }, ref) => {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className="w-full">
      <div className="relative">
        <input
          ref={ref}
          type={visible ? "text" : "password"}
          className={cn(
            BASE_INPUT,
            compact ? "h-8 text-xs pl-2.5 pr-8" : "h-9 pr-9",
            error &&
              "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20",
            className
          )}
          {...props}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
          title={visible ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
          className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-zinc-800 cursor-pointer"
        >
          {visible ? (
            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-rose-600">{error}</p> : null}
    </div>
  );
});
PasswordInput.displayName = "PasswordInput";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean;
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, compact = false, error, children, ...props }, ref) => {
    return (
      <div className="w-full">
        <select
          ref={ref}
          className={cn(
            BASE_INPUT,
            "cursor-pointer pr-7",
            compact ? "h-8 text-xs px-2.5" : "h-9",
            error &&
              "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20",
            className
          )}
          {...props}
        >
          {children}
        </select>
        {error ? (
          <p className="mt-1 text-xs text-rose-600">{error}</p>
        ) : null}
      </div>
    );
  }
);
Select.displayName = "Select";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, ...props }, ref) => {
    return (
      <div className="w-full">
        <textarea
          ref={ref}
          className={cn(
            BASE_INPUT,
            "py-2 min-h-[76px]",
            error &&
              "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20",
            className
          )}
          {...props}
        />
        {error ? (
          <p className="mt-1 text-xs text-rose-600">{error}</p>
        ) : null}
      </div>
    );
  }
);
Textarea.displayName = "Textarea";

export function WeightInput({
  value,
  onChange,
  label = "Bobot",
}: {
  value: number;
  onChange: (val: number) => void;
  label?: string;
}) {
  return (
    <label className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
      <span>{label}:</span>
      <input
        type="number"
        min={1}
        max={100}
        value={value}
        onChange={(e) => onChange(Math.max(1, Number(e.target.value) || 1))}
        className="w-12 h-7 text-center font-mono-num text-xs font-semibold rounded-md border border-zinc-300 bg-zinc-50 text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
      />
    </label>
  );
}

export function TagInput({
  values,
  onChange,
  placeholder,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = React.useState("");

  function commitToken(raw: string) {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...values];
    for (const p of parts) {
      if (!next.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
        next.push(p);
      }
    }
    onChange(next);
    setDraft("");
  }

  return (
    <div className="min-h-9 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 flex flex-wrap items-center gap-1.5 focus-within:border-zinc-900 focus-within:ring-2 focus-within:ring-zinc-900/10">
      {values.map((tag, idx) => (
        <span
          key={`${tag}-${idx}`}
          className="inline-flex items-center gap-1 rounded-full bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 text-xs font-medium text-zinc-900"
        >
          <span>{tag}</span>
          <button
            type="button"
            aria-label={`Hapus ${tag}`}
            onClick={() => onChange(values.filter((_, i) => i !== idx))}
            className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input
        type="text"
        value={draft}
        onChange={(e) => {
          const val = e.target.value;
          if (val.includes(",")) {
            commitToken(val);
          } else {
            setDraft(val);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitToken(draft);
          } else if (e.key === "Backspace" && !draft && values.length > 0) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (draft.trim()) commitToken(draft);
        }}
        placeholder={values.length === 0 ? placeholder : "Tambah kata kunci..."}
        className="flex-1 min-w-[120px] bg-transparent text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none py-0.5 px-1"
      />
    </div>
  );
}
