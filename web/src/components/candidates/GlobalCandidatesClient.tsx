"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Bookmark, MapPin, Search, Star, Users } from "lucide-react";
import { PlatformBadge, StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Input";
import { extractCleanEducation } from "@/lib/format";
import type { CandidateRecord, JobRecord } from "@/lib/types";

const PAGE_SIZE = 25;

export function GlobalCandidatesClient({
  candidates,
  jobs,
}: {
  candidates: CandidateRecord[];
  jobs: Pick<JobRecord, "id" | "slug" | "title">[];
}) {
  const [query, setQuery] = React.useState("");
  const [jobFilter, setJobFilter] = React.useState("all");
  const [platformFilter, setPlatformFilter] = React.useState("all");
  const [stageFilter, setStageFilter] = React.useState("all");
  const [onlyTalentPool, setOnlyTalentPool] = React.useState(false);
  const [page, setPage] = React.useState(1);

  const jobById = React.useMemo(
    () => new Map(jobs.map((j) => [j.id, j])),
    [jobs]
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return candidates.filter((c) => {
      if (onlyTalentPool && !c.talent_pool) return false;
      if (jobFilter !== "all" && c.job_id !== jobFilter) return false;
      if (
        platformFilter !== "all" &&
        c.source_platform !== platformFilter &&
        !(c.secondary_sources || []).includes(platformFilter)
      ) {
        return false;
      }
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (!q) return true;
      const hay = [
        c.nama,
        c.lokasi,
        c.pendidikan,
        c.tabel_pendidikan,
        c.skill_kriteria,
        c.email,
        ...(c.talent_tags || []),
      ]
        .join(" ")
        .toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      return tokens.every((t) => hay.includes(t));
    });
  }, [candidates, query, jobFilter, platformFilter, stageFilter, onlyTalentPool]);

  React.useEffect(() => {
    setPage(1);
  }, [query, jobFilter, platformFilter, stageFilter, onlyTalentPool]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = React.useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-[22px] leading-7 font-bold text-slate-900">
            Semua Pelamar &amp; Talent Pool
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cari pelamar lintas lowongan dan kelola kandidat potensial di
            Talent Pool cadangan.
          </p>
        </div>

        <Button
          variant={onlyTalentPool ? "primary" : "secondary"}
          size="sm"
          onClick={() => setOnlyTalentPool((v) => !v)}
        >
          <Bookmark className="h-3.5 w-3.5" />
          <span>Hanya Talent Pool (Cadangan)</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-white p-3.5 rounded-xl border border-zinc-200">
        <Select
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
        >
          <option value="all">Semua Lowongan</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </Select>
        <Select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
        >
          <option value="all">Semua Platform</option>
          <option value="glints">Glints</option>
          <option value="jobstreet">JobStreet</option>
          <option value="linkedin">LinkedIn</option>
          <option value="facebook">Facebook</option>
          <option value="email">Email</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="apply_link">Apply Link</option>
          <option value="manual_upload">Upload PDF</option>
        </Select>
        <Select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
        >
          <option value="all">Semua Tahap</option>
          <option value="new">Baru Masuk</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="interview">Interview</option>
          <option value="offer">Offer</option>
          <option value="rejected">Ditolak</option>
        </Select>
        <div className="relative">
          <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-2.5 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, kampus, skill, tag, kota..."
            className="pl-9"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Tidak ada pelamar yang cocok"
          description="Coba ubah kata kunci pencarian atau pilih lowongan lain."
        />
      ) : (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
            <div className="overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-3 px-4">Pelamar</th>
                    <th className="py-3 px-4">Lowongan</th>
                    <th className="py-3 px-4">Platform</th>
                    <th className="py-3 px-4">Tahap</th>
                    <th className="py-3 px-4">Pendidikan &amp; Pengalaman</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-xs">
                  {paged.map((c) => {
                    const job = jobById.get(c.job_id);
                    return (
                      <tr key={c.id} className="hover:bg-zinc-50/80 transition">
                        <td className="py-3 px-4 space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                            {c.shortlisted ? (
                              <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                            ) : null}
                            <span>{c.nama}</span>
                            {c.talent_pool ? (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-zinc-100 border border-zinc-300 px-2 py-0.5 text-[10px] font-medium text-zinc-800">
                                <Bookmark className="h-2.5 w-2.5" />
                                Talent Pool
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            <span>
                              {c.lokasi || "Lokasi tidak dicantumkan"}
                            </span>
                          </div>
                          {(c.talent_tags || []).length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {(c.talent_tags || []).map((t) => (
                                <span
                                  key={t}
                                  className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-700"
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-medium text-zinc-800">
                          {job ? job.title : "Tidak diketahui"}
                        </td>
                        <td className="py-3 px-4">
                          <PlatformBadge
                            platform={c.source_platform}
                            secondaryCount={(c.secondary_sources || []).length}
                          />
                        </td>
                        <td className="py-3 px-4">
                          <StagePill stage={c.stage} />
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="truncate text-zinc-800">
                            {extractCleanEducation(c)}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500">
                            {c.pengalaman_raw ||
                              (c.pengalaman_tahun
                                ? `${c.pengalaman_tahun} thn`
                                : "Belum diisi")}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {job ? (
                            <Link href={`/jobs/${job.slug}?candidate=${c.id}`}>
                              <Button variant="secondary" size="sm">
                                <span>Buka Profil</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs">
              <span className="text-zinc-500">
                Halaman{" "}
                <strong className="font-mono-num text-zinc-900">{page}</strong>{" "}
                dari{" "}
                <strong className="font-mono-num text-zinc-900">
                  {totalPages}
                </strong>{" "}
                ({filtered.length} pelamar)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
