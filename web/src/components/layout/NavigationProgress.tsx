"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";

interface NavigationProgressContextValue {
  startNavigation: (targetHref?: string) => void;
}

const NavigationProgressContext =
  React.createContext<NavigationProgressContextValue>({
    startNavigation: () => {},
  });

export function NavigationProgressProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [navigating, setNavigating] = React.useState(false);

  React.useEffect(() => {
    setNavigating(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!navigating) return;
    const timer = window.setTimeout(() => {
      setNavigating(false);
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [navigating]);

  const startNavigation = React.useCallback(
    (targetHref?: string) => {
      if (targetHref) {
        const targetPath = targetHref.split("?")[0].split("#")[0];
        if (targetPath === pathname) return;
      }
      setNavigating(true);
    },
    [pathname]
  );

  const value = React.useMemo(() => ({ startNavigation }), [startNavigation]);

  return (
    <NavigationProgressContext.Provider value={value}>
      {navigating ? (
        <div
          aria-hidden="true"
          className="fixed top-0 inset-x-0 z-[70] h-[2.5px] pointer-events-none overflow-hidden bg-zinc-200/70"
        >
          <div className="h-full w-full ui-nav-progress-bar" />
        </div>
      ) : null}
      {children}
    </NavigationProgressContext.Provider>
  );
}

export function useNavigationProgress(): NavigationProgressContextValue {
  return React.useContext(NavigationProgressContext);
}

export function LinkPendingSpinner({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <Loader2
      aria-hidden="true"
      className={
        className || "h-3 w-3 animate-spin shrink-0 text-current opacity-75 ml-auto"
      }
    />
  );
}
