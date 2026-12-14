type EscapeHandler = () => void;

const stack: Array<{ id: symbol; handler: EscapeHandler }> = [];
let listening = false;

function handleWindowKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  const top = stack[stack.length - 1];
  if (!top) return;
  e.preventDefault();
  e.stopPropagation();
  top.handler();
}

export function registerEscapeHandler(handler: EscapeHandler): () => void {
  if (typeof window === "undefined") return () => {};
  const id = Symbol("esc");
  stack.push({ id, handler });
  if (!listening) {
    window.addEventListener("keydown", handleWindowKeyDown, true);
    listening = true;
  }
  return () => {
    const idx = stack.findIndex((entry) => entry.id === id);
    if (idx >= 0) {
      stack.splice(idx, 1);
    }
    if (stack.length === 0 && listening) {
      window.removeEventListener("keydown", handleWindowKeyDown, true);
      listening = false;
    }
  };
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
  ].join(", ");
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) =>
      !el.hasAttribute("disabled") &&
      el.getAttribute("aria-hidden") !== "true" &&
      (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0)
  );
}

export function trapDialogTabKey(e: KeyboardEvent, panel: HTMLElement | null) {
  if (e.key !== "Tab" || !panel) return;
  const focusables = getFocusableElements(panel);
  if (focusables.length === 0) {
    e.preventDefault();
    panel.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey) {
    if (!active || active === first || !panel.contains(active)) {
      e.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !panel.contains(active)) {
    e.preventDefault();
    first.focus();
  }
}
