"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  MapPin,
  Search,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { APP_BRAND } from "@/lib/app-config";

export interface PublicCareerJob {
  id: string;
  title: string;
  department: string;
  location: string;
  description: string;
  applyCode: string;
  deadlineLabel: string | null;
}

export function PublicCareerPortal({
  companyName,
  jobs,
}: {
  companyName: string;
  jobs: PublicCareerJob[];
}) {
  const [query, setQuery] = React.useState("");
  const [locationFilter, setLocationFilter] = React.useState("all");

  const locations = React.useMemo(() => {
    const set = new Set<string>();
    for (const job of jobs) {
      if (job.location.trim()) set.add(job.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [jobs]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (locationFilter !== "all" && job.location.trim() !== locationFilter) {
        return false;
      }
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.department.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q)
      );
    });
  }, [jobs, query, locationFilter]);

  return (
    <div className="min-h-screen bg-[#f6f6f7] text-zinc-900 flex flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={APP_BRAND.logoUrl}
              alt={companyName}
              className="h-8 w-8 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-zinc-950 truncate">
                {companyName}
              </div>
              <div className="text-[11px] text-zinc-500 truncate">
                Portal Lowongan Resmi
              </div>
            </div>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shrink-0">
            {jobs.length} Posisi Dibuka
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-bold text-zinc-950 tracking-tight">
            Posisi yang Sedang Dibuka
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600">
            Pilih posisi yang sesuai lalu unggah CV Anda langsung secara online.
          </p>
        </div>

        {jobs.length > 0 && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-3 pointer-events-none" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari posisi, departemen, atau kota..."
                className="pl-9 bg-white h-10"
              />
            </div>

            {locations.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLocationFilter("all")}
                  className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    locationFilter === "all"
                      ? "bg-zinc-900 border-zinc-900 text-white"
                      : "bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                  }`}
                >
                  Semua Lokasi
                </button>
                {locations.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setLocationFilter(loc)}
                    className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      locationFilter === loc
                        ? "bg-zinc-900 border-zinc-900 text-white"
                        : "bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center space-y-2">
            <Briefcase className="h-8 w-8 text-zinc-300 mx-auto" strokeWidth={1.75} />
            <div className="text-sm font-semibold text-zinc-900">
              {jobs.length === 0
                ? "Belum ada lowongan aktif saat ini"
                : "Tidak ada lowongan yang cocok dengan pencarian Anda"}
            </div>
            <p className="text-xs text-zinc-500">
              {jobs.length === 0
                ? "Silakan periksa kembali halaman ini secara berkala untuk kesempatan berikutnya."
                : "Coba ubah kata kunci atau pilih Semua Lokasi."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filtered.map((job) => (
              <div
                key={job.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-zinc-300 transition"
              >
                <div className="space-y-1.5 min-w-0">
                  <h2 className="text-base font-semibold text-zinc-950">
                    {job.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                    {job.department && <span>{job.department}</span>}
                    {job.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>{job.location}</span>
                      </span>
                    )}
                    {job.deadlineLabel && (
                      <span className="inline-flex items-center gap-1 text-zinc-600">
                        <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Tutup {job.deadlineLabel}</span>
                      </span>
                    )}
                  </div>
                  {job.description && (
                    <p className="text-xs text-zinc-600 line-clamp-2 pt-0.5 leading-relaxed">
                      {job.description}
                    </p>
                  )}
                </div>

                <Link
                  href={`/apply/${job.applyCode}`}
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 transition shrink-0"
                >
                  <span>Lamar Sekarang</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Link>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="py-5 text-center text-[11px] text-zinc-400">
        {companyName} · Portal Rekrutmen Resmi
      </footer>
    </div>
  );
}
