"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Briefcase,
  Calendar,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

const ROLE_LABEL: Record<Profile["role"], string> = {
  admin: "HR Admin",
  recruiter: "HR Staff",
};

const NAV_ITEMS = [
  { href: "/jobs", label: "Lowongan", shortLabel: "Lowongan", icon: Briefcase },
  {
    href: "/candidates",
    label: "Semua Pelamar",
    shortLabel: "Pelamar",
    icon: Users,
  },
  {
    href: "/interviews",
    label: "Jadwal Interview",
    shortLabel: "Interview",
    icon: Calendar,
  },
  {
    href: "/import",
    label: "Tambah CV",
    shortLabel: "Tambah CV",
    icon: Upload,
  },
  {
    href: "/settings",
    label: "Pengaturan",
    shortLabel: "Pengaturan",
    icon: Settings,
  },
];

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export function AppShell({
  profile,
  activeJobs = [],
  children,
}: {
  profile: Profile;
  activeJobs?: Array<{ id: string; slug: string; title: string }>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function isNavActive(href: string, mini: boolean) {
    if (href === "/import") {
      return pathname === "/import" || pathname.startsWith("/import/");
    }
    if (href === "/jobs") {
      if (pathname === "/jobs") return true;
      if (pathname.startsWith("/jobs/")) {
        const currentSlug = pathname.slice("/jobs/".length).split("/")[0];
        return mini || !activeJobs.some((j) => j.slug === currentSlug);
      }
      return false;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const displayName = profile.full_name || profile.email;
  const initials = getInitials(displayName) || "HR";

  const sidebarContent = (isMobile: boolean) => {
    const mini = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-white">
        <div
          className={cn(
            "h-14 border-b border-zinc-200/80 flex items-center shrink-0",
            mini ? "justify-center px-2" : "justify-between px-3.5"
          )}
        >
          {mini ? (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Perluas sidebar"
              aria-label="Perluas sidebar"
              className="h-8 w-8 rounded-lg bg-zinc-900 text-white font-bold text-xs flex items-center justify-center hover:bg-zinc-800 cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : (
            <>
              <Link
                href="/jobs"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 min-w-0"
              >
                <div className="h-8 w-8 rounded-lg bg-zinc-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  CV
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-zinc-900 truncate leading-tight">
                    CV Reviewer
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate leading-tight">
                    Rekrutmen Internal
                  </div>
                </div>
              </Link>
              {isMobile ? (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Tutup menu"
                >
                  <X className="h-4 w-4" />
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCollapsed(true)}
                  title="Ciutkan sidebar"
                  aria-label="Ciutkan sidebar"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer shrink-0"
                >
                  <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-2.5 space-y-5">
          <div className="space-y-1">
            {!mini && (
              <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Menu Utama
              </div>
            )}
            <nav className="space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href, mini);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    title={mini ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition min-h-[38px]",
                      active
                        ? "bg-zinc-900 text-white font-semibold"
                        : "text-zinc-600 font-medium hover:bg-zinc-100 hover:text-zinc-900",
                      mini && "justify-center px-0"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    {!mini && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </nav>
          </div>

          {!mini && activeJobs.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Lowongan Aktif
              </div>
              <div className="space-y-0.5">
                {activeJobs.slice(0, 8).map((job) => {
                  const jobHref = `/jobs/${job.slug}`;
                  const active = pathname === jobHref;
                  return (
                    <Link
                      key={job.id}
                      href={jobHref}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition",
                        active
                          ? "bg-zinc-100 text-zinc-950 font-semibold"
                          : "text-zinc-600 hover:bg-zinc-100/70 hover:text-zinc-900"
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full shrink-0",
                          active ? "bg-zinc-900" : "bg-emerald-500"
                        )}
                      />
                      <span className="truncate">{job.title}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="p-2.5 border-t border-zinc-200/80 shrink-0">
          {mini ? (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              title="Keluar"
              aria-label="Keluar"
              className="w-full h-9 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 bg-zinc-50 border border-zinc-200/80">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-7 w-7 rounded-full bg-zinc-900 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-900 truncate leading-tight">
                    {displayName}
                  </div>
                  <div className="text-[10px] text-zinc-500 truncate leading-tight">
                    {ROLE_LABEL[profile.role] || profile.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                title="Keluar dari portal"
                aria-label="Keluar"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/60 cursor-pointer shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-zinc-50 text-zinc-900">
      <aside
        className={cn(
          "hidden lg:block shrink-0 border-r border-zinc-200 bg-white sticky top-0 h-screen transition-all duration-150",
          collapsed ? "w-16" : "w-60"
        )}
      >
        {sidebarContent(false)}
      </aside>

      <header className="lg:hidden h-14 sticky top-0 z-30 bg-white border-b border-zinc-200 px-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu navigasi"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 cursor-pointer shrink-0"
          >
            <Menu className="h-4 w-4" />
          </button>
          <Link
            href="/jobs"
            className="text-sm font-bold text-zinc-900 truncate"
          >
            CV Reviewer
          </Link>
        </div>
        <span className="text-xs font-medium text-zinc-600 truncate">
          {ROLE_LABEL[profile.role] || profile.role}
        </span>
      </header>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-zinc-900/45"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="w-68 max-w-[85vw] h-[100dvh] border-r border-zinc-200 shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      <main className="flex-1 min-w-0 max-w-[1440px] w-full mx-auto px-3.5 pt-4 pb-24 sm:px-7 sm:py-6 lg:pb-6">
        {children}
      </main>

      <nav
        aria-label="Navigasi utama mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xs border-t border-zinc-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href, false);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[10px] transition",
                  active
                    ? "text-zinc-950 font-semibold"
                    : "text-zinc-500 font-medium hover:text-zinc-900"
                )}
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-8 rounded-full bg-zinc-900" />
                )}
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
