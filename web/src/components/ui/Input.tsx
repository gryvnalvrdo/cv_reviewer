"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Eye, EyeOff, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { registerEscapeHandler } from "@/lib/escape-stack";

const BASE_INPUT =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:bg-zinc-100 disabled:text-zinc-500";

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
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
          title={visible ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/25 cursor-pointer"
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

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled: boolean;
}

function flattenSelectOptionText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(flattenSelectOptionText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return flattenSelectOptionText(node.props.children);
  }
  return "";
}

function extractSelectOptions(children: React.ReactNode): SelectOptionItem[] {
  const list: SelectOptionItem[] = [];
  React.Children.forEach(children, (child) => {
    if (!child) return;
    if (Array.isArray(child)) {
      list.push(...extractSelectOptions(child));
      return;
    }
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) {
      const fragProps = child.props as { children?: React.ReactNode };
      list.push(...extractSelectOptions(fragProps.children));
      return;
    }
    if (child.type === "option") {
      const optProps = child.props as {
        value?: string | number | readonly string[];
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const label = flattenSelectOptionText(optProps.children).trim();
      const val =
        optProps.value !== undefined ? String(optProps.value) : label;
      list.push({
        value: val,
        label: label || val,
        disabled: Boolean(optProps.disabled),
      });
    }
  });
  return list;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean;
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      compact = false,
      error,
      children,
      value,
      onChange,
      disabled = false,
      id,
      name,
      title,
      "aria-label": ariaLabel,
    },
    ref
  ) => {
    const options = React.useMemo(
      () => extractSelectOptions(children),
      [children]
    );
    const [open, setOpen] = React.useState(false);
    const [uncontrolledValue, setUncontrolledValue] = React.useState(
      () => options.find((opt) => !opt.disabled)?.value ?? ""
    );
    const [highlightedIndex, setHighlightedIndex] = React.useState(0);
    const [menuPos, setMenuPos] = React.useState<{
      top: number;
      left: number;
      width: number;
      maxHeight: number;
      openUpward: boolean;
    } | null>(null);

    const listboxId = React.useId();
    const triggerRef = React.useRef<HTMLButtonElement | null>(null);
    const menuRef = React.useRef<HTMLDivElement | null>(null);

    React.useImperativeHandle(
      ref,
      () => triggerRef.current as unknown as HTMLSelectElement,
      []
    );

    const selectedValue =
      value !== undefined ? String(value) : uncontrolledValue;
    const selectedIndex = options.findIndex(
      (opt) => opt.value === selectedValue
    );
    const selectedOption =
      selectedIndex >= 0
        ? options[selectedIndex]
        : value === undefined
          ? options[0]
          : undefined;

    const updatePosition = React.useCallback(() => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const estimatedHeight = Math.min(260, Math.max(48, options.length * 36 + 10));
      const spaceBelow = vh - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      const openUpward =
        spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
      const maxHeight = Math.max(
        96,
        Math.min(260, openUpward ? spaceAbove : spaceBelow)
      );
      const width = Math.min(
        vw - 16,
        Math.max(rect.width, 148)
      );
      const left = Math.max(8, Math.min(vw - width - 8, rect.left));
      const top = openUpward
        ? Math.max(8, rect.top - Math.min(estimatedHeight, maxHeight) - 6)
        : Math.min(vh - 48, rect.bottom + 6);

      setMenuPos({
        top,
        left,
        width,
        maxHeight,
        openUpward,
      });
    }, [options.length]);

    const openMenu = React.useCallback(() => {
      if (disabled || options.length === 0) return;
      const initialIdx =
        selectedIndex >= 0
          ? selectedIndex
          : Math.max(
              0,
              options.findIndex((opt) => !opt.disabled)
            );
      setHighlightedIndex(initialIdx);
      updatePosition();
      setOpen(true);
    }, [disabled, options, selectedIndex, updatePosition]);

    const commitValue = React.useCallback(
      (nextVal: string) => {
        if (value === undefined) {
          setUncontrolledValue(nextVal);
        }
        onChange?.({
          target: { value: nextVal, name: name || "" },
          currentTarget: { value: nextVal, name: name || "" },
        } as unknown as React.ChangeEvent<HTMLSelectElement>);
        setOpen(false);
        triggerRef.current?.focus();
      },
      [name, onChange, value]
    );

    React.useEffect(() => {
      if (!open) return;

      const unsubEscape = registerEscapeHandler(() => {
        setOpen(false);
        triggerRef.current?.focus();
      });

      function handlePointerDown(e: MouseEvent) {
        const target = e.target as Node | null;
        if (
          target &&
          (triggerRef.current?.contains(target) ||
            menuRef.current?.contains(target))
        ) {
          return;
        }
        setOpen(false);
      }

      function handleKeyDown(e: KeyboardEvent) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setHighlightedIndex((prev) => {
            for (let step = 1; step <= options.length; step += 1) {
              const idx = (prev + step) % options.length;
              if (!options[idx]?.disabled) return idx;
            }
            return prev;
          });
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setHighlightedIndex((prev) => {
            for (let step = 1; step <= options.length; step += 1) {
              const idx = (prev - step + options.length) % options.length;
              if (!options[idx]?.disabled) return idx;
            }
            return prev;
          });
          return;
        }
        if (e.key === "Home") {
          e.preventDefault();
          const first = options.findIndex((opt) => !opt.disabled);
          if (first >= 0) setHighlightedIndex(first);
          return;
        }
        if (e.key === "End") {
          e.preventDefault();
          for (let i = options.length - 1; i >= 0; i -= 1) {
            if (!options[i]?.disabled) {
              setHighlightedIndex(i);
              break;
            }
          }
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const picked = options[highlightedIndex];
          if (picked && !picked.disabled) {
            commitValue(picked.value);
          }
        }
      }

      function handleViewportChange(e: Event) {
        if (
          e.type === "scroll" &&
          menuRef.current &&
          e.target instanceof Node &&
          menuRef.current.contains(e.target)
        ) {
          return;
        }
        updatePosition();
      }

      window.addEventListener("mousedown", handlePointerDown);
      window.addEventListener("keydown", handleKeyDown, true);
      window.addEventListener("resize", handleViewportChange);
      window.addEventListener("scroll", handleViewportChange, true);

      return () => {
        unsubEscape();
        window.removeEventListener("mousedown", handlePointerDown);
        window.removeEventListener("keydown", handleKeyDown, true);
        window.removeEventListener("resize", handleViewportChange);
        window.removeEventListener("scroll", handleViewportChange, true);
      };
    }, [commitValue, highlightedIndex, open, options, updatePosition]);

    React.useEffect(() => {
      if (!open || !menuRef.current) return;
      const el = menuRef.current.querySelector<HTMLElement>(
        `#${CSS.escape(`${listboxId}-opt-${highlightedIndex}`)}`
      );
      el?.scrollIntoView({ block: "nearest" });
    }, [open, highlightedIndex, listboxId]);

    const menuElement =
      open && menuPos && typeof document !== "undefined"
        ? createPortal(
            <div
              id={listboxId}
              ref={menuRef}
              role="listbox"
              aria-label={ariaLabel}
              style={{
                position: "fixed",
                top: menuPos.top,
                left: menuPos.left,
                width: menuPos.width,
                maxHeight: menuPos.maxHeight,
              }}
              className={cn(
                "z-[80] rounded-xl border border-zinc-200 bg-white p-1 shadow-lg overflow-y-auto custom-scroll overscroll-contain ui-popover-enter",
                menuPos.openUpward ? "origin-bottom" : "origin-top"
              )}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === selectedValue;
                const isActive = idx === highlightedIndex;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => {
                      if (!opt.disabled) setHighlightedIndex(idx);
                    }}
                    onClick={() => {
                      if (!opt.disabled) commitValue(opt.value);
                    }}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 rounded-lg px-2.5 text-left transition-colors duration-150 cursor-pointer",
                      compact ? "py-1.5 text-xs" : "py-2 text-sm",
                      opt.disabled
                        ? "text-zinc-400 cursor-not-allowed"
                        : isSelected
                          ? "bg-zinc-100 text-zinc-950 font-semibold"
                          : isActive
                            ? "bg-zinc-50 text-zinc-900"
                            : "text-zinc-700 hover:bg-zinc-50"
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5 text-zinc-900 shrink-0"
                        strokeWidth={2}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>,
            document.body
          )
        : null;

    return (
      <div className="w-full">
        {name ? (
          <input type="hidden" name={name} value={selectedValue} />
        ) : null}
        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={
            open ? `${listboxId}-opt-${highlightedIndex}` : undefined
          }
          aria-label={ariaLabel}
          title={title}
          disabled={disabled}
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              openMenu();
            }
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              openMenu();
            }
          }}
          className={cn(
            BASE_INPUT,
            "flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed",
            compact ? "h-8 text-xs px-2.5" : "h-9",
            open && "border-zinc-900 ring-2 ring-zinc-900/10",
            error &&
              "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20",
            className
          )}
        >
          <span className="truncate">
            {selectedOption ? selectedOption.label : ""}
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform duration-150",
              open && "rotate-180 text-zinc-900"
            )}
            strokeWidth={1.75}
          />
        </button>
        {menuElement}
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
        min={0}
        max={100}
        value={value}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(
            Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0
          );
        }}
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
