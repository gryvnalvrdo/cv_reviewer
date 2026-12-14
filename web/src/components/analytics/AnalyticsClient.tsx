"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, CheckCircle2 } from "lucide-react";
import { JobStatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Input";
import { computeRecruitmentAnalytics } from "@/lib/analytics";
import type { CandidateRecord, JobRecord } from "@/lib/types";
import {
  DEFAULT_SCORE_THRESHOLDS,
  type ScoreThresholds,
} from "@/lib/wa-templates";

export function AnalyticsClient({
  jobs,
  candidates,
  embedded = false,
  scoreThresholds = DEFAULT_SCORE_THRESHOLDS,
}: {
  jobs: JobRecord[];
  candidates: CandidateRecord[];
  embedded?: boolean;
  scoreThresholds?: ScoreThresholds;
}) {
  const [jobFilter, setJobFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "active" | "closed"
  >("all");

  const report = React.useMemo(
    () =>
      computeRecruitmentAnalytics(jobs, candidates, {
        jobId: jobFilter,
        status: statusFilter,
        scoreThresholds,
      }),
    [jobs, candidates, jobFilter, statusFilter, scoreThresholds]
  );

  const bestPlatform = React.useMemo(() => {
    const qualified = report.byPlatform.filter((p) => p.total >= 3);
    const pool = qualified.length > 0 ? qualified : report.byPlatform;
    if (pool.length === 0) return null;
    return [...pool].sort((a, b) => {
      if (b.matchedRate !== a.matchedRate) {
        return b.matchedRate - a.matchedRate;
      }
      return b.avgScore - a.avgScore;
    })[0];
  }, [report.byPlatform]);

  const maxFunnel = Math.max(1, report.summary.total);

  return (
    <div className={embedded ? "w-full space-y-5" : "w-full space-y-6"}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {embedded ? (
          <p className="text-xs text-zinc-500">
            Pantau rasio pelamar lolos kriteria, progres seleksi kandidat, dan
            kecepatan respons tim HR.
          </p>
        ) : (
          <div>
            <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
              Laporan &amp; Corong Rekrutmen
            </h1>
            <p className="text-xs text-zinc-500 mt-1">
              Pantau rasio pelamar lolos kriteria, progres seleksi kandidat, dan
              kecepatan respons tim HR.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          <div className="w-full sm:w-40">
            <Select
              compact
              aria-label="Filter status lowongan"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "all" | "active" | "closed"
                )
              }
            >
              <option value="all">Semua Status Loker</option>
              <option value="active">Lowongan Aktif</option>
              <option value="closed">Lowongan Ditutup</option>
            </Select>
          </div>
          <div className="w-full sm:w-56">
            <Select
              compact
              aria-label="Filter posisi lowongan"
              value={jobFilter}
              onChange={(e) => setJobFilter(e.target.value)}
            >
              <option value="all">Semua Lowongan ({jobs.length})</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {report.summary.total === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="Belum ada data pelamar untuk dianalisis"
          description="Pilih filter lowongan lain atau bagikan Link & QR Drop CV agar pelamar mulai masuk."
        />
      ) : (
        <>
          <section className="rounded-xl border border-zinc-200 bg-zinc-200 grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
            <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="text-xs font-medium text-zinc-500">
                Total Pelamar
              </div>
              <div className="font-mono-num text-2xl font-bold text-zinc-900 mt-1">
                {report.summary.total}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                {report.summary.shortlisted} kandidat Shortlist
              </div>
            </div>

            <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="text-xs font-medium text-zinc-500">
                Lolos Kriteria (≥ {scoreThresholds.strong}%)
              </div>
              <div className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
                {report.summary.matchedRate}%
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                {report.summary.matched70} dari {report.summary.total} pelamar
              </div>
            </div>

            <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="text-xs font-medium text-zinc-500">
                Masuk Interview &amp; Offer
              </div>
              <div className="font-mono-num text-2xl font-bold text-zinc-900 mt-1">
                {report.summary.interview + report.summary.offer}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                {report.summary.interviewRate}% konversi ·{" "}
                {report.summary.offer} Offer
              </div>
            </div>

            <div className="bg-white px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="text-xs font-medium text-zinc-500">
                Rata-rata Respons WA
              </div>
              <div className="font-mono-num text-2xl font-bold text-zinc-900 mt-1">
                {report.summary.avgResponseHours !== null
                  ? report.summary.avgResponseHours < 24
                    ? `${report.summary.avgResponseHours} jam`
                    : `${(report.summary.avgResponseHours / 24).toFixed(1)} hari`
                  : "Belum ada"}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Waktu melamar sampai undangan WA
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900">
                Corong Konversi Rekrutmen (Hiring Funnel)
              </h2>
              {bestPlatform ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-medium text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Sumber paling cocok: <strong>{bestPlatform.label}</strong> (
                    {bestPlatform.matchedRate}% lolos kriteria)
                  </span>
                </span>
              ) : null}
            </div>

            <div className="space-y-2.5">
              {report.funnel.map((step) => {
                const widthPct = Math.max(
                  step.count > 0 ? 4 : 0,
                  Math.round((step.count / maxFunnel) * 100)
                );
                const barCls =
                  step.key === "rejected"
                    ? "bg-rose-400"
                    : step.key === "matched" || step.key === "offer"
                      ? "bg-emerald-600"
                      : "bg-zinc-900";
                return (
                  <div
                    key={step.key}
                    className="grid grid-cols-12 items-center gap-3 text-xs"
                  >
                    <div className="col-span-5 sm:col-span-3 font-medium text-zinc-700 truncate">
                      {step.label}
                    </div>
                    <div className="col-span-5 sm:col-span-7 h-2.5 rounded-full bg-zinc-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barCls}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="col-span-2 text-right font-mono-num text-zinc-800 font-semibold whitespace-nowrap">
                      {step.count}{" "}
                      <span className="text-zinc-400 font-normal">
                        ({step.percentOfTotal}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {report.byPlatform.length > 1 && (
            <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70">
              <h2 className="text-sm font-semibold text-zinc-900">
                Performa per Sumber Platform
              </h2>
            </div>
            <div className="md:hidden divide-y divide-zinc-200">
              {report.byPlatform.map((row) => (
                <div key={row.platform} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900">
                      {row.label}
                    </span>
                    {bestPlatform?.platform === row.platform ? (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                        Kualitas Terbaik
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-zinc-50 border border-zinc-200 p-2.5 text-center">
                    <div>
                      <div className="font-mono-num font-bold text-zinc-900">
                        {row.total}
                      </div>
                      <div className="text-[10px] text-zinc-500">Pelamar</div>
                    </div>
                    <div>
                      <div className="font-mono-num font-bold text-emerald-700">
                        {row.matched70} ({row.matchedRate}%)
                      </div>
                      <div className="text-[10px] text-zinc-500">Lolos ≥ 70%</div>
                    </div>
                    <div>
                      <div className="font-mono-num font-bold text-zinc-900">
                        {row.avgScore}%
                      </div>
                      <div className="text-[10px] text-zinc-500">Rata Skor</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-600 font-mono-num">
                    <span>Shortlist: {row.shortlisted}</span>
                    <span>Interview: {row.interview}</span>
                    <span>Offer: {row.offer}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2.5 px-5">Platform</th>
                    <th className="py-2.5 px-4 text-right">Pelamar</th>
                    <th className="py-2.5 px-4 text-right">Rata Skor</th>
                    <th className="py-2.5 px-4 text-right">Lolos ≥ 70%</th>
                    <th className="py-2.5 px-4 text-right">Shortlist</th>
                    <th className="py-2.5 px-4 text-right">Interview</th>
                    <th className="py-2.5 px-5 text-right">Offer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {report.byPlatform.map((row) => (
                    <tr key={row.platform} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-5 font-semibold text-zinc-900">
                        <div className="flex items-center gap-2">
                          <span>{row.label}</span>
                          {bestPlatform?.platform === row.platform && (
                            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                              Kualitas Terbaik
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-900 font-medium">
                        {row.total}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-700">
                        {row.avgScore}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-700 font-semibold">
                        {row.matched70} ({row.matchedRate}%)
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-700">
                        {row.shortlisted}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-700">
                        {row.interview}
                      </td>
                      <td className="py-3 px-5 text-right font-mono-num font-semibold text-zinc-900">
                        {row.offer}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </section>
          )}

          <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70">
              <h2 className="text-sm font-semibold text-zinc-900">
                Konversi per Lowongan Kerja ({report.byJob.length})
              </h2>
            </div>
            <div className="md:hidden divide-y divide-zinc-200">
              {report.byJob.map((row) => (
                <div key={row.jobId} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900 truncate">
                      {row.title}
                    </span>
                    <JobStatusBadge status={row.status} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-zinc-50 border border-zinc-200 p-2.5 text-center">
                    <div>
                      <div className="font-mono-num font-bold text-zinc-900">
                        {row.total}
                      </div>
                      <div className="text-[10px] text-zinc-500">Pelamar</div>
                    </div>
                    <div>
                      <div className="font-mono-num font-bold text-emerald-700">
                        {row.matched70} ({row.matchedRate}%)
                      </div>
                      <div className="text-[10px] text-zinc-500">Lolos ≥ 70%</div>
                    </div>
                    <div>
                      <div className="font-mono-num font-bold text-zinc-900">
                        {row.interview}
                      </div>
                      <div className="text-[10px] text-zinc-500">Interview</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="font-mono-num text-[11px] text-zinc-500">
                      Respons WA:{" "}
                      {row.avgResponseHours !== null
                        ? row.avgResponseHours < 24
                          ? `${row.avgResponseHours} jam`
                          : `${(row.avgResponseHours / 24).toFixed(1)} hr`
                        : "-"}
                    </span>
                    <Link
                      href={`/jobs/${row.slug}`}
                      className="inline-flex items-center gap-1 font-medium text-zinc-900 hover:underline"
                    >
                      <span>Buka Screening</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2.5 px-5">Posisi Lowongan</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Pelamar</th>
                    <th className="py-2.5 px-4 text-right">Lolos ≥ 70%</th>
                    <th className="py-2.5 px-4 text-right">Interview</th>
                    <th className="py-2.5 px-4 text-right">Respons WA</th>
                    <th className="py-2.5 px-5 text-center">Buka</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {report.byJob.map((row) => (
                    <tr key={row.jobId} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-5 font-semibold text-zinc-900">
                        {row.title}
                      </td>
                      <td className="py-3 px-4">
                        <JobStatusBadge status={row.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-900 font-medium">
                        {row.total}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-700 font-semibold">
                        {row.matched70} ({row.matchedRate}%)
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-700">
                        {row.interview}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-zinc-600">
                        {row.avgResponseHours !== null
                          ? row.avgResponseHours < 24
                            ? `${row.avgResponseHours} jam`
                            : `${(row.avgResponseHours / 24).toFixed(1)} hr`
                          : "-"}
                      </td>
                      <td className="py-3 px-5 text-center">
                        <Link
                          href={`/jobs/${row.slug}`}
                          className="inline-flex items-center gap-1 font-medium text-zinc-800 hover:underline"
                        >
                          <span>Screening</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
